import Foundation

enum EPUBError: LocalizedError {
    case missingContainer
    case missingPackage
    case emptySpine

    var errorDescription: String? {
        switch self {
        case .missingContainer: return "EPUB 안에 META-INF/container.xml이 없어요."
        case .missingPackage: return "EPUB의 목차 파일(OPF)을 읽지 못했어요."
        case .emptySpine: return "EPUB에 읽을 본문이 없어요."
        }
    }
}

/// What the reader needs from an unpacked EPUB: title, author, reading order and cover.
struct EPUBPackage {
    let title: String
    let author: String
    /// OPF path relative to the unpacked root, e.g. "OEBPS/content.opf".
    let packagePath: String
    /// Spine items in reading order, as absolute file URLs inside the unpacked root.
    let spine: [URL]
    let coverURL: URL?

    /// Reads META-INF/container.xml to find the OPF, then reads the OPF.
    static func load(root: URL) throws -> EPUBPackage {
        let containerURL = root.appendingPathComponent("META-INF/container.xml")
        guard let data = try? Data(contentsOf: containerURL),
              let elements = XMLElementCollector.parse(data)
        else { throw EPUBError.missingContainer }
        guard let path = elements.first(where: { $0.name == "rootfile" })?.attributes["full-path"],
              !path.isEmpty
        else { throw EPUBError.missingPackage }
        return try load(root: root, packagePath: path)
    }

    static func load(root: URL, packagePath: String) throws -> EPUBPackage {
        guard let packageURL = resolve(packagePath, against: root, root: root),
              let data = try? Data(contentsOf: packageURL),
              let elements = XMLElementCollector.parse(data)
        else { throw EPUBError.missingPackage }
        let packageDirectory = packageURL.deletingLastPathComponent()

        struct ManifestItem {
            let href: String
            let mediaType: String
            let properties: String
        }
        var manifest: [String: ManifestItem] = [:]
        var spineIDs: [String] = []
        var coverID: String?
        for element in elements {
            switch element.name {
            case "item":
                if let id = element.attributes["id"], let href = element.attributes["href"] {
                    manifest[id] = ManifestItem(
                        href: href,
                        mediaType: element.attributes["media-type"] ?? "",
                        properties: element.attributes["properties"] ?? ""
                    )
                }
            case "itemref":
                if let idref = element.attributes["idref"] {
                    spineIDs.append(idref)
                }
            case "meta":
                if element.attributes["name"] == "cover" {
                    coverID = element.attributes["content"]
                }
            default:
                break
            }
        }

        let spine: [URL] = spineIDs.compactMap { id in
            guard let item = manifest[id] else { return nil }
            let type = item.mediaType.lowercased()
            guard type.isEmpty || type.contains("html") || type.contains("xml") else { return nil }
            return resolve(item.href, against: packageDirectory, root: root)
        }
        guard !spine.isEmpty else { throw EPUBError.emptySpine }

        let coverItem = manifest.values.first(where: { $0.properties.split(separator: " ").contains("cover-image") })
            ?? coverID.flatMap { manifest[$0] }
        let coverURL = coverItem.flatMap { resolve($0.href, against: packageDirectory, root: root) }

        func text(_ name: String) -> String {
            elements.first(where: { $0.name == name })?.text
                .trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        }

        return EPUBPackage(
            title: text("title"),
            author: text("creator"),
            packagePath: packagePath,
            spine: spine,
            coverURL: coverURL
        )
    }

    /// Resolves an href from the OPF and refuses anything that leaves the unpacked root.
    static func resolve(_ href: String, against base: URL, root: URL) -> URL? {
        let withoutFragment = href.split(separator: "#", maxSplits: 1).first.map(String.init) ?? href
        let decoded = withoutFragment.removingPercentEncoding ?? withoutFragment
        guard !decoded.isEmpty, !decoded.hasPrefix("/"), !decoded.contains("://") else { return nil }
        let resolved = base.appendingPathComponent(decoded).standardizedFileURL
        let rootPath = root.standardizedFileURL.path
        let prefix = rootPath.hasSuffix("/") ? rootPath : rootPath + "/"
        guard resolved.path.hasPrefix(prefix) else { return nil }
        return resolved
    }
}

/// Collects every element of a small XML document (names without namespace prefix).
final class XMLElementCollector: NSObject, XMLParserDelegate {
    struct Element {
        let name: String
        let attributes: [String: String]
        var text: String
    }

    private(set) var elements: [Element] = []
    private var stack: [Int] = []

    static func parse(_ data: Data) -> [Element]? {
        let parser = XMLParser(data: data)
        parser.shouldResolveExternalEntities = false
        let collector = XMLElementCollector()
        parser.delegate = collector
        return parser.parse() ? collector.elements : nil
    }

    private static func localName(_ name: String) -> String {
        (name.split(separator: ":").last.map(String.init) ?? name).lowercased()
    }

    func parser(
        _ parser: XMLParser,
        didStartElement elementName: String,
        namespaceURI: String?,
        qualifiedName qName: String?,
        attributes attributeDict: [String: String] = [:]
    ) {
        var attributes: [String: String] = [:]
        for (key, value) in attributeDict {
            attributes[XMLElementCollector.localName(key)] = value
        }
        elements.append(Element(name: XMLElementCollector.localName(elementName), attributes: attributes, text: ""))
        stack.append(elements.count - 1)
    }

    func parser(_ parser: XMLParser, foundCharacters string: String) {
        guard let index = stack.last else { return }
        elements[index].text += string
    }

    func parser(
        _ parser: XMLParser,
        didEndElement elementName: String,
        namespaceURI: String?,
        qualifiedName qName: String?
    ) {
        _ = stack.popLast()
    }
}

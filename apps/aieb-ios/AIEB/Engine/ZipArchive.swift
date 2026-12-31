import Compression
import Foundation

enum ZipError: Error, Equatable {
    case notZip
    case corrupt
    case zip64Unsupported
    case unsupportedMethod(UInt16)
    case unsafePath(String)
    case tooLarge
}

/// Minimal read-only ZIP reader for EPUB files: stored and deflate entries, no ZIP64,
/// no encryption. Uses Apple's Compression framework, so the app needs no third-party code.
struct ZipArchive {
    struct Entry: Equatable {
        let path: String
        let method: UInt16
        let compressedSize: Int
        let uncompressedSize: Int
        let localHeaderOffset: Int

        var isDirectory: Bool { path.hasSuffix("/") }
    }

    /// Refuse entries bigger than this when unpacked (guards against zip bombs).
    static let maxEntrySize = 256 * 1024 * 1024

    private let bytes: [UInt8]
    let entries: [Entry]

    init(data: Data) throws {
        let bytes = [UInt8](data)
        self.bytes = bytes
        self.entries = try ZipArchive.readCentralDirectory(bytes)
    }

    func entry(named path: String) -> Entry? {
        entries.first(where: { $0.path == path })
    }

    func data(for entry: Entry) throws -> Data {
        guard entry.uncompressedSize <= ZipArchive.maxEntrySize else { throw ZipError.tooLarge }
        let start = try dataStart(of: entry)
        guard start >= 0, entry.compressedSize >= 0, start + entry.compressedSize <= bytes.count else {
            throw ZipError.corrupt
        }
        switch entry.method {
        case 0:
            return Data(bytes[start ..< start + entry.compressedSize])
        case 8:
            if entry.uncompressedSize == 0 { return Data() }
            if entry.compressedSize == 0 { throw ZipError.corrupt }
            var output = [UInt8](repeating: 0, count: entry.uncompressedSize)
            let written = bytes.withUnsafeBufferPointer { source in
                output.withUnsafeMutableBufferPointer { destination in
                    compression_decode_buffer(
                        destination.baseAddress!,
                        entry.uncompressedSize,
                        source.baseAddress! + start,
                        entry.compressedSize,
                        nil,
                        COMPRESSION_ZLIB
                    )
                }
            }
            guard written == entry.uncompressedSize else { throw ZipError.corrupt }
            return Data(output)
        default:
            throw ZipError.unsupportedMethod(entry.method)
        }
    }

    /// Writes every entry under `directory`. Entries that would land outside it are refused.
    func extractAll(to directory: URL) throws {
        let fileManager = FileManager.default
        try fileManager.createDirectory(at: directory, withIntermediateDirectories: true)
        for entry in entries {
            let components = try ZipArchive.safeComponents(of: entry.path)
            guard !components.isEmpty else { continue }
            var target = directory
            for component in components {
                target.appendPathComponent(component)
            }
            if entry.isDirectory {
                try fileManager.createDirectory(at: target, withIntermediateDirectories: true)
            } else {
                try fileManager.createDirectory(
                    at: target.deletingLastPathComponent(),
                    withIntermediateDirectories: true
                )
                try data(for: entry).write(to: target, options: .atomic)
            }
        }
    }

    /// Splits an entry path into safe components, refusing absolute paths and "..".
    static func safeComponents(of path: String) throws -> [String] {
        if path.hasPrefix("/") || path.contains("\\") || path.contains("\0") {
            throw ZipError.unsafePath(path)
        }
        let parts = path.split(separator: "/", omittingEmptySubsequences: true).map(String.init)
        for part in parts where part == ".." || part == "." {
            throw ZipError.unsafePath(path)
        }
        return parts
    }

    // MARK: - Reading the archive

    private func dataStart(of entry: Entry) throws -> Int {
        let offset = entry.localHeaderOffset
        guard offset >= 0, offset + 30 <= bytes.count,
              ZipArchive.u32(bytes, offset) == 0x0403_4B50
        else { throw ZipError.corrupt }
        let nameLength = Int(ZipArchive.u16(bytes, offset + 26))
        let extraLength = Int(ZipArchive.u16(bytes, offset + 28))
        return offset + 30 + nameLength + extraLength
    }

    private static func readCentralDirectory(_ bytes: [UInt8]) throws -> [Entry] {
        guard bytes.count >= 22 else { throw ZipError.notZip }
        var eocd = -1
        let lowest = max(0, bytes.count - 22 - 0xFFFF)
        var index = bytes.count - 22
        while index >= lowest {
            if u32(bytes, index) == 0x0605_4B50 {
                eocd = index
                break
            }
            index -= 1
        }
        guard eocd >= 0 else { throw ZipError.notZip }

        let entryCount = Int(u16(bytes, eocd + 10))
        let directorySize = u32(bytes, eocd + 12)
        let directoryOffset = u32(bytes, eocd + 16)
        if entryCount == 0xFFFF || directorySize == 0xFFFF_FFFF || directoryOffset == 0xFFFF_FFFF {
            throw ZipError.zip64Unsupported
        }

        var entries: [Entry] = []
        entries.reserveCapacity(entryCount)
        var cursor = Int(directoryOffset)
        for _ in 0 ..< entryCount {
            guard cursor + 46 <= bytes.count, u32(bytes, cursor) == 0x0201_4B50 else {
                throw ZipError.corrupt
            }
            let flags = u16(bytes, cursor + 8)
            let method = u16(bytes, cursor + 10)
            let compressedSize = u32(bytes, cursor + 20)
            let uncompressedSize = u32(bytes, cursor + 24)
            let nameLength = Int(u16(bytes, cursor + 28))
            let extraLength = Int(u16(bytes, cursor + 30))
            let commentLength = Int(u16(bytes, cursor + 32))
            let localOffset = u32(bytes, cursor + 42)
            if compressedSize == 0xFFFF_FFFF || uncompressedSize == 0xFFFF_FFFF || localOffset == 0xFFFF_FFFF {
                throw ZipError.zip64Unsupported
            }
            let nameStart = cursor + 46
            guard nameStart + nameLength <= bytes.count else { throw ZipError.corrupt }
            let nameBytes = Array(bytes[nameStart ..< nameStart + nameLength])
            // Bit 11 marks UTF-8 names; older tools used CP437, which matches UTF-8 for ASCII.
            let name = String(bytes: nameBytes, encoding: .utf8)
                ?? String(bytes: nameBytes, encoding: (flags & 0x0800) != 0 ? .utf8 : .isoLatin1)
                ?? ""
            entries.append(
                Entry(
                    path: name,
                    method: method,
                    compressedSize: Int(compressedSize),
                    uncompressedSize: Int(uncompressedSize),
                    localHeaderOffset: Int(localOffset)
                )
            )
            cursor = nameStart + nameLength + extraLength + commentLength
        }
        return entries
    }

    private static func u16(_ bytes: [UInt8], _ offset: Int) -> UInt16 {
        guard offset >= 0, offset + 2 <= bytes.count else { return 0 }
        return UInt16(bytes[offset]) | UInt16(bytes[offset + 1]) << 8
    }

    private static func u32(_ bytes: [UInt8], _ offset: Int) -> UInt32 {
        guard offset >= 0, offset + 4 <= bytes.count else { return 0 }
        return UInt32(bytes[offset])
            | UInt32(bytes[offset + 1]) << 8
            | UInt32(bytes[offset + 2]) << 16
            | UInt32(bytes[offset + 3]) << 24
    }
}

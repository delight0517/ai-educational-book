import XCTest
@testable import AIEB

final class EPUBPackageTests: XCTestCase {
    private var root: URL!

    override func setUpWithError() throws {
        root = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try write("META-INF/container.xml", """
        <?xml version="1.0"?>
        <container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
          <rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>
        </container>
        """)
        try write("OEBPS/content.opf", """
        <?xml version="1.0" encoding="UTF-8"?>
        <package xmlns="http://www.idpf.org/2007/opf" version="3.0">
          <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
            <dc:title> 예시 교재 </dc:title>
            <dc:creator>근후</dc:creator>
          </metadata>
          <manifest>
            <item id="c1" href="Text/ch%201.xhtml" media-type="application/xhtml+xml"/>
            <item id="c2" href="Text/ch2.xhtml" media-type="application/xhtml+xml"/>
            <item id="escape" href="../../outside.xhtml" media-type="application/xhtml+xml"/>
            <item id="img" href="Images/cover.jpg" media-type="image/jpeg" properties="cover-image"/>
          </manifest>
          <spine><itemref idref="c1"/><itemref idref="escape"/><itemref idref="c2"/><itemref idref="img"/></spine>
        </package>
        """)
        try write("OEBPS/Text/ch 1.xhtml", "<html><body>1</body></html>")
        try write("OEBPS/Text/ch2.xhtml", "<html><body>2</body></html>")
    }

    override func tearDownWithError() throws {
        try? FileManager.default.removeItem(at: root)
    }

    func testReadsTitleAuthorSpineAndCover() throws {
        let package = try EPUBPackage.load(root: root)
        XCTAssertEqual(package.title, "예시 교재")
        XCTAssertEqual(package.author, "근후")
        XCTAssertEqual(package.packagePath, "OEBPS/content.opf")
        // The item that points outside the book and the image are left out of the reading order.
        XCTAssertEqual(package.spine.map(\.lastPathComponent), ["ch 1.xhtml", "ch2.xhtml"])
        XCTAssertEqual(package.coverURL?.lastPathComponent, "cover.jpg")
    }

    func testMissingContainerIsReported() {
        let empty = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        XCTAssertThrowsError(try EPUBPackage.load(root: empty))
    }

    private func write(_ path: String, _ text: String) throws {
        let url = root.appendingPathComponent(path)
        try FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        try Data(text.utf8).write(to: url)
    }
}

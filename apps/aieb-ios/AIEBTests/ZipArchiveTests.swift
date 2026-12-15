import Compression
import XCTest
@testable import AIEB

final class ZipArchiveTests: XCTestCase {
    func testReadsStoredAndDeflatedEntries() throws {
        let text = String(repeating: "AIEB 읽기 기록 ", count: 200)
        let zip = ZipBuilder()
            .add("mimetype", Data("application/epub+zip".utf8), deflate: false)
            .add("OEBPS/ch1.xhtml", Data(text.utf8), deflate: true)
            .add("OEBPS/", Data(), deflate: false)
            .build()
        let archive = try ZipArchive(data: zip)
        XCTAssertEqual(archive.entries.map(\.path), ["mimetype", "OEBPS/ch1.xhtml", "OEBPS/"])
        XCTAssertEqual(String(decoding: try archive.data(for: archive.entries[0]), as: UTF8.self), "application/epub+zip")
        XCTAssertEqual(archive.entries[1].method, 8)
        XCTAssertEqual(String(decoding: try archive.data(for: archive.entries[1]), as: UTF8.self), text)
    }

    func testExtractAllWritesFiles() throws {
        let zip = ZipBuilder()
            .add("a/b/c.txt", Data("hello".utf8), deflate: true)
            .build()
        let directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: directory) }
        try ZipArchive(data: zip).extractAll(to: directory)
        let written = try String(contentsOf: directory.appendingPathComponent("a/b/c.txt"), encoding: .utf8)
        XCTAssertEqual(written, "hello")
    }

    func testRefusesPathsThatLeaveTheFolder() throws {
        for bad in ["../evil.txt", "a/../../evil.txt", "/etc/evil.txt", "a\\evil.txt"] {
            let zip = ZipBuilder().add(bad, Data("x".utf8), deflate: false).build()
            let directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
            defer { try? FileManager.default.removeItem(at: directory) }
            XCTAssertThrowsError(try ZipArchive(data: zip).extractAll(to: directory), bad) { error in
                XCTAssertEqual(error as? ZipError, .unsafePath(bad))
            }
        }
    }

    func testRejectsNonZipData() {
        XCTAssertThrowsError(try ZipArchive(data: Data("not a zip file at all, just text".utf8))) { error in
            XCTAssertEqual(error as? ZipError, .notZip)
        }
    }
}

/// Builds small ZIP files in memory for tests (CRC left at 0; the reader does not check it).
struct ZipBuilder {
    private struct Item {
        let name: Data
        let method: UInt16
        let payload: Data
        let size: Int
    }

    private var items: [Item] = []

    func add(_ name: String, _ data: Data, deflate: Bool) -> ZipBuilder {
        var copy = self
        if deflate, !data.isEmpty {
            let source = [UInt8](data)
            var output = [UInt8](repeating: 0, count: source.count + 1024)
            let written = compression_encode_buffer(&output, output.count, source, source.count, nil, COMPRESSION_ZLIB)
            precondition(written > 0)
            copy.items.append(Item(name: Data(name.utf8), method: 8, payload: Data(output[0 ..< written]), size: data.count))
        } else {
            copy.items.append(Item(name: Data(name.utf8), method: 0, payload: data, size: data.count))
        }
        return copy
    }

    func build() -> Data {
        var out = Data()
        var central = Data()
        for item in items {
            let offset = UInt32(out.count)
            out.append(le32(0x0403_4B50))
            out.append(le16(20)); out.append(le16(0x0800)); out.append(le16(item.method))
            out.append(le16(0)); out.append(le16(0)); out.append(le32(0))
            out.append(le32(UInt32(item.payload.count))); out.append(le32(UInt32(item.size)))
            out.append(le16(UInt16(item.name.count))); out.append(le16(0))
            out.append(item.name); out.append(item.payload)

            central.append(le32(0x0201_4B50))
            central.append(le16(20)); central.append(le16(20)); central.append(le16(0x0800)); central.append(le16(item.method))
            central.append(le16(0)); central.append(le16(0)); central.append(le32(0))
            central.append(le32(UInt32(item.payload.count))); central.append(le32(UInt32(item.size)))
            central.append(le16(UInt16(item.name.count))); central.append(le16(0)); central.append(le16(0))
            central.append(le16(0)); central.append(le16(0)); central.append(le32(0)); central.append(le32(offset))
            central.append(item.name)
        }
        let centralOffset = UInt32(out.count)
        out.append(central)
        out.append(le32(0x0605_4B50))
        out.append(le16(0)); out.append(le16(0))
        out.append(le16(UInt16(items.count))); out.append(le16(UInt16(items.count)))
        out.append(le32(UInt32(central.count))); out.append(le32(centralOffset))
        out.append(le16(0))
        return out
    }

    private func le16(_ value: UInt16) -> Data { Data([UInt8(value & 0xFF), UInt8(value >> 8)]) }

    private func le32(_ value: UInt32) -> Data {
        Data([UInt8(value & 0xFF), UInt8((value >> 8) & 0xFF), UInt8((value >> 16) & 0xFF), UInt8(value >> 24)])
    }
}

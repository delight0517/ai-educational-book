import Foundation

/// Where book files live on the phone: Application Support/Books/<book folder>/.
enum BookStorage {
    static var root: URL {
        let base = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        return base.appendingPathComponent("Books", isDirectory: true)
    }

    static func folder(for folderName: String) -> URL {
        root.appendingPathComponent(folderName, isDirectory: true)
    }

    static func folder(for book: Book) -> URL {
        folder(for: book.folderName)
    }

    /// Unpacked EPUB root.
    static func epubRoot(for book: Book) -> URL {
        folder(for: book).appendingPathComponent("epub", isDirectory: true)
    }

    static func pdfURL(for book: Book) -> URL {
        folder(for: book).appendingPathComponent(book.mainPath)
    }

    static func coverURL(for book: Book) -> URL? {
        book.coverFileName.map { folder(for: book).appendingPathComponent($0) }
    }

    static func deleteFiles(for book: Book) {
        try? FileManager.default.removeItem(at: folder(for: book))
    }
}

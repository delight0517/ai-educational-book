import Foundation
import SwiftData

enum BookKind: String, Codable {
    case epub
    case pdf

    var label: String {
        switch self {
        case .epub: return "EPUB"
        case .pdf: return "PDF"
        }
    }
}

/// A book in the 서재. Files live under Application Support/Books/<folderName>.
@Model
final class Book {
    @Attribute(.unique) var id: UUID
    var title: String
    var author: String
    var kindRaw: String
    var folderName: String
    /// PDF: the PDF's file name. EPUB: the OPF path inside the unzipped "epub" folder.
    var mainPath: String
    var coverFileName: String?
    var addedAt: Date
    /// `Date.distantPast` until the book is opened for the first time.
    var lastOpenedAt: Date
    /// 0...1 across the whole book.
    var progress: Double
    /// EPUB: spine index. PDF: page index.
    var position: Int
    /// EPUB: number of spine items. PDF: page count.
    var positionCount: Int
    /// EPUB only: scroll position inside the current spine item, 0...1.
    var scrollRatio: Double

    init(
        id: UUID = UUID(),
        title: String,
        author: String,
        kind: BookKind,
        folderName: String,
        mainPath: String,
        coverFileName: String?,
        positionCount: Int
    ) {
        self.id = id
        self.title = title
        self.author = author
        self.kindRaw = kind.rawValue
        self.folderName = folderName
        self.mainPath = mainPath
        self.coverFileName = coverFileName
        self.addedAt = .now
        self.lastOpenedAt = .distantPast
        self.progress = 0
        self.position = 0
        self.positionCount = positionCount
        self.scrollRatio = 0
    }

    var kind: BookKind { BookKind(rawValue: kindRaw) ?? .pdf }

    var hasBeenOpened: Bool { lastOpenedAt > .distantPast }

    var locationLabel: String {
        guard positionCount > 0 else { return kind.label }
        switch kind {
        case .epub: return "\(position + 1) / \(positionCount)장"
        case .pdf: return "\(position + 1) / \(positionCount)쪽"
        }
    }

    var percentLabel: String { "\(Int((progress * 100).rounded()))%" }
}

import Foundation
import PDFKit
import SwiftData
import UIKit

enum BookImportError: LocalizedError {
    case unsupported(String)
    case unreadablePDF
    case invalidEPUB(String)

    var errorDescription: String? {
        switch self {
        case let .unsupported(name):
            return "\(name)은(는) 아직 열 수 없는 형식이에요. EPUB과 PDF를 가져올 수 있어요."
        case .unreadablePDF:
            return "PDF를 열지 못했어요. 파일이 손상됐거나 암호가 걸려 있을 수 있어요."
        case let .invalidEPUB(reason):
            return "EPUB을 열지 못했어요. \(reason)"
        }
    }
}

/// Copies a picked file into the app, unpacks EPUBs, and makes a cover.
enum BookImporter {
    @discardableResult
    static func importFile(at url: URL, into context: ModelContext) throws -> Book {
        let accessing = url.startAccessingSecurityScopedResource()
        defer {
            if accessing { url.stopAccessingSecurityScopedResource() }
        }

        let id = UUID()
        let folderName = id.uuidString
        let folder = BookStorage.folder(for: folderName)
        let fileManager = FileManager.default
        try fileManager.createDirectory(at: folder, withIntermediateDirectories: true)

        do {
            let book: Book
            switch url.pathExtension.lowercased() {
            case "pdf":
                book = try importPDF(from: url, id: id, folderName: folderName, folder: folder)
            case "epub":
                book = try importEPUB(from: url, id: id, folderName: folderName, folder: folder)
            default:
                throw BookImportError.unsupported(url.lastPathComponent)
            }
            context.insert(book)
            try context.save()
            return book
        } catch {
            try? fileManager.removeItem(at: folder)
            throw error
        }
    }

    private static func importPDF(from url: URL, id: UUID, folderName: String, folder: URL) throws -> Book {
        let destination = folder.appendingPathComponent("book.pdf")
        try FileManager.default.copyItem(at: url, to: destination)
        guard let document = PDFDocument(url: destination), document.pageCount > 0, !document.isLocked else {
            throw BookImportError.unreadablePDF
        }
        let attributes = document.documentAttributes ?? [:]
        let fallbackTitle = url.deletingPathExtension().lastPathComponent
        let title = (attributes[PDFDocumentAttribute.titleAttribute] as? String)
            .flatMap { $0.trimmingCharacters(in: .whitespacesAndNewlines).nilIfEmpty } ?? fallbackTitle
        let author = (attributes[PDFDocumentAttribute.authorAttribute] as? String) ?? ""

        var coverName: String?
        if let page = document.page(at: 0) {
            let image = page.thumbnail(of: CGSize(width: 360, height: 480), for: .mediaBox)
            if let png = image.pngData() {
                try? png.write(to: folder.appendingPathComponent("cover.png"))
                coverName = "cover.png"
            }
        }

        return Book(
            id: id,
            title: title,
            author: author,
            kind: .pdf,
            folderName: folderName,
            mainPath: "book.pdf",
            coverFileName: coverName,
            positionCount: document.pageCount
        )
    }

    private static func importEPUB(from url: URL, id: UUID, folderName: String, folder: URL) throws -> Book {
        let root = folder.appendingPathComponent("epub", isDirectory: true)
        let package: EPUBPackage
        do {
            let archive = try ZipArchive(data: Data(contentsOf: url))
            try archive.extractAll(to: root)
            package = try EPUBPackage.load(root: root)
        } catch let error as EPUBError {
            throw BookImportError.invalidEPUB(error.errorDescription ?? "")
        } catch is ZipError {
            throw BookImportError.invalidEPUB("압축 형식이 맞지 않거나 손상된 파일이에요.")
        }

        var coverName: String?
        if let coverURL = package.coverURL, FileManager.default.fileExists(atPath: coverURL.path) {
            let name = "cover." + (coverURL.pathExtension.nilIfEmpty ?? "jpg")
            if (try? FileManager.default.copyItem(at: coverURL, to: folder.appendingPathComponent(name))) != nil {
                coverName = name
            }
        }

        return Book(
            id: id,
            title: package.title.nilIfEmpty ?? url.deletingPathExtension().lastPathComponent,
            author: package.author,
            kind: .epub,
            folderName: folderName,
            mainPath: package.packagePath,
            coverFileName: coverName,
            positionCount: package.spine.count
        )
    }
}

extension String {
    var nilIfEmpty: String? { isEmpty ? nil : self }
}

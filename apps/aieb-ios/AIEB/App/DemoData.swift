#if DEBUG
import Foundation
import SwiftData

/// Sample rows for CI screenshots and previews. Only runs when the app is launched with
/// `-seedDemo YES`, only in debug builds, and only on an empty library.
enum DemoData {
    static var isRequested: Bool { UserDefaults.standard.bool(forKey: "seedDemo") }

    static func seedIfRequested(in context: ModelContext) {
        guard isRequested else { return }
        let count = (try? context.fetchCount(FetchDescriptor<Book>())) ?? 0
        guard count == 0 else { return }

        let first = Book(title: "예시: 생각의 기술", author: "예시 저자", kind: .epub,
                         folderName: "demo-1", mainPath: "demo.opf", coverFileName: nil, positionCount: 12)
        first.position = 3
        first.progress = 0.31
        first.lastOpenedAt = .now.addingTimeInterval(-3_600)
        let second = Book(title: "예시: 읽고 쓰는 하루", author: "예시 저자", kind: .pdf,
                          folderName: "demo-2", mainPath: "demo.pdf", coverFileName: nil, positionCount: 210)
        context.insert(first)
        context.insert(second)

        for (daysAgo, minutes) in [(0, 6.0), (1, 18.0), (2, 22.0)] {
            let start = Calendar.current.date(byAdding: .day, value: -daysAgo, to: .now) ?? .now
            GrowthStore.recordReading(book: first, startedAt: start, seconds: minutes * 60, in: context)
        }
        context.insert(ReviewCard(front: "**인출 연습**은 읽은 걸 떠올려 보는 공부법이에요.", back: "",
                                  bookID: first.id, bookTitle: first.title))
        context.insert(ReviewCard(front: "오늘 읽은 장에서 가장 남은 생각은?", back: "예시 답이에요.",
                                  bookID: first.id, bookTitle: first.title))
        try? context.save()
    }

    static var startTab: AppTab? {
        switch UserDefaults.standard.string(forKey: "startTab") {
        case "library": return .library
        case "writing": return .writing
        case "tutor": return .tutor
        case "growth": return .growth
        case "today": return .today
        default: return nil
        }
    }
}
#endif

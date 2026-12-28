import Foundation
import SwiftData

/// A review card. `front` may mark one word as `**word**` to make it a fill-in-the-blank quiz.
@Model
final class ReviewCard {
    @Attribute(.unique) var id: UUID
    var bookID: UUID?
    var bookTitle: String
    var front: String
    var back: String
    var ease: Double
    var intervalDays: Int
    var streak: Int
    var dueAt: Date
    var createdAt: Date

    init(front: String, back: String, bookID: UUID? = nil, bookTitle: String = "", now: Date = .now) {
        self.id = UUID()
        self.bookID = bookID
        self.bookTitle = bookTitle
        self.front = front
        self.back = back
        self.ease = ReviewEngine.initialEase
        self.intervalDays = ReviewEngine.initialIntervalDays
        self.streak = 0
        self.dueAt = now
        self.createdAt = now
    }

    var cloze: ReviewEngine.Cloze? { ReviewEngine.cloze(from: front) }
}

/// One answered card. Keeps the streak honest on days with review but no reading.
@Model
final class ReviewLog {
    @Attribute(.unique) var id: UUID
    var cardID: UUID
    var confidence: Int
    var reviewedAt: Date

    init(cardID: UUID, confidence: Int, reviewedAt: Date = .now) {
        self.id = UUID()
        self.cardID = cardID
        self.confidence = confidence
        self.reviewedAt = reviewedAt
    }
}

enum ReviewStore {
    /// Reschedules the card and counts the answer on the reading skill.
    static func answer(_ card: ReviewCard, confidence: Int, in context: ModelContext, now: Date = .now) {
        let next = ReviewEngine.schedule(
            ease: card.ease,
            intervalDays: card.intervalDays,
            streak: card.streak,
            confidence: confidence
        )
        card.ease = next.ease
        card.intervalDays = next.intervalDays
        card.streak = next.streak
        card.dueAt = ReviewEngine.dueDate(after: now, intervalDays: next.intervalDays)
        context.insert(ReviewLog(cardID: card.id, confidence: confidence, reviewedAt: now))

        GrowthStore.seedIfNeeded(in: context)
        let skills = (try? context.fetch(FetchDescriptor<GrowthSkill>())) ?? []
        let index = GrowthEngine.matchingSkillIndex(
            skills: skills.map { GrowthEngine.SkillMatchInput(folderTag: $0.folderTag, keywords: $0.keywords) },
            text: card.bookTitle,
            folderHint: nil
        )
        let skill = index.map { skills[$0] }
            ?? skills.first(where: { $0.id == GrowthStore.defaultSkillID })
        if let skill {
            skill.quizTotal += 1
            if confidence >= 3 { skill.quizCorrect += 1 }
        }
        try? context.save()
    }
}

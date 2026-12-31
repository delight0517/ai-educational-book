import Foundation
import SwiftData

/// Mirrors `SkillNode` in the desktop app's aieb_growth_engine.rs, so the two can sync later.
/// Field names map one to one onto the desktop JSON (snake_case there).
@Model
final class GrowthSkill {
    @Attribute(.unique) var id: String
    var name: String
    var category: String
    var folderTag: String
    var keywords: [String]
    var targetHours: Double
    var loggedHours: Double
    var readingSessions: Int
    var writingSessions: Int
    var quizCorrect: Int
    var quizTotal: Int
    var treeStage: Int
    var problemGoal: String

    init(
        id: String,
        name: String,
        category: String,
        folderTag: String,
        keywords: [String] = [],
        targetHours: Double = 10_000,
        problemGoal: String = ""
    ) {
        self.id = id
        self.name = name
        self.category = category
        self.folderTag = folderTag
        self.keywords = keywords
        self.targetHours = targetHours
        self.loggedHours = 0
        self.readingSessions = 0
        self.writingSessions = 0
        self.quizCorrect = 0
        self.quizTotal = 0
        self.treeStage = 1
        self.problemGoal = problemGoal
    }
}

enum GrowthStore {
    static let defaultSkillID = "skill_reading"

    static func seedIfNeeded(in context: ModelContext) {
        let count = (try? context.fetchCount(FetchDescriptor<GrowthSkill>())) ?? 0
        guard count == 0 else { return }
        context.insert(
            GrowthSkill(
                id: defaultSkillID,
                name: "꾸준한 독서 (1만 시간)",
                category: "독서",
                folderTag: "서재"
            )
        )
        try? context.save()
    }

    /// Records a finished reading stretch and adds its time to the matching skill,
    /// the way the desktop growth engine does for reading logs.
    static func recordReading(
        book: Book,
        startedAt: Date,
        seconds: Double,
        in context: ModelContext
    ) {
        guard seconds >= GrowthEngine.minimumSessionSeconds else { return }
        seedIfNeeded(in: context)
        let skills = (try? context.fetch(FetchDescriptor<GrowthSkill>())) ?? []
        let index = GrowthEngine.matchingSkillIndex(
            skills: skills.map { GrowthEngine.SkillMatchInput(folderTag: $0.folderTag, keywords: $0.keywords) },
            text: book.title,
            folderHint: nil
        )
        let skill = index.map { skills[$0] }
            ?? skills.first(where: { $0.id == defaultSkillID })
            ?? skills.first
        if let skill {
            skill.loggedHours += seconds / 3600
            skill.readingSessions += 1
            skill.treeStage = GrowthEngine.treeStage(loggedHours: skill.loggedHours)
        }
        context.insert(
            ReadingSession(
                bookID: book.id,
                skillID: skill?.id ?? defaultSkillID,
                startedAt: startedAt,
                seconds: seconds
            )
        )
        try? context.save()
    }
}

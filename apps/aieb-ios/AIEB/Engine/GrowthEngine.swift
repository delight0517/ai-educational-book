import Foundation

/// Pure growth logic ported from the desktop app's aieb_growth_engine.rs.
enum GrowthEngine {
    /// Reading shorter than this is not counted (opening a book by mistake).
    static let minimumSessionSeconds: Double = 20

    /// Hours at which the tree moves to stage 2, 3, 4 and 5 (same as `compute_tree_stage`).
    static let treeStageThresholds: [Double] = [2, 8, 25, 100]

    static let treeStageNames = ["씨앗", "새싹", "어린나무", "나무", "큰 나무"]

    /// Port of `compute_tree_stage`: 1 below 2h, 2 from 2h, 3 from 8h, 4 from 25h, 5 from 100h.
    static func treeStage(loggedHours: Double) -> Int {
        if loggedHours >= 100 { return 5 }
        if loggedHours >= 25 { return 4 }
        if loggedHours >= 8 { return 3 }
        if loggedHours >= 2 { return 2 }
        return 1
    }

    static func treeStageName(_ stage: Int) -> String {
        treeStageNames[min(max(stage, 1), treeStageNames.count) - 1]
    }

    /// Hours still needed for the next tree stage, or nil at the last stage.
    static func hoursToNextStage(loggedHours: Double) -> Double? {
        treeStageThresholds.first(where: { $0 > loggedHours }).map { $0 - loggedHours }
    }

    struct SkillMatchInput {
        var folderTag: String
        var keywords: [String]
    }

    /// Port of `detect_matching_skill`: folder hint match scores 3, each keyword found scores 2,
    /// the highest score wins and the first skill wins a tie. Nil when nothing scores.
    static func matchingSkillIndex(skills: [SkillMatchInput], text: String, folderHint: String?) -> Int? {
        let lowerText = text.lowercased()
        let lowerFolder = (folderHint ?? "").lowercased()
        var bestIndex: Int?
        var bestScore = 0
        for (index, skill) in skills.enumerated() {
            var score = 0
            if !lowerFolder.isEmpty && skill.folderTag.lowercased().contains(lowerFolder) {
                score += 3
            }
            for keyword in skill.keywords {
                let trimmed = keyword.trimmingCharacters(in: .whitespacesAndNewlines)
                if !trimmed.isEmpty && lowerText.contains(keyword.lowercased()) {
                    score += 2
                }
            }
            if score > bestScore {
                bestScore = score
                bestIndex = index
            }
        }
        return bestIndex
    }

    /// Consecutive days with reading, counting back from today, or from yesterday when
    /// nothing has been read yet today (so the streak doesn't drop to 0 in the morning).
    static func streakDays(sessionDates: [Date], now: Date = .now, calendar: Calendar = .current) -> Int {
        let days = Set(sessionDates.map { calendar.startOfDay(for: $0) })
        let today = calendar.startOfDay(for: now)
        guard let yesterday = calendar.date(byAdding: .day, value: -1, to: today) else { return 0 }
        var cursor: Date
        if days.contains(today) {
            cursor = today
        } else if days.contains(yesterday) {
            cursor = yesterday
        } else {
            return 0
        }
        var count = 0
        while days.contains(cursor) {
            count += 1
            guard let previous = calendar.date(byAdding: .day, value: -1, to: cursor) else { break }
            cursor = previous
        }
        return count
    }

    /// Seconds read today.
    static func secondsToday(sessions: [(startedAt: Date, seconds: Double)], now: Date = .now, calendar: Calendar = .current) -> Double {
        sessions
            .filter { calendar.isDate($0.startedAt, inSameDayAs: now) }
            .reduce(0) { $0 + $1.seconds }
    }
}

import Foundation

/// Review scheduling ported from the desktop app's recall_engine.rs (`compute_sm2`).
enum ReviewEngine {
    /// What the desktop app uses for a card that has never been reviewed.
    static let initialEase = 2.5
    static let initialIntervalDays = 1

    struct Schedule: Equatable {
        var ease: Double
        var intervalDays: Int
        var streak: Int
    }

    /// `confidence` is 1 (다시) to 4 (쉬움). Values outside that range are clamped.
    static func schedule(ease: Double, intervalDays: Int, streak: Int, confidence: Int) -> Schedule {
        let confidence = min(max(confidence, 1), 4)
        let quality: Double
        switch confidence {
        case 1: quality = 1
        case 2: quality = 3
        case 3: quality = 4
        default: quality = 5
        }

        var nextEase = ease + (0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02))
        nextEase = max(nextEase, 1.3)

        if confidence < 2 {
            return Schedule(ease: nextEase, intervalDays: 1, streak: 0)
        }
        let nextStreak = streak + 1
        let nextInterval: Int
        switch nextStreak {
        case 1: nextInterval = 1
        case 2: nextInterval = 3
        default: nextInterval = max(Int((Double(intervalDays) * nextEase).rounded()), 4)
        }
        return Schedule(ease: nextEase, intervalDays: nextInterval, streak: nextStreak)
    }

    static func dueDate(after now: Date, intervalDays: Int) -> Date {
        now.addingTimeInterval(Double(intervalDays) * 86_400)
    }

    struct Cloze: Equatable {
        var question: String
        var answer: String
    }

    /// Turns the first `**word**` into a blank, like the desktop cloze quiz. Nil when there
    /// is no marked word.
    static func cloze(from text: String) -> Cloze? {
        guard let open = text.range(of: "**"),
              let close = text.range(of: "**", range: open.upperBound..<text.endIndex)
        else { return nil }
        let answer = String(text[open.upperBound..<close.lowerBound])
            .trimmingCharacters(in: .whitespacesAndNewlines)
        guard !answer.isEmpty else { return nil }
        let question = String(text[..<open.lowerBound]) + "[ ______ ]" + String(text[close.upperBound...])
        return Cloze(question: question.replacingOccurrences(of: "**", with: ""), answer: answer)
    }
}

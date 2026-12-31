import XCTest
@testable import AIEB

final class GrowthEngineTests: XCTestCase {
    func testTreeStageMatchesDesktopThresholds() {
        // Same cut points as compute_tree_stage in aieb_growth_engine.rs.
        XCTAssertEqual(GrowthEngine.treeStage(loggedHours: 0), 1)
        XCTAssertEqual(GrowthEngine.treeStage(loggedHours: 1.99), 1)
        XCTAssertEqual(GrowthEngine.treeStage(loggedHours: 2), 2)
        XCTAssertEqual(GrowthEngine.treeStage(loggedHours: 8), 3)
        XCTAssertEqual(GrowthEngine.treeStage(loggedHours: 25), 4)
        XCTAssertEqual(GrowthEngine.treeStage(loggedHours: 100), 5)
        XCTAssertEqual(GrowthEngine.treeStage(loggedHours: 9_999), 5)
    }

    func testHoursToNextStage() {
        XCTAssertEqual(GrowthEngine.hoursToNextStage(loggedHours: 0.5) ?? -1, 1.5, accuracy: 0.0001)
        XCTAssertEqual(GrowthEngine.hoursToNextStage(loggedHours: 42.5) ?? -1, 57.5, accuracy: 0.0001)
        XCTAssertNil(GrowthEngine.hoursToNextStage(loggedHours: 120))
    }

    func testMatchingSkillScoresLikeDesktop() {
        let skills = [
            GrowthEngine.SkillMatchInput(folderTag: "서재/관계", keywords: ["대화"]),
            GrowthEngine.SkillMatchInput(folderTag: "서재/경제", keywords: ["경제", "금리"]),
        ]
        XCTAssertEqual(GrowthEngine.matchingSkillIndex(skills: skills, text: "경제와 금리 입문", folderHint: nil), 1)
        XCTAssertEqual(GrowthEngine.matchingSkillIndex(skills: skills, text: "아무 책", folderHint: "관계"), 0)
        XCTAssertNil(GrowthEngine.matchingSkillIndex(skills: skills, text: "아무 책", folderHint: nil))
        // Blank keywords never match.
        let blank = [GrowthEngine.SkillMatchInput(folderTag: "", keywords: ["  "])]
        XCTAssertNil(GrowthEngine.matchingSkillIndex(skills: blank, text: "   ", folderHint: nil))
    }

    func testStreakCountsBackFromTodayOrYesterday() {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier: "Asia/Seoul")!
        let now = calendar.date(from: DateComponents(year: 2026, month: 12, day: 15, hour: 9))!
        func day(_ offset: Int) -> Date { calendar.date(byAdding: .day, value: offset, to: now)! }

        XCTAssertEqual(GrowthEngine.streakDays(sessionDates: [], now: now, calendar: calendar), 0)
        XCTAssertEqual(GrowthEngine.streakDays(sessionDates: [day(0), day(-1), day(-2)], now: now, calendar: calendar), 3)
        // Nothing yet today: yesterday's streak still counts.
        XCTAssertEqual(GrowthEngine.streakDays(sessionDates: [day(-1), day(-2)], now: now, calendar: calendar), 2)
        // A gap breaks it.
        XCTAssertEqual(GrowthEngine.streakDays(sessionDates: [day(0), day(-2)], now: now, calendar: calendar), 1)
        XCTAssertEqual(GrowthEngine.streakDays(sessionDates: [day(-2)], now: now, calendar: calendar), 0)
    }

    func testSecondsTodayIgnoresOtherDays() {
        let now = Date()
        let yesterday = now.addingTimeInterval(-86_400 * 2)
        let total = GrowthEngine.secondsToday(
            sessions: [(startedAt: now, seconds: 300), (startedAt: yesterday, seconds: 900)],
            now: now
        )
        XCTAssertEqual(total, 300, accuracy: 0.001)
    }
}

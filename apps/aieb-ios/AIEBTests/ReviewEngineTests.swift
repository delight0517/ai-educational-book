import SwiftData
import XCTest
@testable import AIEB

final class ReviewEngineTests: XCTestCase {
    /// Same inputs and results as the compute_sm2 tests in recall_engine.rs.
    func testScheduleMatchesDesktop() {
        check(2.5, 1, 0, 1, ease: 1.96, interval: 1, streak: 0)
        check(2.5, 1, 0, 2, ease: 2.36, interval: 1, streak: 1)
        check(2.5, 1, 1, 3, ease: 2.5, interval: 3, streak: 2)
        check(2.5, 3, 2, 4, ease: 2.6, interval: 8, streak: 3)
        check(2.5, 1, 0, 0, ease: 1.96, interval: 1, streak: 0)
        check(2.5, 1, 0, 5, ease: 2.6, interval: 1, streak: 1)
        check(1.3, 1, 0, 1, ease: 1.3, interval: 1, streak: 0)
    }

    func testClozeHidesTheMarkedWord() {
        XCTAssertEqual(
            ReviewEngine.cloze(from: "**인출 연습**은 기억을 강하게 해요"),
            ReviewEngine.Cloze(question: "[ ______ ]은 기억을 강하게 해요", answer: "인출 연습")
        )
        XCTAssertNil(ReviewEngine.cloze(from: "표시한 단어가 없어요"))
        XCTAssertNil(ReviewEngine.cloze(from: "** ** 빈 표시"))
    }

    @MainActor
    func testAnsweringMovesTheCardAndCountsTheQuiz() throws {
        let container = try ModelContainer(
            for: ReviewCard.self, ReviewLog.self, GrowthSkill.self,
            configurations: ModelConfiguration(isStoredInMemoryOnly: true)
        )
        let context = container.mainContext
        let card = ReviewCard(front: "질문", back: "답")
        context.insert(card)
        let now = Date(timeIntervalSince1970: 1_800_000_000)

        ReviewStore.answer(card, confidence: 3, in: context, now: now)

        XCTAssertEqual(card.streak, 1)
        XCTAssertEqual(card.intervalDays, 1)
        XCTAssertEqual(card.dueAt, now.addingTimeInterval(86_400))
        XCTAssertEqual(try context.fetchCount(FetchDescriptor<ReviewLog>()), 1)
        let skill = try XCTUnwrap(context.fetch(FetchDescriptor<GrowthSkill>()).first)
        XCTAssertEqual(skill.quizTotal, 1)
        XCTAssertEqual(skill.quizCorrect, 1)
    }

    private func check(
        _ ease: Double, _ days: Int, _ streak: Int, _ confidence: Int,
        ease expectedEase: Double, interval: Int, streak expectedStreak: Int,
        line: UInt = #line
    ) {
        let next = ReviewEngine.schedule(ease: ease, intervalDays: days, streak: streak, confidence: confidence)
        XCTAssertEqual(next.ease, expectedEase, accuracy: 0.0001, line: line)
        XCTAssertEqual(next.intervalDays, interval, line: line)
        XCTAssertEqual(next.streak, expectedStreak, line: line)
    }
}

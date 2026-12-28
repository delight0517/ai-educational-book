import SwiftData
import SwiftUI

/// Home tab: today's learning loop. Stages 1 and 2 wire up reading and review cards; the
/// quiz about what was just read waits for the tutor in stage 4.
struct TodayView: View {
    @Environment(AppRouter.self) private var router
    @Query(sort: \Book.lastOpenedAt, order: .reverse) private var books: [Book]
    @Query(sort: \ReadingSession.startedAt, order: .reverse) private var sessions: [ReadingSession]
    @Query private var skills: [GrowthSkill]
    @Query private var cards: [ReviewCard]
    @Query private var reviews: [ReviewLog]

    @State private var isReviewing = false
    @State private var isShowingCards = false

    static let dailyGoalMinutes = 15.0

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    header
                    stepsCard
                    statsGrid
                }
                .padding(.horizontal, 20)
                .padding(.top, 8)
                .padding(.bottom, 24)
            }
            .background(Theme.ground)
            .toolbar(.hidden, for: .navigationBar)
            .sheet(isPresented: $isReviewing) { ReviewSessionView() }
            .sheet(isPresented: $isShowingCards) { CardListView() }
            #if DEBUG
            .task {
                switch UserDefaults.standard.string(forKey: "startSheet") {
                case "review": isReviewing = true
                case "cards": isShowingCards = true
                default: break
                }
            }
            #endif
        }
    }

    // MARK: - Derived numbers

    private var minutesToday: Double {
        GrowthEngine.secondsToday(sessions: sessions.map { (startedAt: $0.startedAt, seconds: $0.seconds) }) / 60
    }

    private var streak: Int {
        GrowthEngine.streakDays(sessionDates: sessions.map(\.startedAt) + reviews.map(\.reviewedAt))
    }

    private var dueCount: Int {
        cards.filter { $0.dueAt <= .now }.count
    }

    private var totalHours: Double {
        skills.reduce(0) { $0 + $1.loggedHours }
    }

    private var leadSkill: GrowthSkill? {
        skills.max(by: { $0.loggedHours < $1.loggedHours })
    }

    private var continueBook: Book? {
        books.first(where: \.hasBeenOpened) ?? books.first
    }

    private var remainingMinutes: Int {
        max(0, Int((Self.dailyGoalMinutes - minutesToday).rounded(.up)))
    }

    // MARK: - Sections

    private var header: some View {
        HStack(alignment: .bottom) {
            VStack(alignment: .leading, spacing: 4) {
                Text(Date.now.formatted(.dateTime.month(.wide).day().weekday(.wide).locale(Locale(identifier: "ko_KR"))))
                    .font(.subheadline)
                    .foregroundStyle(Theme.secondary)
                Text(remainingMinutes > 0 ? "오늘 \(remainingMinutes)분이면 돼요" : "오늘 목표를 채웠어요")
                    .font(.system(size: 26, weight: .bold, design: .serif))
                    .foregroundStyle(Theme.ink)
            }
            Spacer(minLength: 8)
            if streak > 0 {
                Text("연속 \(streak)일")
                    .font(.footnote.weight(.bold))
                    .foregroundStyle(Theme.amber)
                    .padding(.horizontal, 10)
                    .padding(.vertical, 6)
                    .background(Theme.amberSoft, in: Capsule())
            }
        }
        .padding(.top, 12)
    }

    private var stepsCard: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text("오늘의 학습 3단계")
                .font(.footnote.weight(.bold))
                .foregroundStyle(Theme.accent)
                .padding(.bottom, 4)

            StepRow(
                number: 1,
                tint: Theme.accent,
                tintSoft: Theme.accentSoft,
                title: dueCount > 0 ? "복습 카드 \(dueCount)장" : "복습 카드",
                detail: dueCount > 0 ? "잊기 직전인 것부터 보여 줄게요." : "지금 복습할 카드는 없어요. 카드를 만들 수 있어요.",
                action: { if dueCount > 0 { isReviewing = true } else { isShowingCards = true } },
                actionLabel: dueCount > 0 ? "시작" : "카드"
            )

            if let book = continueBook {
                StepRow(
                    number: 2,
                    tint: Theme.blue,
                    tintSoft: Theme.blueSoft,
                    title: "이어 읽기: \(book.title)",
                    detail: book.hasBeenOpened ? "\(book.locationLabel) · \(book.percentLabel)" : "처음부터 읽기",
                    action: { router.open(book) },
                    actionLabel: "열기"
                )
            } else {
                StepRow(
                    number: 2,
                    tint: Theme.blue,
                    tintSoft: Theme.blueSoft,
                    title: "읽을 책 가져오기",
                    detail: "EPUB이나 PDF를 서재에 넣어 주세요.",
                    action: { router.selectedTab = .library },
                    actionLabel: "서재로"
                )
            }

            StepRow(
                number: 3,
                tint: Theme.amber,
                tintSoft: Theme.amberSoft,
                title: "방금 읽은 부분 퀴즈",
                detail: "튜터가 생기면 읽은 곳에서 문제를 내요.",
                action: nil,
                actionLabel: "준비 중"
            )

            Button("복습 카드 모두 보기 · \(cards.count)장") { isShowingCards = true }
                .font(.footnote.weight(.bold))
                .foregroundStyle(Theme.accent)
                .frame(minHeight: 44)

            VStack(alignment: .leading, spacing: 6) {
                ProgressTrack(value: minutesToday / Self.dailyGoalMinutes)
                Text("오늘 \(Int(minutesToday.rounded()))분 / 목표 \(Int(Self.dailyGoalMinutes))분")
                    .font(.caption)
                    .foregroundStyle(Theme.secondary)
            }
            .padding(.top, 8)
        }
        .aiebCard(padding: 16)
    }

    private var statsGrid: some View {
        HStack(spacing: 12) {
            Button {
                router.selectedTab = .growth
            } label: {
                StatTile(
                    caption: "1만 시간 중",
                    value: "\(totalHours.formatted(.number.precision(.fractionLength(1))))시간",
                    note: "나무 \(leadSkill?.treeStage ?? 1)단계 · \(GrowthEngine.treeStageName(leadSkill?.treeStage ?? 1))",
                    noteColor: Theme.accent
                )
            }
            .buttonStyle(.plain)
            StatTile(
                caption: "연속 기록",
                value: "\(streak)일",
                note: streak > 0 ? "내일도 이어 가요" : "오늘 읽으면 1일",
                noteColor: Theme.secondary
            )
        }
    }
}

private struct StepRow: View {
    let number: Int
    let tint: Color
    let tintSoft: Color
    let title: String
    let detail: String
    let action: (() -> Void)?
    let actionLabel: String

    var body: some View {
        let row = HStack(spacing: 12) {
            Text("\(number)")
                .font(.headline)
                .foregroundStyle(tint)
                .frame(width: 34, height: 34)
                .background(tintSoft, in: RoundedRectangle(cornerRadius: 10, style: .continuous))
            VStack(alignment: .leading, spacing: 2) {
                Text(title)
                    .font(.callout.weight(.bold))
                    .foregroundStyle(Theme.ink)
                    .lineLimit(1)
                Text(detail)
                    .font(.caption)
                    .foregroundStyle(Theme.secondary)
                    .lineLimit(2)
            }
            Spacer(minLength: 8)
            Text(actionLabel)
                .font(.footnote.weight(action == nil ? .regular : .bold))
                .foregroundStyle(action == nil ? Theme.secondary : Theme.accent)
        }
        .frame(minHeight: 54)
        .contentShape(Rectangle())

        if let action {
            Button(action: action) { row }
                .buttonStyle(.plain)
                .accessibilityLabel("\(number)단계, \(title), \(detail)")
                .accessibilityHint(actionLabel)
        } else {
            row
                .opacity(0.75)
                .accessibilityElement(children: .combine)
        }
    }
}

private struct StatTile: View {
    let caption: String
    let value: String
    let note: String
    let noteColor: Color

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(caption)
                .font(.caption)
                .foregroundStyle(Theme.secondary)
            Text(value)
                .font(.title2.weight(.bold))
                .foregroundStyle(Theme.ink)
            Text(note)
                .font(.caption)
                .foregroundStyle(noteColor)
                .lineLimit(1)
        }
        .aiebCard(padding: 14)
        .accessibilityElement(children: .combine)
    }
}

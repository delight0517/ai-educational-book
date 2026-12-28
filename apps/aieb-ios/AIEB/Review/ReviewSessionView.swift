import SwiftData
import SwiftUI

/// Goes through the cards that are due, one at a time.
struct ReviewSessionView: View {
    @Environment(\.modelContext) private var context
    @Environment(\.dismiss) private var dismiss

    @State private var queue: [ReviewCard] = []
    @State private var index = 0
    @State private var isAnswerShown = false
    @State private var isLoaded = false

    private static let ratings: [(confidence: Int, label: String)] = [
        (1, "다시"), (2, "어려움"), (3, "맞음"), (4, "쉬움"),
    ]

    var body: some View {
        NavigationStack {
            Group {
                if index < queue.count {
                    cardScreen(queue[index])
                } else if isLoaded {
                    doneScreen
                }
            }
            .padding(20)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(Theme.ground)
            .navigationTitle(index < queue.count ? "복습 \(index + 1) / \(queue.count)" : "복습")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("닫기") { dismiss() }
                }
            }
        }
        .task {
            guard !isLoaded else { return }
            let now = Date.now
            let all = (try? context.fetch(FetchDescriptor<ReviewCard>(sortBy: [SortDescriptor(\.dueAt)]))) ?? []
            queue = all.filter { $0.dueAt <= now }
            isLoaded = true
        }
    }

    private func cardScreen(_ card: ReviewCard) -> some View {
        VStack(spacing: 16) {
            VStack(alignment: .leading, spacing: 14) {
                if !card.bookTitle.isEmpty {
                    Text(card.bookTitle)
                        .font(.caption)
                        .foregroundStyle(Theme.secondary)
                }
                Text(card.cloze?.question ?? card.front)
                    .font(.system(.title3, design: .serif).weight(.semibold))
                    .foregroundStyle(Theme.ink)
                if isAnswerShown {
                    Divider()
                    if let cloze = card.cloze {
                        Text(cloze.answer)
                            .font(.title3.weight(.bold))
                            .foregroundStyle(Theme.accent)
                    }
                    if !card.back.isEmpty {
                        Text(card.back)
                            .font(.body)
                            .foregroundStyle(Theme.ink)
                    }
                }
            }
            .aiebCard(padding: 20)

            Spacer()

            if isAnswerShown {
                HStack(spacing: 8) {
                    ForEach(Self.ratings, id: \.confidence) { rating in
                        Button {
                            ReviewStore.answer(card, confidence: rating.confidence, in: context)
                            isAnswerShown = false
                            index += 1
                        } label: {
                            VStack(spacing: 2) {
                                Text(rating.label).font(.subheadline.weight(.bold))
                                Text("\(nextInterval(card, rating.confidence))일 뒤").font(.caption2)
                            }
                            .frame(maxWidth: .infinity, minHeight: 44)
                        }
                        .buttonStyle(.bordered)
                    }
                }
            } else {
                Button {
                    isAnswerShown = true
                } label: {
                    Text("답 보기")
                        .font(.headline)
                        .frame(maxWidth: .infinity, minHeight: 44)
                }
                .buttonStyle(.borderedProminent)
            }
        }
        .tint(Theme.accent)
    }

    private var doneScreen: some View {
        VStack(spacing: 12) {
            Image(systemName: "checkmark.circle.fill")
                .font(.system(size: 44))
                .foregroundStyle(Theme.accent)
                .accessibilityHidden(true)
            Text(queue.isEmpty ? "지금 복습할 카드가 없어요" : "\(queue.count)장 복습했어요")
                .font(.title3.weight(.bold))
                .foregroundStyle(Theme.ink)
            Button("닫기") { dismiss() }
                .buttonStyle(.borderedProminent)
                .tint(Theme.accent)
        }
    }

    private func nextInterval(_ card: ReviewCard, _ confidence: Int) -> Int {
        ReviewEngine.schedule(
            ease: card.ease,
            intervalDays: card.intervalDays,
            streak: card.streak,
            confidence: confidence
        ).intervalDays
    }
}

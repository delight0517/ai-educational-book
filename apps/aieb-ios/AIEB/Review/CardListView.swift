import SwiftData
import SwiftUI

/// All cards, with adding, deleting and the daily reminder.
struct CardListView: View {
    @Environment(\.modelContext) private var context
    @Environment(\.dismiss) private var dismiss
    @Query(sort: \ReviewCard.dueAt) private var cards: [ReviewCard]

    @AppStorage("reviewReminderOn") private var isReminderOn = false
    @AppStorage("reviewReminderHour") private var reminderHour = 20
    @State private var isAdding = false
    @State private var isPermissionMissing = false

    var body: some View {
        NavigationStack {
            List {
                Section("알림") {
                    Toggle("매일 복습 알림", isOn: reminderBinding)
                    if isReminderOn {
                        Picker("시각", selection: hourBinding) {
                            ForEach(6..<24, id: \.self) { Text("\($0)시").tag($0) }
                        }
                    }
                }
                Section("카드 \(cards.count)장") {
                    if cards.isEmpty {
                        Text("아직 카드가 없어요. 오른쪽 위 + 로 만들어 보세요.")
                            .foregroundStyle(Theme.secondary)
                    }
                    ForEach(cards) { card in
                        VStack(alignment: .leading, spacing: 4) {
                            Text(card.cloze?.question ?? card.front)
                                .foregroundStyle(Theme.ink)
                                .lineLimit(2)
                            Text(card.dueAt <= .now ? "지금 복습" : "다음 복습 \(card.dueAt.formatted(.dateTime.month().day().locale(Locale(identifier: "ko_KR"))))")
                                .font(.caption)
                                .foregroundStyle(card.dueAt <= .now ? Theme.accent : Theme.secondary)
                        }
                    }
                    .onDelete { offsets in
                        for offset in offsets { context.delete(cards[offset]) }
                        try? context.save()
                    }
                }
            }
            .navigationTitle("복습 카드")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("닫기") { dismiss() }
                }
                ToolbarItem(placement: .primaryAction) {
                    Button {
                        isAdding = true
                    } label: {
                        Label("카드 만들기", systemImage: "plus")
                    }
                }
            }
            .sheet(isPresented: $isAdding) { AddCardView() }
            .alert("알림 권한이 꺼져 있어요", isPresented: $isPermissionMissing) {
                Button("확인", role: .cancel) {}
            } message: {
                Text("설정 앱에서 AIEB 알림을 켜 주세요.")
            }
        }
    }

    private var reminderBinding: Binding<Bool> {
        Binding(
            get: { isReminderOn },
            set: { on in
                isReminderOn = on
                guard on else { return ReviewReminder.disable() }
                schedule(hour: reminderHour)
            }
        )
    }

    private var hourBinding: Binding<Int> {
        Binding(
            get: { reminderHour },
            set: { hour in
                reminderHour = hour
                schedule(hour: hour)
            }
        )
    }

    private func schedule(hour: Int) {
        Task { @MainActor in
            if await ReviewReminder.enable(hour: hour) == false {
                isReminderOn = false
                isPermissionMissing = true
            }
        }
    }
}

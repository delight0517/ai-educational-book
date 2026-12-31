import SwiftData
import SwiftUI

/// Stage 1 version of 성장: the 1만 시간 total, tree stage, this week's reading days and skills.
/// The skill tree editor, quests and the 숲 마을 come in stage 5.
struct GrowthView: View {
    @Query(sort: \GrowthSkill.loggedHours, order: .reverse) private var skills: [GrowthSkill]
    @Query(sort: \ReadingSession.startedAt, order: .reverse) private var sessions: [ReadingSession]

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    treeCard
                    weekCard
                    skillsCard
                    Text("스킬 트리 편집, 퀘스트와 숲 마을은 5단계에서 열려요.")
                        .font(.footnote)
                        .foregroundStyle(Theme.secondary)
                }
                .padding(16)
            }
            .background(Theme.ground)
            .navigationTitle("성장")
        }
    }

    private var totalHours: Double { skills.reduce(0) { $0 + $1.loggedHours } }

    private var treeCard: some View {
        let stage = GrowthEngine.treeStage(loggedHours: skills.first?.loggedHours ?? 0)
        let toNext = GrowthEngine.hoursToNextStage(loggedHours: skills.first?.loggedHours ?? 0)
        return HStack(spacing: 14) {
            Image(systemName: stage >= 4 ? "tree.fill" : "leaf.fill")
                .font(.system(size: 30))
                .foregroundStyle(Theme.accent)
                .frame(width: 72, height: 72)
                .background(Theme.accentSoft, in: Circle())
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 2) {
                Text("1만 시간 중")
                    .font(.caption)
                    .foregroundStyle(Theme.secondary)
                Text("\(totalHours.formatted(.number.precision(.fractionLength(1))))시간")
                    .font(.title.weight(.bold))
                    .foregroundStyle(Theme.ink)
                Text(stageLine(stage: stage, toNext: toNext))
                    .font(.caption)
                    .foregroundStyle(Theme.accent)
            }
        }
        .aiebCard()
        .accessibilityElement(children: .combine)
    }

    private func stageLine(stage: Int, toNext: Double?) -> String {
        let base = "나무 \(stage)단계 · \(GrowthEngine.treeStageName(stage))"
        guard let toNext else { return base }
        return base + " · 다음 단계까지 \(toNext.formatted(.number.precision(.fractionLength(1))))시간"
    }

    private var weekCard: some View {
        let calendar = Calendar.current
        let today = calendar.startOfDay(for: .now)
        let readDays = Set(sessions.map { calendar.startOfDay(for: $0.startedAt) })
        let days: [Date] = (0 ..< 7).reversed().compactMap { calendar.date(byAdding: .day, value: -$0, to: today) }
        let streak = GrowthEngine.streakDays(sessionDates: sessions.map(\.startedAt))
        return VStack(alignment: .leading, spacing: 10) {
            Text("이번 주 · 연속 \(streak)일")
                .font(.footnote.weight(.bold))
                .foregroundStyle(Theme.ink)
            HStack {
                ForEach(days, id: \.self) { day in
                    let done = readDays.contains(day)
                    VStack(spacing: 4) {
                        ZStack {
                            Circle().fill(done ? Theme.accent : Theme.track)
                            if done {
                                Image(systemName: "checkmark")
                                    .font(.caption.weight(.bold))
                                    .foregroundStyle(.white)
                            }
                        }
                        .frame(width: 30, height: 30)
                        Text(day.formatted(.dateTime.weekday(.narrow).locale(Locale(identifier: "ko_KR"))))
                            .font(.caption2)
                            .foregroundStyle(Theme.secondary)
                    }
                    .frame(maxWidth: .infinity)
                    .accessibilityElement(children: .ignore)
                    .accessibilityLabel(
                        "\(day.formatted(.dateTime.weekday(.wide).locale(Locale(identifier: "ko_KR")))), \(done ? "읽음" : "안 읽음")"
                    )
                }
            }
        }
        .aiebCard()
    }

    private var skillsCard: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("스킬")
                .font(.footnote.weight(.bold))
                .foregroundStyle(Theme.ink)
            ForEach(skills) { skill in
                VStack(alignment: .leading, spacing: 5) {
                    HStack {
                        Text(skill.name)
                            .font(.subheadline.weight(.medium))
                            .foregroundStyle(Theme.ink)
                        Spacer()
                        Text("\(skill.loggedHours.formatted(.number.precision(.fractionLength(1))))시간")
                            .font(.subheadline)
                            .foregroundStyle(Theme.secondary)
                    }
                    ProgressTrack(value: skill.loggedHours / max(skill.targetHours, 1))
                }
            }
        }
        .aiebCard()
    }
}

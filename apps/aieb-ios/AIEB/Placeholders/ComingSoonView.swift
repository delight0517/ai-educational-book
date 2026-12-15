import SwiftUI

/// Tabs that later stages fill in. Says plainly what is coming and in which stage.
struct ComingSoonView: View {
    let title: String
    let symbol: String
    let stage: Int
    let lines: [String]

    var body: some View {
        NavigationStack {
            VStack(alignment: .leading, spacing: 16) {
                Image(systemName: symbol)
                    .font(.system(size: 40))
                    .foregroundStyle(Theme.accent)
                    .accessibilityHidden(true)
                Text("\(stage)단계에서 열려요")
                    .font(.title3.weight(.semibold))
                    .foregroundStyle(Theme.ink)
                VStack(alignment: .leading, spacing: 10) {
                    ForEach(lines, id: \.self) { line in
                        Label(line, systemImage: "checkmark.circle")
                            .font(.subheadline)
                            .foregroundStyle(Theme.secondary)
                    }
                }
                Spacer()
            }
            .padding(24)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Theme.ground)
            .navigationTitle(title)
        }
    }
}

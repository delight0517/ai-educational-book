import SwiftData
import SwiftUI

/// Full-screen reader. Counts reading time while it is open and in the foreground.
struct ReaderContainerView: View {
    @Bindable var book: Book
    @Environment(\.dismiss) private var dismiss
    @Environment(\.modelContext) private var context
    @Environment(\.scenePhase) private var scenePhase

    @State private var sessionStart: Date?
    @State private var isAddingCard = false

    var body: some View {
        NavigationStack {
            Group {
                switch book.kind {
                case .epub:
                    EPUBReaderView(book: book)
                case .pdf:
                    PDFReaderView(book: book)
                }
            }
            .background(Theme.ground)
            .navigationTitle(book.title)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("닫기") {
                        finishSession()
                        dismiss()
                    }
                }
                ToolbarItem(placement: .primaryAction) {
                    Button {
                        isAddingCard = true
                    } label: {
                        Label("카드 만들기", systemImage: "rectangle.stack.badge.plus")
                    }
                }
            }
            .sheet(isPresented: $isAddingCard) { AddCardView(book: book) }
        }
        .onAppear {
            book.lastOpenedAt = .now
            try? context.save()
            sessionStart = .now
        }
        .onDisappear {
            finishSession()
        }
        .onChange(of: scenePhase) { _, phase in
            switch phase {
            case .active:
                if sessionStart == nil { sessionStart = .now }
            default:
                finishSession()
            }
        }
    }

    private func finishSession() {
        guard let start = sessionStart else { return }
        sessionStart = nil
        GrowthStore.recordReading(
            book: book,
            startedAt: start,
            seconds: Date.now.timeIntervalSince(start),
            in: context
        )
    }
}

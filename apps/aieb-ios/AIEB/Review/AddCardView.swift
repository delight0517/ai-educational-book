import SwiftData
import SwiftUI

/// Makes one card, from the card list or while reading.
struct AddCardView: View {
    var book: Book?

    @Environment(\.modelContext) private var context
    @Environment(\.dismiss) private var dismiss
    @State private var front = ""
    @State private var back = ""

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    TextField("질문이나 문장", text: $front, axis: .vertical)
                        .lineLimit(2...6)
                } header: {
                    Text("앞면")
                } footer: {
                    Text("빈칸 문제를 만들려면 가릴 단어를 **이렇게** 감싸 주세요.")
                }
                Section("뒷면 (빈칸 문제면 비워도 돼요)") {
                    TextField("답이나 설명", text: $back, axis: .vertical)
                        .lineLimit(2...6)
                }
                if let book {
                    Section("책") { Text(book.title) }
                }
            }
            .navigationTitle("카드 만들기")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("취소") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("저장") { save() }
                        .disabled(!canSave)
                }
            }
        }
    }

    private var canSave: Bool {
        let question = front.trimmingCharacters(in: .whitespacesAndNewlines)
        let answer = back.trimmingCharacters(in: .whitespacesAndNewlines)
        return !question.isEmpty && (!answer.isEmpty || ReviewEngine.cloze(from: question) != nil)
    }

    private func save() {
        context.insert(
            ReviewCard(
                front: front.trimmingCharacters(in: .whitespacesAndNewlines),
                back: back.trimmingCharacters(in: .whitespacesAndNewlines),
                bookID: book?.id,
                bookTitle: book?.title ?? ""
            )
        )
        try? context.save()
        dismiss()
    }
}

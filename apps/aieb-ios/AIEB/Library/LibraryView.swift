import SwiftData
import SwiftUI
import UniformTypeIdentifiers

enum LibraryFilter: String, CaseIterable, Identifiable {
    case all = "전체"
    case epub = "EPUB"
    case pdf = "PDF"

    var id: String { rawValue }

    func includes(_ book: Book) -> Bool {
        switch self {
        case .all: return true
        case .epub: return book.kind == .epub
        case .pdf: return book.kind == .pdf
        }
    }
}

struct LibraryView: View {
    @Environment(\.modelContext) private var context
    @Environment(AppRouter.self) private var router
    @Query(sort: \Book.addedAt, order: .reverse) private var books: [Book]

    @State private var selectedFilter: LibraryFilter = .all
    @State private var isImporting = false
    @State private var importErrors: [String] = []
    @State private var bookToDelete: Book?

    private let columns = Array(repeating: GridItem(.flexible(), spacing: 14, alignment: .top), count: 3)

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    if books.isEmpty {
                        emptyState
                    } else {
                        filterChips
                        if let current = continueBook {
                            continueCard(current)
                        }
                        bookGrid
                        Text("책을 길게 누르면 서재에서 지울 수 있어요.")
                            .font(.footnote)
                            .foregroundStyle(Theme.secondary)
                    }
                }
                .padding(16)
            }
            .background(Theme.ground)
            .navigationTitle("서재")
            .toolbar {
                ToolbarItem(placement: .primaryAction) {
                    Button {
                        isImporting = true
                    } label: {
                        Label("책 가져오기", systemImage: "plus")
                    }
                }
            }
            .fileImporter(
                isPresented: $isImporting,
                allowedContentTypes: [.epub, .pdf],
                allowsMultipleSelection: true
            ) { result in
                handleImport(result)
            }
            .alert(
                "가져오지 못한 파일이 있어요",
                isPresented: Binding(
                    get: { !importErrors.isEmpty },
                    set: { if !$0 { importErrors = [] } }
                )
            ) {
                Button("확인", role: .cancel) {}
            } message: {
                Text(importErrors.joined(separator: "\n"))
            }
            .confirmationDialog(
                "이 책을 서재에서 지울까요?",
                isPresented: Binding(
                    get: { bookToDelete != nil },
                    set: { if !$0 { bookToDelete = nil } }
                ),
                titleVisibility: .visible,
                presenting: bookToDelete
            ) { book in
                Button("지우기", role: .destructive) { delete(book) }
                Button("취소", role: .cancel) {}
            } message: { book in
                Text("\(book.title) 파일과 읽던 위치가 폰에서 지워져요. 읽은 시간 기록은 남아요.")
            }
        }
    }

    private var filteredBooks: [Book] { books.filter(selectedFilter.includes) }

    private var continueBook: Book? {
        books.filter(\.hasBeenOpened).max(by: { $0.lastOpenedAt < $1.lastOpenedAt })
    }

    private var filterChips: some View {
        HStack(spacing: 8) {
            ForEach(LibraryFilter.allCases) { option in
                let selected = option == selectedFilter
                Button {
                    selectedFilter = option
                } label: {
                    Text(option.rawValue)
                        .font(.subheadline.weight(selected ? .semibold : .regular))
                        .padding(.horizontal, 14)
                        .frame(minHeight: 36)
                        .foregroundStyle(selected ? Theme.card : Theme.ink)
                        .background(selected ? Theme.ink : Theme.track, in: Capsule())
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(selected ? .isSelected : [])
            }
        }
    }

    private func continueCard(_ book: Book) -> some View {
        Button {
            router.open(book)
        } label: {
            HStack(spacing: 14) {
                BookCoverView(book: book)
                    .frame(width: 52)
                VStack(alignment: .leading, spacing: 4) {
                    Text("이어 읽기")
                        .font(.caption)
                        .foregroundStyle(Theme.secondary)
                    Text(book.title)
                        .font(.headline)
                        .foregroundStyle(Theme.ink)
                        .lineLimit(1)
                    Text("\(book.locationLabel) · \(book.percentLabel)")
                        .font(.caption)
                        .foregroundStyle(Theme.secondary)
                    ProgressTrack(value: book.progress, tint: Theme.blue, height: 5)
                        .padding(.top, 4)
                }
            }
            .aiebCard(padding: 12)
        }
        .buttonStyle(.plain)
    }

    private var bookGrid: some View {
        LazyVGrid(columns: columns, spacing: 18) {
            ForEach(filteredBooks) { book in
                Button {
                    router.open(book)
                } label: {
                    VStack(alignment: .leading, spacing: 6) {
                        BookCoverView(book: book)
                        Text(book.title)
                            .font(.caption.weight(.medium))
                            .foregroundStyle(Theme.ink)
                            .lineLimit(2)
                            .multilineTextAlignment(.leading)
                        Text(book.hasBeenOpened ? "\(book.percentLabel) 읽음" : book.kind.label)
                            .font(.caption2)
                            .foregroundStyle(Theme.secondary)
                    }
                }
                .buttonStyle(.plain)
                .accessibilityLabel("\(book.title), \(book.kind.label), \(book.percentLabel) 읽음")
                .contextMenu {
                    Button(role: .destructive) {
                        bookToDelete = book
                    } label: {
                        Label("서재에서 지우기", systemImage: "trash")
                    }
                }
            }
        }
    }

    private var emptyState: some View {
        VStack(spacing: 14) {
            Image(systemName: "books.vertical")
                .font(.system(size: 44))
                .foregroundStyle(Theme.accent)
            Text("아직 서재가 비어 있어요")
                .font(.title3.weight(.semibold))
                .foregroundStyle(Theme.ink)
            Text("파일 앱이나 iCloud Drive에 있는 EPUB과 PDF를 가져와서 읽을 수 있어요.")
                .font(.subheadline)
                .foregroundStyle(Theme.secondary)
                .multilineTextAlignment(.center)
            Button {
                isImporting = true
            } label: {
                Text("책 가져오기")
                    .font(.headline)
                    .padding(.horizontal, 24)
                    .frame(minHeight: 48)
            }
            .buttonStyle(.borderedProminent)
            .tint(Theme.accent)
        }
        .frame(maxWidth: .infinity)
        .padding(.top, 80)
    }

    private func handleImport(_ result: Result<[URL], Error>) {
        switch result {
        case let .success(urls):
            var errors: [String] = []
            for url in urls {
                do {
                    try BookImporter.importFile(at: url, into: context)
                } catch {
                    errors.append("\(url.lastPathComponent): \(error.localizedDescription)")
                }
            }
            importErrors = errors
        case let .failure(error):
            importErrors = [error.localizedDescription]
        }
    }

    private func delete(_ book: Book) {
        BookStorage.deleteFiles(for: book)
        context.delete(book)
        try? context.save()
    }
}

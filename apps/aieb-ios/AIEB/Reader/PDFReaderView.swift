import PDFKit
import SwiftData
import SwiftUI
import UIKit

struct PDFReaderView: View {
    @Bindable var book: Book
    @Environment(\.modelContext) private var context

    var body: some View {
        let url = BookStorage.pdfURL(for: book)
        if FileManager.default.fileExists(atPath: url.path) {
            PDFKitView(url: url, startPage: book.position) { page, count in
                book.position = page
                book.positionCount = count
                book.progress = count > 1 ? Double(page) / Double(count - 1) : 1
                try? context.save()
            }
            .ignoresSafeArea(edges: .bottom)
            .overlay(alignment: .bottom) {
                Text("\(book.locationLabel) · \(book.percentLabel)")
                    .font(.caption.monospacedDigit())
                    .foregroundStyle(Theme.ink)
                    .padding(.horizontal, 12)
                    .padding(.vertical, 6)
                    .background(.regularMaterial, in: Capsule())
                    .padding(.bottom, 12)
                    .accessibilityLabel("\(book.locationLabel), \(book.percentLabel) 읽음")
            }
        } else {
            ContentUnavailableView(
                "책 파일을 찾지 못했어요",
                systemImage: "exclamationmark.triangle",
                description: Text("서재에서 지우고 다시 가져와 주세요.")
            )
        }
    }
}

struct PDFKitView: UIViewRepresentable {
    let url: URL
    let startPage: Int
    let onPageChange: (Int, Int) -> Void

    func makeCoordinator() -> Coordinator {
        Coordinator(onPageChange: onPageChange)
    }

    func makeUIView(context: Context) -> PDFView {
        let view = PDFView()
        view.autoScales = true
        view.displayMode = .singlePageContinuous
        view.displayDirection = .vertical
        view.backgroundColor = .secondarySystemBackground
        if let document = PDFDocument(url: url), document.pageCount > 0 {
            view.document = document
            let target = min(max(startPage, 0), document.pageCount - 1)
            DispatchQueue.main.async {
                if let page = document.page(at: target) {
                    view.go(to: page)
                }
            }
        }
        NotificationCenter.default.addObserver(
            context.coordinator,
            selector: #selector(Coordinator.pageChanged(_:)),
            name: .PDFViewPageChanged,
            object: view
        )
        return view
    }

    func updateUIView(_ view: PDFView, context: Context) {
        context.coordinator.onPageChange = onPageChange
    }

    static func dismantleUIView(_ view: PDFView, coordinator: Coordinator) {
        NotificationCenter.default.removeObserver(coordinator)
    }

    final class Coordinator: NSObject {
        var onPageChange: (Int, Int) -> Void

        init(onPageChange: @escaping (Int, Int) -> Void) {
            self.onPageChange = onPageChange
        }

        @objc func pageChanged(_ notification: Notification) {
            guard let view = notification.object as? PDFView,
                  let document = view.document,
                  let page = view.currentPage
            else { return }
            onPageChange(document.index(for: page), document.pageCount)
        }
    }
}

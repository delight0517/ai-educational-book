import SwiftData
import SwiftUI
import UIKit
import WebKit

struct EPUBReaderView: View {
    @Bindable var book: Book
    @Environment(\.modelContext) private var context

    @State private var package: EPUBPackage?
    @State private var loadError: String?
    @State private var chapter = 0
    @State private var restoreRatio = 0.0

    var body: some View {
        Group {
            if let package {
                VStack(spacing: 0) {
                    EPUBWebView(
                        chapterURL: package.spine[chapter],
                        readAccessURL: BookStorage.epubRoot(for: book),
                        restoreRatio: restoreRatio
                    ) { ratio in
                        save(chapter: chapter, ratio: ratio, count: package.spine.count)
                    }
                    chapterBar(count: package.spine.count)
                }
            } else if let loadError {
                ContentUnavailableView(
                    "책을 열 수 없어요",
                    systemImage: "exclamationmark.triangle",
                    description: Text(loadError)
                )
            } else {
                ProgressView()
            }
        }
        .task { load() }
    }

    private func chapterBar(count: Int) -> some View {
        HStack {
            Button {
                go(to: chapter - 1, count: count)
            } label: {
                Label("이전 장", systemImage: "chevron.left")
                    .frame(minWidth: 44, minHeight: 44)
            }
            .disabled(chapter == 0)
            Spacer()
            Text("\(chapter + 1) / \(count)")
                .font(.footnote.monospacedDigit())
                .foregroundStyle(Theme.secondary)
            Spacer()
            Button {
                go(to: chapter + 1, count: count)
            } label: {
                Label("다음 장", systemImage: "chevron.right")
                    .labelStyle(TrailingIconLabelStyle())
                    .frame(minWidth: 44, minHeight: 44)
            }
            .disabled(chapter >= count - 1)
        }
        .font(.subheadline.weight(.medium))
        .tint(Theme.accent)
        .padding(.horizontal, 16)
        .padding(.vertical, 4)
        .background(Theme.card)
        .overlay(alignment: .top) { Divider() }
    }

    private func load() {
        guard package == nil, loadError == nil else { return }
        do {
            let loaded = try EPUBPackage.load(root: BookStorage.epubRoot(for: book), packagePath: book.mainPath)
            chapter = min(max(book.position, 0), loaded.spine.count - 1)
            restoreRatio = book.scrollRatio
            package = loaded
        } catch {
            loadError = (error as? LocalizedError)?.errorDescription ?? error.localizedDescription
        }
    }

    private func go(to index: Int, count: Int) {
        guard index >= 0, index < count else { return }
        restoreRatio = 0
        chapter = index
        save(chapter: index, ratio: 0, count: count)
    }

    private func save(chapter: Int, ratio: Double, count: Int) {
        book.position = chapter
        book.positionCount = count
        book.scrollRatio = ratio
        book.progress = min(1, (Double(chapter) + ratio) / Double(max(count, 1)))
        try? context.save()
    }
}

private struct TrailingIconLabelStyle: LabelStyle {
    func makeBody(configuration: Configuration) -> some View {
        HStack(spacing: 4) {
            configuration.title
            configuration.icon
        }
    }
}

/// Shows one EPUB spine item. Reports the scroll position (0...1) as the reader scrolls.
struct EPUBWebView: UIViewRepresentable {
    let chapterURL: URL
    let readAccessURL: URL
    let restoreRatio: Double
    let onScroll: (Double) -> Void

    static let messageName = "aiebScroll"

    func makeCoordinator() -> Coordinator {
        Coordinator(onScroll: onScroll)
    }

    func makeUIView(context: Context) -> WKWebView {
        let controller = WKUserContentController()
        controller.add(WeakScriptHandler(context.coordinator), name: Self.messageName)
        controller.addUserScript(
            WKUserScript(source: Self.readerScript, injectionTime: .atDocumentEnd, forMainFrameOnly: true)
        )
        let configuration = WKWebViewConfiguration()
        configuration.userContentController = controller
        configuration.defaultWebpagePreferences.allowsContentJavaScript = true

        let webView = WKWebView(frame: .zero, configuration: configuration)
        webView.navigationDelegate = context.coordinator
        webView.isOpaque = false
        webView.backgroundColor = .clear
        webView.scrollView.backgroundColor = .clear
        context.coordinator.load(chapterURL, readAccess: readAccessURL, ratio: restoreRatio, in: webView)
        return webView
    }

    func updateUIView(_ webView: WKWebView, context: Context) {
        context.coordinator.onScroll = onScroll
        if context.coordinator.loadedURL != chapterURL {
            context.coordinator.load(chapterURL, readAccess: readAccessURL, ratio: restoreRatio, in: webView)
        }
    }

    static func dismantleUIView(_ webView: WKWebView, coordinator: Coordinator) {
        webView.configuration.userContentController.removeScriptMessageHandler(forName: messageName)
    }

    final class Coordinator: NSObject, WKNavigationDelegate, WKScriptMessageHandler {
        var onScroll: (Double) -> Void
        private(set) var loadedURL: URL?
        private var readAccessURL: URL?
        private var pendingRatio = 0.0

        init(onScroll: @escaping (Double) -> Void) {
            self.onScroll = onScroll
        }

        func load(_ url: URL, readAccess: URL, ratio: Double, in webView: WKWebView) {
            loadedURL = url
            readAccessURL = readAccess
            pendingRatio = ratio
            webView.loadFileURL(url, allowingReadAccessTo: readAccess)
        }

        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
            let ratio = pendingRatio
            pendingRatio = 0
            guard ratio > 0 else { return }
            webView.evaluateJavaScript("window.aiebRestore && window.aiebRestore(\(ratio));")
        }

        func webView(
            _ webView: WKWebView,
            decidePolicyFor navigationAction: WKNavigationAction,
            decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
        ) {
            guard let url = navigationAction.request.url else {
                decisionHandler(.cancel)
                return
            }
            if url.isFileURL, let root = readAccessURL?.standardizedFileURL.path,
               url.standardizedFileURL.path.hasPrefix(root) {
                decisionHandler(.allow)
                return
            }
            // Links that leave the book open in Safari only when the reader taps them.
            if navigationAction.navigationType == .linkActivated,
               let scheme = url.scheme?.lowercased(), scheme == "https" || scheme == "http" {
                UIApplication.shared.open(url)
            }
            decisionHandler(.cancel)
        }

        func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
            guard message.name == EPUBWebView.messageName else { return }
            if let value = message.body as? Double {
                onScroll(min(max(value, 0), 1))
            } else if let number = message.body as? NSNumber {
                onScroll(min(max(number.doubleValue, 0), 1))
            }
        }
    }

    /// Keeps WKUserContentController from holding the coordinator strongly.
    private final class WeakScriptHandler: NSObject, WKScriptMessageHandler {
        weak var target: WKScriptMessageHandler?

        init(_ target: WKScriptMessageHandler) {
            self.target = target
        }

        func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
            target?.userContentController(userContentController, didReceive: message)
        }
    }

    /// Readable defaults for phones, plus scroll reporting and restore.
    static let readerScript = """
    (function () {
      var head = document.head || document.documentElement;
      var meta = document.querySelector('meta[name="viewport"]');
      if (!meta) { meta = document.createElement('meta'); meta.name = 'viewport'; head.appendChild(meta); }
      meta.content = 'width=device-width, initial-scale=1';
      var style = document.createElement('style');
      style.textContent = [
        'html { -webkit-text-size-adjust: 100%; }',
        'body { margin: 0 !important; padding: 24px 22px 80px !important; line-height: 1.75; font-size: 18px;',
        '  font-family: -apple-system, "Apple SD Gothic Neo", sans-serif; color: #1F2430; background: transparent;',
        '  word-break: keep-all; overflow-wrap: break-word; }',
        'img, svg, video { max-width: 100%; height: auto; }',
        'a { color: #2F6B4F; }',
        '@media (prefers-color-scheme: dark) { body { color: #ECEAE4; } a { color: #6FBF94; } }'
      ].join('\\n');
      head.appendChild(style);
      function ratio() {
        var range = document.documentElement.scrollHeight - window.innerHeight;
        return range > 0 ? Math.min(1, Math.max(0, window.scrollY / range)) : 1;
      }
      var timer = null;
      window.addEventListener('scroll', function () {
        if (timer) { clearTimeout(timer); }
        timer = setTimeout(function () {
          window.webkit.messageHandlers.\(EPUBWebView.messageName).postMessage(ratio());
        }, 300);
      }, { passive: true });
      window.aiebRestore = function (r) {
        var range = document.documentElement.scrollHeight - window.innerHeight;
        window.scrollTo(0, Math.max(0, range * r));
      };
    })();
    """
}

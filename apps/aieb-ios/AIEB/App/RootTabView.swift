import SwiftData
import SwiftUI

struct RootTabView: View {
    @Environment(AppRouter.self) private var router
    @Environment(\.modelContext) private var context

    var body: some View {
        @Bindable var router = router
        TabView(selection: $router.selectedTab) {
            TodayView()
                .tabItem { Label("오늘", systemImage: "house") }
                .tag(AppTab.today)
            LibraryView()
                .tabItem { Label("서재", systemImage: "books.vertical") }
                .tag(AppTab.library)
            ComingSoonView(
                title: "글쓰기",
                symbol: "square.and.pencil",
                stage: 3,
                lines: [
                    "나의 글 목록: 검색, 초안과 완성 나눠 보기",
                    "글자 수와 [[링크]]로 글끼리 잇기",
                    "쓴 글로 퀴즈와 복습 카드 만들기",
                ]
            )
            .tabItem { Label("글쓰기", systemImage: "square.and.pencil") }
            .tag(AppTab.writing)
            ComingSoonView(
                title: "튜터",
                symbol: "bubble.left.and.text.bubble.right",
                stage: 4,
                lines: [
                    "읽은 책을 근거로 답하는 AI 튜터",
                    "대화 중 확인 퀴즈",
                    "대화를 복습 카드와 내 글로 저장",
                ]
            )
            .tabItem { Label("튜터", systemImage: "bubble.left.and.text.bubble.right") }
            .tag(AppTab.tutor)
            GrowthView()
                .tabItem { Label("성장", systemImage: "leaf") }
                .tag(AppTab.growth)
        }
        .tint(Theme.accent)
        .fullScreenCover(item: $router.openBook) { book in
            ReaderContainerView(book: book)
        }
        .task {
            GrowthStore.seedIfNeeded(in: context)
            #if DEBUG
            DemoData.seedIfRequested(in: context)
            if let tab = DemoData.startTab { router.selectedTab = tab }
            #endif
        }
    }
}

import SwiftData
import SwiftUI

@main
struct AIEBApp: App {
    @State private var router = AppRouter()

    var body: some Scene {
        WindowGroup {
            RootTabView()
                .environment(router)
        }
        .modelContainer(for: [Book.self, ReadingSession.self, GrowthSkill.self, ReviewCard.self, ReviewLog.self])
    }
}

import Observation
import SwiftUI

enum AppTab: Hashable {
    case today
    case library
    case writing
    case tutor
    case growth
}

/// Shared navigation state: which tab is showing and which book is open in the reader.
@Observable
final class AppRouter {
    var selectedTab: AppTab = .today
    var openBook: Book?

    func open(_ book: Book) {
        openBook = book
    }
}

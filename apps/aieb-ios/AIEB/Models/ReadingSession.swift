import Foundation
import SwiftData

/// One stretch of reading. Feeds the daily goal, the streak and the 1만 시간 total.
@Model
final class ReadingSession {
    @Attribute(.unique) var id: UUID
    var bookID: UUID
    var skillID: String
    var startedAt: Date
    var seconds: Double

    init(bookID: UUID, skillID: String, startedAt: Date, seconds: Double) {
        self.id = UUID()
        self.bookID = bookID
        self.skillID = skillID
        self.startedAt = startedAt
        self.seconds = seconds
    }
}

import SwiftUI
import UIKit

/// Colors from the merged AIEB mockup, with dark-mode pairs.
enum Theme {
    static let ground = Color(light: 0xF7F5F0, dark: 0x15171C)
    static let card = Color(light: 0xFFFFFF, dark: 0x1F2229)
    static let border = Color(light: 0xE4E0D6, dark: 0x30343D)
    static let ink = Color(light: 0x1F2430, dark: 0xECEAE4)
    static let secondary = Color(light: 0x5B6170, dark: 0xA3A8B3)
    static let track = Color(light: 0xEDEAE2, dark: 0x2B2F37)
    static let accent = Color(light: 0x2F6B4F, dark: 0x6FBF94)
    static let accentSoft = Color(light: 0xE6F0EA, dark: 0x1E3A2C)
    static let amber = Color(light: 0x92400E, dark: 0xF0B37A)
    static let amberSoft = Color(light: 0xFDF1E3, dark: 0x3A2A18)
    static let blue = Color(light: 0x2B4C8C, dark: 0x8FB0EA)
    static let blueSoft = Color(light: 0xE9EEF7, dark: 0x1D2840)

    /// Placeholder cover colors, picked by a stable hash of the book id.
    static let coverPalette: [Color] = [
        Color(light: 0x2B4C8C, dark: 0x3A5FA6),
        Color(light: 0x2F6B4F, dark: 0x3C8462),
        Color(light: 0x92400E, dark: 0xA9521C),
        Color(light: 0x5B6170, dark: 0x6C7283),
        Color(light: 0x7A5C99, dark: 0x8C6DAD),
    ]
}

extension Color {
    init(light: UInt32, dark: UInt32) {
        self.init(uiColor: UIColor { traits in
            traits.userInterfaceStyle == .dark ? UIColor(hex: dark) : UIColor(hex: light)
        })
    }
}

extension UIColor {
    convenience init(hex: UInt32) {
        self.init(
            red: CGFloat((hex >> 16) & 0xFF) / 255,
            green: CGFloat((hex >> 8) & 0xFF) / 255,
            blue: CGFloat(hex & 0xFF) / 255,
            alpha: 1
        )
    }
}

private struct AIEBCard: ViewModifier {
    var padding: CGFloat

    func body(content: Content) -> some View {
        content
            .padding(padding)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Theme.card, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 16, style: .continuous)
                    .stroke(Theme.border, lineWidth: 1)
            )
    }
}

extension View {
    func aiebCard(padding: CGFloat = 16) -> some View {
        modifier(AIEBCard(padding: padding))
    }
}

struct ProgressTrack: View {
    var value: Double
    var tint: Color = Theme.accent
    var height: CGFloat = 6

    var body: some View {
        GeometryReader { proxy in
            ZStack(alignment: .leading) {
                Capsule().fill(Theme.track)
                Capsule()
                    .fill(tint)
                    .frame(width: proxy.size.width * min(max(value, 0), 1))
            }
        }
        .frame(height: height)
        .accessibilityElement()
        .accessibilityValue(Text("\(Int((min(max(value, 0), 1) * 100).rounded()))퍼센트"))
    }
}

import SwiftUI

extension Color {
    init(hex: String) { let v = Int(hex.dropFirst(), radix: 16) ?? 0; self.init(.sRGB, red: Double(v >> 16 & 255) / 255, green: Double(v >> 8 & 255) / 255, blue: Double(v & 255) / 255) }
    static func pair(_ l: String, _ d: String) -> Color { Color(nsColor: NSColor(name: nil) { NSColor(Color(hex: $0.bestMatch(from: [.darkAqua, .aqua]) == .darkAqua ? d : l)) }) }
    /// Black, white and one red. Every other colour in the app comes from a sleeve.
    static let paper = pair("#ffffff", "#131313"), ink = pair("#141414", "#f3f3f3"), soft = pair("#646464", "#a8a8a8"), faint = pair("#8c8c8c", "#757575"), rule = pair("#e0e0e0", "#303030"), lift = pair("#f2f2f2", "#1f1f1f"), hot = pair("#d1301a", "#ff6b4f")
}
extension Font {
    enum Cut: String { case show = "Futura-CondensedExtraBold", plain = "AvenirNext-Medium", medium = "AvenirNext-DemiBold", bold = "AvenirNext-Bold" }
    static func ui(_ size: CGFloat, _ cut: Cut = .plain) -> Font { .custom(cut.rawValue, fixedSize: size) }
}
/// Colours taken from a sleeve, with text always kept readable on it.
struct Tint {
    let bg: Color, ink: Color, marks: [Color]
    /// How far apart two colours are in brightness, from 1 to 21.
    static func ratio(_ a: NSColor, _ b: NSColor) -> Double {
        func lum(_ c: NSColor) -> Double { guard let c = c.usingColorSpace(.sRGB) else { return 0 }; func f(_ x: CGFloat) -> Double { let s = Double(x); return s <= 0.04045 ? s / 12.92 : pow((s + 0.055) / 1.055, 2.4) }; return 0.2126 * f(c.redComponent) + 0.7152 * f(c.greenComponent) + 0.0722 * f(c.blueComponent) }
        let x = lum(a), y = lum(b); return (max(x, y) + 0.05) / (min(x, y) + 0.05)
    }
    init(_ a: Album?) {
        let p = a?.palette ?? ["#1b171c", "#f4eff5", "#ff3d86"]
        func lum(_ h: String) -> Double { let v = Int(h.dropFirst(), radix: 16) ?? 0; let c = [v >> 16 & 255, v >> 8 & 255, v & 255].map { x -> Double in let s = Double(x) / 255; return s <= 0.04045 ? s / 12.92 : pow((s + 0.055) / 1.055, 2.4) }; return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2] }
        func ratio(_ a: String, _ b: String) -> Double { let x = lum(a), y = lum(b); return (max(x, y) + 0.05) / (min(x, y) + 0.05) }
        let safe = ratio(p[0], "#ffffff") > ratio(p[0], "#141014") ? "#ffffff" : "#141014", i = p.dropFirst().first { ratio(p[0], $0) >= 4.8 } ?? safe
        bg = Color(hex: p[0]); ink = Color(hex: i); marks = p.dropFirst().map { Color(hex: ratio(p[0], $0) > 1.6 ? $0 : i) }
    }
}
/// Sleeves are SVG code drawn by the system once, then kept as bitmaps.
@MainActor enum Sleeve {
    private static var cache: [String: NSImage] = [:]
    static func image(_ id: String) -> NSImage? {
        if let i = cache[id] { return i }
        guard let svg = NSImage(contentsOf: Paths.cover(id)), let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: 900, pixelsHigh: 900, bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0) else { return nil }
        NSGraphicsContext.saveGraphicsState(); NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep); svg.draw(in: NSRect(x: 0, y: 0, width: 900, height: 900)); NSGraphicsContext.restoreGraphicsState()
        let im = NSImage(size: NSSize(width: 450, height: 450)); im.addRepresentation(rep); cache[id] = im; return im
    }
}
struct Cover: View {
    let id: String?
    var body: some View { Group { if let id, let i = Sleeve.image(id) { Image(nsImage: i).resizable().interpolation(.high) } else { Color.rule } }.aspectRatio(1, contentMode: .fit).accessibilityHidden(true) }
}
struct Quad: View {
    @EnvironmentObject var engine: Engine; let list: Playlist, size: CGFloat
    var body: some View {
        let a = list.tracks.compactMap { engine.track($0)?.albumId }.reduce(into: [String]()) { if !$0.contains($1) { $0.append($1) } }
        Group { if a.count > 3 { Grid(horizontalSpacing: 0, verticalSpacing: 0) { GridRow { Cover(id: a[0]); Cover(id: a[1]) }; GridRow { Cover(id: a[2]); Cover(id: a[3]) } } } else { Cover(id: a.first) } }.frame(width: size, height: size)
    }
}
/// A button that is only its label, with the pointer and hover colour people expect.
struct Plain: ButtonStyle {
    var hover: Color? = .hot
    func makeBody(configuration c: Configuration) -> some View { Face(label: c.label, pressed: c.isPressed, hover: hover) }
    private struct Face<L: View>: View {
        let label: L, pressed: Bool, hover: Color?; @State private var over = false
        var body: some View { Group { if over, let hover { label.foregroundStyle(hover) } else { label } }.contentShape(Rectangle()).opacity(pressed ? 0.6 : 1).onHover { over = $0 } }
    }
}
/// The one kind of solid button: flat, square, in the text colour.
struct Solid: ButtonStyle {
    var fill = Color.ink, text = Color.paper, size: CGFloat = 14; @Environment(\.isEnabled) private var on
    func makeBody(configuration c: Configuration) -> some View { c.label.font(.ui(size, .bold)).lineLimit(1).fixedSize().padding(.horizontal, size * 1.15).padding(.vertical, size * 0.55).foregroundStyle(on ? AnyShapeStyle(text) : AnyShapeStyle(.foreground.opacity(0.75))).background { if on { fill } else { Rectangle().strokeBorder(style: StrokeStyle(lineWidth: 1.5, dash: [4, 3])).opacity(0.4) } }.opacity(c.isPressed ? 0.7 : 1).contentShape(Rectangle()) }
}
/// Genres are stored in lower case; this is how they're written out.
func named(_ g: String) -> String { ["uk garage": "UK garage", "idm": "IDM", "r&b": "R&B", "new orleans brass": "New Orleans brass", "southeast asian": "Southeast Asian"][g] ?? g.prefix(1).uppercased() + g.dropFirst() }
struct Title: View { let t: String; var size: CGFloat = 26; init(_ t: String, _ size: CGFloat = 26) { self.t = t; self.size = size }; var body: some View { Text(t).font(.ui(size, .show)).lineSpacing(-size * 0.17).accessibilityAddTraits(.isHeader) } }
struct Link2: View { let t: String, go: () -> Void; init(_ t: String, _ go: @escaping () -> Void) { self.t = t; self.go = go }; var body: some View { Button(t, action: go).buttonStyle(Plain(hover: .ink)).font(.ui(14, .bold)).foregroundStyle(Color.hot) } }

/// SwiftUI probes layouts with infinite and zero widths while measuring.
private func finite(_ w: CGFloat?, _ fallback: CGFloat) -> CGFloat { guard let w, w.isFinite else { return fallback }; return max(1, w) }

/// Wrapping words, for genres and chips.
struct Flow: Layout {
    var dx: CGFloat = 26, dy: CGFloat = 4
    private func plan(_ w: CGFloat, _ s: Subviews) -> ([CGPoint], CGFloat) { var x: CGFloat = 0, y: CGFloat = 0, h: CGFloat = 0, o: [CGPoint] = []; for v in s { var z = v.sizeThatFits(.unspecified); if z.width > w { z = v.sizeThatFits(ProposedViewSize(width: w, height: nil)) }; if x > 0 && x + z.width > w { x = 0; y += h + dy; h = 0 }; o.append(CGPoint(x: x, y: y)); x += z.width + dx; h = max(h, z.height) }; return (o, y + h) }
    func sizeThatFits(proposal p: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize { let w = finite(p.width, 600); return CGSize(width: w, height: plan(w, subviews).1) }
    func placeSubviews(in b: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) { for (v, o) in zip(subviews, plan(b.width, subviews).0) { v.place(at: CGPoint(x: b.minX + o.x, y: b.minY + o.y), proposal: v.sizeThatFits(.unspecified).width > b.width ? ProposedViewSize(width: b.width, height: nil) : .unspecified) } }
}

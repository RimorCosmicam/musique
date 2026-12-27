import SwiftUI
import QuartzCore

/// The score scrolling past a playhead. Notes are painted once into wide tiles, and Core Animation slides the tiles,
/// so the motion stays even while the app is busy with something else.
struct Roll: NSViewRepresentable {
    @EnvironmentObject var player: Player; @ObservedObject var scrub: Scrub; let tint: Tint
    func makeNSView(context: Context) -> RollView { let v = RollView(); v.player = player; return v }
    func updateNSView(_ v: RollView, context: Context) { v.show(player.timeline, of: player.id, tint) }
    static func scale(_ w: CGFloat) -> (px: CGFloat, head: CGFloat) { (max(60, w / 9), w * 0.3) }
}
final class RollView: NSView {
    private struct Note { let start: Double, end: Double, rect: CGRect, color: CGColor, strength: CGFloat, round: Bool }
    weak var player: Player?
    private var timeline: Timeline?, track: String?, marks: [NSColor] = [], ink = NSColor.black
    private var notes: [Note] = [], sections: [(CGFloat, String)] = [], px: CGFloat = 100, head: CGFloat = 0, laid = CGSize.zero
    // The same tiles show twice: pale left of the playhead, stronger right of it. Notes that are sounding sit on top.
    private let past = CALayer(), next = CALayer(), pastTiles = CALayer(), nextTiles = CALayer(), lit = CALayer(), line = CALayer()
    private var tiles: [Int: [CALayer]] = [:], lights: [Int: CALayer] = [:], link: CADisplayLink?
    private var from = 0.0, since = 0.0, moving = false
    private(set) var starts = 0
    private static let tile: CGFloat = 512

    override var isFlipped: Bool { true }
    override init(frame: NSRect) {
        super.init(frame: frame); wantsLayer = true; layer?.masksToBounds = true
        for l in [past, next, pastTiles, nextTiles, lit, line] { l.anchorPoint = .zero; l.actions = ["position": NSNull(), "bounds": NSNull(), "sublayers": NSNull(), "transform": NSNull(), "contents": NSNull(), "backgroundColor": NSNull()] }
        past.masksToBounds = true; next.masksToBounds = true; pastTiles.opacity = 0.5
        past.addSublayer(pastTiles); next.addSublayer(nextTiles); [past, next, lit, line].forEach { layer?.addSublayer($0) }
    }
    required init?(coder: NSCoder) { nil }
    override func viewDidMoveToWindow() { link?.invalidate(); link = nil; guard window != nil else { return }; link = displayLink(target: self, selector: #selector(frame(_:))); link?.add(to: .main, forMode: .common); laid = .zero; needsLayout = true }
    override func viewDidChangeBackingProperties() { laid = .zero; needsLayout = true }
    @objc private func frame(_ l: CADisplayLink) { follow() }

    func show(_ t: Timeline?, of id: String?, _ tint: Tint) {
        let m = tint.marks.map { NSColor($0) }, i = NSColor(tint.ink)
        if id != track || (t == nil) != (timeline == nil) || m != marks || i != ink { track = id; timeline = t; marks = m; ink = i; laid = .zero; needsLayout = true }
        follow()
    }
    override func layout() {
        super.layout(); guard bounds.size != laid, bounds.width > 1 else { return }
        laid = bounds.size; (px, head) = Roll.scale(bounds.width); arrange()
        CATransaction.begin(); CATransaction.setDisableActions(true)
        tiles.values.joined().forEach { $0.removeFromSuperlayer() }; tiles = [:]; lights.values.forEach { $0.removeFromSuperlayer() }; lights = [:]
        past.frame = CGRect(x: 0, y: 0, width: head, height: bounds.height); next.frame = CGRect(x: head, y: 0, width: bounds.width - head, height: bounds.height)
        line.frame = CGRect(x: head - 0.5, y: 0, width: 1, height: bounds.height); line.backgroundColor = ink.withAlphaComponent(0.55).cgColor
        pastTiles.position = CGPoint(x: head, y: 0); nextTiles.position = .zero; lit.position = CGPoint(x: head, y: 0)
        CATransaction.commit(); moving = false; from = -1; follow(); needsDisplay = true
    }
    /// Works out where every note goes, once per size and song.
    private func arrange() {
        notes = []; sections = []; guard let tl = timeline else { return }
        let mel = tl.tracks.filter { !$0.drum }, drums = tl.tracks.filter(\.drum), pitches = mel.lazy.flatMap(\.notes).compactMap { $0[2] }, lo = (pitches.min() ?? 40) - 1, hi = (pitches.max() ?? 80) + 1
        let dh = drums.isEmpty ? 0 : min(bounds.height * 0.24, CGFloat(drums.count) * 13), top: CGFloat = 26, unit = (bounds.height - dh - top - 14) / (hi - lo + 1), h = max(3, min(13, unit * 0.85))
        for (i, k) in mel.enumerated() { let c = marks.isEmpty ? ink : marks[i % marks.count]
            for n in k.notes { guard let s = n[0], let d = n[1], let p = n[2], let v = n[3] else { continue }; notes.append(Note(start: s, end: s + d, rect: CGRect(x: s * px, y: top + (hi - p) * unit - h / 2, width: max(3, d * px - 2), height: h), color: c.cgColor, strength: 0.25 + v * 0.5, round: false)) } }
        for (i, k) in drums.enumerated() { let y = bounds.height - dh + (CGFloat(i) + 0.5) * dh / CGFloat(drums.count)
            for n in k.notes { guard let s = n[0], let v = n[3] else { continue }; let r = 1.5 + v * 3.2; notes.append(Note(start: s, end: s + 0.13, rect: CGRect(x: s * px - r, y: y - r, width: r * 2, height: r * 2), color: ink.cgColor, strength: 0.55, round: true)) } }
        sections = tl.sections.map { ($0.t * px, $0.name) }
    }

    /// Keeps the slide in step with the music. While it's playing there is nothing to do unless something jumped.
    func follow() {
        guard let p = player, bounds.width > 1, laid == bounds.size else { return }
        let now = CACurrentMediaTime(), go = p.playing && p.scrub.at == nil, t = p.scrub.at ?? p.time, expected = moving ? from + now - since : from
        if go != moving || abs(t - expected) > (go ? 0.05 : 0.0005) { slide(from: t, at: now, go, until: p.length) }
        fill(around: t); light(t)
    }
    private func slide(from t: Double, at now: Double, _ go: Bool, until end: Double) {
        from = t; since = now; moving = go; starts += 1
        CATransaction.begin(); CATransaction.setDisableActions(true)
        for l in [pastTiles, nextTiles, lit] {
            l.removeAnimation(forKey: "slide"); l.transform = CATransform3DMakeTranslation(-t * px, 0, 0); guard go, end > t else { continue }
            let a = CABasicAnimation(keyPath: "transform.translation.x"); a.fromValue = -t * px; a.toValue = -end * px; a.duration = end - t; a.beginTime = l.convertTime(now, from: nil); a.timingFunction = CAMediaTimingFunction(name: .linear); a.fillMode = .both; a.isRemovedOnCompletion = false
            a.preferredFrameRateRange = CAFrameRateRange(minimum: 60, maximum: 120, preferred: 120); l.add(a, forKey: "slide")
        }
        CATransaction.commit()
    }
    /// Where the slide is on screen right now, in seconds.
    var shown: Double { -((pastTiles.presentation() ?? pastTiles).value(forKeyPath: "transform.translation.x") as? Double ?? 0) / px }

    /// Paints the tiles in view and one ahead, and lets go of those far behind.
    private func fill(around t: Double) {
        let first = Int(floor((t * px - head) / Self.tile)), last = Int(floor((t * px - head + bounds.width) / Self.tile)) + 1, need = first...max(first, last)
        if need.allSatisfy({ tiles[$0] != nil }) && tiles.count <= need.count + 2 { return }
        CATransaction.begin(); CATransaction.setDisableActions(true); defer { CATransaction.commit() }
        for i in tiles.keys where i < first - 1 || i > last + 1 { tiles.removeValue(forKey: i)?.forEach { $0.removeFromSuperlayer() } }
        let k = window?.backingScaleFactor ?? 2
        for i in need where tiles[i] == nil {
            let r = CGRect(x: CGFloat(i) * Self.tile, y: 0, width: Self.tile, height: bounds.height)
            guard let c = CGContext(data: nil, width: Int(r.width * k), height: max(1, Int(r.height * k)), bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return }
            c.scaleBy(x: k, y: -k); c.translateBy(x: -r.minX, y: -r.height); paint(c, r); let image = c.makeImage()
            tiles[i] = [pastTiles, nextTiles].map { host in let l = CALayer(); l.anchorPoint = .zero; l.frame = r; l.contentsScale = k; l.contents = image; host.addSublayer(l); return l }
        }
    }
    private func paint(_ c: CGContext, _ r: CGRect) {
        for n in notes where n.rect.maxX > r.minX && n.rect.minX < r.maxX { c.setFillColor(n.color.copy(alpha: n.strength) ?? n.color); if n.round { c.fillEllipse(in: n.rect) } else { c.fill(n.rect) } }
        NSGraphicsContext.saveGraphicsState(); NSGraphicsContext.current = NSGraphicsContext(cgContext: c, flipped: true); defer { NSGraphicsContext.restoreGraphicsState() }
        for (x, name) in sections where x > r.minX - 160 && x < r.maxX + 1 { c.setFillColor(ink.withAlphaComponent(0.25).cgColor); c.fill(CGRect(x: x, y: 0, width: 1, height: r.height)); (name as NSString).draw(at: CGPoint(x: x + 6, y: 0), withAttributes: [.font: NSFont(name: Font.Cut.medium.rawValue, size: 13) ?? .systemFont(ofSize: 13), .foregroundColor: ink]) }
    }
    /// Notes light up while they sound. They ride on the same slide, so they never drift from their place.
    private func light(_ t: Double) {
        var on = Set<Int>(); for (i, n) in notes.enumerated() where t >= n.start && t < n.end { on.insert(i) }
        if on.count == lights.count && on.allSatisfy({ lights[$0] != nil }) { return }
        CATransaction.begin(); CATransaction.setDisableActions(true); defer { CATransaction.commit() }
        for i in lights.keys where !on.contains(i) { lights.removeValue(forKey: i)?.removeFromSuperlayer() }
        for i in on where lights[i] == nil { let n = notes[i], l = CALayer(); l.frame = n.round ? n.rect.insetBy(dx: -n.rect.width * 0.4, dy: -n.rect.height * 0.4) : n.rect.insetBy(dx: 0, dy: -n.rect.height * 0.25); l.cornerRadius = n.round ? l.frame.width / 2 : 0; l.backgroundColor = n.color; lit.addSublayer(l); lights[i] = l }
    }
    /// `--snapshots` captures views, not layers, so there the same picture is painted directly.
    override func draw(_ dirty: NSRect) {
        guard Snapshots.testing, let c = NSGraphicsContext.current?.cgContext, let p = player else { return }; let t = p.scrub.at ?? p.time, x = t * px - head
        for (clip, pale) in [(past.frame, true), (next.frame, false)] { c.saveGState(); c.clip(to: clip); if pale { c.setAlpha(0.5); c.beginTransparencyLayer(auxiliaryInfo: nil) }; c.translateBy(x: -x, y: 0); paint(c, bounds.offsetBy(dx: x, dy: 0)); if pale { c.endTransparencyLayer() }; c.restoreGState() }
        c.saveGState(); c.translateBy(x: -x, y: 0); for n in notes where t >= n.start && t < n.end { c.setFillColor(n.color); let r = n.round ? n.rect.insetBy(dx: -n.rect.width * 0.4, dy: -n.rect.height * 0.4) : n.rect.insetBy(dx: 0, dy: -n.rect.height * 0.25); if n.round { c.fillEllipse(in: r) } else { c.fill(r) } }; c.restoreGState()
        c.setFillColor(ink.withAlphaComponent(0.55).cgColor); c.fill(line.frame)
    }
}

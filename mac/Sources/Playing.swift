import SwiftUI

/// Takes the mouse for a timeline. Drags move the shared scrub point, so the bar, the notes and the clock all follow the hand.
struct MouseTrack: NSViewRepresentable {
    let player: Player; var cursor = NSCursor.pointingHand
    /// Where the press began, where the mouse is now, the width, and the time when it was pressed.
    let time: (_ from: CGFloat, _ x: CGFloat, _ width: CGFloat, _ start: Double) -> Double
    func makeNSView(context: Context) -> Pad { Pad() }
    func updateNSView(_ v: Pad, context: Context) { v.track = self }
    final class Pad: NSView {
        var track: MouseTrack?; private var from: CGFloat?, start = 0.0
        override var mouseDownCanMoveWindow: Bool { false }
        override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
        override func resetCursorRects() { if let c = track?.cursor { addCursorRect(bounds, cursor: c) } }
        private func move(_ e: NSEvent) { guard let t = track, let from else { return }; t.player.scrub.move(t.player, to: t.time(from, convert(e.locationInWindow, from: nil).x, max(1, bounds.width), start)) }
        override func mouseDown(with e: NSEvent) { guard let t = track else { return }; from = convert(e.locationInWindow, from: nil).x; start = t.player.time; t.player.scrub.cancel(); if t.cursor == .openHand { NSCursor.closedHand.push() } else { move(e) } }
        override func mouseDragged(with e: NSEvent) { move(e) }
        override func mouseUp(with e: NSEvent) { guard from != nil, let t = track else { return }; move(e); done(); t.player.scrub.end(t.player) }
        private func done() { if from != nil, track?.cursor == .openHand { NSCursor.pop() }; from = nil }
        override func viewWillMove(toWindow w: NSWindow?) { if w == nil, from != nil { done(); track?.player.scrub.cancel() } }
    }
}
struct Scrubber: View {
    @EnvironmentObject var player: Player
    var body: some View { ScrubBar(scrub: player.scrub) }
}
struct ScrubBar: View {
    @EnvironmentObject var player: Player; @ObservedObject var scrub: Scrub; @State private var over = false
    var body: some View {
        TimelineView(.periodic(from: .now, by: player.playing ? 0.25 : 3600)) { _ in
            let len = max(1, player.length), t = scrub.at ?? player.time, live = over || scrub.at != nil
            VStack(spacing: 0) {
                HStack(spacing: 6) { Label2(); Spacer(minLength: 8); Text("\(clock(t)) / \(clock(len))").monospacedDigit().foregroundStyle(Color.soft).fixedSize() }
                GeometryReader { g in
                    ZStack(alignment: .leading) { Rectangle().fill(Color.rule); Rectangle().fill(.heat).frame(width: g.size.width * min(1, t / len)); ForEach(Array((player.timeline?.sections ?? []).dropFirst().enumerated()), id: \.offset) { _, s in Rectangle().fill(Color.paper).frame(width: 2).offset(x: g.size.width * s.t / len) } }
                        .frame(height: live ? 9 : 5)
                        .overlay(alignment: .leading) { if live { Rectangle().fill(Color.ink).frame(width: 4, height: 19).offset(x: g.size.width * min(1, t / len) - 2) } }
                        .frame(maxHeight: .infinity).overlay { MouseTrack(player: player) { _, x, w, _ in x / w * len } }.onHover { over = $0 }
                }.frame(height: 24).animation(.snappy(duration: 0.12), value: live)
            }
            .accessibilityElement(children: .ignore).accessibilityLabel("Position").accessibilityValue("\(clock(t)) of \(clock(len))").accessibilityAdjustableAction { player.seek(player.time + ($0 == .increment ? 10 : -10)) }
        }
    }
}
struct Label2: View { @EnvironmentObject var player: Player; @EnvironmentObject var engine: Engine; var body: some View { if let t = player.track { Text(t.title).font(.ui(15, .medium)).lineLimit(1); Text(engine.album(of: t)?.artist ?? "").foregroundStyle(Color.soft).lineLimit(1) } } }
struct Keys: View {
    @EnvironmentObject var player: Player; var ring: CGFloat = 52
    var body: some View {
        HStack(spacing: 16) {
            Button { player.back() } label: { Image(systemName: "backward.end.fill") }.accessibilityLabel("Previous")
            Button { player.toggle() } label: { Image(systemName: player.playing ? "pause.fill" : "play.fill").font(.system(size: ring * 0.38)).offset(x: player.playing ? 0 : 2).frame(width: ring, height: ring).overlay { Circle().strokeBorder(lineWidth: 2.5) } }.accessibilityLabel(player.playing ? "Pause" : "Play")
            Button { player.skip() } label: { Image(systemName: "forward.end.fill") }.accessibilityLabel("Next")
        }.font(.system(size: 16)).buttonStyle(Plain())
    }
}
struct TransportBar: View {
    @EnvironmentObject var engine: Engine; @EnvironmentObject var player: Player; @EnvironmentObject var nav: Nav; @Environment(\.openWindow) var openWindow
    var body: some View {
        HStack(spacing: 28) {
            Keys()
            if let t = player.track {
                HStack(spacing: 14) { Button { withAnimation(.snappy) { nav.now.toggle() } } label: { Cover(id: t.albumId).frame(width: 56) }.buttonStyle(Plain(hover: nil)).accessibilityLabel("Now playing").contextMenu { TrackMenu(track: t) }; Scrubber() }
                HStack(spacing: 14) { Heart(track: t, size: 17); Button { player.dislike() } label: { Image(systemName: t.rating == -1 ? "heart.slash.fill" : "heart.slash") }.accessibilityLabel("Not for me").help("Not for me") }.font(.system(size: 17)).buttonStyle(Plain()).foregroundStyle(Color.soft)
            } else { Text("Nothing playing").foregroundStyle(Color.soft); Spacer() }
            HStack(spacing: 14) {
                toggle("shuffle", player.shuffle, "Shuffle") { player.shuffle.toggle() }; toggle("list.bullet", nav.side == .next, "Up next") { nav.side = nav.side == .next ? nil : .next }; toggle("bubble.left.fill", nav.side == .talk, "Talk to Claude") { nav.side = nav.side == .talk ? nil : .talk }
                Button { openWindow(id: "mini") } label: { Image(systemName: "pip.enter") }.buttonStyle(Plain()).foregroundStyle(Color.soft).accessibilityLabel("Mini player").help("Mini player")
                Slider(value: $player.volume).controlSize(.mini).frame(width: 78).accessibilityLabel("Volume")
            }.font(.system(size: 15))
        }.padding(.horizontal, 36).frame(height: 84).background(Color.paper).overlay(alignment: .top) { Rectangle().fill(Color.rule).frame(height: 1) }
    }
    func toggle(_ icon: String, _ on: Bool, _ label: String, _ go: @escaping () -> Void) -> some View { Button(action: go) { Image(systemName: icon) }.buttonStyle(Plain()).foregroundStyle(on ? Color.hot : Color.soft).accessibilityLabel(label).accessibilityAddTraits(on ? .isSelected : []).help(label) }
}

struct NowPlaying: View {
    @EnvironmentObject var player: Player; @EnvironmentObject var nav: Nav; let track: Track, album: Album
    var body: some View {
        let t = Tint(album)
        GeometryReader { g in
            let side = min(g.size.height * 0.44, g.size.width * 0.32), big = min(200, max(64, g.size.width * 0.135))
            VStack(alignment: .leading, spacing: 0) {
                HStack(alignment: .top, spacing: 44) {
                    VStack(alignment: .leading, spacing: 8) {
                        Cover(id: album.id).frame(width: side).shadow(color: .black.opacity(0.3), radius: 20, y: 10).padding(.bottom, 6)
                        VStack(alignment: .leading, spacing: 1) { Text(album.title).font(.ui(14, .bold)); Button { nav.show(band: album.artist) } label: { Text(album.artist).underline() }.buttonStyle(Plain(hover: nil)) }; if let a = track.about { Text(a).lineLimit(4) }
                        Text([track.key, track.bpm.map { "\(Int($0)) bpm" }, track.meter].compactMap { $0 }.joined(separator: ", ") + "\n" + (track.instruments + (track.drums == true ? ["drums"] : [])).joined(separator: ", ")).lineLimit(4)
                        Button(nav.code ? "See the notes" : "See the code") { nav.code.toggle() }.buttonStyle(Plain(hover: nil)).font(.ui(14, .bold))
                    }.font(.ui(14)).frame(width: side, alignment: .leading)
                    Group { if nav.code { CodeView(id: track.id) } else { ScoreView(tint: t) } }.frame(maxWidth: .infinity, maxHeight: .infinity)
                }.frame(maxHeight: .infinity, alignment: .top).padding(.top, 44)
                Text(track.title.lowercased()).font(.ui(big, .thin)).tracking(-big * 0.05).fixedSize().frame(maxWidth: .infinity, alignment: .leading).frame(height: big * 0.98, alignment: .top).padding(.leading, -big * 0.04).accessibilityAddTraits(.isHeader)
            }.padding(.horizontal, 36).frame(width: g.size.width, height: g.size.height, alignment: .topLeading).clipped()
        }.overlay(alignment: .topTrailing) { Button("Close") { withAnimation(.snappy) { nav.now = false } }.buttonStyle(Plain(hover: nil)).font(.ui(15, .bold)).keyboardShortcut(.cancelAction).padding(.top, 14).padding(.trailing, 36) }.background(t.bg).foregroundStyle(t.ink)
        .contentShape(Rectangle()).contextMenu { TrackMenu(track: track) }
    }
}
/// The visualiser is the score itself: every note Claude wrote, crossing a playhead as it sounds.
struct ScoreView: View {
    @EnvironmentObject var player: Player; let tint: Tint
    var body: some View { ScoreRoll(scrub: player.scrub, tint: tint) }
}
struct ScoreRoll: View {
    @EnvironmentObject var player: Player; @ObservedObject var scrub: Scrub; let tint: Tint
    static func scale(_ w: CGFloat) -> (px: CGFloat, head: CGFloat) { (max(60, w / 9), w * 0.3) }
    var body: some View {
        Group {
            TimelineView(.animation(paused: !player.playing)) { _ in Canvas { c, s in if let tl = player.timeline { draw(&c, s, tl, scrub.at ?? player.time) } } }
                // Pull the score along by hand, or click a note to hear it next.
                .overlay { MouseTrack(player: player, cursor: .openHand) { from, x, w, start in let (px, head) = Self.scale(w); return scrub.at == nil && abs(x - from) < 3 ? player.time + (x - head) / px : start - (x - from) / px } }
        }.accessibilityElement(children: .ignore).accessibilityLabel("The notes as they play")
    }
    func draw(_ c: inout GraphicsContext, _ size: CGSize, _ tl: Timeline, _ t: Double) {
        let mel = tl.tracks.filter { !$0.drum }, drums = tl.tracks.filter(\.drum), pitches = mel.lazy.flatMap(\.notes).compactMap { $0[2] }, lo = (pitches.min() ?? 40) - 1, hi = (pitches.max() ?? 80) + 1
        let dh = drums.isEmpty ? 0 : min(size.height * 0.24, CGFloat(drums.count) * 13), top: CGFloat = 26, unit = (size.height - dh - top - 14) / (hi - lo + 1), (px, head) = Self.scale(size.width), from = t - head / px, to = t + (size.width - head) / px
        for (i, k) in mel.enumerated() { let col = tint.marks[i % tint.marks.count]
            for n in k.notes { guard let s = n[0], let d = n[1], let p = n[2], let v = n[3] else { continue }; if s > to { break }; if s + d < from { continue }
                let on = t >= s && t < s + d, h = max(3, min(13, unit * 0.85)) * (on ? 1.5 : 1); c.fill(Path(CGRect(x: head + (s - t) * px, y: top + (hi - p) * unit - h / 2, width: max(3, d * px - 2), height: h)), with: .color(col.opacity(on ? 1 : s > t ? 0.25 + v * 0.5 : 0.3))) } }
        for (i, k) in drums.enumerated() { let y = size.height - dh + (CGFloat(i) + 0.5) * dh / CGFloat(drums.count)
            for n in k.notes { guard let s = n[0], let v = n[3] else { continue }; if s > to { break }; if s < from { continue }; let on = t >= s && t < s + 0.13, r = (1.5 + v * 3.2) * (on ? 1.8 : 1); c.fill(Path(ellipseIn: CGRect(x: head + (s - t) * px - r, y: y - r, width: r * 2, height: r * 2)), with: .color(tint.ink.opacity(on ? 1 : s > t ? 0.55 : 0.25))) } }
        c.fill(Path(CGRect(x: head - 0.5, y: 0, width: 1, height: size.height)), with: .color(tint.ink.opacity(0.55)))
        for s in tl.sections where s.t > from - 1 && s.t < to { let x = head + (s.t - t) * px; c.fill(Path(CGRect(x: x, y: 0, width: 1, height: size.height)), with: .color(tint.ink.opacity(0.25))); c.draw(Text(s.name).font(.ui(13)).foregroundColor(tint.ink), at: CGPoint(x: x + 6, y: 8), anchor: .leading) }
    }
}
struct CodeView: View {
    @EnvironmentObject var player: Player; let id: String; @State private var lines: [(String, String)] = []; @State private var now = ""
    var body: some View {
        ScrollViewReader { sc in
            ScrollView([.vertical, .horizontal]) { VStack(alignment: .leading, spacing: 4) { ForEach(Array(lines.enumerated()), id: \.offset) { i, l in Text(l.0.isEmpty ? " " : l.0).font(.system(size: 12, weight: l.1 == now && !now.isEmpty ? .semibold : .regular, design: .monospaced)).opacity(l.1 == now ? 1 : 0.62).fixedSize().id(i) } }.textSelection(.enabled).frame(maxWidth: .infinity, alignment: .leading) }
                .onReceive(Foundation.Timer.publish(every: 0.25, on: .main, in: .common).autoconnect()) { _ in let s = player.timeline?.sections.last { $0.t <= player.time + 0.05 }?.name ?? ""; if s != now { now = s; if let i = lines.firstIndex(where: { $0.1 == s }) { withAnimation { sc.scrollTo(i, anchor: UnitPoint(x: 0, y: 0.1)) } } } }
        }.task(id: id) { var sec = ""; now = ""; lines = ((try? String(contentsOf: Paths.track(id, "score.txt"), encoding: .utf8)) ?? "").components(separatedBy: "\n").map { l in if l.hasPrefix("[") { sec = String(l.dropFirst().prefix { $0 != " " && $0 != "]" }) } else if l.hasPrefix("form:") { sec = "form:" }; return (l, sec) } }
    }
}
struct MiniPlayer: View {
    @EnvironmentObject var player: Player; @EnvironmentObject var engine: Engine; @State var over = false
    var body: some View {
        let a = player.track.flatMap { engine.album(of: $0) }, t = Tint(a)
        ZStack(alignment: .bottom) {
            if let a { Cover(id: a.id) } else { Color(hex: "#261e29").overlay(Text("Nothing playing").font(.ui(15)).foregroundStyle(.white)) }
            if over || a == nil { VStack(spacing: 10) { if let tr = player.track { VStack(spacing: 1) { Text(tr.title).font(.ui(15, .medium)); Text(a?.artist ?? "").font(.ui(13)) }.lineLimit(1) }; HStack(spacing: 20) { if let tr = player.track { Heart(track: tr, size: 16) }; Keys(ring: 42); if player.track != nil { Button { player.dislike() } label: { Image(systemName: "heart.slash").font(.system(size: 16)) }.buttonStyle(Plain(hover: nil)).accessibilityLabel("Not for me") } } }.padding(14).frame(maxWidth: .infinity).background(t.bg).foregroundStyle(t.ink).transition(.move(edge: .bottom)) }
        }.aspectRatio(1, contentMode: .fit).frame(minWidth: 220, maxWidth: 460).clipped().onHover { h in withAnimation(.snappy(duration: 0.2)) { over = h } }.ignoresSafeArea()
    }
}

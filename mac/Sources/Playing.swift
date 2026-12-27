import SwiftUI

/// Takes the mouse for a timeline. Drags move the shared scrub point, so the bar, the notes and the clock all follow the hand.
struct MouseTrack: NSViewRepresentable {
    var player: Player?; var cursor = NSCursor.pointingHand
    /// Where the press began, where the mouse is now, the width, and the time when it was pressed.
    var time: (_ from: CGFloat, _ x: CGFloat, _ width: CGFloat, _ start: Double) -> Double = { _, _, _, _ in 0 }
    /// For anything that isn't a timeline: how far along the mouse is, from 0 to 1.
    var moved: ((CGFloat) -> Void)?
    init(player: Player, cursor: NSCursor = .pointingHand, _ time: @escaping (CGFloat, CGFloat, CGFloat, Double) -> Double) { self.player = player; self.cursor = cursor; self.time = time }
    init(moved: @escaping (CGFloat) -> Void) { self.moved = moved }
    func makeNSView(context: Context) -> Pad { Pad() }
    func updateNSView(_ v: Pad, context: Context) { v.track = self }
    final class Pad: NSView {
        var track: MouseTrack?; private var from: CGFloat?, start = 0.0
        override var mouseDownCanMoveWindow: Bool { false }
        override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
        override func resetCursorRects() { if let c = track?.cursor { addCursorRect(bounds, cursor: c) } }
        private func move(_ e: NSEvent) { guard let t = track, let from else { return }; let x = convert(e.locationInWindow, from: nil).x, w = max(1, bounds.width); if let p = t.player { p.scrub.move(p, to: t.time(from, x, w, start)) } else { t.moved?(x / w) } }
        override func mouseDown(with e: NSEvent) { guard let t = track else { return }; from = convert(e.locationInWindow, from: nil).x; start = t.player?.time ?? 0; t.player?.scrub.cancel(); if t.cursor == .openHand { NSCursor.closedHand.push() } else { move(e) } }
        override func mouseDragged(with e: NSEvent) { move(e) }
        override func mouseUp(with e: NSEvent) { guard from != nil, let t = track else { return }; move(e); done(); if let p = t.player { p.scrub.end(p) } }
        private func done() { if from != nil, track?.cursor == .openHand { NSCursor.pop() }; from = nil }
        override func viewWillMove(toWindow w: NSWindow?) { if w == nil, from != nil { done(); track?.player?.scrub.cancel() } }
    }
}
/// The record that's playing, always in view: the sleeve edge to edge, the whole song as its timeline, and the controls.
struct Stage: View {
    @EnvironmentObject var engine: Engine; @EnvironmentObject var player: Player; @EnvironmentObject var nav: Nav; @Environment(\.openWindow) var openWindow
    var body: some View {
        if let track = player.track, let album = engine.album(of: track) { deck(track, album, Tint(album)) } else { Warming() }
    }
    func deck(_ track: Track, _ album: Album, _ t: Tint) -> some View {
        GeometryReader { g in // A short window with the score open gets a smaller sleeve, so what's said about the track still fits.
            let side = max(120, min(g.size.width, g.size.height - (nav.now ? 410 : 330)))
            VStack(alignment: .leading, spacing: 0) {
                Button { withAnimation(.snappy) { nav.now.toggle() } } label: { Cover(id: album.id).frame(width: side, height: side) }.buttonStyle(Plain(hover: nil)).padding(.leading, side < g.size.width - 1 ? 22 : 0).padding(.top, 34).help(nav.now ? "Back to your library" : "Watch the score").accessibilityLabel(nav.now ? "Back to your library" : "Watch the score")
                VStack(alignment: .leading, spacing: 0) {
                    Text(track.title).font(.ui(31, .show)).lineSpacing(-5).lineLimit(2).minimumScaleFactor(0.6).fixedSize(horizontal: false, vertical: true).help(track.about ?? "")
                    Button { nav.show(band: album.artist) } label: { Text(album.artist).font(.ui(15, .medium)).lineLimit(1) }.buttonStyle(Plain(hover: nil)).help("More by \(album.artist)").padding(.top, 3)
                    // With the score open the notes are already there, so the stage has a plain bar and tells you about the track.
                    if nav.now {
                        ViewThatFits(in: .vertical) { About(track: track); ScrollView { About(track: track) } }.layoutPriority(1).padding(.top, 12)
                        SeekBar(scrub: player.scrub).padding(.top, 12)
                    } else { Strip(scrub: player.scrub, tint: t).frame(minHeight: 32, maxHeight: 130).padding(.top, 12) }
                    HStack(spacing: 0) {
                        Button { engine.rate(track, 1) } label: { Image(systemName: track.rating == 1 ? "heart.fill" : "heart") }.accessibilityLabel(track.rating == 1 ? "Loved" : "Love").help("Love"); Spacer(minLength: 4)
                        Keys(face: t.ink, mark: t.bg); Spacer(minLength: 4)
                        Button { player.dislike() } label: { Image(systemName: track.rating == -1 ? "heart.slash.fill" : "heart.slash") }.accessibilityLabel("Not for me").help("Not for me")
                    }.font(.system(size: 18, weight: .semibold)).buttonStyle(Plain(hover: nil)).padding(.top, 10)
                    HStack(spacing: 16) {
                        Button { player.shuffle.toggle() } label: { Image(systemName: "shuffle").opacity(player.shuffle ? 1 : 0.5) }.accessibilityLabel("Shuffle").accessibilityAddTraits(player.shuffle ? .isSelected : []).help(player.shuffle ? "Shuffle is on" : "Shuffle is off")
                        Button { withAnimation(.snappy) { nav.game = track.id } } label: { Image(systemName: "pianokeys") }.accessibilityLabel("Play the keys").help("Play the keys")
                        Button { openWindow(id: "mini") } label: { Image(systemName: "pip.enter") }.accessibilityLabel("Mini player").help("Mini player")
                        Spacer(); Image(systemName: "speaker.fill").font(.system(size: 10)); Level(value: $player.volume).frame(width: 96, height: 18)
                    }.font(.system(size: 14, weight: .semibold)).buttonStyle(Plain(hover: nil)).padding(.top, 14)
                }.padding(.horizontal, 22).padding(.top, 14).padding(.bottom, 20)
            }.frame(width: g.size.width, height: g.size.height, alignment: .topLeading)
        }.background(t.bg).foregroundStyle(t.ink).contentShape(Rectangle()).contextMenu { TrackMenu(track: track) }
    }
}
/// What Claude says about the track, and what it's made of.
struct About: View {
    let track: Track
    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            if let a = track.about { Text(a).font(.ui(14, .medium)) }
            Text([track.key, track.bpm.map { "\(Int($0)) bpm" }, track.meter].compactMap { $0 }.joined(separator: ", ") + "\n" + (track.instruments + (track.drums == true ? ["drums"] : [])).joined(separator: ", ")).font(.ui(13)).opacity(0.85)
        }.fixedSize(horizontal: false, vertical: true).frame(maxWidth: .infinity, alignment: .leading)
    }
}
/// A plain bar for when the notes are on screen already. Click or drag to go anywhere.
struct SeekBar: View {
    @EnvironmentObject var player: Player; @ObservedObject var scrub: Scrub; @State private var over = false
    var body: some View {
        TimelineView(.periodic(from: .now, by: player.playing ? 0.1 : 3600)) { _ in
            let len = max(1, player.length), t = scrub.at ?? player.time, live = over || scrub.at != nil
            VStack(spacing: 1) {
                GeometryReader { g in let w = g.size.width, x = w * min(1, max(0, t / len))
                    ZStack(alignment: .leading) { Rectangle().opacity(0.3).frame(height: 4); Rectangle().frame(width: x, height: 4); Rectangle().frame(width: 4, height: live ? 18 : 14).offset(x: min(w - 4, max(0, x - 2))) }.frame(maxHeight: .infinity)
                }.frame(height: 24).overlay { MouseTrack(player: player) { _, x, w, _ in x / w * len } }.onHover { over = $0 }
                HStack { Text(clock(t)); Spacer(); Text(clock(len)) }.font(.ui(12, .medium)).monospacedDigit()
            }.accessibilityElement(children: .ignore).accessibilityLabel("Position").accessibilityValue("\(clock(t)) of \(clock(len))").accessibilityAdjustableAction { player.seek(player.time + ($0 == .increment ? 10 : -10)) }
        }
    }
}
/// Before the first track is finished, the stage shows it being written.
struct Warming: View {
    @EnvironmentObject var jobs: Jobs
    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Title("Claude is writing your first track", 34).fixedSize(horizontal: false, vertical: true); Text("It takes a couple of minutes. It will be here, ready to play.").font(.ui(15))
            if let j = jobs.all.first(where: { !$0.code.isEmpty }) { Color.clear.overlay(alignment: .bottomLeading) { Text(j.code).font(.system(size: 11, design: .monospaced)).lineSpacing(4).fixedSize() }.clipped() } else { Spacer() }
        }.padding(.horizontal, 22).padding(.top, 60).padding(.bottom, 22).frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading).background(Color(hex: "#d1301a")).foregroundStyle(.white)
    }
}
/// The timeline: every note of the song at once. What has sounded is solid, what's to come is pale. Click or drag to go anywhere.
struct Strip: View {
    @EnvironmentObject var player: Player; @ObservedObject var scrub: Scrub; let tint: Tint; @State private var over = false
    var body: some View {
        TimelineView(.periodic(from: .now, by: player.playing ? 0.25 : 3600)) { _ in
            let len = max(1, player.length), t = scrub.at ?? player.time
            VStack(spacing: 5) {
                Canvas { c, s in draw(&c, s, t, len) }.overlay { MouseTrack(player: player) { _, x, w, _ in x / w * len } }.onHover { over = $0 }
                HStack { Text(clock(t)); Spacer(); Text(clock(len)) }.font(.ui(12, .medium)).monospacedDigit()
            }.accessibilityElement(children: .ignore).accessibilityLabel("Position").accessibilityValue("\(clock(t)) of \(clock(len))").accessibilityAdjustableAction { player.seek(player.time + ($0 == .increment ? 10 : -10)) }
        }
    }
    func draw(_ c: inout GraphicsContext, _ size: CGSize, _ t: Double, _ len: Double) {
        let k = size.width / len, all = player.timeline?.tracks ?? [], mel = all.filter { !$0.drum }, drums = all.filter(\.drum), pitches = mel.lazy.flatMap(\.notes).compactMap { $0[2] }, lo = pitches.min() ?? 40, hi = max(lo + 1, pitches.max() ?? 80)
        let floor = size.height - (drums.isEmpty ? 2 : 14), unit = (floor - 8) / (hi - lo)
        for (i, p) in mel.enumerated() {
            var past = Path(), next = Path()
            for n in p.notes { guard let s = n[0], let d = n[1], let v = n[2] else { continue }; let r = CGRect(x: s * k, y: 2 + (hi - v) * unit, width: max(1.5, d * k - 0.5), height: 3); if s <= t { past.addRect(r) } else { next.addRect(r) } }
            let col = tint.marks[i % tint.marks.count]; c.fill(next, with: .color(col.opacity(0.38))); c.fill(past, with: .color(col))
        }
        var past = Path(), next = Path()
        for p in drums { for n in p.notes { guard let s = n[0], let v = n[3] else { continue }; let h = 3 + v * 7, r = CGRect(x: s * k, y: size.height - h, width: 1, height: h); if s <= t { past.addRect(r) } else { next.addRect(r) } } }
        c.fill(next, with: .color(tint.ink.opacity(0.3))); c.fill(past, with: .color(tint.ink.opacity(0.85)))
        let live = over || scrub.at != nil, w: CGFloat = live ? 4 : 2; c.fill(Path(CGRect(x: min(size.width - w, max(0, t * k - w / 2)), y: 0, width: w, height: size.height)), with: .color(tint.ink))
    }
}
/// Volume, drawn in whatever colour surrounds it.
struct Level: View {
    @Binding var value: Double
    var body: some View {
        GeometryReader { g in
            ZStack(alignment: .leading) { Rectangle().opacity(0.3).frame(height: 4); Rectangle().frame(width: g.size.width * value, height: 4); Rectangle().frame(width: 4, height: 14).offset(x: (g.size.width - 4) * value) }.frame(maxHeight: .infinity)
        }.overlay { MouseTrack(moved: { value = max(0, min(1, $0)) }) }.accessibilityElement().accessibilityLabel("Volume").accessibilityValue("\(Int(value * 100))%").accessibilityAdjustableAction { value = max(0, min(1, value + ($0 == .increment ? 0.1 : -0.1))) }
    }
}
struct Keys: View {
    @EnvironmentObject var player: Player; var ring: CGFloat = 56; var face = Color.ink, mark = Color.paper
    var body: some View {
        HStack(spacing: ring * 0.36) {
            Button { player.back() } label: { Image(systemName: "backward.end.fill") }.accessibilityLabel("Previous").help("Previous")
            Button { player.toggle() } label: { Image(systemName: player.playing ? "pause.fill" : "play.fill").font(.system(size: ring * 0.4)).offset(x: player.playing ? 0 : ring * 0.03).frame(width: ring, height: ring).background(face, in: Circle()).foregroundStyle(mark) }.accessibilityLabel(player.playing ? "Pause" : "Play")
            Button { player.skip() } label: { Image(systemName: "forward.end.fill") }.accessibilityLabel("Next").help("Next")
        }.font(.system(size: ring * 0.34)).buttonStyle(Plain(hover: nil))
    }
}
/// The stage opened out: the same record, with its score or its code running beside it.
struct ScorePane: View {
    @EnvironmentObject var nav: Nav; let track: Track, album: Album
    var body: some View {
        let t = Tint(album)
        VStack(alignment: .leading, spacing: 22) {
            HStack(spacing: 20) { tab("Notes", false); tab("Code", true); Button("Play the Keys") { withAnimation(.snappy) { nav.game = track.id } }.opacity(0.55); Spacer(); Button("Close") { withAnimation(.snappy) { nav.now = false } }.keyboardShortcut(.cancelAction) }.buttonStyle(Plain(hover: nil)).font(.ui(15, .bold))
            Group { if nav.code { CodeView(id: track.id) } else { ScoreView(tint: t) } }.frame(maxWidth: .infinity, maxHeight: .infinity)
        }.padding(.horizontal, 32).padding(.top, 40).padding(.bottom, 24).background(t.bg).foregroundStyle(t.ink)
    }
    func tab(_ n: String, _ code: Bool) -> some View { Button(n) { nav.code = code }.opacity(nav.code == code ? 1 : 0.55).accessibilityAddTraits(nav.code == code ? .isSelected : []) }
}
/// The visualiser is the score itself: every note Claude wrote, crossing a playhead as it sounds.
struct ScoreView: View {
    @EnvironmentObject var player: Player; let tint: Tint
    var body: some View { ScoreRoll(scrub: player.scrub, tint: tint) }
}
struct ScoreRoll: View {
    @EnvironmentObject var player: Player; @ObservedObject var scrub: Scrub; let tint: Tint
    var body: some View {
        // Pull the score along by hand, or click a note to hear it next.
        Roll(scrub: scrub, tint: tint).overlay { MouseTrack(player: player, cursor: .openHand) { from, x, w, start in let (px, head) = Roll.scale(w); return scrub.at == nil && abs(x - from) < 3 ? player.time + (x - head) / px : start - (x - from) / px } }
            .accessibilityElement(children: .ignore).accessibilityLabel("The notes as they play")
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
            if let a { Cover(id: a.id) } else { Color(hex: "#d1301a").overlay(Text("Nothing playing").font(.ui(15)).foregroundStyle(.white)) }
            if over || a == nil { VStack(spacing: 10) { if let tr = player.track { VStack(spacing: 1) { Text(tr.title).font(.ui(15, .medium)); Text(a?.artist ?? "").font(.ui(13)) }.lineLimit(1) }; HStack(spacing: 20) { if let tr = player.track { Heart(track: tr, size: 16) }; Keys(ring: 44, face: t.ink, mark: t.bg); if player.track != nil { Button { player.dislike() } label: { Image(systemName: "heart.slash").font(.system(size: 16)) }.buttonStyle(Plain(hover: nil)).accessibilityLabel("Not for me") } } }.padding(14).frame(maxWidth: .infinity).background(t.bg).foregroundStyle(t.ink).transition(.move(edge: .bottom)) }
        }.aspectRatio(1, contentMode: .fit).frame(minWidth: 220, maxWidth: 460).clipped().onHover { h in withAnimation(.snappy(duration: 0.2)) { over = h } }.ignoresSafeArea()
    }
}

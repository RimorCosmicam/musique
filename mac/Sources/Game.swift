import AVFoundation
import Carbon.HIToolbox
import SwiftUI

/// The keys made for a track when it was written: a lane part for each number of keys, and the special keys.
struct Chart: Codable { var version: Int, special: [Double], keys: [String: [[Double]]] }

/// One play-through. The band and the drums are separate recordings started together, so the drums can drop out alone.
@MainActor final class Game: NSObject, ObservableObject {
    enum Phase { case waiting, ready, playing, paused, done }
    enum Call: String { case perfect = "Perfect", good = "Good", miss = "Miss" }
    enum State { case coming, holding, hit, missed }
    struct Note { let t: Double, end: Double, lane: Int; var state = State.coming; var special: Bool { lane < 0 }; var long: Bool { end > t } }
    struct Score {
        var perfect = 0, good = 0, miss = 0, run = 0, longest = 0, caught = 0, late: [Double] = []
        var accuracy: Double { let n = perfect + good + miss; return n == 0 ? 1 : (Double(perfect) + 0.6 * Double(good)) / Double(n) }
    }
    static let counts = [4, 5, 6, 8], close = 0.05, near = 0.115, speeds = 1.0...9.0
    static weak var current: Game?
    private static func keep(_ v: Any, _ k: String) { if !Snapshots.testing { UserDefaults.standard.set(v, forKey: k) } }
    @Published private(set) var phase = Phase.waiting
    @Published private(set) var score = Score()
    @Published private(set) var call: Call?
    @Published private(set) var drumsOut = false
    @Published private(set) var best: Double?
    @Published private(set) var record = false
    @Published var count = UserDefaults.standard.object(forKey: "game.count") as? Int ?? 4 { didSet { Game.keep(count, "game.count"); showBest() } }
    @Published var speed = UserDefaults.standard.object(forKey: "game.speed") as? Double ?? 4 { didSet { Game.keep(speed, "game.speed") } }
    /// How far the keys run behind the recording, to make up for slow speakers. In seconds.
    @Published var offset = UserDefaults.standard.double(forKey: "game.offset") { didSet { Game.keep(offset, "game.offset") } }
    private(set) var notes: [Note] = [], round = 0, chart: Chart?
    var judged: ((Int, Call) -> Void)?, frozen: Double?
    private var id = "", band: AVAudioPlayer?, drums: AVAudioPlayer?, from = 0.0, begins = 0.0, next = 0, beat: Timer?
    private weak var player: Player?
    // Checks run at a level nobody can hear, so the drums' own volume can still be measured.
    private var level: Float { Snapshots.testing ? 0.0001 : Float((player?.volume ?? 0.8) * (player?.volume ?? 0.8)) }
    var drumLevel: Float { (drums?.volume ?? 0) / max(level, 1e-9) }
    /// How far the two recordings have drifted from each other.
    var apart: Double { guard let band, let drums, band.isPlaying, drums.isPlaying else { return 0 }; return abs(band.currentTime - drums.currentTime) }
    var specials: Int { chart?.special.count ?? 0 }
    var length: Double { band?.duration ?? 1 }

    func open(_ track: String, _ p: Player) {
        id = track; player = p; Game.current = self
        func load(_ f: String) -> AVAudioPlayer? { let a = try? AVAudioPlayer(contentsOf: Paths.track(track, f)); a?.prepareToPlay(); return a }
        chart = (try? Data(contentsOf: Paths.track(track, "chart.json"))).flatMap { try? JSONDecoder().decode(Chart.self, from: $0) }
        guard chart != nil, let b = load("band.m4a") else { phase = .waiting; return }
        band = b; drums = load("drums.m4a"); if phase == .waiting { phase = .ready }; showBest()
    }
    private var bestKey: String { "game.best.\(id).\(count)" }
    private func showBest() { best = UserDefaults.standard.object(forKey: bestKey) as? Double }

    func start() {
        guard let chart else { return }
        notes = (chart.special.map { Note(t: $0, end: $0, lane: -1) } + (chart.keys[String(count)] ?? []).filter { $0.count > 2 }.map { Note(t: $0[0], end: $0[0] + $0[2], lane: Int($0[1])) }).sorted { $0.t < $1.t }
        score = Score(); call = nil; record = false; drumsOut = false; from = 0; next = 0; round += 1; go(after: 2.2)
    }
    /// Both recordings are given the same moment to begin, a little ahead, so they stay together to the sample.
    private func go(after lead: Double) {
        guard let band else { return }; let at = band.deviceCurrentTime + lead; begins = CACurrentMediaTime() + lead
        for a in [band, drums].compactMap({ $0 }) { a.stop(); a.currentTime = from; a.volume = a === drums && drumsOut ? 0 : level; a.prepareToPlay(); a.play(atTime: at) }
        phase = .playing; beat?.invalidate()
        // Judging doesn't wait for the screen, so nothing is missed late when frames are.
        let b = Timer(timeInterval: 1 / 60, repeats: true) { [weak self] _ in MainActor.assumeIsolated { self?.update() } }; RunLoop.main.add(b, forMode: .common); beat = b
    }
    /// Where the song is at a moment on the computer's clock. During the count-in it's still before `from`.
    func time(_ host: Double = CACurrentMediaTime()) -> Double {
        if let frozen { return frozen }; guard phase == .playing else { return from - offset }
        return (host < begins ? from + host - begins : (band?.currentTime ?? 0) - (CACurrentMediaTime() - host)) - offset
    }
    func pause() { guard phase == .playing else { return }; let t = band?.currentTime ?? 0; if CACurrentMediaTime() > begins { from = t }; for i in notes.indices where notes[i].state == .holding { notes[i].state = .hit }; halt(); phase = .paused }
    func resume() { if phase == .paused { round += 1; go(after: 1.5) } }
    func setUp() { halt(); phase = .ready }
    func halt() { beat?.invalidate(); beat = nil; band?.stop(); drums?.stop() }

    func press(_ lane: Int, at host: Double) {
        guard phase == .playing else { return }; let t = time(host)
        // The earliest key still waiting in this lane, if it's close enough to be the one that was meant.
        var i = next; while i < notes.count, notes[i].t < t + Game.near { if notes[i].lane == lane, notes[i].state == .coming, abs(notes[i].t - t) <= Game.near { return hit(i, t) }; i += 1 }
    }
    private func hit(_ i: Int, _ t: Double) {
        let d = t - notes[i].t; score.late.append(d); notes[i].state = notes[i].long ? .holding : .hit
        if notes[i].special { score.caught += 1; setDrums(true) }
        mark(i, abs(d) <= Game.close ? .perfect : .good)
    }
    func release(_ lane: Int, at host: Double) {
        guard phase == .playing else { return }; let t = time(host)
        for i in next..<notes.count where notes[i].state == .holding && notes[i].lane == lane { let kept = t > notes[i].end - 0.15; notes[i].state = kept ? .hit : .missed; mark(i, kept ? .perfect : .miss) }
    }
    private func mark(_ i: Int, _ c: Call) {
        switch c { case .perfect: score.perfect += 1; case .good: score.good += 1; case .miss: score.miss += 1 }
        score.run = c == .miss ? 0 : score.run + 1; score.longest = max(score.longest, score.run); call = c; judged?(i, c)
    }
    private func setDrums(_ on: Bool) { if drumsOut == on { drumsOut = !on }; drums?.setVolume(on ? level : 0, fadeDuration: on ? 0.01 : 0.05) }
    /// Called for every frame: lets keys go by, finishes held ones, and ends the song.
    func update() {
        guard phase == .playing else { return }; let t = time()
        var i = next
        while i < notes.count, notes[i].t < t {
            if notes[i].state == .coming, t > notes[i].t + Game.near { notes[i].state = .missed; if notes[i].special { setDrums(false) }; mark(i, .miss) }
            if notes[i].state == .holding, t >= notes[i].end { notes[i].state = .hit; mark(i, .perfect) }
            if i == next, notes[i].state == .hit || notes[i].state == .missed { next += 1 }; i += 1
        }
        if let band, band.volume != level { band.volume = level; if !drumsOut { drums?.volume = level } }
        if CACurrentMediaTime() > begins + 0.5, band?.isPlaying != true { finish() }
    }
    private func finish() {
        halt(); for i in notes.indices where notes[i].state == .coming { notes[i].state = .missed; score.miss += 1 }
        record = score.accuracy > (best ?? 0); if record { best = score.accuracy; Game.keep(score.accuracy, bestKey) }
        phase = .done; if !Snapshots.testing { player?.engine.send("played", ["id": id, "done": true]) }
    }
    /// How late the keys were pressed on average, once there's enough to go by. Early is negative.
    var lateness: Double? { let l = score.late.sorted(); guard l.count > 20 else { return nil }; let m = l[l.count / 2]; return abs(m) > 0.012 ? m : nil }

    func settled() { score.late = [] }

    /// Puts the game at a moment without playing it, for drawing.
    func pose(_ t: Double, out: Bool, done: Bool = false) { start(); halt(); frozen = t; for i in notes.indices where notes[i].t < t { notes[i].state = .hit }; score = Score(perfect: 212, good: 31, miss: 4, run: 58, longest: 121, caught: out ? 7 : 8, late: Array(repeating: 0.03, count: 40)); call = .perfect; drumsOut = out; if done { phase = .done; record = true; best = score.accuracy } }

    // Keys are found by where they are on the keyboard, and labelled with what's printed on them.
    static func codes(_ n: Int) -> [UInt16] { switch n { case 4: [2, 3, 38, 40]; case 5: [2, 3, 38, 40, 37]; case 6: [1, 2, 3, 38, 40, 37]; default: [0, 1, 2, 3, 38, 40, 37, 41] } }
    static func label(_ code: UInt16) -> String {
        guard let src = TISCopyCurrentKeyboardLayoutInputSource()?.takeRetainedValue(), let p = TISGetInputSourceProperty(src, kTISPropertyUnicodeKeyLayoutData) else { return [0: "A", 1: "S", 2: "D", 3: "F", 38: "J", 40: "K", 37: "L", 41: ";"][code] ?? "?" }
        let data = Unmanaged<CFData>.fromOpaque(p).takeUnretainedValue() as Data; var dead: UInt32 = 0, n = 0, c = [UniChar](repeating: 0, count: 4)
        let e = data.withUnsafeBytes { UCKeyTranslate($0.bindMemory(to: UCKeyboardLayout.self).baseAddress!, code, UInt16(kUCKeyActionDisplay), 0, UInt32(LMGetKbdType()), OptionBits(kUCKeyTranslateNoDeadKeysBit), &dead, 4, &n, &c) }
        return e == noErr && n > 0 ? String(utf16CodeUnits: c, count: n).uppercased() : "?"
    }
}

/// The sleeve's colours turned inside out: its dark becomes the board, its background the keys, its accent the special keys.
struct Board {
    let slab: NSColor, key: NSColor, special: NSColor
    init(_ a: Album) {
        let t = Tint(a); slab = NSColor(t.ink).usingColorSpace(.sRGB)!; key = NSColor(t.bg).usingColorSpace(.sRGB)!
        let s = slab, k = key; func gap(_ c: NSColor) -> Double { min(Tint.ratio(c, s), Tint.ratio(c, k) * 1.5) }
        let own = a.palette.dropFirst().map { NSColor(Color(hex: $0)).usingColorSpace(.sRGB)! }.filter { gap($0) >= 1.9 }, spare = ["#ff4a2e", "#ffc928", "#22a7f0", "#ff7ab8"].map { NSColor(Color(hex: $0)).usingColorSpace(.sRGB)! }
        special = own.max { gap($0) < gap($1) } ?? spare.max { gap($0) < gap($1) }!
    }
}
struct Gear: NSViewRepresentable {
    @ObservedObject var game: Game; let board: Board
    func makeNSView(context: Context) -> GearView { GearView(game, board) }
    func updateNSView(_ v: GearView, context: Context) { v.changed() }
    static func lane(_ n: Int) -> CGFloat { [4: 86, 5: 78, 6: 70, 8: 58][n] ?? 70 }
}
/// The board. Core Animation slides the keys down, so they keep an even pace; this only adds, removes and lights them.
final class GearView: NSView {
    private let game: Game, board: Board, slide = CALayer(), field = CALayer(), glow: [CALayer], rails = [CALayer(), CALayer()], count: Int, codes: [UInt16]
    private var shown: [Int: CALayer] = [:], next = 0, link: CADisplayLink?, from = 0.0, since = 0.0, round = -1, speed = 0.0, size = CGSize.zero, down = Set<UInt16>()
    static let rail: CGFloat = 8
    private var px: CGFloat { game.speed * 160 }
    private var line: CGFloat { bounds.height - 112 }
    private var wide: CGFloat { (bounds.width - Self.rail * 2) / CGFloat(count) }

    init(_ g: Game, _ b: Board) {
        game = g; board = b; count = g.count; codes = Game.codes(g.count); glow = codes.map { _ in CALayer() }; super.init(frame: .zero); wantsLayer = true
        let still: [String: CAAction] = ["position": NSNull(), "bounds": NSNull(), "sublayers": NSNull(), "transform": NSNull(), "backgroundColor": NSNull()]
        for l in [slide, field] + rails { l.anchorPoint = .zero; l.actions = still }; for l in glow { l.anchorPoint = .zero; l.actions = still; l.backgroundColor = b.key.withAlphaComponent(0.2).cgColor; l.opacity = 0; layer?.addSublayer(l) }
        field.masksToBounds = true; field.addSublayer(slide); layer?.addSublayer(field); rails.forEach { layer?.addSublayer($0) }
        g.judged = { [weak self] i, c in self?.judged(i, c) }
    }
    required init?(coder: NSCoder) { nil }
    override var isFlipped: Bool { true }
    override var acceptsFirstResponder: Bool { true }
    override func viewDidMoveToWindow() {
        link?.invalidate(); link = nil; NotificationCenter.default.removeObserver(self); guard let window else { return }
        window.makeFirstResponder(self); link = displayLink(target: self, selector: #selector(tick(_:))); link?.add(to: .main, forMode: .common)
        NotificationCenter.default.addObserver(self, selector: #selector(left), name: NSWindow.didResignKeyNotification, object: window)
    }
    @objc private func left() { game.pause() }
    @objc private func tick(_ l: CADisplayLink) { frame() }
    func changed() { if game.phase == .playing, window?.firstResponder !== self { window?.makeFirstResponder(self) }; rail(); frame() }
    private func rail() { let c = game.drumsOut ? board.key.withAlphaComponent(0.18).cgColor : board.special.cgColor; quietly { rails.forEach { $0.backgroundColor = c } } }
    private func quietly(_ f: () -> Void) { CATransaction.begin(); CATransaction.setDisableActions(true); f(); CATransaction.commit() }

    override func layout() {
        super.layout(); guard bounds.size != size else { return }; size = bounds.size
        quietly {
            field.frame = CGRect(x: Self.rail, y: 0, width: bounds.width - Self.rail * 2, height: bounds.height - 92)
            for (i, l) in glow.enumerated() { l.frame = CGRect(x: Self.rail + CGFloat(i) * wide, y: 0, width: wide, height: line) }
            rails[0].frame = CGRect(x: 0, y: 0, width: Self.rail, height: bounds.height); rails[1].frame = CGRect(x: bounds.width - Self.rail, y: 0, width: Self.rail, height: bounds.height)
        }
        round = -1; rail(); needsDisplay = true; frame()
    }
    private func rect(_ n: Game.Note, from t: Double? = nil) -> CGRect {
        let start = t ?? n.t, h: CGFloat = n.special ? 22 : 16, y = -CGFloat(n.end) * px - h / 2, b = -CGFloat(start) * px + h / 2
        return n.special ? CGRect(x: 0, y: y, width: wide * CGFloat(count), height: h) : CGRect(x: CGFloat(n.lane) * wide + 3, y: y, width: wide - 6, height: max(h, b - y))
    }
    private func color(_ n: Game.Note) -> NSColor { n.special ? board.special : (n.lane < count / 2 ? n.lane : count - 1 - n.lane) % 2 == 0 ? board.key : board.key.blended(withFraction: 0.32, of: board.slab)! }
    private func frame() {
        guard bounds.width > 1, !Snapshots.drawing else { return }; game.update(); let t = game.time(), host = CACurrentMediaTime(), run = game.phase == .playing
        if round != game.round || speed != game.speed { round = game.round; speed = game.speed; next = 0; since = 0; quietly { shown.values.forEach { $0.removeFromSuperlayer() }; shown = [:] } }
        if run, since == 0 || abs(from + host - since - t) > 0.012 {
            from = t; since = host
            quietly { let a = CABasicAnimation(keyPath: "transform.translation.y"), y = line + t * px; slide.transform = CATransform3DMakeTranslation(0, y, 0); a.fromValue = y; a.toValue = y + 900 * px; a.duration = 900; a.beginTime = slide.convertTime(host, from: nil); a.timingFunction = CAMediaTimingFunction(name: .linear); a.preferredFrameRateRange = CAFrameRateRange(minimum: 60, maximum: 120, preferred: 120); slide.add(a, forKey: "slide") }
        } else if !run, since != 0 { since = 0; quietly { slide.removeAnimation(forKey: "slide"); slide.transform = CATransform3DMakeTranslation(0, line + t * px, 0) } }
        quietly {
            let far = t + Double(line / px) + 0.6
            while next < game.notes.count, game.notes[next].t < far { let n = game.notes[next]; if n.state == .coming || n.state == .holding { let l = CALayer(); l.frame = rect(n); l.backgroundColor = color(n).cgColor; slide.addSublayer(l); shown[next] = l }; next += 1 }
            for (i, l) in shown { let n = game.notes[i]; if n.end < t - 0.6 { l.removeFromSuperlayer(); shown[i] = nil } else if n.state == .holding { l.frame = rect(n, from: max(n.t, min(n.end, t))) } }
        }
    }
    private func judged(_ i: Int, _ c: Game.Call) {
        let n = game.notes[i]
        quietly {
            if c == .miss { shown[i]?.opacity = 0.3 } else if n.state == .hit { shown[i]?.removeFromSuperlayer(); shown[i] = nil }
            guard c != .miss, NSWorkspace.shared.accessibilityDisplayShouldReduceMotion == false else { return }
            let b = CALayer(), w = n.special ? wide * CGFloat(count) : wide; b.frame = CGRect(x: Self.rail + (n.special ? 0 : CGFloat(n.lane) * wide), y: line - 24, width: w, height: 48); b.backgroundColor = color(n).cgColor; b.opacity = 0; layer?.addSublayer(b)
            let fade = CABasicAnimation(keyPath: "opacity"); fade.fromValue = c == .perfect ? 0.9 : 0.5; fade.toValue = 0; let thin = CABasicAnimation(keyPath: "transform.scale.y"); thin.fromValue = 1; thin.toValue = 0.1; let g = CAAnimationGroup(); g.animations = [fade, thin]; g.duration = 0.2; b.add(g, forKey: nil)
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.25) { b.removeFromSuperlayer() }
        }
    }
    override func keyDown(with e: NSEvent) {
        if e.modifierFlags.contains(.command) { return super.keyDown(with: e) }; if e.isARepeat { return }
        switch e.keyCode {
        case 53: game.pause()
        case 126: game.speed = min(Game.speeds.upperBound, game.speed + 0.5)
        case 125: game.speed = max(Game.speeds.lowerBound, game.speed - 0.5)
        case 49: down.insert(49); game.press(-1, at: e.timestamp)
        default: if let i = codes.firstIndex(of: e.keyCode) { down.insert(e.keyCode); quietly { glow[i].opacity = 1 }; game.press(i, at: e.timestamp) }
        }
    }
    override func keyUp(with e: NSEvent) { down.remove(e.keyCode); if let i = codes.firstIndex(of: e.keyCode) { quietly { glow[i].opacity = 0 }; game.release(i, at: e.timestamp) } }
    override func draw(_ dirty: NSRect) {
        guard let c = NSGraphicsContext.current?.cgContext else { return }; let w = wide, h = bounds.height
        func fill(_ r: CGRect, _ k: NSColor) { c.setFillColor(k.cgColor); c.fill(r) }
        func text(_ s: String, _ r: CGRect, _ size: CGFloat, _ k: NSColor) { let a: [NSAttributedString.Key: Any] = [.font: NSFont(name: Font.Cut.bold.rawValue, size: size) ?? .boldSystemFont(ofSize: size), .foregroundColor: k], z = (s as NSString).size(withAttributes: a); (s as NSString).draw(at: CGPoint(x: r.midX - z.width / 2, y: r.midY - z.height / 2), withAttributes: a) }
        fill(bounds, board.slab); for i in 1..<count { fill(CGRect(x: Self.rail + CGFloat(i) * w - 0.5, y: 0, width: 1, height: h - 92), board.key.withAlphaComponent(0.16)) }
        fill(CGRect(x: Self.rail, y: line - 1.5, width: w * CGFloat(count), height: 3), board.key)
        for (i, k) in codes.enumerated() { let r = CGRect(x: Self.rail + CGFloat(i) * w + 3, y: h - 84, width: w - 6, height: 42); fill(r, color(Game.Note(t: 0, end: 0, lane: i))); text(Game.label(k), r, 18, board.slab) }
        let s = CGRect(x: Self.rail + 3, y: h - 36, width: w * CGFloat(count) - 6, height: 26); fill(s, board.special); text("Space", s, 13, Tint.ratio(board.special, board.slab) > Tint.ratio(board.special, .white) ? board.slab : .white)
        guard Snapshots.drawing else { return } // `--snapshots` captures views, not layers
        for x in [0, bounds.width - Self.rail] { fill(CGRect(x: x, y: 0, width: Self.rail, height: h), game.drumsOut ? board.key.withAlphaComponent(0.18) : board.special) }
        c.saveGState(); c.clip(to: field.frame); c.translateBy(x: Self.rail, y: line + game.time() * px); for n in game.notes where n.state == .coming { fill(rect(n), color(n)) }; c.restoreGState()
    }
}

/// The whole window while playing: the sleeve and the score of the game on the left, the board on the right.
struct GamePane: View {
    @EnvironmentObject var engine: Engine; @EnvironmentObject var player: Player; @EnvironmentObject var nav: Nav
    @StateObject var game: Game; let track: Track, album: Album; @State private var was = false
    @MainActor init(track: Track, album: Album, game: Game? = nil) { self.track = track; self.album = album; _game = StateObject(wrappedValue: game ?? Game()) }
    var body: some View {
        let t = Tint(album), b = Board(album)
        GeometryReader { g in let side = min(400, max(296, g.size.width * 0.325)), art = min(side, g.size.height - 330)
            HStack(spacing: 0) {
                VStack(alignment: .leading, spacing: 0) {
                    Cover(id: album.id).frame(width: art, height: art).grayscale(game.drumsOut ? 1 : 0).animation(.easeOut(duration: 0.15), value: game.drumsOut).padding(.leading, art < side - 1 ? 22 : 0).padding(.top, 34)
                    VStack(alignment: .leading, spacing: 0) {
                        Text(track.title).font(.ui(31, .show)).lineSpacing(-5).lineLimit(2).minimumScaleFactor(0.6).fixedSize(horizontal: false, vertical: true)
                        Text(album.artist).font(.ui(15, .medium)).padding(.top, 3); Spacer(minLength: 12)
                        if game.phase == .playing || game.phase == .paused { tally }
                    }.padding(.horizontal, 22).padding(.top, 14).padding(.bottom, 22)
                }.frame(width: side, height: g.size.height, alignment: .topLeading)
                ZStack {
                    switch game.phase {
                    case .waiting: waiting
                    case .ready: ready(t)
                    case .playing, .paused: playing(t, b)
                    case .done: done(t)
                    }
                }.frame(maxWidth: .infinity, maxHeight: .infinity)
            }
        }.background(t.bg).foregroundStyle(t.ink)
        .onAppear { if game.frozen == nil { was = player.playing; if was { player.toggle() }; player.held = { [weak game] in game?.pause() }; game.open(track.id, player); if game.phase == .waiting { engine.send("keys", ["id": track.id]) } } }
        .onChange(of: track.keys) { if game.phase == .waiting { game.open(track.id, player) } }
        .onDisappear { game.halt(); player.held = nil; if was { player.toggle() } }
    }
    private func close() { withAnimation(.snappy) { nav.game = nil } }
    private var tally: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(game.score.accuracy.formatted(.percent.precision(.fractionLength(1)))).font(.ui(44, .show)).monospacedDigit()
            Text(game.drumsOut ? "The drums are out. Catch the next special key to bring them back." : game.specials == 0 ? "This track has no drums, so it has no special keys." : "Drums are in. \(game.score.caught) special \(game.score.caught == 1 ? "key" : "keys") caught.").font(.ui(14, .medium)).fixedSize(horizontal: false, vertical: true).frame(height: 40, alignment: .topLeading)
            Text("Esc pauses. Up and down arrows change the speed.").font(.ui(13)).opacity(0.85)
        }
    }
    private var waiting: some View {
        VStack(alignment: .leading, spacing: 14) {
            Title(track.keysFailed == true ? "Couldn't make the keys" : "Making the keys", 44)
            Text(track.keysFailed == true ? "Something in this track's score got in the way." : "This track is getting its drums on their own and its keys. It takes a few seconds, or longer if others are ahead of it.").font(.ui(15)).frame(maxWidth: 380, alignment: .leading)
            HStack(spacing: 18) { if track.keysFailed == true { Button("Try Again") { engine.send("keys", ["id": track.id]) } }; Button("Close", action: close).keyboardShortcut(.cancelAction) }.buttonStyle(Plain(hover: nil)).font(.ui(15, .bold))
        }
    }
    private func ready(_ t: Tint) -> some View {
        VStack(alignment: .leading, spacing: 24) {
            Title("Play the keys", 58)
            HStack(spacing: 10) { ForEach(Game.counts, id: \.self) { n in let on = game.count == n
                Button { game.count = n } label: { Text("\(n)").font(.ui(28, .show)).frame(width: 62, height: 56).foregroundStyle(on ? t.bg : t.ink).background { if on { t.ink } else { Rectangle().strokeBorder(lineWidth: 2) } } }.buttonStyle(Plain(hover: nil)).accessibilityLabel("\(n) keys").accessibilityAddTraits(on ? .isSelected : [])
            } }
            VStack(alignment: .leading, spacing: 8) {
                HStack(spacing: 5) { ForEach(Array(Game.codes(game.count).enumerated()), id: \.offset) { _, c in Text(Game.label(c)).font(.ui(15, .bold)).frame(width: 34, height: 34).background(t.ink).foregroundStyle(t.bg) } }
                Text("Space plays the wide special keys. Miss one and the drums drop out until you catch another.").font(.ui(15)).frame(maxWidth: 400, alignment: .leading).fixedSize(horizontal: false, vertical: true)
            }
            VStack(alignment: .leading, spacing: 8) {
                step("Speed", game.speed.formatted(), { game.speed = max(Game.speeds.lowerBound, game.speed - 0.5) }, { game.speed = min(Game.speeds.upperBound, game.speed + 0.5) })
                step("Timing", "\(Int((game.offset * 1000).rounded())) ms", { game.offset = max(-0.3, game.offset - 0.005) }, { game.offset = min(0.5, game.offset + 0.005) }).help("Raise this if the keys arrive before the sound, as with wireless headphones")
            }
            HStack(spacing: 20) { Button("Start") { game.start() }.buttonStyle(Solid(fill: t.ink, text: t.bg, size: 18)).keyboardShortcut(.defaultAction); Button("Close", action: close).buttonStyle(Plain(hover: nil)).font(.ui(15, .bold)).keyboardShortcut(.cancelAction); if let s = game.best { Text("Your best: \(s.formatted(.percent.precision(.fractionLength(1))))").font(.ui(14, .medium)) } }
        }.padding(.horizontal, 32)
    }
    private func step(_ n: String, _ v: String, _ less: @escaping () -> Void, _ more: @escaping () -> Void) -> some View {
        HStack(spacing: 6) { Text(n).font(.ui(15, .medium)).frame(width: 70, alignment: .leading); Button(action: less) { Image(systemName: "minus").frame(width: 28, height: 28) }.accessibilityLabel("Less \(n.lowercased())"); Text(v).font(.ui(15, .bold)).monospacedDigit().frame(width: 64); Button(action: more) { Image(systemName: "plus").frame(width: 28, height: 28) }.accessibilityLabel("More \(n.lowercased())") }.font(.system(size: 13, weight: .bold)).buttonStyle(Plain(hover: nil)).buttonRepeatBehavior(.enabled)
    }
    private func playing(_ t: Tint, _ b: Board) -> some View {
        ZStack {
            Gear(game: game, board: b).frame(width: Gear.lane(game.count) * CGFloat(game.count) + GearView.rail * 2)
            VStack(spacing: -6) { if game.score.run > 1 { Text("\(game.score.run)").font(.ui(64, .show)).monospacedDigit() }; if let c = game.call { Text(c.rawValue).font(.ui(20, .show)) } }.foregroundStyle(Color(nsColor: b.key)).opacity(0.75).offset(y: -110).allowsHitTesting(false).accessibilityHidden(true)
            if game.phase == .paused {
                VStack(spacing: 18) { Title("Paused", 44); Button("Carry On") { game.resume() }.buttonStyle(Solid(fill: t.ink, text: t.bg, size: 17)).keyboardShortcut(.defaultAction); HStack(spacing: 20) { Button("Start Over") { game.start() }; Button("Change Keys") { game.setUp() }; Button("Close", action: close) }.buttonStyle(Plain(hover: nil)).font(.ui(15, .bold)).fixedSize() }.padding(30).background(t.bg)
            }
        }
    }
    private func done(_ t: Tint) -> some View {
        let s = game.score
        return VStack(alignment: .leading, spacing: 22) {
            VStack(alignment: .leading, spacing: 0) { Text(s.accuracy.formatted(.percent.precision(.fractionLength(1)))).font(.ui(96, .show)).monospacedDigit(); Text(game.record ? "Your best with \(game.count) keys" : "Your best with \(game.count) keys is \((game.best ?? 0).formatted(.percent.precision(.fractionLength(1))))").font(.ui(16, .bold)) }
            Grid(alignment: .leading, horizontalSpacing: 24, verticalSpacing: 6) {
                line("Perfect", "\(s.perfect)"); line("Good", "\(s.good)"); line("Missed", "\(s.miss)"); line("Longest run", "\(s.longest)"); if game.specials > 0 { line("Special keys", "\(s.caught) of \(game.specials)") }
            }.font(.ui(16, .medium))
            if let l = game.lateness { HStack(spacing: 14) { Text("You pressed about \(Int(abs(l) * 1000)) ms \(l > 0 ? "late" : "early").").font(.ui(14)); Button("Shift the Keys to Match") { game.offset = max(-0.3, min(0.5, game.offset + l)); game.settled() }.buttonStyle(Plain(hover: nil)).font(.ui(14, .bold)) } }
            HStack(spacing: 20) { Button("Play Again") { game.start() }.buttonStyle(Solid(fill: t.ink, text: t.bg, size: 17)).keyboardShortcut(.defaultAction); Button("Change Keys") { game.setUp() }; Button("Close", action: close).keyboardShortcut(.cancelAction) }.buttonStyle(Plain(hover: nil)).font(.ui(15, .bold))
        }.padding(.horizontal, 32)
    }
    private func line(_ n: String, _ v: String) -> some View { GridRow { Text(n); Text(v).font(.ui(16, .bold)).monospacedDigit() } }
}

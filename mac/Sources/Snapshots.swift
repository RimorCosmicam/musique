import SwiftUI

/// `Musique --snapshots <folder>` draws each screen to a PNG without opening a window or making a sound.
@MainActor enum Snapshots {
    nonisolated static let testing = CommandLine.arguments.contains { $0 == "--snapshots" || $0 == "--check" }
    /// `Musique --check` starts the engine, loads the library and plays through a track change, silently and without a window.
    static func check() {
        NSApplication.shared.setActivationPolicy(.prohibited); let m = Model.shared, e = m.engine, p = m.player
        func wait(_ what: String, _ s: Double, _ ok: () -> Bool) { let end = Date().addingTimeInterval(s); while !ok(), Date() < end { RunLoop.main.run(until: Date().addingTimeInterval(0.05)) }; let good = ok(); print(good ? "ok  " : "FAIL", what); if !good { e.stop(); exit(1) } }
        Task { await e.run() }
        wait("the app starts its engine and reads the library", 20) { e.lib != nil && e.ready.count > 1 }
        p.cue(e.ready[0].id, at: 0); let first = p.id; p.toggle(); wait("a track plays", 5) { p.playing && p.time > 0.4 }
        p.seek(p.length - 1); wait("the next one follows by itself", 6) { p.id != first && p.playing && p.time > 0.4 }
        p.toggle(); let at = p.time; RunLoop.main.run(until: Date().addingTimeInterval(0.4)); print(!p.playing && abs(p.time - at) < 0.05 ? "ok   pause holds its place" : "FAIL pause")
        // Real mouse events, sent to the whole window. It's transparent, off screen and never takes focus.
        final class Hidden: NSWindow { override var canBecomeKey: Bool { true }; override var isKeyWindow: Bool { true } }
        let host = NSHostingView(rootView: RootView().wired()), win = Hidden(contentRect: NSRect(x: -6000, y: -6000, width: 1200, height: 800), styleMask: [.borderless], backing: .buffered, defer: false); win.contentView = host; win.isReleasedWhenClosed = false; win.alphaValue = 0; win.orderBack(nil)
        func rest(_ s: Double = 0.15) { RunLoop.main.run(until: Date().addingTimeInterval(s)) }
        func mouse(_ xs: [CGFloat], y: CGFloat, held: () -> Void = {}) {
            func send(_ k: NSEvent.EventType, _ x: CGFloat) { win.sendEvent(NSEvent.mouseEvent(with: k, location: NSPoint(x: x, y: y), modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: win.windowNumber, context: nil, eventNumber: 0, clickCount: 1, pressure: 1)!); rest(0.06) }
            send(.leftMouseDown, xs[0]); xs.dropFirst().forEach { send(.leftMouseDragged, $0) }; held(); send(.leftMouseUp, xs.last!); rest()
        }
        func check(_ what: String, _ good: Bool) { print(good ? "ok  " : "FAIL", what, String(format: "(%.1f of %.0f s)", p.time, p.length)) }
        // The timelines are found where they really are, so a change of layout can't fool the test.
        func pad(_ right: Bool) -> NSRect { var all: [NSRect] = []; func walk(_ v: NSView) { if v is MouseTrack.Pad { all.append(v.convert(v.bounds, to: nil)) }; v.subviews.forEach(walk) }; walk(host); return (right ? all.max { $0.maxX < $1.maxX } : all.filter { $0.height > 20 }.min { $0.minX < $1.minX }) ?? .zero }
        p.seek(5); rest(1); let strip = pad(false), bar = strip.midY; func x(_ f: CGFloat) -> CGFloat { strip.minX + strip.width * f }
        mouse([x(0.5)], y: bar); check("clicking the timeline jumps", abs(p.time / p.length - 0.5) < 0.02)
        let mid = p.time; mouse([x(0.5), x(0.6), x(0.7), x(0.85)], y: bar) { check("the music waits while dragging the timeline", abs(p.time - mid) < 0.05) }; check("dragging the timeline seeks", abs(p.time / p.length - 0.85) < 0.02)
        m.nav.now = true; p.seek(40); rest(1.2); let roll = pad(true), y = roll.midY, l = roll.minX + roll.width * 0.5
        mouse([l + 200, l + 150, l + 100, l], y: y); check("pulling the notes left goes forward", p.time > 41 && p.time < 44)
        p.seek(40); rest(0.6); mouse([l, l + 100, l + 200], y: y); check("pulling them right goes back", p.time > 36 && p.time < 39)
        p.seek(40); rest(0.6); mouse([l + 60], y: y); check("clicking a note goes to it", p.time > 42 && p.time < 46)
        p.toggle(); rest(0.5); p.seek(40); rest(0.3); let plain = pad(false); mouse([0.4, 0.6, 0.68].map { plain.minX + plain.width * $0 }, y: plain.midY); check("the plain bar seeks while the score is open, and it keeps playing", p.playing && abs(p.time / p.length - 0.68) < 0.03)
        // The big score: where it's drawn against where the music is, including while the app is blocked.
        func find(_ v: NSView) -> RollView? { (v as? RollView) ?? v.subviews.lazy.compactMap(find).first }
        if let r = find(host) {
            p.seek(30); for _ in 0..<20 { r.follow(); rest(0.02) }; let begun = r.starts; var off: [Double] = [], lead: [Double] = []
            for i in 0..<300 { if i % 60 == 59 { Thread.sleep(forTimeInterval: 0.12) } else { rest(1 / 120) }; CATransaction.flush(); let s = r.shown, now = CACurrentMediaTime(); off.append(abs(s - p.time)); lead.append(s - now); if i % 2 == 0 { r.follow() } }
            check(String(format: "the big score glides: %.1f ms of wobble, at most %.0f ms from the music, %d restarts", (lead.max()! - lead.min()!) * 1000, off.max()! * 1000, r.starts - begun), lead.max()! - lead.min()! < 0.008 && off.max()! < 0.05 && r.starts == begun)
        } else { check("the big score is there", false) }
        e.stop(); exit(0)
    }
    static func run(_ dir: String) {
        let app = NSApplication.shared; app.setActivationPolicy(.prohibited)
        let m = Model.shared
        guard let d = try? Data(contentsOf: URL(string: "http://localhost:\(Engine.port)/api/state")!), let l = try? JSONDecoder().decode(Library.self, from: d) else { print("The engine isn't running"); exit(1) }
        m.engine.set(l)
        func shot(_ name: String, _ w: CGFloat, _ h: CGFloat, dark: Bool, _ v: some View) {
            let host = NSHostingView(rootView: v.wired()); let win = NSWindow(contentRect: NSRect(x: 0, y: 0, width: w, height: h), styleMask: [.borderless], backing: .buffered, defer: false); win.appearance = NSAppearance(named: dark ? .darkAqua : .aqua); win.contentView = host; host.frame = NSRect(x: 0, y: 0, width: w, height: h)
            RunLoop.main.run(until: Date().addingTimeInterval(0.7)); host.layoutSubtreeIfNeeded()
            guard let rep = host.bitmapImageRepForCachingDisplay(in: host.bounds) else { return }; host.cacheDisplay(in: host.bounds, to: rep); try? rep.representation(using: .png, properties: [:])?.write(to: URL(fileURLWithPath: "\(dir)/\(name).png")); win.contentView = nil
        }
        m.player.restore(); shot("home", 1240, 820, dark: false, RootView()); shot("home-dark", 1240, 820, dark: true, RootView())
        m.nav.page = .albums; m.nav.album = l.albums.last?.id; shot("album", 1200, 800, dark: true, RootView())
        m.nav.page = .bands; shot("bands", 1200, 800, dark: false, RootView()); m.nav.page = .songs; shot("songs", 1200, 800, dark: false, RootView())
        m.player.cue(m.engine.ready.first?.id, at: 40); m.nav.side = .talk; m.nav.page = .playlists; shot("playlists", 1200, 800, dark: false, RootView())
        m.nav.list = m.engine.playlists.first?.id; m.nav.side = .next; shot("playlist", 1200, 800, dark: true, RootView())
        m.nav.now = true; shot("now", 1200, 800, dark: true, RootView()); shot("now-small", 860, 640, dark: false, RootView()); m.nav.code = true; shot("code", 900, 640, dark: true, RootView())
        shot("mini", 280, 280, dark: true, MiniPlayer(over: true)); shot("settings", 520, 560, dark: false, SettingsView()); m.nav.regenre = true; shot("genres", 1200, 800, dark: true, RootView())
        // A made-up track being written, to see the live tile.
        m.nav.regenre = false; m.nav.now = false; m.nav.side = nil; m.nav.page = .home; m.nav.code = false
        if let t = l.tracks.first(where: { !$0.ready }) { m.engine.jobs.all = [Job(id: "x", kind: "track", genre: nil, brief: nil, stage: "writing", trackId: t.id, notes: 412, code: (0..<30).map { "bass: G2:1.5 D2:.5 | A2:1 | \($0)" }.joined(separator: "\n"))] }
        // Onboarding as someone new would meet it.
        var n = l; n.settings.onboarded = false; n.auth = Auth(installed: false, signedIn: false, account: nil, plan: nil, step: nil, problem: "", plans: true)
        func new(_ name: String, _ f: (inout Library) -> Void) { var c = n; f(&c); m.engine.set(c); shot(name, 1200, 800, dark: true, RootView()) }
        new("on1-install") { _ in }; new("on2-installing") { $0.auth.step = "installing" }; new("on3-signin") { $0.auth.installed = true }
        new("on4-waiting") { $0.auth.installed = true; $0.auth.step = "signing" }; new("on5-problem") { $0.auth.installed = true; $0.auth.problem = "The free Claude plan doesn't include Claude Code. Use a paid plan or a Console account." }
        new("on6-shared") { $0.auth.installed = true; $0.auth.plans = false }
        let qs = (try? Data(contentsOf: URL(fileURLWithPath: dir + "/questions.json"))).flatMap { try? JSONDecoder().decode([Pending.Q].self, from: $0) } ?? [.init(q: "Where is this playing in your head?", options: ["an empty ferry at noon", "a kitchen at 3 am", "a parade that got lost"]), .init(q: "What should you notice first?", options: ["a tune you can hum", "the drums", "one odd sound"]), .init(q: "What would spoil it?", options: ["too sweet", "too busy", "too predictable"])]
        new("on7-asking") { $0.auth.installed = true; $0.auth.signedIn = true; $0.auth.step = "asking" }
        new("on8-questions") { $0.auth.installed = true; $0.auth.signedIn = true; $0.pending = Pending(id: "a", kind: "genres", request: "", questions: qs) }
        var t = l; t.pending = Pending(id: "b", kind: "talk", request: "", questions: qs); t.chat = [ChatLine(who: "you", text: "Something for a night drive", did: nil, at: 1), ChatLine(who: "claude", text: "Love it. Three things first.", did: nil, at: 2)]
        m.engine.set(t); m.nav.side = .talk; shot("talk-questions", 1200, 800, dark: false, RootView()); m.nav.side = nil; m.engine.set(l)
        m.nav.page = .home; m.nav.now = false; m.nav.band = l.albums.last?.artist; shot("band", 1200, 800, dark: true, RootView()); m.nav.band = l.albums.first?.artist; shot("band-light", 820, 700, dark: false, RootView())
        m.nav.making = .choose; shot("new-album", 1200, 800, dark: false, RootView()); m.nav.making = .asking(l.albums.last?.artist); shot("new-album-wait", 1200, 800, dark: true, RootView())
        var w = l; w.pending = Pending(id: "c", kind: "album", request: "", artist: l.albums.last?.artist, questions: qs); m.engine.set(w); shot("new-album-questions", 1200, 800, dark: true, RootView()); m.nav.making = nil; m.nav.band = nil; m.engine.set(l)
        var c = l; c.auth.account = "console"; c.spent = 1.84; m.engine.set(c); shot("settings-console", 520, 620, dark: false, SettingsView()); m.engine.set(l)
        shot("writing", 860, 640, dark: false, RootView())
        exit(0)
    }
}

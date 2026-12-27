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
        p.toggle(); let at = p.time; RunLoop.main.run(until: Date().addingTimeInterval(0.4)); print(!p.playing && abs(p.time - at) < 0.05 ? "ok   pause holds its place" : "FAIL pause"); e.stop(); exit(0)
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
        shot("play", 1200, 800, dark: true, RootView())
        m.nav.page = .collection; m.nav.album = l.albums.last?.id; shot("album", 1200, 800, dark: true, RootView())
        m.nav.songs = true; shot("songs", 1200, 800, dark: false, RootView())
        m.player.cue(m.engine.ready.first?.id, at: 40); m.nav.side = .talk; m.nav.page = .playlists; shot("playlists", 1200, 800, dark: false, RootView())
        m.nav.list = m.engine.playlists.first?.id; m.nav.side = .next; shot("playlist", 1200, 800, dark: true, RootView())
        m.nav.now = true; shot("now", 1200, 800, dark: true, RootView()); m.nav.code = true; shot("code", 900, 640, dark: true, RootView())
        shot("mini", 280, 280, dark: true, MiniPlayer(over: true)); shot("settings", 520, 560, dark: false, SettingsView()); m.nav.regenre = true; shot("genres", 1200, 800, dark: true, RootView())
        // A made-up track being written, to see the live tile.
        m.nav.regenre = false; m.nav.now = false; m.nav.side = nil; m.nav.page = .play; m.nav.code = false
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
        var c = l; c.auth.account = "console"; c.spent = 1.84; m.engine.set(c); shot("settings-console", 520, 620, dark: false, SettingsView()); m.engine.set(l)
        shot("writing", 820, 560, dark: false, RootView())
        exit(0)
    }
}

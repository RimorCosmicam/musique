import SwiftUI

enum Page: String, CaseIterable { case home, albums, songs, bands, playlists }
enum Side { case talk, next }
@MainActor final class Nav: ObservableObject {
    @Published var page = Page.home
    @Published var album: String?
    @Published var list: String?
    @Published var side: Side?
    @Published var band: String?
    @Published var making: Making?
    @Published var now = false
    @Published var code = false
    /// The track whose keys are being played.
    @Published var game: String?
    @Published var search = ""
    @Published var regenre = false
    @Published var account = false
    @Published var draft = ""
    func show(album id: String) { withAnimation(.snappy) { game = nil; now = false; band = nil; making = nil; page = .albums; album = id } }
    func go(_ p: Page) { game = nil; now = false; page = p; list = nil; band = nil; making = nil }
    func rework() { side = .talk; draft = "Change this track: " }
}

struct RootView: View {
    @EnvironmentObject var engine: Engine; @EnvironmentObject var player: Player; @EnvironmentObject var nav: Nav
    @Environment(\.accessibilityReduceMotion) var still
    var body: some View {
        ZStack {
            Color.paper.ignoresSafeArea()
            if let l = engine.lib {
                if l.settings.onboarded && !nav.regenre && !nav.account && l.pending?.kind != "genres" && !["asking", "noting"].contains(l.auth.step) { main } else { Welcome(lib: l) }
            } else { VStack(spacing: 10) { Title("Musique", 64); Text(engine.trouble ?? "Tuning up").font(.ui(16)).foregroundStyle(Color.soft).multilineTextAlignment(.center) }.padding(40) }
        }
        .foregroundStyle(Color.ink).font(.ui(15)).tint(.hot).frame(minWidth: 860, minHeight: 640)
        .overlay(alignment: .bottom) { if let t = engine.toast { Text(t).padding(.horizontal, 18).padding(.vertical, 9).background(Color.ink).foregroundStyle(Color.paper).padding(.bottom, 26).transition(.opacity).accessibilityAddTraits(.updatesFrequently) } }
        .animation(.easeOut(duration: 0.2), value: engine.toast)
    }
    @ViewBuilder var main: some View { if let t = engine.track(nav.game), let a = engine.album(of: t) { GamePane(track: t, album: a).id(t.id).ignoresSafeArea(edges: .top) } else { library } }
    var library: some View {
        GeometryReader { g in let side = min(400, max(296, g.size.width * 0.325)), room = g.size.width - side
            HStack(spacing: 0) {
                Stage().frame(width: side)
                if nav.now, let t = player.track, let a = engine.album(of: t) { ScorePane(track: t, album: a).transition(still ? .opacity : .move(edge: .trailing)) } else {
                    VStack(spacing: 0) {
                        TopBar()
                        HStack(spacing: 0) {
                            if nav.side == nil || room > 740 { page.frame(minWidth: 0, maxWidth: .infinity, maxHeight: .infinity).clipped() }
                            if let s = nav.side { if room > 740 { Rectangle().fill(Color.rule).frame(width: 1) }; SidePanel(side: s).frame(width: room > 740 ? 300 : room).layoutPriority(1) }
                        }
                    }.frame(maxWidth: .infinity)
                }
            }.clipped()
        }.ignoresSafeArea(edges: .top)
    }
    @ViewBuilder var page: some View { if nav.making != nil { NewAlbumPage(making: nav.making) } else if let b = engine.band(nav.band) { BandPage(band: b).id(b.id) } else { tabs } }
    @ViewBuilder var tabs: some View { switch nav.page { case .home: HomePage(); case .albums: AlbumsView(); case .songs: SongsView(); case .bands: BandsView(); case .playlists: PlaylistsPage() } }
}

struct TopBar: View {
    @EnvironmentObject var engine: Engine; @EnvironmentObject var nav: Nav; @FocusState var searching: Bool
    var body: some View {
        VStack(spacing: 14) {
            HStack(spacing: 18) {
                HStack(spacing: 7) { Image(systemName: "magnifyingglass").font(.system(size: 12, weight: .semibold)).foregroundStyle(Color.soft); TextField("Search", text: $nav.search).textFieldStyle(.plain).focused($searching) }.padding(.horizontal, 10).frame(height: 30).background(Color.lift).overlay { Rectangle().strokeBorder(Color.ink, lineWidth: searching ? 2 : 0) }.frame(maxWidth: 230)
                Spacer(minLength: 0)
                SettingsLink { Gauge5(lib: engine.lib) }.buttonStyle(Plain(hover: .ink)).foregroundStyle(Color.soft)
                Button("New Album") { withAnimation(.snappy) { nav.side = nil; nav.making = .choose } }.buttonStyle(Solid()).fixedSize()
            }
            ViewThatFits(in: .horizontal) { row(true); row(false) }
        }
        .padding(.horizontal, 28).padding(.top, 14).padding(.bottom, 14)
        .onChange(of: nav.search) { if !nav.search.isEmpty, ![.albums, .songs, .bands].contains(nav.page) || nav.band != nil || nav.making != nil { nav.go(.albums) } }
        .background { Button("") { nav.now = false; searching = true }.keyboardShortcut("f").opacity(0).accessibilityHidden(true) }
    }
    func row(_ words: Bool) -> some View {
        HStack(spacing: words ? 20 : 15) {
            ForEach(Page.allCases, id: \.self) { p in let on = nav.page == p && nav.band == nil && nav.making == nil
                Button { nav.go(p); if nav.side != nil { nav.side = nil } } label: { Text(p.rawValue.capitalized).font(.ui(16, .bold)).padding(.bottom, 5).overlay(alignment: .bottom) { Rectangle().fill(on ? Color.ink : .clear).frame(height: 3) }.fixedSize() }.buttonStyle(Plain(hover: .ink)).foregroundStyle(on ? Color.ink : Color.soft).accessibilityAddTraits(on ? .isSelected : [])
            }
            Spacer(minLength: 6); side("Up Next", "list.bullet", .next, words); side("Talk to Claude", "bubble.left.fill", .talk, words)
        }
    }
    func side(_ n: String, _ icon: String, _ s: Side, _ words: Bool) -> some View {
        let on = nav.side == s
        return Button { nav.side = on ? nil : s } label: { Group { if words { Text(n).font(.ui(14, .bold)) } else { Image(systemName: icon) } }.padding(.bottom, 5).overlay(alignment: .bottom) { Rectangle().fill(on ? Color.hot : .clear).frame(height: 3) }.fixedSize() }.buttonStyle(Plain(hover: .ink)).foregroundStyle(on ? Color.hot : Color.soft).accessibilityLabel(n).accessibilityAddTraits(on ? .isSelected : []).help(n)
    }
}
struct Gauge5: View {
    let lib: Library?
    var body: some View {
        let console = lib?.auth.account == "console", spent = lib?.spent ?? 0, budget = lib?.settings.budget ?? 5, usage = console ? spent / budget : lib?.usage?.now, cap = console ? 1 : lib?.settings.cap ?? 0.8, paused = lib?.settings.paused ?? false
        HStack(spacing: 9) {
            Text(paused ? "paused" : console ? "\(spent.formatted(.currency(code: "USD"))) today" : usage.map { "\(Int(($0 * 100).rounded()))% of 5 hours" } ?? "Claude").font(.ui(13)).fixedSize()
            ZStack(alignment: .leading) { Rectangle().fill(Color.rule); Rectangle().fill(Color.ink).frame(width: 64 * min(1, usage ?? 0)); Rectangle().fill(Color.hot).frame(width: 2, height: 11).offset(x: 64 * cap) }.frame(width: 64, height: 5)
        }.help(console ? "What Claude has cost today on your Console account, against your daily budget." : "How much of your 5-hour limit is used. The line is where Claude stops writing.")
    }
}
struct Notice: View {
    @EnvironmentObject var engine: Engine; @EnvironmentObject var nav: Nav; @Environment(\.openSettings) var openSettings
    var body: some View {
        if let (text, action) = engine.stopped {
            HStack(spacing: 14) { Rectangle().fill(Color.hot).frame(width: 3); Text(text).fixedSize(horizontal: false, vertical: true)
                if let action { Link2(action) { switch action { case "Resume": engine.send("settings", ["paused": false]); case "Sign In": nav.account = true; default: openSettings() } } } }.fixedSize(horizontal: false, vertical: true).padding(.bottom, 18)
        }
    }
}

struct Heart: View {
    @EnvironmentObject var engine: Engine; let track: Track; var size: CGFloat = 13
    var body: some View {
        Button { engine.rate(track, 1) } label: { let icon = Image(systemName: track.rating == 1 ? "heart.fill" : "heart").font(.system(size: size)); if track.rating == 1 { icon.foregroundStyle(Color.hot) } else { icon.opacity(0.6) } }
            .buttonStyle(Plain(hover: nil)).accessibilityLabel(track.rating == 1 ? "Loved" : "Love \(track.title)")
    }
}
struct TrackMenu: View {
    @EnvironmentObject var engine: Engine; @EnvironmentObject var player: Player; @EnvironmentObject var nav: Nav
    let track: Track; var list: Playlist?
    var body: some View {
        if track.ready {
            Button("Play Next") { player.playNext(track.id) }; Button("Add to Up Next") { player.playLast(track.id) }; Button("Play the Keys") { nav.game = track.id }; Divider()
            Button(track.rating == 1 ? "Remove Love" : "Love") { engine.rate(track, 1) }; Button(track.rating == -1 ? "Undo Not for Me" : "Not for Me") { engine.rate(track, -1) }
            Button("Ask for Changes…") { if player.id != track.id { player.play([track.id]) }; nav.rework() }; Divider()
            Menu("Add to Playlist") { ForEach(engine.lib?.playlists ?? []) { p in Button(p.name) { engine.add(track.id, to: p.id) } }; Divider(); Button("New Playlist") { engine.add(track.id, to: nil) } }
            if let list, list.by != "smart" { Button("Remove from This Playlist") { engine.send("playlist", ["id": list.id, "drop": track.id]) } }
            Button("Go to Album") { nav.show(album: track.albumId) }; if let a = engine.album(of: track) { Button("Go to \(a.artist)") { nav.show(band: a.artist) } }; Button("Save a Copy…") { save() }; Divider()
            Button("Replace with a New Song") { engine.redo(track) }; Button("Delete Song…", role: .destructive) { engine.delete(track) }
        } else { Button("Write This Next") { engine.write(track) }; Divider(); Button("Delete Song…", role: .destructive) { engine.delete(track) } }
    }
    func save() {
        let p = NSSavePanel(); p.nameFieldStringValue = "\(engine.album(of: track)?.artist ?? "Musique") - \(track.title).m4a".replacingOccurrences(of: "/", with: "-"); p.allowedContentTypes = [.mpeg4Audio]
        if p.runModal() == .OK, let u = p.url { do { if FileManager.default.fileExists(atPath: u.path) { try FileManager.default.removeItem(at: u) }; try FileManager.default.copyItem(at: Paths.track(track.id, "audio.m4a"), to: u) } catch { engine.say("Couldn't save it: \(error.localizedDescription)") } }
    }
}
struct SongRow: View {
    @EnvironmentObject var engine: Engine; @EnvironmentObject var player: Player; @EnvironmentObject var jobs: Jobs
    let track: Track, number: Int, from: [String]; var list: Playlist?; @State private var over = false
    var body: some View {
        HStack(spacing: 10) {
            Group { if player.id == track.id { Image(systemName: player.playing ? "speaker.wave.2.fill" : "speaker.fill").font(.system(size: 11)) } else { Text("\(number)").monospacedDigit() } }.frame(width: 24, alignment: .leading).opacity(track.ready ? 1 : 0.8)
            Text(track.title).font(.ui(15, player.id == track.id ? .bold : .plain)).lineLimit(1).opacity(track.ready ? 1 : 0.8)
            Spacer(minLength: 8)
            if let j = jobs.forTrack(track.id) { Text(j.progress).font(.ui(13)).monospacedDigit() } else if !track.ready { Button(track.status == "failed" ? "Didn't work, try again" : "Write This Next") { engine.write(track) }.buttonStyle(Plain(hover: nil)).font(.ui(13, over ? .medium : .plain)) }
            if track.ready { Heart(track: track); Text(clock(track.duration)).monospacedDigit().frame(width: 42, alignment: .trailing) }
        }
        .padding(.horizontal, 6).frame(height: 36).background(.foreground.opacity(over ? 0.09 : 0)).overlay(alignment: .top) { Rectangle().fill(.foreground.opacity(0.17)).frame(height: 1) }
        .contentShape(Rectangle()).onHover { over = $0 }.onTapGesture { track.ready ? player.play(from, from: track.id) : engine.write(track) }
        .contextMenu { TrackMenu(track: track, list: list) }.draggable(track.id)
        .accessibilityElement(children: .combine).accessibilityAddTraits(.isButton).accessibilityAction { track.ready ? player.play(from, from: track.id) : engine.write(track) }
    }
}

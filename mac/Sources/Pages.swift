import SwiftUI

struct PlayPage: View {
    @EnvironmentObject var engine: Engine; @EnvironmentObject var player: Player; @EnvironmentObject var nav: Nav; @EnvironmentObject var jobs: Jobs
    var body: some View {
        let fresh = engine.fresh.count, any = !engine.ready.isEmpty, albums = (engine.lib?.albums ?? []).sorted { $0.at > $1.at }, loved = engine.ready.filter { $0.rating == 1 }.suffix(6).reversed() as [Track]
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                Notice()
                Wall {
                    Button { player.startMix() } label: {
                        VStack(alignment: .leading) { Text(any ? "play what's new" : "warming up").font(.ui(46, .thin)).tracking(-1.6).lineSpacing(-6); Spacer(); Text(any ? fresh > 0 ? "\(fresh) \(fresh == 1 ? "track" : "tracks") you haven't heard" : "All heard, so back to your favourites" : "The first track takes a couple of minutes.") }
                            .padding(20).frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading).background(.heat).foregroundStyle(.white).saturation(any ? 1 : 0.15)
                    }.buttonStyle(Plain(hover: nil)).disabled(!any).layoutValue(key: Span.self, value: CGSize(width: 2, height: 2))
                    ForEach(jobs.all) { WorkTile(job: $0).layoutValue(key: Span.self, value: CGSize(width: 2, height: 1)) }
                    ForEach(Array(albums.enumerated()), id: \.element.id) { i, a in AlbumTile(album: a).layoutValue(key: Span.self, value: i == 0 || i == 5 ? CGSize(width: 2, height: 2) : CGSize(width: 1, height: 1)); if i == 0 { NewAlbumTile().layoutValue(key: Span.self, value: CGSize(width: 1, height: 1)) } }
                }
                if let l = engine.lib?.playlists, !l.isEmpty { Text("playlists").font(.ui(27, .light)).padding(.top, 34).padding(.bottom, 12); ListGrid(lists: Array(l.prefix(6))) }
                if !loved.isEmpty { Text("loved").font(.ui(27, .light)).padding(.top, 34).padding(.bottom, 12); ForEach(Array(loved.enumerated()), id: \.element.id) { i, t in SongRow(track: t, number: i + 1, from: loved.map(\.id)) } }
            }.padding(.horizontal, 36).padding(.top, 8).padding(.bottom, 36)
        }
    }
}
struct AlbumTile: View {
    @EnvironmentObject var nav: Nav; let album: Album; @State private var over = false
    var body: some View { Button { nav.show(album: album.id) } label: { Cover(id: album.id).overlay { Rectangle().strokeBorder(Color.hot, lineWidth: over ? 4 : 0) } }.buttonStyle(Plain(hover: nil)).onHover { over = $0 }.accessibilityLabel("\(album.title) by \(album.artist)").help("\(album.title), \(album.artist)") }
}
/// A track being written: the score code itself, arriving live.
struct WorkTile: View {
    @EnvironmentObject var engine: Engine; let job: Job; @Environment(\.accessibilityReduceMotion) var still; @State private var on = false
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Color.clear.overlay(alignment: .bottomLeading) { Text(job.code).font(.system(size: 10, design: .monospaced)).lineSpacing(3).foregroundStyle(Color(hex: "#ff9ec1")).fixedSize() }.clipped().mask(LinearGradient(colors: [.clear, .black], startPoint: .top, endPoint: .center))
            Text(engine.track(job.trackId)?.title ?? (job.kind == "album" ? job.artist ?? job.genre ?? "a new band" : "playlists")).font(.ui(15, .medium)).lineLimit(1).padding(.top, 8)
            Text(job.progress).font(.ui(13)).monospacedDigit().foregroundStyle(Color(hex: "#b5a9ba"))
            GeometryReader { g in Rectangle().fill(.heat).frame(width: g.size.width * 0.35).offset(x: on ? g.size.width * 0.65 : 0) }.frame(height: 3).background(Color(hex: "#3f3444")).padding(.top, 8)
        }.padding(12).background(Color(hex: "#261e29")).foregroundStyle(Color(hex: "#f4eff5")).onAppear { if !still { withAnimation(.easeInOut(duration: 1.6).repeatForever()) { on = true } } }.accessibilityElement(children: .combine)
    }
}
struct ListGrid: View {
    @EnvironmentObject var engine: Engine; @EnvironmentObject var nav: Nav; let lists: [Playlist]
    var body: some View {
        LazyVGrid(columns: [GridItem(.adaptive(minimum: 270), spacing: 24, alignment: .topLeading)], alignment: .leading, spacing: 18) {
            ForEach(lists) { p in
                Button { nav.page = .playlists; nav.list = p.id } label: { HStack(spacing: 14) { Quad(list: p, size: 88); VStack(alignment: .leading, spacing: 3) { Text(p.name).font(.ui(20)); Text(p.about.isEmpty ? "\(p.tracks.count) tracks" : p.about).font(.ui(13)).foregroundStyle(Color.soft).lineLimit(3).multilineTextAlignment(.leading) }; Spacer(minLength: 0) } }
                    .buttonStyle(Plain()).dropDestination(for: String.self) { ids, _ in guard p.by != "smart" else { return false }; ids.forEach { engine.add($0, to: p.id) }; return true }
            }
        }
    }
}

struct CollectionPage: View {
    @EnvironmentObject var nav: Nav
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 20) { tab("albums", false); tab("songs", true) }.padding(.horizontal, 36).padding(.top, 4).padding(.bottom, 14)
            if nav.songs { SongsView() } else { AlbumsView() }
        }
    }
    func tab(_ n: String, _ s: Bool) -> some View { Button(n) { nav.songs = s }.buttonStyle(Plain(hover: .ink)).font(.ui(19)).foregroundStyle(nav.songs == s ? Color.hot : Color.soft).accessibilityAddTraits(nav.songs == s ? .isSelected : []) }
}
struct AlbumsView: View {
    @EnvironmentObject var engine: Engine; @EnvironmentObject var nav: Nav
    var body: some View {
        let q = nav.search.lowercased(), all = (engine.lib?.albums ?? []).sorted { $0.at > $1.at }.filter { a in q.isEmpty || ([a.title, a.artist, a.genre] + engine.songs(a.id).map(\.title)).joined(separator: " ").lowercased().contains(q) }
        GeometryReader { g in
            let cols = max(3, Int((g.size.width - 72 + 18) / 188)), rows = stride(from: 0, to: all.count, by: cols).map { Array(all[$0..<min($0 + cols, all.count)]) }
            ScrollViewReader { sc in
                ScrollView {
                    if all.isEmpty { Text(q.isEmpty ? "Claude is planning your first albums." : "No albums match that.").font(.ui(24, .light)).foregroundStyle(Color.soft).frame(maxWidth: .infinity, alignment: .leading).padding(36) }
                    VStack(spacing: 22) {
                        ForEach(rows, id: \.first!.id) { row in
                            HStack(alignment: .top, spacing: 18) { ForEach(row) { cell($0) }; ForEach(0..<(cols - row.count), id: \.self) { _ in Color.clear.frame(height: 1) } }.padding(.horizontal, 36)
                            if let a = row.first(where: { $0.id == nav.album }) { AlbumPanel(album: a, wide: g.size.width > 720).id("panel") }
                        }
                    }.padding(.bottom, 30)
                }.onChange(of: nav.album) { if nav.album != nil { DispatchQueue.main.async { withAnimation(.snappy) { sc.scrollTo("panel") } } } }
                .onAppear { if nav.album != nil { sc.scrollTo("panel") } }
            }
        }
    }
    func cell(_ a: Album) -> some View {
        let s = engine.songs(a.id), n = s.filter(\.ready).count, open = nav.album == a.id
        return Button { withAnimation(.snappy) { nav.album = open ? nil : a.id } } label: {
            VStack(alignment: .leading, spacing: 1) { Cover(id: a.id).overlay { Rectangle().strokeBorder(Color.hot, lineWidth: open ? 4 : 0) }.padding(.bottom, 6); Text(a.title).font(.ui(15, .medium)).lineLimit(1); Text(a.artist).font(.ui(13)).foregroundStyle(Color.soft).lineLimit(1); Text(n == s.count ? a.genre : "\(n) of \(s.count) written").font(.ui(13)).foregroundStyle(Color.soft) }.frame(maxWidth: .infinity, alignment: .leading)
        }.buttonStyle(Plain(hover: nil)).accessibilityLabel("\(a.title) by \(a.artist), \(n) of \(s.count) written").contextMenu { Button("Go to \(a.artist)") { nav.show(band: a.artist) }; Button("New Album by \(a.artist)") { nav.newAlbum(by: a.artist, engine) } }
    }
}
/// Opens under its row in the sleeve's own colours, the way iTunes 11 did.
struct AlbumPanel: View {
    @EnvironmentObject var nav: Nav; @EnvironmentObject var engine: Engine; @EnvironmentObject var player: Player; let album: Album, wide: Bool
    var body: some View {
        let t = Tint(album), songs = engine.songs(album.id)
        HStack(alignment: .top, spacing: 40) {
            VStack(alignment: .leading, spacing: 0) {
                Text(album.title).font(.ui(42, .light)).tracking(-1.2); Button { nav.show(band: album.artist) } label: { Text(album.artist).font(.ui(18)).underline() }.buttonStyle(Plain(hover: nil)).help("More by \(album.artist)").padding(.top, 4); Text(album.about).padding(.top, 8).frame(maxWidth: 520, alignment: .leading)
                HStack(spacing: 18) { Button("Play") { player.play(songs.map(\.id)) }; Button("More Like This") { nav.side = .talk; engine.send("talk", ["message": "Make another album in the spirit of \"\(album.title)\" by \(album.artist)"]) } }.buttonStyle(Plain(hover: nil)).font(.ui(15, .bold)).padding(.vertical, 14)
                ForEach(Array(songs.enumerated()), id: \.element.id) { i, s in SongRow(track: s, number: i + 1, from: songs.map(\.id)) }
            }
            if wide { Cover(id: album.id).frame(width: 290).shadow(color: .black.opacity(0.28), radius: 16, y: 8) }
        }.padding(.horizontal, 36).padding(.vertical, 32).frame(maxWidth: .infinity, alignment: .leading).background(t.bg).foregroundStyle(t.ink)
    }
}
struct SongLine: Identifiable { let track: Track, album: Album; var id: String { track.id }; var title: String { track.title }; var artist: String { album.artist }; var name: String { album.title }; var key: String { track.key ?? "" }; var bpm: Double { track.bpm ?? 0 }; var plays: Int { track.plays }; var length: Double { track.duration ?? 0 }; var loved: Int { track.rating } }
struct SongsView: View {
    @EnvironmentObject var engine: Engine; @EnvironmentObject var player: Player; @EnvironmentObject var nav: Nav
    @State private var genre: String?; @State private var artist: String?; @State private var instrument: String?
    @State private var order = [KeyPathComparator(\SongLine.title)]; @State private var picked = Set<String>()
    var body: some View {
        let q = nav.search.lowercased(), all = engine.ready.compactMap { t in engine.album(of: t).map { SongLine(track: t, album: $0) } }.filter { s in q.isEmpty || ([s.title, s.artist, s.name, s.album.genre] + s.track.instruments).joined(separator: " ").lowercased().contains(q) }
        let g = genre.map { v in all.filter { $0.album.genre == v } } ?? all, a = artist.map { v in g.filter { $0.artist == v } } ?? g, i = instrument.map { v in a.filter { $0.track.instruments.contains(v) } } ?? a, shown = i.sorted(using: order), ids = shown.map(\.id)
        VStack(spacing: 0) {
            HStack(spacing: 1) { column("genre", all.map(\.album.genre), $genre); column("artist", g.map(\.artist), $artist); column("instrument", a.flatMap(\.track.instruments), $instrument) }.background(Color.rule).frame(height: 150).border(Color.rule)
                .onChange(of: genre) { artist = nil; instrument = nil }.onChange(of: artist) { instrument = nil }
            Table(shown, selection: $picked, sortOrder: $order) {
                TableColumn("Title", value: \.title) { s in HStack(spacing: 6) { if player.id == s.id { Image(systemName: "speaker.wave.2.fill").font(.system(size: 10)).foregroundStyle(Color.hot) }; Text(s.title).font(.ui(14, player.id == s.id ? .bold : .plain)) } }.width(min: 130, ideal: 210)
                TableColumn("Artist", value: \.artist) { Text($0.artist).font(.ui(14)) }.width(min: 80, ideal: 150)
                TableColumn("Album", value: \.name) { Text($0.name).font(.ui(14)) }.width(min: 80, ideal: 170)
                TableColumn("Key", value: \.key) { Text($0.key).font(.ui(14)) }.width(min: 50, ideal: 74)
                TableColumn("BPM", value: \.bpm) { Text("\(Int($0.bpm))").font(.ui(14)).monospacedDigit() }.width(44)
                TableColumn("Plays", value: \.plays) { Text("\($0.plays)").font(.ui(14)).monospacedDigit() }.width(44)
                TableColumn("Time", value: \.length) { Text(clock($0.length)).font(.ui(14)).monospacedDigit() }.width(46)
                TableColumn("Loved", value: \.loved) { Heart(track: $0.track) }.width(46)
            }
            .scrollContentBackground(.hidden).contextMenu(forSelectionType: String.self) { sel in if let t = engine.track(sel.first) { TrackMenu(track: t) } } primaryAction: { sel in if let f = sel.first { player.play(ids, from: f) } }
            .overlay { if shown.isEmpty { Text(q.isEmpty ? "Songs appear here as Claude finishes them." : "No songs match that.").font(.ui(20, .light)).foregroundStyle(Color.soft) } }
        }.padding(.horizontal, 36).padding(.bottom, 10)
    }
    func column(_ n: String, _ values: [String], _ sel: Binding<String?>) -> some View {
        let v = Array(Set(values)).sorted()
        return ScrollView { VStack(alignment: .leading, spacing: 0) { line("All \(n)s (\(v.count))", nil, sel); ForEach(v, id: \.self) { line($0, $0, sel) } }.padding(.vertical, 4) }.background(Color.lift).accessibilityLabel("\(n) filter")
    }
    func line(_ s: String, _ v: String?, _ sel: Binding<String?>) -> some View { Button { sel.wrappedValue = v } label: { Text(s).font(.ui(14)).lineLimit(1).padding(.horizontal, 12).padding(.vertical, 3).frame(maxWidth: .infinity, alignment: .leading).background(sel.wrappedValue == v ? Color.hot : .clear).foregroundStyle(sel.wrappedValue == v ? Color.lift : Color.ink) }.buttonStyle(Plain(hover: nil)) }
}

struct PlaylistsPage: View {
    @EnvironmentObject var engine: Engine; @EnvironmentObject var nav: Nav
    var body: some View {
        if let p = engine.playlists.first(where: { $0.id == nav.list }) { PlaylistView(list: p).id(p.id) } else {
            ScrollView { VStack(alignment: .leading, spacing: 18) { Link2("New Playlist") { Task { if let r = await engine.post("playlist"), let id = r["id"] as? String { try? await Task.sleep(for: .milliseconds(250)); nav.list = id } } }; ListGrid(lists: engine.playlists) }.frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 36).padding(.vertical, 8) }
        }
    }
}
struct PlaylistView: View {
    @EnvironmentObject var engine: Engine; @EnvironmentObject var player: Player; @EnvironmentObject var nav: Nav; let list: Playlist; @State private var name = ""
    var body: some View {
        let songs = list.tracks.compactMap { engine.track($0) }
        VStack(alignment: .leading, spacing: 0) {
            Link2("All Playlists") { nav.list = nil }.padding(.bottom, 16)
            HStack(alignment: .bottom, spacing: 28) {
                Quad(list: list, size: 180)
                VStack(alignment: .leading, spacing: 4) {
                    if list.by == "smart" { Text(list.name).font(.ui(54, .thin)).tracking(-1.8) } else { TextField("Name", text: $name, axis: .vertical).lineLimit(1...2).textFieldStyle(.plain).font(.ui(name.count > 18 ? 38 : 54, .thin)).tracking(-1.3).onSubmit { engine.send("playlist", ["id": list.id, "name": name]) } }
                    Text(list.about).foregroundStyle(Color.soft); Text("\(songs.count) \(songs.count == 1 ? "track" : "tracks"), \(clock(songs.reduce(0) { $0 + ($1.duration ?? 0) }))\(list.by == "claude" ? ". Chosen by Claude" : "")").foregroundStyle(Color.soft)
                    HStack(spacing: 18) { Link2("Play") { player.play(list.tracks) }; if list.by != "smart" { Link2("Delete Playlist") { nav.list = nil; engine.send("playlist", ["id": list.id, "remove": true]) } } }.padding(.top, 8)
                }
            }.padding(.bottom, 20)
            if songs.isEmpty { Text("Nothing here yet. Drag songs onto this playlist, or right-click a song to add it.").font(.ui(20, .light)).foregroundStyle(Color.soft); Spacer() } else {
                List { ForEach(Array(songs.enumerated()), id: \.element.id) { i, t in SongRow(track: t, number: i + 1, from: list.tracks, list: list).listRowInsets(EdgeInsets()).listRowSeparator(.hidden).listRowBackground(Color.clear) }.onMove(perform: list.by == "smart" ? nil : { f, to in var o = list.tracks; o.move(fromOffsets: f, toOffset: to); engine.send("playlist", ["id": list.id, "order": o]) }) }.listStyle(.plain).scrollContentBackground(.hidden)
            }
        }.padding(.horizontal, 36).padding(.top, 8).onAppear { name = list.name }
    }
}

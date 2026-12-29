import SwiftUI

struct HomePage: View {
    @EnvironmentObject var engine: Engine; @EnvironmentObject var player: Player; @EnvironmentObject var nav: Nav; @EnvironmentObject var jobs: Jobs
    var body: some View {
        let fresh = engine.fresh, albums = (engine.lib?.albums ?? []).sorted { $0.at > $1.at }, lead = albums.first { a in fresh.contains { $0.albumId == a.id } } ?? albums.first, loved = engine.ready.filter { $0.rating == 1 }.suffix(8).reversed() as [Track]
        ScrollView {
            VStack(alignment: .leading, spacing: 38) {
                if engine.stopped != nil { Notice().padding(.bottom, -18) }
                if let a = lead { LeadAlbum(album: a, fresh: fresh.count) } else { Text("Claude is planning your first albums.").font(.ui(18, .medium)) }
                if !jobs.all.isEmpty { VStack(alignment: .leading, spacing: 12) { Title("Being written"); LazyVGrid(columns: [GridItem(.adaptive(minimum: 230), spacing: 18)], spacing: 18) { ForEach(jobs.all) { WorkTile(job: $0).frame(height: 132) } } } }
                if albums.count > 1 { VStack(alignment: .leading, spacing: 12) { Title("Your records"); LazyVGrid(columns: [GridItem(.adaptive(minimum: 148, maximum: 220), spacing: 18, alignment: .topLeading)], alignment: .leading, spacing: 20) { ForEach(albums.filter { $0.id != lead?.id }) { a in AlbumCell(album: a) { nav.show(album: a.id) } } } } }
                if let l = engine.lib?.playlists, !l.isEmpty { VStack(alignment: .leading, spacing: 12) { Title("Playlists"); ListGrid(lists: Array(l.prefix(6))) } }
                if !loved.isEmpty { VStack(alignment: .leading, spacing: 10) { Title("Loved"); VStack(spacing: 0) { ForEach(Array(loved.enumerated()), id: \.element.id) { i, t in SongRow(track: t, number: i + 1, from: loved.map(\.id)) } } } }
            }.padding(.horizontal, 28).padding(.top, 10).padding(.bottom, 36).frame(maxWidth: .infinity, alignment: .leading)
        }
    }
}
/// The newest record with something unheard on it.
struct LeadAlbum: View {
    @EnvironmentObject var engine: Engine; @EnvironmentObject var player: Player; @EnvironmentObject var nav: Nav; let album: Album, fresh: Int
    var body: some View {
        HStack(alignment: .top, spacing: 26) {
            Button { nav.show(album: album.id) } label: { Cover(id: album.id).frame(minWidth: 130, maxWidth: 250) }.buttonStyle(Plain(hover: nil)).accessibilityLabel(album.title)
            VStack(alignment: .leading, spacing: 0) {
                Title(album.title, 40).lineLimit(3).minimumScaleFactor(0.6).fixedSize(horizontal: false, vertical: true)
                Button { nav.show(band: album.artist) } label: { Text(album.artist).font(.ui(16, .bold)) }.buttonStyle(Plain()).padding(.top, 5)
                Text(album.about).foregroundStyle(Color.soft).lineLimit(4).fixedSize(horizontal: false, vertical: true).padding(.top, 8)
                ViewThatFits(in: .horizontal) { HStack(spacing: 18) { buttons }; VStack(alignment: .leading, spacing: 12) { buttons } }.padding(.top, 18)
            }.frame(minWidth: 200, maxWidth: 460, alignment: .leading)
        }
    }
    @ViewBuilder var buttons: some View { Button("Play Album") { player.play(engine.songs(album.id).map(\.id)) }.buttonStyle(Solid(size: 15)); if fresh > 0 { Link2("Play \(fresh) Unheard") { player.playNew() }.fixedSize() } }
}
struct AlbumCell: View {
    @EnvironmentObject var engine: Engine; @EnvironmentObject var nav: Nav; let album: Album; var open = false; let go: () -> Void; @State private var over = false
    var body: some View {
        let s = engine.songs(album.id), n = s.filter(\.ready).count
        Button(action: go) {
            VStack(alignment: .leading, spacing: 1) { Cover(id: album.id).overlay { Rectangle().strokeBorder(Color.ink, lineWidth: open || over ? 4 : 0) }.padding(.bottom, 7); Text(album.title).font(.ui(14, .bold)).lineLimit(1); Text(album.artist).font(.ui(13)).foregroundStyle(Color.soft).lineLimit(1); if n < s.count { Text("\(n) of \(s.count) written").font(.ui(13)).foregroundStyle(Color.soft) } }.frame(maxWidth: .infinity, alignment: .leading)
        }.buttonStyle(Plain(hover: nil)).onHover { over = $0 }.help("\(album.title), \(album.artist)").accessibilityLabel("\(album.title) by \(album.artist), \(n) of \(s.count) written")
            .contextMenu { Button("Go to \(album.artist)") { nav.show(band: album.artist) }; Button("New Album by \(album.artist)") { nav.newAlbum(by: album.artist, engine) }; Button("Add a Song") { engine.more(album) }; Divider(); Button("Delete Album…", role: .destructive) { engine.delete(album) } }
    }
}
/// Something being written: the score code itself, arriving live.
struct WorkTile: View {
    @EnvironmentObject var engine: Engine; let job: Job
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Color.clear.overlay(alignment: .bottomLeading) { Text(job.code).font(.system(size: 10, design: .monospaced)).lineSpacing(3).fixedSize() }.clipped().mask(LinearGradient(colors: [.clear, .black], startPoint: .top, endPoint: .center))
            Text(engine.track(job.trackId)?.title ?? (job.kind == "album" ? job.artist ?? job.genre ?? "A new band" : "Playlists")).font(.ui(15, .bold)).lineLimit(1).padding(.top, 8)
            Text(job.progress.prefix(1).uppercased() + job.progress.dropFirst()).font(.ui(13)).monospacedDigit()
        }.padding(14).frame(maxWidth: .infinity, alignment: .leading).background(Color.lift).accessibilityElement(children: .combine)
    }
}
struct ListGrid: View {
    @EnvironmentObject var engine: Engine; @EnvironmentObject var nav: Nav; let lists: [Playlist]
    var body: some View {
        LazyVGrid(columns: [GridItem(.adaptive(minimum: 260), spacing: 24, alignment: .topLeading)], alignment: .leading, spacing: 18) {
            ForEach(lists) { p in
                Button { nav.go(.playlists); nav.list = p.id } label: { HStack(alignment: .top, spacing: 14) { Quad(list: p, size: 92); VStack(alignment: .leading, spacing: 3) { Text(p.name).font(.ui(15, .bold)).lineLimit(2); Text(p.about.isEmpty ? "\(p.tracks.count) tracks" : p.about).font(.ui(13)).foregroundStyle(Color.soft).lineLimit(3) }.multilineTextAlignment(.leading); Spacer(minLength: 0) } }
                    .buttonStyle(Plain()).dropDestination(for: String.self) { ids, _ in guard p.by != "smart" else { return false }; ids.forEach { engine.add($0, to: p.id) }; return true }
            }
        }
    }
}

struct AlbumsView: View {
    @EnvironmentObject var engine: Engine; @EnvironmentObject var nav: Nav
    var body: some View {
        let q = nav.search.lowercased(), all = (engine.lib?.albums ?? []).sorted { $0.at > $1.at }.filter { a in q.isEmpty || ([a.title, a.artist, a.genre] + engine.songs(a.id).map(\.title)).joined(separator: " ").lowercased().contains(q) }
        GeometryReader { g in
            let cols = max(3, Int((g.size.width - 56 + 18) / 176)), rows = stride(from: 0, to: all.count, by: cols).map { Array(all[$0..<min($0 + cols, all.count)]) }
            ScrollViewReader { sc in
                ScrollView {
                    if all.isEmpty { Text(q.isEmpty ? "Claude is planning your first albums." : "No albums match that.").font(.ui(18, .medium)).foregroundStyle(Color.soft).frame(maxWidth: .infinity, alignment: .leading).padding(28) }
                    VStack(spacing: 22) {
                        ForEach(rows, id: \.first!.id) { row in
                            HStack(alignment: .top, spacing: 18) { ForEach(row) { a in AlbumCell(album: a, open: nav.album == a.id) { withAnimation(.snappy) { nav.album = nav.album == a.id ? nil : a.id } } }; ForEach(0..<(cols - row.count), id: \.self) { _ in Color.clear.frame(height: 1) } }.padding(.horizontal, 28)
                            if let a = row.first(where: { $0.id == nav.album }) { AlbumPanel(album: a, wide: g.size.width > 700).id("panel") }
                        }
                    }.padding(.bottom, 30)
                }.onChange(of: nav.album) { if nav.album != nil { DispatchQueue.main.async { withAnimation(.snappy) { sc.scrollTo("panel") } } } }
                .onAppear { if nav.album != nil { sc.scrollTo("panel") } }
            }
        }
    }
}
/// Opens under its row in the sleeve's own colours, the way iTunes 11 did.
struct AlbumPanel: View {
    @EnvironmentObject var nav: Nav; @EnvironmentObject var engine: Engine; @EnvironmentObject var player: Player; let album: Album, wide: Bool
    var body: some View {
        let t = Tint(album), songs = engine.songs(album.id)
        HStack(alignment: .top, spacing: 40) {
            VStack(alignment: .leading, spacing: 0) {
                Title(album.title, 38).fixedSize(horizontal: false, vertical: true); Button { nav.show(band: album.artist) } label: { Text(album.artist).font(.ui(16, .bold)) }.buttonStyle(Plain(hover: nil)).help("More by \(album.artist)").padding(.top, 4); Text(album.about).padding(.top, 8).frame(maxWidth: 520, alignment: .leading)
                HStack(spacing: 18) { Button("Play") { player.play(songs.map(\.id)) }; Button("More Like This") { nav.side = .talk; engine.send("talk", ["message": "Make another album in the spirit of \"\(album.title)\" by \(album.artist)"]) }; Button("Add a Song") { engine.more(album) }; Button("Delete Album…") { engine.delete(album) } }.buttonStyle(Plain(hover: nil)).font(.ui(15, .bold)).padding(.vertical, 14)
                ForEach(Array(songs.enumerated()), id: \.element.id) { i, s in SongRow(track: s, number: i + 1, from: songs.map(\.id)) }
            }
            if wide { Cover(id: album.id).frame(width: 250) }
        }.padding(.horizontal, 28).padding(.vertical, 32).frame(maxWidth: .infinity, alignment: .leading).background(t.bg).foregroundStyle(t.ink)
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
                TableColumn("Title", value: \.title) { s in HStack(spacing: 6) { if player.id == s.id { Image(systemName: "speaker.wave.2.fill").font(.system(size: 10)).foregroundStyle(Color.hot) }; Text(s.title).font(.ui(14, player.id == s.id ? .bold : .plain)) } }.width(min: 120, ideal: 165)
                TableColumn("Artist", value: \.artist) { Text($0.artist).font(.ui(14)) }.width(min: 70, ideal: 120)
                TableColumn("Album", value: \.name) { Text($0.name).font(.ui(14)) }.width(min: 70, ideal: 130)
                TableColumn("Key", value: \.key) { Text($0.key).font(.ui(14)) }.width(min: 50, ideal: 62)
                TableColumn("BPM", value: \.bpm) { Text("\(Int($0.bpm))").font(.ui(14)).monospacedDigit() }.width(44)
                TableColumn("Time", value: \.length) { Text(clock($0.length)).font(.ui(14)).monospacedDigit() }.width(46)
                TableColumn("Love", value: \.loved) { Heart(track: $0.track) }.width(46)
            }
            .scrollContentBackground(.hidden).contextMenu(forSelectionType: String.self) { sel in if let t = engine.track(sel.first) { TrackMenu(track: t) } } primaryAction: { sel in if let f = sel.first { player.play(ids, from: f) } }
            .overlay { if shown.isEmpty { Text(q.isEmpty ? "Songs appear here as Claude finishes them." : "No songs match that.").font(.ui(17, .medium)).foregroundStyle(Color.soft) } }
        }.padding(.horizontal, 28).padding(.bottom, 10)
    }
    func column(_ n: String, _ values: [String], _ sel: Binding<String?>) -> some View {
        let v = Array(Set(values)).sorted()
        return ScrollView { VStack(alignment: .leading, spacing: 0) { line("All \(n)s (\(v.count))", nil, sel); ForEach(v, id: \.self) { line($0, $0, sel) } }.padding(.vertical, 4) }.background(Color.lift).accessibilityLabel("\(n) filter")
    }
    func line(_ s: String, _ v: String?, _ sel: Binding<String?>) -> some View { Button { sel.wrappedValue = v } label: { Text(s).font(.ui(14)).lineLimit(1).padding(.horizontal, 12).padding(.vertical, 3).frame(maxWidth: .infinity, alignment: .leading).background(sel.wrappedValue == v ? Color.ink : .clear).foregroundStyle(sel.wrappedValue == v ? Color.paper : Color.ink) }.buttonStyle(Plain(hover: nil)) }
}

struct PlaylistsPage: View {
    @EnvironmentObject var engine: Engine; @EnvironmentObject var nav: Nav
    var body: some View {
        if let p = engine.playlists.first(where: { $0.id == nav.list }) { PlaylistView(list: p).id(p.id) } else {
            ScrollView { VStack(alignment: .leading, spacing: 18) { Link2("New Playlist") { Task { if let r = await engine.post("playlist"), let id = r["id"] as? String { try? await Task.sleep(for: .milliseconds(250)); nav.list = id } } }; ListGrid(lists: engine.playlists) }.frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 28).padding(.vertical, 8) }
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
                Quad(list: list, size: 160)
                VStack(alignment: .leading, spacing: 4) {
                    if list.by == "smart" { Title(list.name, 40) } else { TextField("Name", text: $name, axis: .vertical).lineLimit(1...3).lineSpacing(-5).textFieldStyle(.plain).font(.ui(name.count > 18 ? 28 : 40, .show)).onSubmit { engine.send("playlist", ["id": list.id, "name": name]) } }
                    Text(list.about).foregroundStyle(Color.soft); Text("\(songs.count) \(songs.count == 1 ? "track" : "tracks"), \(clock(songs.reduce(0) { $0 + ($1.duration ?? 0) }))\(list.by == "claude" ? ". Chosen by Claude" : "")").foregroundStyle(Color.soft)
                    HStack(spacing: 18) { Link2("Play") { player.play(list.tracks) }; if list.by != "smart" { Link2("Delete Playlist") { nav.list = nil; engine.send("playlist", ["id": list.id, "remove": true]) } } }.padding(.top, 8)
                }
            }.padding(.bottom, 20)
            if songs.isEmpty { Text("Nothing here yet. Drag songs onto this playlist, or right-click a song to add it.").font(.ui(17, .medium)).foregroundStyle(Color.soft); Spacer() } else {
                List { ForEach(Array(songs.enumerated()), id: \.element.id) { i, t in SongRow(track: t, number: i + 1, from: list.tracks, list: list).listRowInsets(EdgeInsets()).listRowSeparator(.hidden).listRowBackground(Color.clear) }.onMove(perform: list.by == "smart" ? nil : { f, to in var o = list.tracks; o.move(fromOffsets: f, toOffset: to); engine.send("playlist", ["id": list.id, "order": o]) }) }.listStyle(.plain).scrollContentBackground(.hidden)
            }
        }.padding(.horizontal, 28).padding(.top, 8).onAppear { name = list.name }
    }
}

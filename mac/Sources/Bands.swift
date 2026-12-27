import SwiftUI

/// Where a new album is up to: choosing who plays it, or waiting for Claude's questions.
enum Making: Equatable { case choose, asking(String?) }

struct Band: Identifiable {
    let name: String, albums: [Album]; var id: String { name }
    var about: String? { albums.first { $0.band?.isEmpty == false }?.band }
    var genres: String { var seen = Set<String>(); return albums.map { named($0.genre) }.filter { seen.insert($0).inserted }.joined(separator: ", ") }
}
extension Engine {
    /// Newest first, and each band's albums newest first.
    var bands: [Band] { Dictionary(grouping: lib?.albums ?? [], by: \.artist).map { Band(name: $0, albums: $1.sorted { $0.at > $1.at }) }.sorted { $0.albums[0].at > $1.albums[0].at } }
    func band(_ n: String?) -> Band? { bands.first { $0.name == n } }
}
extension Nav {
    func show(band n: String) { withAnimation(.snappy) { now = false; making = nil; band = n } }
    /// Asks Claude for its questions. They arrive as the library's pending request.
    func newAlbum(by n: String?, _ engine: Engine) {
        withAnimation(.snappy) { now = false; making = .asking(n) }
        Task { if await engine.post("album", n.map { ["artist": $0] } ?? [:]) == nil { making = nil } }
    }
}

/// Every band in the library, as a bill poster.
struct BandsView: View {
    @EnvironmentObject var engine: Engine; @EnvironmentObject var nav: Nav
    var body: some View {
        let q = nav.search.lowercased(), all = engine.bands.filter { q.isEmpty || ($0.name + " " + $0.genres).lowercased().contains(q) }
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                if all.isEmpty { Text(q.isEmpty ? "Bands turn up here with their first album." : "No bands match that.").font(.ui(17, .medium)).foregroundStyle(Color.soft) }
                ForEach(all) { BandLine(band: $0) }
            }.padding(.horizontal, 28).padding(.top, 6).padding(.bottom, 36)
        }
    }
}
struct BandLine: View {
    @EnvironmentObject var nav: Nav; let band: Band; @State private var over = false
    var body: some View {
        Button { nav.show(band: band.name) } label: {
            HStack(spacing: 18) {
                VStack(alignment: .leading, spacing: 1) { Text(band.name).font(.ui(38, .show)).lineLimit(1).minimumScaleFactor(0.5); Text(band.genres + (band.albums.count > 1 ? ", \(band.albums.count) albums" : "")).font(.ui(14)).foregroundStyle(over ? Color.paper : Color.soft) }
                Spacer(minLength: 0); HStack(spacing: 4) { ForEach(band.albums.prefix(3)) { Cover(id: $0.id).frame(width: 76) } }
            }.padding(10).background(over ? Color.ink : .clear).foregroundStyle(over ? Color.paper : Color.ink)
        }.buttonStyle(Plain(hover: nil)).onHover { over = $0 }.overlay(alignment: .bottom) { Rectangle().fill(Color.rule).frame(height: 1) }
    }
}
/// One band: who they are, everything they've made, and a way to ask for more.
struct BandPage: View {
    @EnvironmentObject var engine: Engine; @EnvironmentObject var player: Player; @EnvironmentObject var nav: Nav; @EnvironmentObject var jobs: Jobs; let band: Band
    var body: some View {
        let all = band.albums.flatMap { engine.songs($0.id) }.map(\.id), next = jobs.all.filter { $0.artist == band.name }
        GeometryReader { g in
            ScrollView {
                VStack(alignment: .leading, spacing: 38) {
                    VStack(alignment: .leading, spacing: 0) {
                        Text(band.name).font(.ui(min(84, max(44, g.size.width * 0.105)), .show)).lineLimit(2).minimumScaleFactor(0.5).fixedSize(horizontal: false, vertical: true).lineSpacing(-g.size.width * 0.018).accessibilityAddTraits(.isHeader)
                        if let a = band.about { Text(a).font(.ui(16)).frame(maxWidth: 600, alignment: .leading).fixedSize(horizontal: false, vertical: true).padding(.top, 6) } else { Text(band.genres).font(.ui(16)).foregroundStyle(Color.soft).padding(.top, 2) }
                        HStack(spacing: 18) { Button("New Album by This Band") { nav.newAlbum(by: band.name, engine) }.buttonStyle(Solid(size: 15)); Link2("Play Everything") { player.play(all) } }.padding(.top, 18)
                    }
                    ForEach(next) { WorkTile(job: $0).frame(height: 132) }
                    ForEach(band.albums) { a in let songs = engine.songs(a.id)
                        HStack(alignment: .top, spacing: 24) {
                            Button { nav.show(album: a.id) } label: { Cover(id: a.id).frame(width: min(220, g.size.width * 0.27)) }.buttonStyle(Plain(hover: nil)).accessibilityLabel(a.title)
                            VStack(alignment: .leading, spacing: 0) {
                                Title(a.title, 28); Text(a.about).foregroundStyle(Color.soft).fixedSize(horizontal: false, vertical: true).padding(.top, 3).padding(.bottom, 12)
                                ForEach(Array(songs.enumerated()), id: \.element.id) { i, s in SongRow(track: s, number: i + 1, from: songs.map(\.id)) }
                            }.frame(maxWidth: .infinity, alignment: .leading)
                        }
                    }
                }.padding(.horizontal, 28).padding(.top, 8).padding(.bottom, 36).frame(maxWidth: .infinity, alignment: .leading)
            }
        }
    }
}

/// New Album: who's playing, then Claude's questions, then it's written.
struct NewAlbumPage: View {
    @EnvironmentObject var engine: Engine; @EnvironmentObject var nav: Nav; let making: Making?
    var body: some View {
        if let p = engine.lib?.pending, p.kind == "album" { asked(p) } else if case .asking(let n) = making { wait(n) } else { choose }
    }
    func title(_ s: String, _ sub: String) -> some View { VStack(alignment: .leading, spacing: 0) { Title(s, 46); Text(sub).font(.ui(16)).foregroundStyle(Color.soft) }.padding(.bottom, 24) }
    var choose: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                title("Who's playing?", "Ask a band you know for another record, or have Claude invent one.")
                LazyVGrid(columns: [GridItem(.adaptive(minimum: 150, maximum: 220), spacing: 18, alignment: .topLeading)], alignment: .leading, spacing: 22) {
                    Button { nav.newAlbum(by: nil, engine) } label: { cell("Someone new", "Claude asks who they are") { Rectangle().fill(Color.ink).aspectRatio(1, contentMode: .fit).overlay(alignment: .bottomLeading) { Text("A new\nband").font(.ui(36, .show)).lineSpacing(-4).foregroundStyle(Color.paper).padding(14) } } }
                    ForEach(engine.bands) { b in Button { nav.newAlbum(by: b.name, engine) } label: { cell(b.name, "\(b.genres), \(b.albums.count) \(b.albums.count == 1 ? "album" : "albums")") { Cover(id: b.albums[0].id) } } }
                }.buttonStyle(Plain(hover: nil))
                Link2("Never Mind") { nav.making = nil }.padding(.top, 26)
            }.padding(.horizontal, 28).padding(.vertical, 14).frame(maxWidth: .infinity, alignment: .leading)
        }
    }
    func cell(_ n: String, _ sub: String, @ViewBuilder _ art: () -> some View) -> some View { VStack(alignment: .leading, spacing: 1) { art().padding(.bottom, 6); Text(n).font(.ui(14, .bold)).lineLimit(1); Text(sub).font(.ui(13)).foregroundStyle(Color.soft).lineLimit(1) }.contentShape(Rectangle()) }
    func wait(_ n: String?) -> some View {
        VStack(alignment: .leading, spacing: 0) { title("One moment", n.map { "Claude is going back over what \($0) have made." } ?? "Claude is thinking of what to ask about them."); ProgressView().controlSize(.small) }.padding(.horizontal, 28).padding(.vertical, 14).frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }
    func asked(_ p: Pending) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            title(p.artist == nil ? "A new band" : "A new album", p.artist.map { "By \($0). Answer these and Claude plans it." } ?? "Answer these and Claude invents them, then plans their first record.")
            Questions(pending: p, action: "Start Writing", big: true) { a in
                nav.making = nil; nav.band = p.artist; if p.artist == nil { nav.page = .home }
                Task { await engine.post("answer", ["answers": a]); engine.say(engine.stopped == nil ? "Claude is planning it now" : "Saved. Claude plans it as soon as it can write again") }
            }.id(p.id)
            Link2("Never Mind") { nav.making = nil; engine.send("unask") }.padding(.top, 14)
        }.padding(.horizontal, 28).padding(.top, 14).padding(.bottom, 20).frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }
}

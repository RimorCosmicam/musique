import SwiftUI

/// Where a new album is up to: choosing who plays it, or waiting for Claude's questions.
enum Making: Equatable { case choose, asking(String?) }

struct Band: Identifiable {
    let name: String, albums: [Album]; var id: String { name }
    var about: String? { albums.first { $0.band?.isEmpty == false }?.band }
    var genres: String { var seen = Set<String>(); return albums.map(\.genre).filter { seen.insert($0).inserted }.joined(separator: ", ") }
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

/// One band: who they are, everything they've made, and a way to ask for more.
struct BandPage: View {
    @EnvironmentObject var engine: Engine; @EnvironmentObject var player: Player; @EnvironmentObject var nav: Nav; @EnvironmentObject var jobs: Jobs; let band: Band
    var body: some View {
        let t = Tint(band.albums[0]), all = band.albums.flatMap { engine.songs($0.id) }.map(\.id), next = jobs.all.filter { $0.artist == band.name }
        GeometryReader { g in
            let size = min(120, max(44, (g.size.width - 72) / CGFloat(max(6, band.name.count)) * 2.05))
            ScrollView {
                VStack(alignment: .leading, spacing: 0) {
                    VStack(alignment: .leading, spacing: 0) {
                        Text(band.name.lowercased()).font(.ui(size, .thin)).tracking(-size * 0.045).lineLimit(1).minimumScaleFactor(0.5).padding(.leading, -size * 0.04).accessibilityAddTraits(.isHeader)
                        Text(band.about ?? band.albums[0].about).font(.ui(17)).frame(maxWidth: 620, alignment: .leading).fixedSize(horizontal: false, vertical: true).padding(.top, 8)
                        HStack(spacing: 22) {
                            Button { nav.newAlbum(by: band.name, engine) } label: { Text("New Album").padding(.horizontal, 18).padding(.vertical, 9).background(t.ink).foregroundStyle(t.bg) }
                            Button("Play Everything") { player.play(all) }
                            Text("\(band.genres), \(band.albums.count) \(band.albums.count == 1 ? "album" : "albums")").font(.ui(15)).opacity(0.8)
                        }.buttonStyle(Plain(hover: nil)).font(.ui(16, .bold)).padding(.top, 22)
                    }.padding(.horizontal, 36).padding(.top, 30).padding(.bottom, 32).frame(maxWidth: .infinity, alignment: .leading).background(t.bg).foregroundStyle(t.ink)
                    VStack(alignment: .leading, spacing: 40) {
                        ForEach(next) { WorkTile(job: $0).frame(height: 130) }
                        ForEach(band.albums) { a in let songs = engine.songs(a.id)
                            HStack(alignment: .top, spacing: 30) {
                                Button { nav.show(album: a.id) } label: { Cover(id: a.id).frame(width: min(230, g.size.width * 0.28)) }.buttonStyle(Plain(hover: nil)).accessibilityLabel(a.title)
                                VStack(alignment: .leading, spacing: 0) {
                                    Text(a.title).font(.ui(30, .light)).tracking(-0.8); Text(a.about).foregroundStyle(Color.soft).fixedSize(horizontal: false, vertical: true).padding(.top, 2).padding(.bottom, 12)
                                    ForEach(Array(songs.enumerated()), id: \.element.id) { i, s in SongRow(track: s, number: i + 1, from: songs.map(\.id)) }
                                }.frame(maxWidth: .infinity, alignment: .leading)
                            }
                        }
                    }.padding(36)
                }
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
    func title(_ s: String, _ sub: String) -> some View { VStack(alignment: .leading, spacing: 0) { Text(s).font(.ui(62, .thin)).tracking(-2.2).accessibilityAddTraits(.isHeader); Text(sub).font(.ui(18, .light)).foregroundStyle(Color.soft) }.padding(.bottom, 24) }
    var choose: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                title("who's playing?", "Ask a band you know for another record, or have Claude invent one.")
                LazyVGrid(columns: [GridItem(.adaptive(minimum: 170, maximum: 230), spacing: 18, alignment: .topLeading)], alignment: .leading, spacing: 22) {
                    Button { nav.newAlbum(by: nil, engine) } label: { cell("Someone new", "Claude asks who they are") { Rectangle().fill(.heat).aspectRatio(1, contentMode: .fit).overlay(alignment: .topLeading) { Text("a new\nband").font(.ui(40, .thin)).tracking(-1.4).lineSpacing(-6).foregroundStyle(.white).padding(16) } } }
                    ForEach(engine.bands) { b in Button { nav.newAlbum(by: b.name, engine) } label: { cell(b.name, "\(b.genres), \(b.albums.count) \(b.albums.count == 1 ? "album" : "albums")") { Cover(id: b.albums[0].id) } } }
                }.buttonStyle(Plain(hover: nil))
                Link2("Never Mind") { nav.making = nil }.padding(.top, 26)
            }.padding(.horizontal, 36).padding(.vertical, 14).frame(maxWidth: .infinity, alignment: .leading)
        }
    }
    func cell(_ n: String, _ sub: String, @ViewBuilder _ art: () -> some View) -> some View { VStack(alignment: .leading, spacing: 1) { art().padding(.bottom, 6); Text(n).font(.ui(15, .medium)).lineLimit(1); Text(sub).font(.ui(13)).foregroundStyle(Color.soft).lineLimit(1) }.contentShape(Rectangle()) }
    func wait(_ n: String?) -> some View {
        VStack(alignment: .leading, spacing: 0) { title("one moment", n.map { "Claude is going back over what \($0) have made." } ?? "Claude is thinking of what to ask about them."); ProgressView().controlSize(.small) }.padding(.horizontal, 36).padding(.vertical, 14).frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }
    func asked(_ p: Pending) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            title(p.artist == nil ? "a new band" : "a new album", p.artist.map { "By \($0). Answer these and Claude plans it." } ?? "Answer these and Claude invents them, then plans their first record.")
            Questions(pending: p, action: "Start Writing", big: true) { a in
                nav.making = nil; nav.band = p.artist; if p.artist == nil { nav.page = .play }
                Task { await engine.post("answer", ["answers": a]); engine.say(engine.stopped == nil ? "Claude is planning it now" : "Saved. Claude plans it as soon as it can write again") }
            }.id(p.id)
            Link2("Never Mind") { nav.making = nil; engine.send("unask") }.padding(.top, 14)
        }.padding(.horizontal, 36).padding(.top, 14).padding(.bottom, 20).frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }
}
/// New Album on the wall. If questions are already waiting, it leads back to them.
struct NewAlbumTile: View {
    @EnvironmentObject var engine: Engine; @EnvironmentObject var nav: Nav; @State private var over = false
    var body: some View {
        let p = engine.lib?.pending.flatMap { $0.kind == "album" ? $0 : nil }
        Button { withAnimation(.snappy) { nav.making = .choose } } label: {
            VStack(alignment: .leading) { Text("new\nalbum").font(.ui(32, .thin)).tracking(-1.1).lineSpacing(-5); Spacer(minLength: 0); Text(p.map { "\($0.questions.count) questions waiting" } ?? "").font(.ui(13)) }
                .padding(14).frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading).background(Color.ink).foregroundStyle(Color.paper).overlay { Rectangle().strokeBorder(Color.hot, lineWidth: over ? 4 : 0) }
        }.buttonStyle(Plain(hover: nil)).onHover { over = $0 }.accessibilityLabel("New album")
    }
}

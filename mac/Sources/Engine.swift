import AppKit
import Foundation

/// Jobs change several times a second while Claude writes, so they live apart from the library.
@MainActor final class Jobs: ObservableObject {
    @Published var all: [Job] = []
    func forTrack(_ id: String) -> Job? { all.first { $0.trackId == id } }
}

/// The link to the writing engine: starts it when needed, follows its events, sends it requests.
@MainActor final class Engine: ObservableObject {
    @Published var lib: Library?
    @Published var trouble: String?
    @Published var toast: String?
    let jobs = Jobs()
    var onReady: (() -> Void)?, onChange: (() -> Void)?
    private var process: Process?
    static let port = ProcessInfo.processInfo.environment["MUSIQUE_PORT"] ?? "4747"
    private let base = URL(string: "http://localhost:\(Engine.port)")!
    private var albums: [String: Album] = [:], tracks: [String: Track] = [:]

    func track(_ id: String?) -> Track? { id.flatMap { tracks[$0] } }
    func album(_ id: String?) -> Album? { id.flatMap { albums[$0] } }
    func album(of t: Track) -> Album? { albums[t.albumId] }
    func songs(_ album: String) -> [Track] { (lib?.tracks ?? []).filter { $0.albumId == album }.sorted { $0.n < $1.n } }
    var ready: [Track] { (lib?.tracks ?? []).filter(\.ready) }
    var fresh: [Track] { ready.filter(\.fresh).sorted { ($0.readyAt ?? 0) < ($1.readyAt ?? 0) } }
    var smart: [Playlist] {
        let r = ready
        func make(_ n: String, _ a: String, _ t: [Track]) -> Playlist { Playlist(id: "s:" + n, by: "smart", name: n, about: a, tracks: t.map(\.id)) }
        return [make("Loved", "Everything you gave a heart", r.filter { $0.rating == 1 }), make("Most played", "What you keep coming back to", r.filter { $0.plays > 1 }.sorted { $0.plays > $1.plays }), make("Not heard yet", "Written for you, waiting", fresh)].filter { !$0.tracks.isEmpty }
    }
    var playlists: [Playlist] { (lib?.playlists ?? []) + smart }

    func set(_ l: Library) {
        albums = Dictionary(l.albums.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a }); tracks = Dictionary(l.tracks.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
        lib = l; jobs.all = l.jobs; onChange?()
    }
    func run() async {
        var misses = 0
        while !Task.isCancelled {
            do {
                var r = URLRequest(url: base.appendingPathComponent("api/events")); r.timeoutInterval = 60
                let (bytes, _) = try await URLSession.shared.bytes(for: r); var type = ""; misses = 0; trouble = nil
                for try await line in bytes.lines {
                    if line.hasPrefix("event: ") { type = String(line.dropFirst(7)) } else if line.hasPrefix("data: ") { handle(type, Data(line.dropFirst(6).utf8)) }
                }
            } catch { misses += 1 }
            if misses == 1 { start() }
            if misses == 40 { trouble = "The writing engine isn't starting. Quit Musique and open it again; if that doesn't help, install a fresh copy." ; misses = 0 }
            try? await Task.sleep(for: .milliseconds(300))
        }
    }
    private func handle(_ type: String, _ data: Data) {
        let d = JSONDecoder()
        switch type {
        case "state": do { set(try d.decode(Library.self, from: data)) } catch { trouble = "The library couldn't be read: \(error)" }
        case "job": if let j = try? d.decode(Job.self, from: data) { if let i = jobs.all.firstIndex(where: { $0.id == j.id }) { jobs.all[i] = j } else { jobs.all.append(j) } }
        case "ready": onReady?()
        default: break
        }
    }
    private func start() {
        guard process?.isRunning != true else { return }
        let p = Process(); p.executableURL = URL(fileURLWithPath: Paths.node); p.arguments = [Paths.root + "/server/index.mjs"]; p.currentDirectoryURL = URL(fileURLWithPath: Paths.root)
        var env = ProcessInfo.processInfo.environment; env["MUSIQUE_PARENT"] = String(getpid()); env["MUSIQUE_DATA"] = Paths.data; env["PORT"] = Engine.port; env["OPENSSL_CONF"] = "/dev/null"; env["MUSIQUE_SHARED"] = Paths.shared ? "1" : "0"; p.environment = env
        p.standardOutput = FileHandle.nullDevice; p.standardError = FileHandle.nullDevice
        do { try p.run(); process = p } catch { trouble = "Part of Musique is missing. Install a fresh copy." }
    }
    func stop() { process?.terminate() }

    @discardableResult func post(_ path: String, _ body: [String: Any] = [:]) async -> [String: Any]? {
        var r = URLRequest(url: base.appendingPathComponent("api/" + path)); r.httpMethod = "POST"; r.timeoutInterval = 400
        r.setValue("1", forHTTPHeaderField: "x-musique"); r.setValue("application/json", forHTTPHeaderField: "content-type"); r.httpBody = try? JSONSerialization.data(withJSONObject: body)
        guard let (d, res) = try? await URLSession.shared.data(for: r) else { say("The writing engine isn't answering"); return nil }
        let j = (try? JSONSerialization.jsonObject(with: d)) as? [String: Any]
        if (res as? HTTPURLResponse)?.statusCode != 200 { say(j?["error"] as? String ?? "That didn't work"); return nil }
        return j
    }
    func send(_ path: String, _ body: [String: Any] = [:]) { Task { await post(path, body) } }
    func say(_ m: String) { toast = m; Task { try? await Task.sleep(for: .seconds(2.6)); if toast == m { toast = nil } } }
    func rate(_ t: Track, _ r: Int) {
        let v = track(t.id)?.rating == r ? 0 : r
        if let i = lib?.tracks.firstIndex(where: { $0.id == t.id }) { lib!.tracks[i].rating = v; tracks[t.id]?.rating = v }
        if v == 1 { say("Loved. Claude will take note") }; send("rate", ["id": t.id, "rating": v])
    }
    func write(_ t: Track) { send("write", ["id": t.id]); say("\"\(t.title)\" is next in line") }
    func redo(_ t: Track) { send("redo", ["id": t.id]); say(stopped == nil ? "Claude is writing a new song in its place" : "Saved. Claude writes it as soon as it can") }
    func more(_ a: Album) { send("more", ["album": a.id]); say(stopped == nil ? "Claude is writing another song for \"\(a.title)\"" : "Saved. Claude writes it as soon as it can") }
    /// Deleting is for good, so it always asks first.
    private func sure(_ what: String, _ detail: String, _ button: String) -> Bool {
        let a = NSAlert(); a.messageText = what; a.informativeText = detail; a.alertStyle = .warning; a.addButton(withTitle: button).hasDestructiveAction = true; a.addButton(withTitle: "Cancel"); return a.runModal() == .alertFirstButtonReturn
    }
    func delete(_ t: Track) {
        let last = songs(t.albumId).count == 1, name = album(of: t)?.title ?? ""
        guard sure("Delete \"\(t.title)\"?", last ? "It's the last song on \"\(name)\", so the album goes too. This can't be undone." : "This can't be undone.", "Delete Song") else { return }; send("remove", ["id": t.id])
    }
    func delete(_ a: Album) { let n = songs(a.id).count; if sure("Delete \"\(a.title)\"?", "The album and its \(n == 1 ? "song" : "\(n) songs") will be deleted. This can't be undone.", "Delete Album") { send("remove", ["album": a.id]) } }
    func add(_ track: String, to list: String?) { send("playlist", list.map { ["id": $0, "add": track] } ?? ["add": track]); say("Added") }

    /// What to tell the listener when Claude isn't writing.
    var stopped: (String, String?)? {
        guard let l = lib, let why = l.why else { return nil }
        func at(_ ms: Double?) -> String { Date(timeIntervalSince1970: (ms ?? 0) / 1000).formatted(date: .omitted, time: .shortened) }
        switch why {
        case "paused": return ("Writing is paused.", "Resume")
        case "limit": return ("Your 5-hour limit is used up. Claude starts writing again at \(at(l.until)); everything here still plays.", nil)
        case "week": return ("Your weekly limit is nearly used up, so Claude has stopped writing. Everything here still plays.", nil)
        case "cap": return ("Claude has used the share of your 5-hour limit you allowed. It carries on at \(at(l.usage?.five?.resetsAt)).", "Settings")
        case "signin": return ("You're signed out of Claude, so nothing new is being written.", "Sign In")
        case "budget": return ("Today's budget of \(l.settings.budget.formatted(.currency(code: "USD"))) is used up. Claude carries on tomorrow; everything here still plays.", "Settings")
        case "retry": return ("Something went wrong and Claude will try again shortly. \(l.note)", nil)
        default: return nil
        }
    }
}

import Foundation

struct Track: Codable, Identifiable, Hashable {
    var id: String, albumId: String, n: Double, title: String, status: String, plays: Int, skips: Int, rating: Int
    var duration: Double?, bpm: Double?, key: String?, meter: String?, about: String?, insts: [String]?, drums: Bool?, readyAt: Double?, last: Double?, keys: Int?, keysFailed: Bool?, open: Bool? = nil, replaces: String? = nil
    var ready: Bool { status == "ready" }
    var fresh: Bool { ready && plays == 0 && skips == 0 && last == nil && rating != -1 }
    var instruments: [String] { (insts ?? []).map { $0.replacingOccurrences(of: "_", with: " ") } }
}
struct Album: Codable, Identifiable, Hashable { var id: String, title: String, artist: String, genre: String, about: String, palette: [String], at: Double, band: String? }
struct Playlist: Codable, Identifiable, Hashable { var id: String, by: String, name: String, about: String, tracks: [String] }
struct ChatLine: Codable, Hashable { var who: String, text: String, did: String?, at: Double }
struct Job: Codable, Identifiable, Hashable {
    var id: String, kind: String, genre: String?, brief: String?, artist: String? = nil, stage: String, trackId: String?, notes: Int, code: String
    var progress: String {
        stage == "recording" ? "recording the instruments" : kind == "album" ? "planning the album and its sleeve" : kind == "playlists" ? "choosing playlists" : notes > 0 ? "\(notes) notes so far" : "thinking it through"
    }
}
struct Usage: Codable { struct W: Codable { var used: Double, resetsAt: Double }; var five: W?, week: W?, now: Double? }
struct Prefs: Codable { var genres: [String], onboarded: Bool, model: String, ahead: Int, cap: Double, budget: Double, paused: Bool }
struct Auth: Codable { var installed: Bool, signedIn: Bool, account: String?, plan: String?, step: String?, problem: String, plans: Bool }
struct Pending: Codable, Equatable { struct Q: Codable, Equatable { var q: String, options: [String] }; var id: String, kind: String, request: String, artist: String? = nil, questions: [Q] }
struct Genre: Codable, Identifiable, Hashable { var name: String, about: String, group: String?; var id: String { name } }
struct Library: Codable {
    var settings: Prefs, taste: String, usage: Usage?, albums: [Album], tracks: [Track], playlists: [Playlist], chat: [ChatLine], pending: Pending?, auth: Auth, spent: Double, why: String?, until: Double, note: String, jobs: [Job], genres: [Genre]
}
struct Timeline: Codable {
    struct Section: Codable { var name: String, t: Double, bars: Int }
    struct Part: Codable { var id: String, inst: String, drum: Bool, notes: [[Double?]] }
    var duration: Double, sections: [Section], tracks: [Part]
}
enum Paths {
    static let root = Bundle.main.bundlePath + "/Contents/Resources/engine"
    static let node = Bundle.main.bundlePath + "/Contents/MacOS/node"
    static let shared = Bundle.main.object(forInfoDictionaryKey: "MusiqueShared") as? Bool ?? false
    /// The library lives with the person's files, so replacing the app never touches it.
    static let data = ProcessInfo.processInfo.environment["MUSIQUE_DATA"] ?? NSHomeDirectory() + "/Library/Application Support/Musique"
    static func track(_ id: String, _ file: String) -> URL { URL(fileURLWithPath: "\(data)/tracks/\(id)/\(file)") }
    static func cover(_ id: String) -> URL { URL(fileURLWithPath: "\(data)/covers/\(id).svg") }
}
func clock(_ s: Double?) -> String { guard let s, s.isFinite else { return "" }; return String(format: "%d:%02d", Int(s) / 60, Int(s) % 60) }

import AVFoundation
import AppKit
import MediaPlayer

/// Where a drag on a timeline is pointing. The music carries on until the drag ends, then jumps there.
@MainActor final class Scrub: ObservableObject {
    @Published private(set) var at: Double?
    private var track: String?
    func move(_ p: Player, to t: Double) { if at == nil { guard track == nil else { return }; track = p.id }; if track == p.id { at = max(0, min(p.length - 0.2, t)) } else { at = nil } }
    func end(_ p: Player) { if let at, track == p.id { p.seek(at) }; cancel() }
    func cancel() { if at != nil { at = nil }; track = nil }
}

/// Plays finished tracks from disk, keeps the queue, and answers media keys and Control Center.
@MainActor final class Player: NSObject, ObservableObject, AVAudioPlayerDelegate {
    @Published private(set) var queue: [String] = []
    @Published private(set) var index = 0
    @Published private(set) var playing = false
    @Published private(set) var timeline: Timeline?
    @Published var shuffle = UserDefaults.standard.bool(forKey: "shuffle") { didSet { UserDefaults.standard.set(shuffle, forKey: "shuffle"); if shuffle, index + 1 < queue.count { queue[(index + 1)...].shuffle() } } }
    @Published var volume = UserDefaults.standard.object(forKey: "volume") as? Double ?? 0.85 { didSet { audio?.volume = Float(volume * volume); UserDefaults.standard.set(volume, forKey: "volume") } }
    private var audio: AVAudioPlayer?, upcoming: (String, AVAudioPlayer)?, mix = false, new = false, counted = true, timer: Timer?
    let engine: Engine, scrub = Scrub()
    /// Set while the keys are being played: the player stays quiet, and anything that would start it pauses the game instead.
    var held: (() -> Void)?
    private var level: Float { Snapshots.testing ? 0 : Float(volume * volume) }

    init(_ e: Engine) { engine = e; super.init(); e.onReady = { [weak self] in guard let self else { return }; if mix { extend() }; if track == nil { ready() } }; e.onChange = { [weak self] in self?.tidy() } }
    var id: String? { queue.indices.contains(index) ? queue[index] : nil }
    var track: Track? { engine.track(id) }
    var time: Double { audio?.currentTime ?? 0 }
    var length: Double { audio?.duration ?? track?.duration ?? 1 }
    var next: [String] { Array(queue.dropFirst(index + 1)) }

    /// Puts something new on the deck, ready to play.
    private func ready() { let q = (engine.fresh.isEmpty ? favourites : engine.fresh).map(\.id); guard !q.isEmpty else { return }; queue = q; index = 0; mix = true; new = false; load(play: false) }
    func restore() {
        let d = UserDefaults.standard; let at = d.double(forKey: "at"), i = d.integer(forKey: "index"), all = d.stringArray(forKey: "queue") ?? []
        guard all.indices.contains(i), engine.track(all[i])?.ready == true else { return ready() }
        let now = all[i]; queue = all.filter { engine.track($0)?.ready == true }; index = queue.firstIndex(of: now) ?? 0; mix = d.bool(forKey: "mix"); new = d.bool(forKey: "new"); load(play: false); audio?.currentTime = at; info()
    }
    private func save() { guard !Snapshots.testing else { return }; let d = UserDefaults.standard; let cut = max(0, index - 100); d.set(Array(queue.dropFirst(cut)), forKey: "queue"); d.set(index - cut, forKey: "index"); d.set(time, forKey: "at"); d.set(mix, forKey: "mix"); d.set(new, forKey: "new") }
    private func open(_ id: String) -> AVAudioPlayer? { let a = try? AVAudioPlayer(contentsOf: Paths.track(id, "audio.m4a")); a?.delegate = self; a?.volume = level; a?.prepareToPlay(); return a }

    private func load(play: Bool = true) {
        guard let id else { return }
        audio?.stop(); audio = upcoming?.0 == id ? upcoming?.1 : open(id); audio?.volume = level; upcoming = nil; counted = false
        timeline = (try? Data(contentsOf: Paths.track(id, "timeline.json"))).flatMap { try? JSONDecoder().decode(Timeline.self, from: $0) }
        guard audio != nil else { playing = false; engine.say("Couldn't open \"\(track?.title ?? "that track")\""); return }
        if play { audio?.play() }; playing = play
        if let n = next.first, let a = open(n) { upcoming = (n, a) }
        if timer == nil { timer = .scheduledTimer(withTimeInterval: 1, repeats: true) { [weak self] _ in MainActor.assumeIsolated { self?.tick() } } }
        info(); save()
    }
    private func tick() {
        guard playing, let t = track else { return }
        if !counted && time > length * 0.6 { counted = true; engine.send("played", ["id": t.id, "done": true]) }
        if Int(time) % 5 == 0 { save() }
    }
    /// Every song that was started is reported once: finished, skipped early, or left partway, so it never comes back as unheard.
    private func leave(ended: Bool = false) { if !counted, let t = track, ended || time > 2 { engine.send("played", ["id": t.id, "done": ended ? true as Any : time < length * 0.35 ? false as Any : NSNull()]) }; counted = true }

    func play(_ ids: [String], from first: String? = nil, mix m: Bool = false, new n: Bool = false) {
        if let held { return held() }
        var q = ids.filter { engine.track($0)?.ready == true }; guard !q.isEmpty else { return engine.say("Nothing written here yet") }
        leave(); var i = first.flatMap { q.firstIndex(of: $0) } ?? 0
        if shuffle && !m && q.count > 1 { if first == nil { q.shuffle() } else { let f = q.remove(at: i); q.shuffle(); q.insert(f, at: 0) }; i = 0 }
        queue = q; index = i; mix = m; new = n; load()
    }
    private var favourites: [Track] { engine.ready.filter { $0.rating != -1 }.sorted { ($0.rating, -($0.last ?? 0)) > ($1.rating, -($1.last ?? 0)) } }
    func startMix() { let f = engine.fresh; play((f.isEmpty ? favourites : f).map(\.id), mix: true) }
    /// Only what hasn't been heard, each song once. New ones join as they're written, and then it stops. A song already playing carries on.
    func playNew() {
        if let held { return held() }; let f = engine.fresh.map(\.id); guard let id, f.contains(id), audio != nil else { return play(f, mix: true, new: true) }
        queue = [id] + f.filter { $0 != id }; index = 0; mix = true; new = true; upcoming = nil; if playing { save() } else { toggle() }
    }
    /// Songs deleted from the library leave the queue. One that was regenerated is followed by its replacement, in the same place.
    private func tidy() {
        guard !queue.isEmpty, !queue.allSatisfy({ engine.track($0) != nil }) else { return }
        let new = Dictionary((engine.lib?.tracks ?? []).filter(\.ready).compactMap { t in t.replaces.map { ($0, t.id) } }, uniquingKeysWith: { a, _ in a }), was = id
        let now = queue.map { engine.track($0) != nil ? $0 : new[$0] }, i = now[..<min(index, now.count)].compactMap { $0 }.count, here = now.indices.contains(index) ? now[index] : nil
        queue = now.compactMap { $0 }; index = i; upcoming = nil; if here == was { return save() }
        counted = true; if id != nil { load(play: playing && held == nil) } else { audio?.stop(); audio = nil; timeline = nil; playing = false; index = 0; queue = []; ready(); info() }
    }
    private func extend() {
        let have = Set(queue.dropFirst(max(0, index - 20))); var more = engine.fresh.map(\.id).filter { !have.contains($0) }
        if more.isEmpty && !new && index >= queue.count - 1 { let recent = Set(queue.suffix(max(1, min(8, engine.ready.count - 1)))); more = favourites.map(\.id).filter { !recent.contains($0) }.prefix(5).map { $0 } }
        queue += more
    }
    func toggle() { if let held { return held() }; guard track != nil else { return startMix() }; if playing { audio?.pause(); playing = false; save() } else if let a = audio { a.play(); playing = true } else { load() }; info() }
    func skip(auto: Bool = false) { if let held { return held() }; leave(ended: auto); extend(); if index + 1 < queue.count { index += 1; load() } else { audio?.stop(); audio?.currentTime = 0; playing = false; info(); engine.say(new ? "That's everything new. Claude is writing more" : "That's everything written so far") } }
    func back() { if let held { return held() }; if time > 4 || index == 0 { seek(0) } else { leave(); index -= 1; load() } }
    func jump(_ i: Int) { if let held { return held() }; guard queue.indices.contains(i) else { return }; leave(); index = i; load() }
    func seek(_ t: Double) { audio?.currentTime = max(0, min(length - 0.2, t)); info(); objectWillChange.send() }
    func playNext(_ id: String) { if track == nil { return play([id]) }; queue.insert(id, at: index + 1); upcoming = nil; engine.say("Playing next"); save() }
    func playLast(_ id: String) { if track == nil { return play([id]) }; queue.append(id); engine.say("Added to up next"); save() }
    func dislike() { if let t = track { let was = t.rating; engine.rate(t, -1); if was != -1 { skip() } } }
    nonisolated func audioPlayerDidFinishPlaying(_ p: AVAudioPlayer, successfully: Bool) { Task { @MainActor in if p === self.audio { self.skip(auto: true) } } }

    /// Puts a track in place without playing it.
    func cue(_ id: String?, at t: Double) { guard let id else { return }; queue = [id] + engine.ready.map(\.id).filter { $0 != id }; index = 0; load(play: false); audio?.currentTime = t; counted = true }
    func remote() {
        let c = MPRemoteCommandCenter.shared()
        func on(_ k: MPRemoteCommand, _ f: @escaping @MainActor () -> Void) { k.addTarget { _ in Task { @MainActor in f() }; return .success } }
        on(c.togglePlayPauseCommand) { self.toggle() }; on(c.playCommand) { if !self.playing { self.toggle() } }; on(c.pauseCommand) { if self.playing { self.toggle() } }
        on(c.nextTrackCommand) { self.skip() }; on(c.previousTrackCommand) { self.back() }
        c.changePlaybackPositionCommand.addTarget { e in guard let p = (e as? MPChangePlaybackPositionCommandEvent)?.positionTime else { return .commandFailed }; Task { @MainActor in self.seek(p) }; return .success }
    }
    private func info() {
        guard !Snapshots.testing else { return }
        let c = MPNowPlayingInfoCenter.default(); guard let t = track, let a = engine.album(of: t) else { c.nowPlayingInfo = nil; return }
        var i: [String: Any] = [MPMediaItemPropertyTitle: t.title, MPMediaItemPropertyArtist: a.artist, MPMediaItemPropertyAlbumTitle: a.title, MPMediaItemPropertyGenre: a.genre, MPMediaItemPropertyPlaybackDuration: length, MPNowPlayingInfoPropertyElapsedPlaybackTime: time, MPNowPlayingInfoPropertyPlaybackRate: playing ? 1.0 : 0.0]
        if let im = Sleeve.image(a.id) { i[MPMediaItemPropertyArtwork] = MPMediaItemArtwork(boundsSize: im.size) { @Sendable _ in im } }
        c.nowPlayingInfo = i; c.playbackState = playing ? .playing : .paused
    }
}

import SwiftUI

@MainActor final class Model { static let shared = Model(); let engine = Engine(), nav = Nav(); lazy var player = Player(engine) }
extension View { @MainActor func wired(_ m: Model = .shared) -> some View { environmentObject(m.engine).environmentObject(m.player).environmentObject(m.nav).environmentObject(m.engine.jobs) } }

final class Delegate: NSObject, NSApplicationDelegate {
    @MainActor func applicationDidFinishLaunching(_ n: Notification) {
        let m = Model.shared; m.player.remote(); Task { await m.engine.run() }
        Task { while m.engine.lib == nil { try? await Task.sleep(for: .milliseconds(100)) }; m.player.restore() }
        // Space plays and pauses, except while typing.
        NSEvent.addLocalMonitorForEvents(matching: .keyDown) { e in if e.keyCode == 49, e.modifierFlags.intersection([.command, .option, .control]).isEmpty, !(e.window?.firstResponder is NSText), m.nav.game == nil { m.player.toggle(); return nil }; return e }
    }
    @MainActor func applicationWillTerminate(_ n: Notification) { Model.shared.engine.stop() }
    // Closing the window keeps the music going; the Dock icon brings it back.
    func applicationShouldTerminateAfterLastWindowClosed(_ a: NSApplication) -> Bool { false }
}
struct MusiqueApp: App {
    @NSApplicationDelegateAdaptor(Delegate.self) var delegate
    var body: some Scene {
        Window("Musique", id: "main") { RootView().wired() }.windowStyle(.hiddenTitleBar).defaultSize(width: 1240, height: 820).commands { Controls() }
        Window("Mini Player", id: "mini") { MiniPlayer().wired() }.windowStyle(.hiddenTitleBar).windowLevel(.floating).windowResizability(.contentSize).defaultSize(width: 280, height: 280).defaultPosition(.bottomTrailing).windowBackgroundDragBehavior(.enabled).defaultLaunchBehavior(.suppressed).restorationBehavior(.disabled)
        Settings { SettingsView().wired() }
    }
}
struct Controls: Commands {
    @ObservedObject var player = Model.shared.player; @ObservedObject var nav = Model.shared.nav; @Environment(\.openWindow) var openWindow
    var body: some Commands {
        CommandGroup(replacing: .newItem) { Button("New Playlist") { Model.shared.engine.send("playlist"); nav.go(.playlists) }.keyboardShortcut("n"); Button("New Album…") { nav.go(.home); nav.making = .choose }.keyboardShortcut("n", modifiers: [.command, .shift]) }
        CommandMenu("Playback") {
            Button(player.playing ? "Pause" : "Play") { player.toggle() }.keyboardShortcut("p"); Button("Next") { player.skip() }.keyboardShortcut(.rightArrow); Button("Previous") { player.back() }.keyboardShortcut(.leftArrow); Divider()
            Button("Volume Up") { player.volume = min(1, player.volume + 0.08) }.keyboardShortcut(.upArrow); Button("Volume Down") { player.volume = max(0, player.volume - 0.08) }.keyboardShortcut(.downArrow); Toggle("Shuffle", isOn: $player.shuffle); Divider()
            Button("Love") { if let t = player.track { Model.shared.engine.rate(t, 1) } }.keyboardShortcut("l").disabled(player.track == nil); Button("Not for Me") { player.dislike() }.disabled(player.track == nil)
        }
        CommandGroup(before: .toolbar) {
            ForEach(Array(Page.allCases.enumerated()), id: \.element) { i, p in Button(p.rawValue.capitalized) { nav.go(p) }.keyboardShortcut(KeyEquivalent(Character("\(i + 1)"))) }; Divider()
            Button("Play the Keys") { nav.game = player.id }.keyboardShortcut("k").disabled(player.track == nil || nav.game != nil); Button("Watch the Score") { nav.now.toggle() }.keyboardShortcut("0").disabled(player.track == nil); Button("Up Next") { nav.side = nav.side == .next ? nil : .next }.keyboardShortcut("u"); Button("Talk to Claude") { nav.side = nav.side == .talk ? nil : .talk }.keyboardShortcut("t"); Button("Mini Player") { openWindow(id: "mini") }.keyboardShortcut("m", modifiers: [.command, .shift]); Divider()
        }
    }
}
@main enum Entry { @MainActor static func main() { if let i = CommandLine.arguments.firstIndex(of: "--snapshots") { Snapshots.run(CommandLine.arguments[i + 1]) } else if CommandLine.arguments.contains("--check") { Snapshots.check() } else { MusiqueApp.main() } } }

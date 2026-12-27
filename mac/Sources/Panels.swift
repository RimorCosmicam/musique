import SwiftUI

struct SidePanel: View {
    @EnvironmentObject var nav: Nav; let side: Side
    var body: some View {
        VStack(alignment: .leading, spacing: 10) { HStack { Text(side == .talk ? "talk to claude" : "up next").font(.ui(27, .light)).tracking(-0.4); Spacer(); Button("Close") { nav.side = nil }.buttonStyle(Plain()).foregroundStyle(Color.soft).font(.ui(14)) }; if side == .talk { Talk() } else { UpNext() } }.padding(.horizontal, 22).padding(.top, 2).padding(.bottom, 18)
    }
}
struct UpNext: View {
    @EnvironmentObject var engine: Engine; @EnvironmentObject var player: Player
    var body: some View {
        let q = Array(player.next.prefix(40).enumerated())
        ScrollView { LazyVStack(alignment: .leading, spacing: 8) { if q.isEmpty { Text("New tracks join here as Claude finishes them.").foregroundStyle(Color.soft) }
            ForEach(q, id: \.offset) { i, id in if let t = engine.track(id) { Button { player.jump(player.index + 1 + i) } label: { HStack(spacing: 10) { Cover(id: t.albumId).frame(width: 40); VStack(alignment: .leading, spacing: 0) { Text(t.title).font(.ui(15, .medium)).lineLimit(1); Text(engine.album(of: t)?.artist ?? "").font(.ui(13)).foregroundStyle(Color.soft).lineLimit(1) }; Spacer(minLength: 0) } }.buttonStyle(Plain()).contextMenu { TrackMenu(track: t) } } } }.frame(maxWidth: .infinity, alignment: .leading) }
    }
}
struct Talk: View {
    @EnvironmentObject var engine: Engine; @EnvironmentObject var player: Player; @EnvironmentObject var nav: Nav; @State private var waiting = false; @FocusState private var typing: Bool
    var body: some View {
        let chat = engine.lib?.chat ?? []
        ScrollView { VStack(alignment: .leading, spacing: 12) {
            if chat.isEmpty { Text("Tell Claude what you like, ask for an album or a playlist, or have it change the track that's playing.").foregroundStyle(Color.soft) }
            ForEach(chat, id: \.at) { c in VStack(alignment: .leading, spacing: 2) { Text(c.text).textSelection(.enabled); if let d = c.did { Text(d).font(.ui(13)).foregroundStyle(Color.hot) } }.padding(.horizontal, c.who == "you" ? 12 : 0).padding(.vertical, c.who == "you" ? 7 : 0).background(c.who == "you" ? Color.ink : .clear).foregroundStyle(c.who == "you" ? Color.paper : Color.ink).frame(maxWidth: .infinity, alignment: c.who == "you" ? .trailing : .leading) }
            if waiting { Text("Thinking…").foregroundStyle(Color.soft) }
        }.frame(maxWidth: .infinity, alignment: .leading) }.defaultScrollAnchor(.bottom)
        if let p = engine.lib?.pending, p.kind == "talk", !waiting {
            Questions(pending: p, action: "Write It") { a in waiting = true; Task { await engine.post("answer", ["answers": a]); waiting = false } }.id(p.id).frame(maxHeight: 420).fixedSize(horizontal: false, vertical: true)
            Link2("Never Mind") { engine.send("unask") }
        } else {
        Flow(dx: 14, dy: 5) { ForEach((player.track == nil ? ["Something for a rainy afternoon"] : ["More like this one", "Make this one slower and sparser"]) + ["Surprise me"], id: \.self) { c in Link2(c) { say(c) } } }
        }
        HStack(alignment: .bottom, spacing: 10) {
            TextField("More upright bass, fewer bells", text: $nav.draft, axis: .vertical).textFieldStyle(.plain).lineLimit(1...5).focused($typing).padding(9).background(Color.lift).border(typing ? Color.hot : Color.rule).onSubmit { say(nav.draft) }
            Link2("Send") { say(nav.draft) }.padding(.bottom, 9)
        }.onAppear { typing = true }
    }
    func say(_ m: String) { let m = m.trimmingCharacters(in: .whitespacesAndNewlines); guard !m.isEmpty, !waiting else { return }; nav.draft = ""; waiting = true; Task { await engine.post("talk", ["message": m, "now": player.id ?? ""]); waiting = false } }
}

/// Claude's questions. Every one gets an answer, even if it's "You decide", before anything is written.
struct Questions: View {
    let pending: Pending, action: String; var big = false; let done: ([String]) -> Void
    @State private var picks: [Int: String] = [:]; @State private var own: [Int: String] = [:]
    private func answer(_ i: Int) -> String { let o = (own[i] ?? "").trimmingCharacters(in: .whitespaces); return o.isEmpty ? picks[i] ?? "" : o }
    var body: some View {
        let left = pending.questions.indices.filter { answer($0).isEmpty }.count
        VStack(alignment: .leading, spacing: big ? 26 : 14) {
            ScrollView { VStack(alignment: .leading, spacing: big ? 30 : 18) { ForEach(Array(pending.questions.enumerated()), id: \.offset) { i, q in
                VStack(alignment: .leading, spacing: big ? 8 : 5) {
                    Text(q.q).font(.ui(big ? 26 : 15, big ? .light : .bold)).fixedSize(horizontal: false, vertical: true)
                    Flow(dx: big ? 20 : 12, dy: big ? 6 : 3) { ForEach(q.options + ["You decide"], id: \.self) { o in let on = answer(i) == o
                        Button { picks[i] = on ? nil : o; own[i] = nil } label: { Text(o).font(.ui(big ? 19 : 15, on ? .bold : .plain)).multilineTextAlignment(.leading) }.buttonStyle(Plain(hover: on ? nil : .ink)).foregroundStyle(on ? Color.hot : Color.soft).accessibilityAddTraits(on ? .isSelected : []) } }
                    TextField("", text: Binding(get: { own[i] ?? "" }, set: { own[i] = $0 }), prompt: Text("or in your own words").foregroundStyle(Color.faint)).textFieldStyle(.plain).font(.ui(big ? 17 : 14)).padding(.vertical, 3).frame(maxWidth: big ? 420 : .infinity).overlay(alignment: .bottom) { Rectangle().fill(Color.rule).frame(height: 1) }.accessibilityLabel(q.q)
                } } }.frame(maxWidth: .infinity, alignment: .leading) }
            HStack(spacing: 14) {
                Button { done(pending.questions.indices.map(answer)) } label: { Text(left == 0 ? action : "\(left) more to answer").font(.ui(big ? 19 : 15, .medium)).padding(.horizontal, big ? 26 : 16).padding(.vertical, big ? 12 : 8).background(left == 0 ? AnyShapeStyle(.heat) : AnyShapeStyle(Color.rule)).foregroundStyle(left == 0 ? .white : Color.soft) }.buttonStyle(Plain(hover: nil)).disabled(left > 0)
            }
        }
    }
}

struct Welcome: View {
    @EnvironmentObject var engine: Engine; @EnvironmentObject var nav: Nav; let lib: Library; @State private var picks: [String] = []; @State private var over: String?
    var body: some View {
        Group { if nav.account || !lib.auth.signedIn && !lib.settings.onboarded { sign } else if lib.auth.step == "asking" || lib.auth.step == "noting" { think } else if let p = lib.pending, p.kind == "genres" { asked(p) } else { pick } }.frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading).background(Color(hex: "#1b0f16")).foregroundStyle(Color(hex: "#f8eef3")).ignoresSafeArea().environment(\.colorScheme, .dark)
    }
    var sign: some View {
        VStack(alignment: .leading, spacing: 24) {
            VStack(alignment: .leading, spacing: -34) { Text("music nobody"); Text("has heard yet") }.font(.ui(104, .thin)).tracking(-4).fixedSize().accessibilityElement(children: .combine)
            Text("Claude writes every track in here for you, as code. Synths and recorded instruments play it.").font(.ui(20, .light)).frame(maxWidth: 560, alignment: .leading)
            step
            if !lib.auth.problem.isEmpty && lib.auth.step == nil { Text(lib.auth.problem).font(.ui(16, .medium)).foregroundStyle(Color(hex: "#ff9ec1")).frame(maxWidth: 560, alignment: .leading).textSelection(.enabled) }
            if nav.account && lib.auth.step == nil { quiet("Back to the music") { nav.account = false } }
        }.padding(52)
    }
    /// Install Claude Code if it's missing, then sign in to it. Both are Anthropic's own; Musique only starts them.
    @ViewBuilder var step: some View {
        if lib.auth.step == "installing" {
            HStack(spacing: 14) { ProgressView().controlSize(.small); Text("Installing Claude Code. This can take a few minutes.").font(.ui(19)) }
        } else if lib.auth.step == "signing" {
            HStack(spacing: 14) { ProgressView().controlSize(.small); Text("Finish signing in to Claude Code in your browser.").font(.ui(19)); quiet("Cancel") { engine.send("cancel") } }
        } else if !lib.auth.installed {
            cta("Install Claude Code", false) { engine.send("install") }
            note("Musique writes through Claude Code, Anthropic's own app. This runs Anthropic's installer, which puts it in your home folder.")
        } else {
            if lib.auth.plans { VStack(alignment: .leading, spacing: 8) { cta("Sign In with a Claude Plan", false) { sign("plan") }; note("Signs you in to Claude Code with your own Pro, Max, Ultra, Team or Enterprise plan. Music uses part of its limits.") } }
            VStack(alignment: .leading, spacing: 8) { if lib.auth.plans { quiet("Use a Claude Console Account") { sign("console") } } else { cta("Sign In with Claude Console", false) { sign("console") } }; note("Pay per use. Musique stops at \(lib.settings.budget.formatted(.currency(code: "USD"))) a day, and you can change that in Settings.") }
        }
    }
    func sign(_ account: String) { Task { if await engine.post("login", ["account": account])?["ok"] as? Bool == true { nav.account = false } } }
    func note(_ t: String) -> some View { Text(t).font(.ui(15)).foregroundStyle(Color(hex: "#c4aeb9")).frame(maxWidth: 560, alignment: .leading) }
    func quiet(_ t: String, _ go: @escaping () -> Void) -> some View { Button(t, action: go).buttonStyle(Plain(hover: .white)).font(.ui(17, .medium)).foregroundStyle(Color(hex: "#ff9ec1")) }
    var think: some View {
        VStack(alignment: .leading, spacing: 20) { Text(lib.auth.step == "asking" ? "one moment" : "got it").font(.ui(100, .thin)).tracking(-4); HStack(spacing: 14) { ProgressView().controlSize(.small); Text(lib.auth.step == "asking" ? "Claude is thinking of what to ask you." : "Claude is taking notes, then it starts writing.").font(.ui(19, .light)) } }.padding(52)
    }
    func asked(_ p: Pending) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            Text("a few questions").font(.ui(80, .thin)).tracking(-3); Text("So the music is yours and nobody else's.").font(.ui(19, .light)).padding(.bottom, 24)
            Questions(pending: p, action: "Start Writing", big: true) { a in nav.page = .play; engine.send("answer", ["answers": a]) }.id(p.id)
            quiet("Back to Genres") { engine.send("unask") }.padding(.top, 16)
        }.padding(.horizontal, 52).padding(.top, 40).padding(.bottom, 30)
    }
    var pick: some View {
        VStack(alignment: .leading, spacing: 0) {
            ScrollView { VStack(alignment: .leading, spacing: 0) {
                Text("pick five").font(.ui(100, .thin)).tracking(-4); Text("Claude asks you a few questions, then plans an album for each.").font(.ui(19, .light)).padding(.bottom, 26)
                Flow { ForEach(lib.genres) { g in let on = picks.contains(g.name); Button { if on { picks.removeAll { $0 == g.name } } else if picks.count < 5 { picks.append(g.name) } else { engine.say("That's five. Take one away first") } } label: { Text(g.name).font(.ui(40, on ? .medium : .thin)).tracking(-1) }.buttonStyle(Plain(hover: on ? nil : .white)).foregroundStyle(on ? Color(hex: "#ff4d8f") : Color(hex: "#b39ba7")).onHover { if $0 { over = g.name } }.help(g.about).accessibilityAddTraits(on ? .isSelected : []) } }
            }.padding(.horizontal, 52).padding(.top, 40).padding(.bottom, 20).frame(maxWidth: .infinity, alignment: .leading) }
            HStack { Text(lib.genres.first { $0.name == over }?.about ?? (picks.isEmpty ? "Point at a genre to see what it means here." : picks.joined(separator: ", "))).font(.ui(18, .light)); Spacer(); if nav.regenre { Button("Cancel") { nav.regenre = false }.buttonStyle(Plain(hover: .white)).padding(.trailing, 20) }
                cta(picks.count == 5 ? "Next" : "\(5 - picks.count) more", picks.count != 5) { Task { let g = picks; nav.regenre = false; await engine.post("genres", ["genres": g]) } } }.padding(.horizontal, 52).frame(height: 84).overlay(alignment: .top) { Rectangle().fill(Color(hex: "#3d2933")).frame(height: 1) }
        }.onAppear { if picks.isEmpty { picks = lib.settings.genres } }
    }
    func cta(_ t: String, _ off: Bool, _ go: @escaping () -> Void) -> some View { Button(action: go) { Text(t).font(.ui(19, .medium)).padding(.horizontal, 26).padding(.vertical, 12).background(off ? AnyShapeStyle(Color(hex: "#46323d")) : AnyShapeStyle(LinearGradient(colors: [Color(hex: "#d3125f"), Color(hex: "#e0531a")], startPoint: .leading, endPoint: .trailing))).foregroundStyle(off ? Color(hex: "#c4aeb9") : .white) }.buttonStyle(Plain(hover: nil)).disabled(off) }
}

struct SettingsView: View {
    @EnvironmentObject var engine: Engine; @EnvironmentObject var nav: Nav; @State private var cap = 0.8; @State private var budget = 5.0; @State private var ahead = 8.0; @State private var taste = ""; @FocusState private var editing: Bool
    var body: some View {
        if let l = engine.lib {
            Form {
                Section("Claude") {
                    LabeledContent("Account") { VStack(alignment: .trailing) { Text(!l.auth.signedIn ? "Signed out" : l.auth.account == "console" ? "Claude Console, pay per use" : "Claude \(l.auth.plan?.capitalized ?? "") plan"); Button(l.auth.signedIn ? "Switch Account…" : "Sign In…") { nav.account = true; NSApp.windows.first { $0.title == "Musique" }?.makeKeyAndOrderFront(nil) } } }
                    if l.auth.account == "console" { VStack(alignment: .leading) { Slider(value: $budget, in: 1...30, step: 1) { Text("Spend about \(budget.formatted(.currency(code: "USD").precision(.fractionLength(0)))) a day at most") } onEditingChanged: { if !$0 { engine.send("settings", ["budget": budget]) } }; Text("\(l.spent.formatted(.currency(code: "USD"))) so far today. Tracks already being written are finished, so it can end slightly over.").font(.callout).foregroundStyle(.secondary) } }
                    else { VStack(alignment: .leading) { Slider(value: $cap, in: 0.1...1, step: 0.05) { Text("Claude may use up to \(Int((cap * 100).rounded()))% of each 5 hours") } onEditingChanged: { if !$0 { engine.send("settings", ["cap": cap]) } }
                        if let u = l.usage { Text("\(Int(((u.now ?? 0) * 100).rounded()))% is used right now across everything you do with Claude\(u.week.map { ", and \(Int(($0.used * 100).rounded()))% of the week" } ?? "").").font(.callout).foregroundStyle(.secondary) } } }
                    Picker("Who writes", selection: Binding(get: { l.settings.model }, set: { engine.send("settings", ["model": $0]) })) { Text("Opus").tag("opus"); Text("Sonnet").tag("sonnet"); Text("Haiku").tag("haiku") }.pickerStyle(.segmented)
                    Text("Opus writes the richest tracks and sleeves. The others use less of your limit.").font(.callout).foregroundStyle(.secondary)
                    Slider(value: $ahead, in: 2...20, step: 1) { Text("Keep \(Int(ahead)) unheard tracks ready") } onEditingChanged: { if !$0 { engine.send("settings", ["ahead": ahead]) } }
                    Toggle("Pause writing", isOn: Binding(get: { l.settings.paused }, set: { engine.send("settings", ["paused": $0]) }))
                }
                Section("Your taste") {
                    VStack(alignment: .leading, spacing: 6) { Text("What Claude has picked up. Edit it however you like."); TextEditor(text: $taste).font(.body).frame(height: 96).focused($editing).onChange(of: editing) { if !editing { engine.send("settings", ["taste": taste]) } } }
                    LabeledContent("Genres") { VStack(alignment: .trailing) { Text(l.settings.genres.joined(separator: ", ")).multilineTextAlignment(.trailing); Button("Change Genres…") { nav.regenre = true; NSApp.windows.first { $0.title == "Musique" }?.makeKeyAndOrderFront(nil) } } }
                }
            }.formStyle(.grouped).frame(width: 520, height: 620).onAppear { cap = l.settings.cap; budget = l.settings.budget; ahead = Double(l.settings.ahead); taste = l.taste }.onChange(of: l.taste) { if !editing { taste = l.taste } }
        } else { ProgressView().frame(width: 520, height: 300) }
    }
}

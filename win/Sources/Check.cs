using System.IO;
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Input;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Media.Imaging;

namespace Musique;

/// `Musique --snapshots <folder>` draws every screen to a picture, without a window or a sound.
/// `Musique --check` plays, seeks and plays the keys in a real window with a real mouse and keyboard, silently. It takes over both, so it's meant for a test machine.
static class Check
{
    static readonly string[] ask = ["Where is this playing in your head?", "What should you notice first?", "What would spoil it?"];
    static readonly string[][] options = [["an empty ferry at noon", "a kitchen at 3 am", "a parade that got lost"], ["a tune you can hum", "the drums", "one odd sound"], ["too sweet", "too busy", "too predictable"]];
    static Pending Asked(string kind, string? artist = null) => new() { Id = "ask-" + kind, Kind = kind, Artist = artist, Questions = [.. ask.Select((q, i) => new Pending.Question { Q = q, Options = options[i] })] };
    static async Task<bool> Until(Func<bool> ok, double seconds) { var end = DateTime.UtcNow.AddSeconds(seconds); while (!ok()) { if (DateTime.UtcNow > end) return false; await Task.Delay(20); } return true; }
    static async Task Library() { _ = App.Engine.Run(); if (!await Until(() => App.Engine.Lib != null && App.Engine.ReadyTracks.Length > 1, 40)) throw new Exception("The engine didn't bring a library: " + App.Engine.Trouble); }

    public static async Task<int> Snapshots(string dir)
    {
        Deck.Mute = true; Directory.CreateDirectory(dir); await Library(); var e = App.Engine; var l = e.Lib!; e.Stop(); var nav = App.Nav; var p = App.Player; var bad = 0;
        async Task Shot(string name, int w, int h, bool dark, Func<FrameworkElement> make)
        {
            try
            {
                Look.Apply(dark); using var host = new HwndSource(new HwndSourceParameters("shot", w, h) { WindowStyle = unchecked((int)0x80000000), PositionX = -4000, PositionY = 0 }); var face = make(); face.Width = w; face.Height = h; host.RootVisual = face; await Task.Delay(450); App.Flush(); face.UpdateLayout(); await Task.Delay(150);
                var b = new RenderTargetBitmap(w, h, 96, 96, PixelFormats.Pbgra32); b.Render(face); var png = new PngBitmapEncoder(); png.Frames.Add(BitmapFrame.Create(b)); using (var f = File.Create(Path.Combine(dir, name + ".png"))) png.Save(f); host.RootVisual = null; Console.WriteLine("drew " + name);
            }
            catch (Exception x) { bad++; Console.WriteLine($"FAIL {name}: {x}"); }
        }
        Task Whole(string name, int w, int h, bool dark) => Shot(name, w, h, dark, () => Shell.Face(null));
        void Reset() { nav.Page = Page.Home; nav.Album = nav.List = nav.Band = nav.Game = null; nav.Side = null; nav.Making = null; nav.Now = nav.Code = nav.Regenre = nav.Account = false; nav.Search = ""; e.Set(l); }
        p.Cue(e.ReadyTracks[0].Id, 40); await Until(() => p.Length > 60 && p.Time > 39, 10); await Task.Delay(400);
        await Whole("home", 1240, 820, false); await Whole("home-dark", 1240, 820, true); await Whole("home-small", 880, 660, false);
        nav.Page = Page.Albums; nav.Album = l.Albums[2].Id; await Whole("album", 1200, 800, true); Reset(); nav.Page = Page.Bands; await Whole("bands", 1200, 800, false); nav.Page = Page.Songs; await Whole("songs", 1200, 800, false);
        nav.Page = Page.Playlists; nav.Side = Side.Talk; await Whole("playlists", 1240, 800, false); nav.List = l.Playlists[^1].Id; nav.Side = Side.Next; await Whole("playlist", 1240, 800, true); Reset();
        nav.Now = true; await Whole("now", 1200, 800, true); await Whole("now-small", 880, 660, false); nav.Code = true; await Whole("code", 900, 660, true); Reset();
        if (p.Track is { } t && e.Of(t) is { } a) foreach (var (n, keys, drumsOut, done, w, h) in new[] { ("game", 6, false, false, 1200, 800), ("game-out", 4, true, false, 1200, 800), ("game-small", 8, false, false, 880, 660), ("game-done", 6, false, true, 1200, 800), ("game-ready", 0, false, false, 1200, 800) })
        {
            var g = new Game(); await g.Open(t.Id); if (keys > 0) { g.Count = keys; g.Pose((g.Chart?.Special.Skip(2).FirstOrDefault() ?? 20) - 0.55, drumsOut, done); } await Shot(n, w, h, false, () => new GamePane(t, a, g)); g.Close();
        }
        await Shot("mini", 280, 280, true, () => { var m = new MiniPlayer(true); var f = (FrameworkElement)m.Content; m.Content = null; m.Close(); return f; }); await Shot("settings", 540, 700, false, () => SettingsWindow.Face(() => { })); e.Set(l with { Auth = l.Auth with { SignedIn = true, Account = "console" }, Spent = 1.84 }); await Shot("settings-console", 540, 700, true, () => SettingsWindow.Face(() => { })); Reset();
        nav.Regenre = true; await Whole("genres", 1200, 800, false); Reset(); nav.Band = l.Albums[0].Artist; await Whole("band", 1200, 800, true); await Whole("band-small", 880, 700, false); Reset(); nav.Making = new(false, null); await Whole("new-album", 1200, 800, false); nav.Making = new(true, l.Albums[0].Artist); await Whole("new-album-wait", 1200, 800, true);
        e.Set(l with { Pending = Asked("album", l.Albums[0].Artist) }); await Whole("new-album-questions", 1200, 800, false); Reset();
        e.Set(l with { Pending = Asked("talk") }); nav.Side = Side.Talk; await Whole("talk-questions", 1240, 800, false); Reset();
        if (l.Tracks.FirstOrDefault(x => !x.Ready) is { } w1) { e.Set(l with { Why = "budget", Jobs = [new Job { Id = "x", Kind = "track", TrackId = w1.Id, Stage = "writing", Notes = 412, Code = string.Join("\n", Enumerable.Range(0, 30).Select(i => $"bass: G2:1.5 D2:.5 | A2:1 | {i}")) }] }); await Whole("writing", 1100, 760, false); Reset(); }
        var fresh = l with { Settings = l.Settings with { Onboarded = false }, Auth = new Auth { Plans = true } }; async Task New(string n, Library x) { e.Set(x); await Whole(n, 1200, 800, true); }
        await New("on1-install", fresh); await New("on2-installing", fresh with { Auth = fresh.Auth with { Step = "installing" } }); var there = fresh.Auth with { Installed = true }; await New("on3-signin", fresh with { Auth = there }); await New("on4-waiting", fresh with { Auth = there with { Step = "signing" } }); await New("on5-shared", fresh with { Auth = there with { Plans = false, Problem = "That didn't sign you in. Try again." } });
        await New("on6-thinking", fresh with { Auth = there with { SignedIn = true, Step = "asking" } }); await New("on7-questions", fresh with { Auth = there with { SignedIn = true }, Pending = Asked("genres") }); return bad;
    }

    [DllImport("user32.dll")] static extern bool SetCursorPos(int x, int y);
    [DllImport("user32.dll")] static extern void mouse_event(uint flags, int x, int y, uint data, IntPtr extra);
    [DllImport("user32.dll")] static extern void keybd_event(byte vk, byte scan, uint flags, IntPtr extra);
    [DllImport("user32.dll")] static extern uint MapVirtualKeyW(uint code, uint kind);
    static T? Find<T>(DependencyObject o, Func<T, bool>? ok = null) where T : DependencyObject { if (o is T t && (ok == null || ok(t))) return t; for (var i = 0; i < VisualTreeHelper.GetChildrenCount(o); i++) if (Find(VisualTreeHelper.GetChild(o, i), ok) is { } f) return f; return null; }

    public static async Task<int> Run()
    {
        Deck.Mute = true; var bad = 0; var p = App.Player; var nav = App.Nav; void Ok(string what, bool good) { if (!good) bad++; Console.WriteLine($"{(good ? "ok  " : "FAIL")} {what} ({p.Time:0.0} of {p.Length:0} s)"); }
        await Library(); Ok("the app starts its engine and reads the library", true); var e = App.Engine; var win = App.Window = new Shell { WindowStartupLocation = WindowStartupLocation.Manual, Left = 0, Top = 0, Width = 1000, Height = 700, Topmost = true }; win.Show(); win.Activate(); await Task.Delay(800);
        p.Cue(e.ReadyTracks[0].Id, 0); var first = p.Id; p.Toggle(); Ok("a track plays", await Until(() => p.Playing && p.Time > 0.4, 8)); p.Seek(p.Length - 1); Ok("the next one follows by itself", await Until(() => p.Id != first && p.Playing && p.Time > 0.4, 10));
        p.Toggle(); var at = p.Time; await Task.Delay(400); Ok("pause holds its place", !p.Playing && Math.Abs(p.Time - at) < 0.05); p.Toggle(); p.Cue(first!, 5); p.Toggle(); await Until(() => p.Playing && p.Time > 5.2, 8);
        async Task Mouse(FrameworkElement f, double[] xs, double y = 0.5, Action? held = null)
        {
            void Go(double x) { var s = f.PointToScreen(new Point(x * f.ActualWidth, y * f.ActualHeight)); SetCursorPos((int)s.X, (int)s.Y); } Go(xs[0]); await Task.Delay(80); mouse_event(2, 0, 0, 0, 0); await Task.Delay(80); foreach (var x in xs.Skip(1)) { Go(x); await Task.Delay(80); } held?.Invoke(); mouse_event(4, 0, 0, 0, 0); await Task.Delay(150);
        }
        if (Find<Strip>(win) is { } strip)
        {
            await Mouse(strip, [0.5]); Ok("clicking the timeline jumps", Math.Abs(p.Time / p.Length - 0.5) < 0.02); var mid = p.Time; var still = false; await Mouse(strip, [0.5, 0.6, 0.7, 0.85], 0.5, () => still = p.Scrub != null && p.Time - mid < 2); Ok("the music carries on while the timeline is dragged", still); Ok("dragging the timeline seeks", Math.Abs(p.Time / p.Length - 0.85) < 0.03);
        }
        else Ok("the timeline is there", false);
        nav.Set(n => n.Now = true); p.Seek(40); await Task.Delay(700); if (Find<Roll>(win) is { } roll)
        {
            p.Seek(40); await Mouse(roll, [0.7, 0.6, 0.5]); Ok("pulling the notes left goes forward", p.Time > 41 && p.Time < 45); p.Seek(40); await Mouse(roll, [0.4, 0.5, 0.6]); Ok("pulling them right goes back", p.Time > 36.5 && p.Time < 40); p.Seek(40); await Mouse(roll, [0.5]); Ok("clicking a note goes to it", p.Time > 41 && p.Time < 44);
            p.Seek(30); await Task.Delay(400); var jumps = roll.Jumps; var off = new List<double>(); var frames = 0; var last = -1.0; void Look1(object? s, EventArgs x) { off.Add(Math.Abs(roll.At - p.Time)); if (roll.At != last) frames++; last = roll.At; } CompositionTarget.Rendering += Look1; await Task.Delay(3000); CompositionTarget.Rendering -= Look1; Ok($"the big score glides: {frames / 3} new frames a second, at most {off.Max() * 1000:0} ms from the music, {roll.Jumps - jumps} jumps", off.Max() < 0.06 && roll.Jumps - jumps <= 1 && frames > 45);
        }
        else Ok("the big score is there", false);
        if (Find<SeekBar>(win) is { } bar) { await Mouse(bar, [0.4, 0.6, 0.68]); Ok("the plain bar seeks while the score is open, and it keeps playing", p.Playing && Math.Abs(p.Time / p.Length - 0.68) < 0.03); } else Ok("the plain bar is there", false);
        void Press(uint scan, bool down) { var vk = (byte)MapVirtualKeyW(scan, 1); keybd_event(vk, (byte)scan, down ? 0u : 2u, 0); } async Task Type(uint scan) { Press(scan, true); await Task.Delay(40); Press(scan, false); await Task.Delay(200); }
        await Type(0x39); Ok("the space bar pauses", !p.Playing); await Type(0x39); Ok("and plays again", p.Playing); await Type(0x01); Ok("Esc closes the score", !nav.Now);
        // The keys, played by a careful hand that skips the second special key on purpose.
        p.Cue(first!, 0); p.Toggle(); await Task.Delay(500); nav.Set(n => n.Game = p.Id); await Until(() => Game.Current?.Phase == Phase.Ready, 10); if (Game.Current is { Chart: { } chart, Phase: Phase.Ready } g)
        {
            g.Count = 6; g.Offset = 0; await Type(0x1C); Ok("the keys open, Enter starts them, and the player steps aside", g.Phase == Phase.Playing && !p.Playing); var codes = Game.Codes(6); var sp = chart.Special; var stop = (sp.Length > 2 ? sp[2] : sp.LastOrDefault(10)) + 1.5; var plan = new List<(double T, uint K, bool Down)>();
            foreach (var n in chart.Keys["6"]) { plan.Add((n[0], codes[(int)n[1]], true)); plan.Add((n[0] + Math.Max(0.05, n[2]), codes[(int)n[1]], false)); } for (var i = 0; i < sp.Length; i++) if (i != 1) { plan.Add((sp[i], 0x39, true)); plan.Add((sp[i] + 0.05, 0x39, false)); } plan = [.. plan.OrderBy(x => x.T)];
            var k = 0; var seen = new List<float>(); while (g.Time < stop && g.Phase == Phase.Playing) { var t = g.Time; for (; k < plan.Count && plan[k].T <= t; k++) Press(plan[k].K, plan[k].Down); if (sp.Length > 2) { double[] when = [sp[0] + 0.4, sp[1] + 0.4, sp[2] - 0.3, sp[2] + 0.4]; if (seen.Count < 4 && t > when[seen.Count]) seen.Add(g.Deck.Level(1)); } await Task.Delay(1); }
            var s = g.Score; var late = s.Late.Order().ToArray(); Ok($"played on time, every key counts: {s.Perfect} perfect, {s.Good} good, {s.Miss} missed, typically {(late.Length > 0 ? late[late.Length / 2] * 1000 : 0):0} ms late", s.Perfect > 40 && s.Good <= s.Perfect / 10 && s.Miss == 1); Ok("missing a special key cuts the drums until the next one: " + string.Join(" ", seen), seen.Count == 4 && seen[0] > 0.95 && seen[1] < 0.01 && seen[2] < 0.01 && seen[3] > 0.95);
            foreach (var c in codes) Press(c, false); await Type(0x01); var held = g.Time; await Task.Delay(400); Ok("Esc pauses", g.Phase == Phase.Paused && Math.Abs(g.Time - held) < 0.001); g.Resume(); await Task.Delay(1900); Ok("and it picks up where it was", g.Phase == Phase.Playing && g.Time > held && g.Time < held + 1); var left = g.Score.Miss; await Task.Delay(2500); Ok("keys left alone are missed", g.Score.Miss > left);
            nav.Set(n => n.Game = null); await Task.Delay(600); Ok("closing gives the player back, and it carries on", p.Held == null && p.Playing && Game.Current == null);
        }
        else Ok("the keys are there", false);
        return bad;
    }
}

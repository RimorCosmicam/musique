using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Media.Animation;
using System.Windows.Media.Imaging;
using System.Windows.Threading;

namespace Musique;

enum Phase { Opening, Waiting, Ready, Playing, Paused, Done }
enum Call { Perfect, Good, Miss }
enum KeyState { Coming, Holding, Hit, Missed }
sealed class Falling(double t, double end, int lane) { public readonly double T = t, End = end; public readonly int Lane = lane; public KeyState State; public bool Special => Lane < 0; public bool Long => End > T; }
sealed record Score
{
    public int Perfect, Good, Miss, Run, Longest, Caught; public List<double> Late = [];
    public double Accuracy { get { var n = Perfect + Good + Miss; return n == 0 ? 1 : (Perfect + 0.6 * Good) / n; } }
}
/// One play-through. The band and the drums are separate recordings mixed together here, so the drums can drop out alone.
sealed class Game
{
    public static readonly int[] Counts = [4, 5, 6, 8]; public const double Close = 0.05, Near = 0.115, Slowest = 1, Fastest = 9; public static Game? Current;
    public GamePane? View; public Phase Phase { get; private set; } public Score Score { get; private set; } = new(); public Call? Call { get; private set; } public bool DrumsOut { get; private set; } public double? Best { get; private set; } public bool Record { get; private set; }
    public Falling[] Notes { get; private set; } = []; public int Round { get; private set; } public Chart? Chart { get; private set; } public double? Frozen;
    public event Action<int, Call>? Judged; public readonly Deck Deck = new(); string id = ""; int next, load; readonly DispatcherTimer beat; readonly Stopwatch clock = Stopwatch.StartNew(); Glide glide = new();
    int count = Keep.Get("game.count", 4); double speed = Keep.Get("game.speed", 4.0), offset = Keep.Get("game.offset", 0.0);
    public int Count { get => count; set { count = value; Keep.Set("game.count", value); ShowBest(); Touch(); } }
    public double Speed { get => speed; set { speed = Math.Clamp(value, Slowest, Fastest); Keep.Set("game.speed", speed); Touch(); } }
    /// How far the keys run behind the recording, to make up for slow speakers. In seconds.
    public double Offset { get => offset; set { offset = Math.Clamp(value, -0.3, 0.5); Keep.Set("game.offset", offset); Touch(); } }
    public int Specials => Chart?.Special.Length ?? 0;
    public Game() { beat = new DispatcherTimer(TimeSpan.FromSeconds(1 / 60.0), DispatcherPriority.Send, (_, _) => Update(), Dispatcher.CurrentDispatcher); beat.Stop(); }
    static void Touch() => App.Nav.Touch();

    public async Task Open(string track)
    {
        id = track; Current = this; var mine = ++load; Chart = Json.File<Chart>(Paths.Track(track, "chart.json")); var band = Paths.Track(track, "band.m4a"); var drums = Paths.Track(track, "drums.m4a"); if (Chart == null || !File.Exists(band)) { Phase = Phase.Waiting; Touch(); return; }
        try { var parts = await Task.WhenAll(new[] { band, drums }.Where(File.Exists).Select(f => Task.Run(() => Pcm.Load(f)))); if (mine != load) return; Deck.Load(parts); if (Phase is Phase.Opening or Phase.Waiting) Phase = Phase.Ready; ShowBest(); }
        catch (Exception e) { if (Entry.Testing) Console.Error.WriteLine(e); if (mine == load) { Phase = Phase.Waiting; App.Engine.Tell("Couldn't open this track's keys"); } } Touch();
    }
    string BestKey => $"game.best.{id}.{count}"; void ShowBest() { var b = Keep.Get(BestKey, -1.0); Best = b < 0 ? null : b; }
    void Deal() { Notes = [.. Chart!.Special.Select(s => new Falling(s, s, -1)).Concat((Chart.Keys.GetValueOrDefault(count.ToString()) ?? []).Where(n => n.Length > 2).Select(n => new Falling(n[0], n[0] + n[2], (int)n[1]))).OrderBy(n => n.T)]; Score = new(); Call = null; Record = DrumsOut = false; next = 0; Round++; }
    public void Start() { if (Chart == null) return; Halt(); Deal(); Deck.Seek(0); Deck.Fade(1, 1, 0.001); Go(2.2); }
    void Go(double lead) { var v = App.Player.Volume; Deck.Volume = (float)(v * v); Deck.Play(lead); glide = new(); Phase = Phase.Playing; beat.Start(); Touch(); }
    /// Where the song is now, evenly. During the count-in it's still before the start.
    public double Time => Frozen ?? (Phase == Phase.Playing ? glide.Step(clock.Elapsed, Deck.Time, true) : Deck.Time) - (Frozen == null ? offset : 0);
    public void Pause() { if (Phase != Phase.Playing) return; foreach (var n in Notes) if (n.State == KeyState.Holding) n.State = KeyState.Hit; Halt(); Phase = Phase.Paused; Touch(); }
    public void Resume() { if (Phase == Phase.Paused) { Round++; Go(1.5); } }
    public void SetUp() { Halt(); Phase = Phase.Ready; Touch(); }
    public void Halt() { beat.Stop(); Deck.Pause(); }
    public void Close() { load++; Halt(); Deck.Dispose(); if (Current == this) Current = null; }

    public void Press(int lane)
    {
        if (Phase != Phase.Playing) return; var t = Time;
        // The earliest key still waiting in this lane, if it's close enough to be the one that was meant.
        for (var i = next; i < Notes.Length && Notes[i].T < t + Near; i++) { var n = Notes[i]; if (n.Lane != lane || n.State != KeyState.Coming || Math.Abs(n.T - t) > Near) continue; var d = t - n.T; Score.Late.Add(d); n.State = n.Long ? KeyState.Holding : KeyState.Hit; if (n.Special) { Score.Caught++; Drums(true); } Mark(i, Math.Abs(d) <= Close ? Musique.Call.Perfect : Musique.Call.Good); return; }
    }
    public void Release(int lane) { if (Phase != Phase.Playing) return; var t = Time; for (var i = next; i < Notes.Length && Notes[i].T < t + 1; i++) { var n = Notes[i]; if (n.State != KeyState.Holding || n.Lane != lane) continue; var kept = t > n.End - 0.15; n.State = kept ? KeyState.Hit : KeyState.Missed; Mark(i, kept ? Musique.Call.Perfect : Musique.Call.Miss); } }
    void Mark(int i, Call c) { var s = Score; if (c == Musique.Call.Perfect) s.Perfect++; else if (c == Musique.Call.Good) s.Good++; else s.Miss++; s.Run = c == Musique.Call.Miss ? 0 : s.Run + 1; s.Longest = Math.Max(s.Longest, s.Run); Call = c; Judged?.Invoke(i, c); Touch(); }
    void Drums(bool on) { DrumsOut = !on; Deck.Fade(1, on ? 1 : 0, on ? 0.01 : 0.05); }
    /// Lets keys go by, finishes held ones, and ends the song. It doesn't wait for the screen, so nothing is missed late when frames are.
    public void Update()
    {
        if (Phase != Phase.Playing) return; if (Deck.Lost) { Pause(); App.Engine.Tell("The speakers went away"); return; } var t = Time;
        for (var i = next; i < Notes.Length && Notes[i].T < t; i++) { var n = Notes[i]; if (n.State == KeyState.Coming && t > n.T + Near) { n.State = KeyState.Missed; if (n.Special) Drums(false); Mark(i, Musique.Call.Miss); } if (n.State == KeyState.Holding && t >= n.End) { n.State = KeyState.Hit; Mark(i, Musique.Call.Perfect); } if (i == next && n.State is KeyState.Hit or KeyState.Missed) next++; }
        if (Deck.Ended) Finish();
    }
    void Finish()
    {
        Halt(); foreach (var n in Notes) if (n.State == KeyState.Coming) { n.State = KeyState.Missed; Score.Miss++; } Record = Score.Accuracy > (Best ?? 0); if (Record) { Best = Score.Accuracy; Keep.Set(BestKey, Score.Accuracy); } Phase = Phase.Done; if (!Entry.Testing) App.Engine.Send("played", new { id, done = true }); Touch();
    }
    /// How late the keys were pressed on average, once there's enough to go by. Early is negative.
    public double? Lateness { get { var l = Score.Late.Order().ToArray(); if (l.Length <= 20) return null; var m = l[l.Length / 2]; return Math.Abs(m) > 0.012 ? m : null; } }
    public void Shift(double by) { Score.Late = []; Offset += by; }
    /// Puts the game at a moment without playing it, for drawing.
    public void Pose(double t, bool drumsOut, bool done) { Halt(); Deal(); Frozen = t; foreach (var n in Notes) if (n.T < t) n.State = KeyState.Hit; Score = new() { Perfect = 212, Good = 31, Miss = 4, Run = 58, Longest = 121, Caught = drumsOut ? 7 : 8, Late = [.. Enumerable.Repeat(0.03, 40)] }; Call = Musique.Call.Perfect; DrumsOut = drumsOut; Phase = done ? Phase.Done : Phase.Playing; if (done) { Record = true; Best = Score.Accuracy; } Touch(); }

    // Keys are found by where they are on the keyboard, and labelled with what's printed on them.
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern uint MapVirtualKeyW(uint code, uint kind);
    public static uint[] Codes(int n) => n switch { 4 => [0x20, 0x21, 0x24, 0x25], 5 => [0x20, 0x21, 0x24, 0x25, 0x26], 6 => [0x1F, 0x20, 0x21, 0x24, 0x25, 0x26], _ => [0x1E, 0x1F, 0x20, 0x21, 0x24, 0x25, 0x26, 0x27] };
    public static uint Code(Key k) => MapVirtualKeyW((uint)KeyInterop.VirtualKeyFromKey(k), 0);
    public static string Label(uint code) { var c = (char)(MapVirtualKeyW(MapVirtualKeyW(code, 1), 2) & 0x7fff); return c > ' ' ? char.ToUpper(c).ToString() : "?"; }
}

/// The sleeve's colours turned inside out: its dark becomes the board, its background the keys, its accent the special keys.
sealed class Board
{
    public readonly Color Slab, Key, Special;
    public Board(Album a)
    {
        var t = new Tint(a); Slab = t.Face; Key = t.Back; double Gap(Color c) => Math.Min(Look.Ratio(c, Slab), Look.Ratio(c, Key) * 1.5); var own = a.Palette.Skip(1).Select(Look.Hex).Where(c => Gap(c) >= 1.9).ToArray(); if (own.Length == 0) own = new[] { "#ff4a2e", "#ffc928", "#22a7f0", "#ff7ab8" }.Select(Look.Hex).ToArray(); Special = own.MaxBy(Gap);
    }
}
/// The board. Each key is painted once; a frame only slides them all down together.
sealed class Gear : FrameworkElement
{
    const double Rail = 8; readonly Game game; readonly Board board; readonly int count; readonly VisualCollection kids; readonly ContainerVisual field = new(), slide = new(), flashes = new(); readonly DrawingVisual back = new(), rails = new(), glows = new(); readonly TranslateTransform move = new(); readonly Dictionary<int, DrawingVisual> shown = []; readonly HashSet<int> down = []; int next, round = -1; double speed; Size laid;
    double Px => game.Speed * 160; double Line => ActualHeight - 112; double Wide => (ActualWidth - Rail * 2) / count;
    public static double Lane(int n) => n switch { 4 => 86, 5 => 78, 6 => 70, _ => 58 };
    public Gear(Game g, Board b)
    {
        game = g; board = b; count = g.Count; Width = Lane(count) * count + Rail * 2; kids = new(this) { back, glows, field, flashes, rails }; field.Children.Add(slide); slide.Transform = move; IsHitTestVisible = false; AutomationProperties.SetName(this, "The board");
        Loaded += (_, _) => { CompositionTarget.Rendering += Frame; game.Judged += Judged; }; Unloaded += (_, _) => { CompositionTarget.Rendering -= Frame; game.Judged -= Judged; };
    }
    protected override int VisualChildrenCount => kids.Count; protected override Visual GetVisualChild(int i) => kids[i];
    protected override void OnRenderSizeChanged(SizeChangedInfo i) { base.OnRenderSizeChanged(i); Frame(null, EventArgs.Empty); }
    Color Of(int lane) => lane < 0 ? board.Special : (lane < count / 2 ? lane : count - 1 - lane) % 2 == 0 ? board.Key : Look.Mix(board.Key, board.Slab, 0.32);
    Rect Box(Falling n, double from) { double h = n.Special ? 22 : 16, y = -n.End * Px - h / 2, b = -from * Px + h / 2; return n.Special ? new Rect(0, y, Wide * count, h) : new Rect(n.Lane * Wide + 3, y, Wide - 6, Math.Max(h, b - y)); }
    void Paint(DrawingVisual v, Falling n, double from) { using var c = v.RenderOpen(); c.DrawRectangle(Look.Brush(Of(n.Lane)), null, Box(n, from)); }
    bool? railsOut; void Rails() { if (railsOut == game.DrumsOut) return; railsOut = game.DrumsOut; using var c = rails.RenderOpen(); var b = game.DrumsOut ? Look.Brush(board.Key, 0.18) : Look.Brush(board.Special); c.DrawRectangle(b, null, new Rect(0, 0, Rail, ActualHeight)); c.DrawRectangle(b, null, new Rect(ActualWidth - Rail, 0, Rail, ActualHeight)); }
    void Lay()
    {
        laid = RenderSize; railsOut = null; round = -1; field.Clip = new RectangleGeometry(new Rect(Rail, 0, ActualWidth - Rail * 2, Math.Max(0, ActualHeight - 92))); using var c = back.RenderOpen(); double h = ActualHeight; void Fill(double x, double y, double w, double t, Color k, double o = 1) => c.DrawRectangle(Look.Brush(k, o), null, new Rect(x, y, w, t));
        void Text(string s, Rect r, double size, Color k) { var f = new FormattedText(s, System.Globalization.CultureInfo.CurrentUICulture, FlowDirection.LeftToRight, new Typeface(Look.Text, FontStyles.Normal, FontWeights.Bold, FontStretches.Normal), size, Look.Brush(k), VisualTreeHelper.GetDpi(this).PixelsPerDip); c.DrawText(f, new Point(r.X + (r.Width - f.Width) / 2, r.Y + (r.Height - f.Height) / 2)); }
        Fill(0, 0, ActualWidth, h, board.Slab); for (var i = 1; i < count; i++) Fill(Rail + i * Wide - 0.5, 0, 1, h - 92, board.Key, 0.16); Fill(Rail, Line - 1.5, Wide * count, 3, board.Key); var codes = Game.Codes(count); for (var i = 0; i < count; i++) { var r = new Rect(Rail + i * Wide + 3, h - 84, Wide - 6, 42); Fill(r.X, r.Y, r.Width, r.Height, Of(i)); Text(Game.Label(codes[i]), r, 18, board.Slab); }
        var s = new Rect(Rail + 3, h - 36, Wide * count - 6, 26); Fill(s.X, s.Y, s.Width, s.Height, board.Special); Text("Space", s, 13, Look.Ratio(board.Special, board.Slab) > Look.Ratio(board.Special, Colors.White) ? board.Slab : Colors.White);
    }
    void Frame(object? o, EventArgs e)
    {
        if (ActualHeight < 130 || ActualWidth < 20) return; if (laid != RenderSize) Lay(); if (game.Frozen == null) game.Update(); var t = game.Time; Rails(); if (round != game.Round || speed != game.Speed) { round = game.Round; speed = game.Speed; next = 0; shown.Clear(); slide.Children.Clear(); }
        move.X = Rail; move.Y = Line + t * Px; var far = t + Line / Px + 0.6; for (; next < game.Notes.Length && game.Notes[next].T < far; next++) { var n = game.Notes[next]; if (n.State is KeyState.Coming or KeyState.Holding) { var v = new DrawingVisual(); Paint(v, n, n.T); slide.Children.Add(v); shown[next] = v; } }
        foreach (var (i, v) in shown.ToArray()) { var n = game.Notes[i]; if (n.End < t - 0.6) { slide.Children.Remove(v); shown.Remove(i); } else if (n.State == KeyState.Holding) Paint(v, n, Math.Clamp(t, n.T, n.End)); }
    }
    public void Light(int lane, bool on) { if (on ? !down.Add(lane) : !down.Remove(lane)) return; using var c = glows.RenderOpen(); foreach (var l in down) c.DrawRectangle(Look.Brush(board.Key, 0.2), null, new Rect(Rail + l * Wide, 0, Wide, Math.Max(0, Line))); }
    void Judged(int i, Call c)
    {
        var n = game.Notes[i]; if (shown.TryGetValue(i, out var v)) { if (c == Call.Miss) v.Opacity = 0.3; else if (n.State == KeyState.Hit) { slide.Children.Remove(v); shown.Remove(i); } } if (c == Call.Miss || Look.Still) return;
        var f = new DrawingVisual(); var r = new Rect(Rail + (n.Special ? 0 : n.Lane * Wide), Line - 24, n.Special ? Wide * count : Wide, 48); var brush = new SolidColorBrush(Of(n.Lane)); var scale = new ScaleTransform(1, 1, 0, Line); f.Transform = scale; using (var d = f.RenderOpen()) d.DrawRectangle(brush, null, r); flashes.Children.Add(f); var time = TimeSpan.FromSeconds(0.2); var fade = new DoubleAnimation(c == Call.Perfect ? 0.9 : 0.5, 0, time); fade.Completed += (_, _) => flashes.Children.Remove(f); brush.BeginAnimation(Brush.OpacityProperty, fade); scale.BeginAnimation(ScaleTransform.ScaleYProperty, new DoubleAnimation(1, 0.1, time));
    }
}

/// The whole window while playing: the sleeve and the score on the left, the board on the right.
sealed class GamePane : Grid
{
    public readonly Game Game; readonly Track track; readonly Tint t; readonly Board b; readonly ColumnDefinition left = new(); Gear? gear; bool was; readonly FrameworkElement art; readonly HashSet<uint> held = [];
    public GamePane(Track track, Album album, Game? posed = null)
    {
        Game = posed ?? new Game(); this.track = track; t = new Tint(album); b = new Board(album); Background = t.Bg; this.Ink(t.Ink); ColumnDefinitions.Add(left); ColumnDefinitions.Add(new ColumnDefinition()); var g = Game; Game.Current = g; g.View = this;
        var pics = new Grid { HorizontalAlignment = HorizontalAlignment.Left }; pics.Children.Add(Ui.Cover(album.Id, 300).Also(c => { c.Width = c.Height = double.NaN; })); if (Sleeve.Image(album.Id) is { } im) { var grey = new Image { Source = new FormatConvertedBitmap(im, PixelFormats.Gray8, null, 0), Stretch = Stretch.Fill, Opacity = 0 }; pics.Children.Add(grey); void Dim() => grey.Opacity = g.DrumsOut ? 1 : 0; Loaded += (_, _) => { App.Tick += Dim; Dim(); }; Unloaded += (_, _) => App.Tick -= Dim; } art = pics;
        var title = new Decorator(); var tally = new Live(() => (g.Phase is Phase.Playing or Phase.Paused, g.DrumsOut, g.Score.Accuracy, g.Score.Caught), () => g.Phase is not (Phase.Playing or Phase.Paused) ? new Grid() : Ui.Col(4, Ui.Title(Say.Percent(g.Score.Accuracy), 44), Ui.T(g.DrumsOut ? "The drums are out. Catch the next special key to bring them back." : g.Specials == 0 ? "This track has no drums, so it has no special keys." : $"Drums are in. {g.Score.Caught} special {(g.Score.Caught == 1 ? "key" : "keys")} caught.", 14, Cut.Medium).Also(x => x.Height = 40), Ui.T("Esc pauses. Up and down arrows change the speed.", 13, Cut.Plain, null, 0, 0.85)));
        var side = Ui.Rows((null, art), (null, Ui.Col(3, title, Ui.T(album.Artist, 15, Cut.Medium, null, 1)).Pad(22, 14, 22)), (1, null), (null, tally.Pad(22, 0, 22, 22))); Children.Add(side);
        var right = new Live(() => (g.Phase == Phase.Paused ? Phase.Playing : g.Phase, g.Phase == Phase.Playing || g.Phase == Phase.Paused ? 0 : g.Count, g.Phase == Phase.Ready ? (g.Speed, g.Offset) : default, g.Best, App.Engine.Track(track.Id)?.KeysFailed, g.Lateness), () => g.Phase switch { Phase.Waiting => Waiting(), Phase.Ready => Ready(), Phase.Playing or Phase.Paused => Playing(), Phase.Done => Done(), _ => new Grid() }); SetColumn(right, 1); Children.Add(right);
        SizeChanged += (_, _) => { var s = Math.Min(400, Math.Max(296, ActualWidth * 0.325)); left.Width = new GridLength(s); var a = Math.Max(120, Math.Min(s, ActualHeight - 330)); art.Width = art.Height = a; art.Margin = a < s - 1 ? new Thickness(22, 34, 0, 0) : default; title.Child = Ui.Fitted(track.Title, 31, s - 44, 2); };
        if (posed != null) return; double? keys = track.Keys; void Follow() { var now = App.Engine.Track(track.Id)?.Keys; if (now != keys) { keys = now; if (g.Phase == Phase.Waiting) _ = g.Open(track.Id); } }
        Loaded += async (_, _) => { was = App.Player.Playing; if (was) App.Player.Toggle(); App.Player.Held = g.Pause; App.Tick += Follow; await g.Open(track.Id); if (g.Phase == Phase.Waiting) App.Engine.Send("keys", new { id = track.Id }); }; Unloaded += (_, _) => { App.Tick -= Follow; g.Close(); App.Player.Held = null; if (was) App.Player.Toggle(); };
    }
    static void Close() => App.Nav.Set(n => n.Game = null);
    /// Every key press goes through here while the keys are open. True means it was used.
    public bool Down(KeyEventArgs e)
    {
        var k = e.Key == Key.System ? e.SystemKey : e.Key == Key.ImeProcessed ? e.ImeProcessedKey : e.Key; if (k == Key.F4 && Keyboard.Modifiers == ModifierKeys.Alt || Keyboard.Modifiers.HasFlag(ModifierKeys.Control)) return false; var g = Game;
        if (k == Key.Escape) { if (g.Phase == Phase.Playing) g.Pause(); else Close(); return true; }
        if (g.Phase != Phase.Playing) { if (k != Key.Enter || Keyboard.FocusedElement is Tap) return false; switch (g.Phase) { case Phase.Ready or Phase.Done: g.Start(); break; case Phase.Paused: g.Resume(); break; default: return false; } return true; }
        if (k is Key.Up or Key.Down) { g.Speed += k == Key.Up ? 0.5 : -0.5; return true; } if (e.IsRepeat) return true; if (k == Key.Space) { g.Press(-1); return true; }
        var c = Game.Code(k); var i = Array.IndexOf(Game.Codes(g.Count), c); if (i < 0) return true; if (held.Add(c)) { gear?.Light(i, true); g.Press(i); } return true;
    }
    public bool Up(KeyEventArgs e) { var c = Game.Code(e.Key == Key.System ? e.SystemKey : e.Key == Key.ImeProcessed ? e.ImeProcessedKey : e.Key); if (!held.Remove(c)) return false; var i = Array.IndexOf(Game.Codes(Game.Count), c); if (i >= 0) { gear?.Light(i, false); Game.Release(i); } return true; }

    static FrameworkElement Middle(FrameworkElement f) { f.HorizontalAlignment = HorizontalAlignment.Center; f.VerticalAlignment = VerticalAlignment.Center; f.Margin = new Thickness(32, 40, 32, 20); return f; }
    Tap Main(string n, Action go) => Ui.Solid(n, go, 17, t.Ink, t.Bg); static TextBlock Words(string s, double size = 15) => Ui.T(s, size).Also(x => { x.MaxWidth = 400; x.HorizontalAlignment = HorizontalAlignment.Left; });
    UIElement Waiting() { var bad = App.Engine.Track(track.Id)?.KeysFailed == true; return Middle(Ui.Col(14, Ui.Title(bad ? "Couldn't make the keys" : "Making the keys", 44), Words(bad ? "Something in this track's score got in the way." : "This track is getting its drums on their own and its keys. It takes a few seconds, or longer if others are ahead of it."), Ui.Row(18, bad ? Ui.Word("Try Again", () => App.Engine.Send("keys", new { id = track.Id })) : null, Ui.Word("Close", Close)))); }
    UIElement Ready()
    {
        var g = Game; FrameworkElement Step(string n, string v, Action less, Action more, string? tip = null) { Tap B(string i, string name, Action go) => new(Ui.Box(Ui.Icon(i, 13).At(HorizontalAlignment.Center), Brushes.Transparent).Also(x => { x.Width = x.Height = 28; }), go, name); return Ui.Row(6, Ui.T(n, 15, Cut.Medium).Also(x => x.Width = 70), B(Glyph.Minus, "Less " + n.ToLower(), less), Ui.T(v, 15, Cut.Bold).Also(x => { x.Width = 64; x.TextAlignment = TextAlignment.Center; }), B(Glyph.Plus, "More " + n.ToLower(), more)).Also(r => r.ToolTip = tip); }
        var counts = Ui.Row(10, Game.Counts.Select(n => { var on = g.Count == n; return (UIElement)new Tap(new Border { Width = 62, Height = 56, Background = on ? t.Ink : Brushes.Transparent, BorderBrush = t.Ink, BorderThickness = new Thickness(2), Child = Ui.Title(n.ToString(), 28, on ? t.Bg : t.Ink).At(HorizontalAlignment.Center) }, () => g.Count = n, n + " keys").Also(x => AutomationProperties.SetItemStatus(x, on ? "selected" : "")); }).ToArray());
        var keys = Ui.Row(5, Game.Codes(g.Count).Select(c => (UIElement)new Border { Width = 34, Height = 34, Background = t.Ink, Child = Ui.T(Game.Label(c), 15, Cut.Bold, t.Bg).At(HorizontalAlignment.Center) }).ToArray());
        return Middle(Ui.Col(24, Ui.Title("Play the keys", 58), counts, Ui.Col(8, keys, Words("Space plays the wide special keys. Miss one and the drums drop out until you catch another.")), Ui.Col(8, Step("Speed", g.Speed.ToString("0.#"), () => g.Speed -= 0.5, () => g.Speed += 0.5), Step("Timing", $"{Math.Round(g.Offset * 1000)} ms", () => g.Offset -= 0.005, () => g.Offset += 0.005, "Raise this if the keys arrive before the sound, as with wireless headphones")), Ui.Row(20, Main("Start", g.Start), Ui.Word("Close", Close), g.Best is { } s ? Ui.T("Your best: " + Say.Percent(s), 14, Cut.Medium) : null)));
    }
    UIElement Playing()
    {
        var g = Game; var all = new Grid(); all.Children.Add(gear = new Gear(g, b)); all.Children.Add(new Live(() => (g.Score.Run, g.Call), () => Ui.Col(0, g.Score.Run > 1 ? Ui.Title(g.Score.Run.ToString(), 64).At(HorizontalAlignment.Center) : null, g.Call is { } c ? Ui.Title(c.ToString(), 20).At(HorizontalAlignment.Center) : null)) { IsHitTestVisible = false, Opacity = 0.75, HorizontalAlignment = HorizontalAlignment.Center, VerticalAlignment = VerticalAlignment.Center, Margin = new Thickness(0, 0, 0, 220) }.Ink(Look.Brush(b.Key)));
        all.Children.Add(new Live(() => g.Phase == Phase.Paused, () => g.Phase != Phase.Paused ? new Grid() : Ui.Box(Ui.Col(18, Ui.Title("Paused", 44).At(HorizontalAlignment.Center), Main("Carry On", g.Resume).At(HorizontalAlignment.Center), Ui.Row(20, Ui.Word("Start Over", g.Start), Ui.Word("Change Keys", g.SetUp), Ui.Word("Close", Close))), t.Bg, new Thickness(30)).At(HorizontalAlignment.Center))); return all;
    }
    UIElement Done()
    {
        var g = Game; var s = g.Score; var lines = new Grid { HorizontalAlignment = HorizontalAlignment.Left }; lines.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(130) }); lines.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto }); void Line(string n, string v) { var r = lines.RowDefinitions.Count; lines.RowDefinitions.Add(new RowDefinition { Height = new GridLength(27) }); var x = Ui.T(n, 16, Cut.Medium); var y = Ui.T(v, 16, Cut.Bold); SetRow(x, r); SetRow(y, r); SetColumn(y, 1); lines.Children.Add(x); lines.Children.Add(y); }
        Line("Perfect", s.Perfect.ToString()); Line("Good", s.Good.ToString()); Line("Missed", s.Miss.ToString()); Line("Longest run", s.Longest.ToString()); if (g.Specials > 0) Line("Special keys", $"{s.Caught} of {g.Specials}");
        return Middle(Ui.Col(22, Ui.Col(0, Ui.Title(Say.Percent(s.Accuracy), 96), Ui.T(g.Record ? $"Your best with {g.Count} keys" : $"Your best with {g.Count} keys is {Say.Percent(g.Best ?? 0)}", 16, Cut.Bold)), lines, g.Lateness is { } l ? Ui.Row(14, Ui.T($"You pressed about {Math.Round(Math.Abs(l) * 1000)} ms {(l > 0 ? "late" : "early")}.", 14), Ui.Word("Shift the Keys to Match", () => g.Shift(l), 14)) : null, Ui.Row(20, Main("Play Again", g.Start), Ui.Word("Change Keys", g.SetUp), Ui.Word("Close", Close))));
    }
}

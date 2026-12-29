using System.IO;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Automation.Peers;
using System.Windows.Automation.Provider;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Media.Animation;
using System.Windows.Threading;
using Microsoft.Win32;

namespace Musique;

static class Glyph { public const string Play = "\uF5B0", Pause = "\uF8AE", Back = "\uF8AC", Next = "\uF8AD", Heart = "\uEB51", Full = "\uEB52", Broken = "\uEA92", Shuffle = "\uE8B1", Speaker = "\uE767", Mini = "\uE8A7", Minus = "\uE738", Plus = "\uE710"; }

/// Something drawn by hand that follows the music: a timeline, a level, the score. Dragging it is handled here.
abstract class Drawn : FrameworkElement
{
    protected bool Over { get; private set; } DispatcherTimer? timer; readonly double every;
    protected Drawn(double every) { this.every = every; Cursor = Cursors.Hand; Loaded += (_, _) => { App.Tick += InvalidateVisual; if (every > 0) { timer = new DispatcherTimer(TimeSpan.FromSeconds(every), DispatcherPriority.Render, (_, _) => { if (App.Player.Playing) InvalidateVisual(); }, Dispatcher); timer.Start(); } }; Unloaded += (_, _) => { App.Tick -= InvalidateVisual; timer?.Stop(); }; }
    protected override HitTestResult HitTestCore(PointHitTestParameters p) => new PointHitTestResult(this, p.HitPoint);
    protected virtual void Press(double x) => Move(x); protected abstract void Move(double x); protected virtual void Release(double x) { } protected virtual void Cancel() { }
    bool held; protected override void OnMouseLeftButtonDown(MouseButtonEventArgs e) { e.Handled = true; held = CaptureMouse(); Press(e.GetPosition(this).X); }
    protected override void OnMouseMove(MouseEventArgs e) { if (held) Move(e.GetPosition(this).X); }
    protected override void OnMouseLeftButtonUp(MouseButtonEventArgs e) { if (!held) return; held = false; Move(e.GetPosition(this).X); Release(e.GetPosition(this).X); ReleaseMouseCapture(); e.Handled = true; }
    protected override void OnLostMouseCapture(MouseEventArgs e) { if (held) { held = false; Cancel(); } }
    protected override void OnMouseEnter(MouseEventArgs e) { Over = true; InvalidateVisual(); } protected override void OnMouseLeave(MouseEventArgs e) { Over = false; InvalidateVisual(); }
    protected static double Now => App.Player.Scrub ?? App.Player.Time;
}
/// What screen readers and keyboards get for a timeline or a level.
sealed class Slides(FrameworkElement o, string name, Func<double> get, Func<double> max, Action<double> set, double small) : FrameworkElementAutomationPeer(o), IRangeValueProvider
{
    protected override string GetNameCore() => name; protected override AutomationControlType GetAutomationControlTypeCore() => AutomationControlType.Slider; public override object? GetPattern(PatternInterface p) => p == PatternInterface.RangeValue ? this : base.GetPattern(p);
    public bool IsReadOnly => false; public double LargeChange => small * 3; public double SmallChange => small; public double Maximum => max(); public double Minimum => 0; public double Value => get(); public void SetValue(double v) => set(v);
}
abstract class SongLine : Drawn
{
    protected readonly Brush Ink; protected SongLine(double every, Brush ink) : base(every) { Ink = ink; Focusable = true; FocusVisualStyle = null; KeyDown += (_, e) => { var d = e.Key switch { Key.Left => -10, Key.Right => 10, _ => 0 }; if (d != 0 && Keyboard.Modifiers == ModifierKeys.None) { App.Player.Seek(App.Player.Time + d); e.Handled = true; } }; GotKeyboardFocus += (_, _) => InvalidateVisual(); LostKeyboardFocus += (_, _) => InvalidateVisual(); }
    protected bool Lively => Over || App.Player.Scrub != null || IsKeyboardFocused;
    protected override void Press(double x) { App.Player.ScrubCancel(); Move(x); } protected override void Move(double x) => App.Player.ScrubTo(x / Math.Max(1, ActualWidth) * App.Player.Length);
    protected override void Release(double x) => App.Player.ScrubEnd(); protected override void Cancel() => App.Player.ScrubCancel();
    protected override AutomationPeer OnCreateAutomationPeer() => new Slides(this, "Position", () => App.Player.Time, () => App.Player.Length, App.Player.Seek, 10);
}
/// The timeline: every note of the song at once. What has sounded is solid, what's to come is pale. Click or drag to go anywhere.
sealed class Strip(Tint tint) : SongLine(0.1, tint.Ink)
{
    Timeline? drawn; Size size; readonly List<(Geometry Shape, Brush Color, double Pale, double Strong)> parts = [];
    void Arrange()
    {
        parts.Clear(); drawn = App.Player.Timeline; size = RenderSize; if (drawn is not { } tl) return; double k = size.Width / Math.Max(1, App.Player.Length); var mel = tl.Tracks.Where(t => !t.Drum).ToArray(); var drums = tl.Tracks.Where(t => t.Drum).ToArray(); var pitches = mel.SelectMany(t => t.Notes).Select(n => n[2]).OfType<double>().ToArray();
        double lo = pitches.Length > 0 ? pitches.Min() : 40, hi = Math.Max(lo + 1, pitches.Length > 0 ? pitches.Max() : 80), floor = size.Height - (drums.Length == 0 ? 2 : 14), unit = (floor - 8) / (hi - lo);
        static Geometry Draw(IEnumerable<Rect> all) { var g = new StreamGeometry(); using (var c = g.Open()) foreach (var r in all) { c.BeginFigure(r.TopLeft, true, true); c.PolyLineTo([r.TopRight, r.BottomRight, r.BottomLeft], false, false); } g.Freeze(); return g; }
        for (var i = 0; i < mel.Length; i++) parts.Add((Draw(mel[i].Notes.Where(n => n[0] != null && n[1] != null && n[2] != null).Select(n => new Rect(n[0]!.Value * k, 2 + (hi - n[2]!.Value) * unit, Math.Max(1.5, n[1]!.Value * k - 0.5), 3))), Look.Brush(tint.Marks[i % tint.Marks.Length]), 0.38, 1));
        if (drums.Length > 0) parts.Add((Draw(drums.SelectMany(d => d.Notes).Where(n => n[0] != null && n[3] != null).Select(n => new Rect(n[0]!.Value * k, size.Height - 3 - n[3]!.Value * 7, 1, 3 + n[3]!.Value * 7))), tint.Ink, 0.3, 0.85));
    }
    protected override void OnRender(DrawingContext c)
    {
        if (RenderSize.Width < 2 || RenderSize.Height < 2) return; if (drawn != App.Player.Timeline || size != RenderSize) Arrange(); double x = Math.Clamp(Now / App.Player.Length, 0, 1) * ActualWidth, w = Lively ? 4 : 2;
        foreach (var (left, right, past) in new[] { (0.0, x, true), (x, ActualWidth, false) }) { if (right <= left) continue; c.PushClip(new RectangleGeometry(new Rect(left, 0, right - left, ActualHeight))); foreach (var p in parts) { c.PushOpacity(past ? p.Strong : p.Pale); c.DrawGeometry(p.Color, null, p.Shape); c.Pop(); } c.Pop(); }
        c.DrawRectangle(tint.Ink, null, new Rect(Math.Clamp(x - w / 2, 0, ActualWidth - w), 0, w, ActualHeight));
    }
}
/// A plain bar for when the notes are on screen already.
sealed class SeekBar : SongLine
{
    public SeekBar(Brush ink) : base(0.05, ink) => Height = 24;
    protected override void OnRender(DrawingContext c) { double w = ActualWidth, x = w * Math.Clamp(Now / App.Player.Length, 0, 1), h = Lively ? 18 : 14; c.PushOpacity(0.3); c.DrawRectangle(Ink, null, new Rect(0, 10, w, 4)); c.Pop(); c.DrawRectangle(Ink, null, new Rect(0, 10, x, 4)); c.DrawRectangle(Ink, null, new Rect(Math.Clamp(x - 2, 0, Math.Max(0, w - 4)), 12 - h / 2, 4, h)); }
}
/// The time so far and the length, kept up to date by itself.
sealed class Clocks : Grid
{
    public Clocks() { var a = Ui.T("", 12, Cut.Medium, null, 1); var b = Ui.T("", 12, Cut.Medium, null, 1).At(HorizontalAlignment.Right); System.Windows.Documents.Typography.SetNumeralAlignment(a, FontNumeralAlignment.Tabular); Children.Add(a); Children.Add(b); void Show() { a.Text = Say.Clock(App.Player.Scrub ?? Math.Max(0, App.Player.Time)); b.Text = Say.Clock(App.Player.Length); } Show(); var t = new DispatcherTimer(TimeSpan.FromSeconds(0.2), DispatcherPriority.Normal, (_, _) => Show(), Dispatcher); t.Stop(); Loaded += (_, _) => { t.Start(); App.Tick += Show; }; Unloaded += (_, _) => { t.Stop(); App.Tick -= Show; }; }
}
/// Volume, drawn in whatever colour surrounds it.
sealed class Level : Drawn
{
    readonly Brush ink; public Level(Brush ink) : base(0) { this.ink = ink; Width = 96; Height = 18; }
    protected override void Move(double x) => App.Player.Volume = x / Math.Max(1, ActualWidth);
    protected override void OnMouseWheel(MouseWheelEventArgs e) { App.Player.Volume += Math.Sign(e.Delta) * 0.05; e.Handled = true; }
    protected override void OnRender(DrawingContext c) { double w = ActualWidth, v = App.Player.Volume; c.PushOpacity(0.3); c.DrawRectangle(ink, null, new Rect(0, 7, w, 4)); c.Pop(); c.DrawRectangle(ink, null, new Rect(0, 7, w * v, 4)); c.DrawRectangle(ink, null, new Rect((w - 4) * v, 2, 4, 14)); }
    protected override AutomationPeer OnCreateAutomationPeer() => new Slides(this, "Volume", () => App.Player.Volume, () => 1, v => App.Player.Volume = v, 0.05);
}

static class Bits
{
    public static FrameworkElement Keys(Tint t, double ring = 56)
    {
        Tap B(string g, string n, Action a) => new(Ui.Icon(g, ring * 0.34).Pad(4, 4, 4, 4), a, n, null, n);
        var p = App.Player.Playing; var face = new Grid { Width = ring, Height = ring }; face.Children.Add(new System.Windows.Shapes.Ellipse { Fill = t.Ink }); face.Children.Add(Ui.Icon(p ? Glyph.Pause : Glyph.Play, ring * 0.4, t.Bg).At(HorizontalAlignment.Center).Also(i => { if (!p) i.Margin = new Thickness(ring * 0.04, 0, 0, 0); }));
        return Ui.Row(ring * 0.3, B(Glyph.Back, "Previous", App.Player.Back), new Tap(face, App.Player.Toggle, p ? "Pause" : "Play"), B(Glyph.Next, "Next", () => App.Player.Skip()));
    }
    public static Tap Heart(Track t, double size = 13, Brush? loved = null) { var on = t.Rating == 1; return new Tap(Ui.Icon(on ? Glyph.Full : Glyph.Heart, size, on ? loved ?? Look.Hot : null).Also(i => i.Opacity = on ? 1 : 0.6).Pad(3, 3, 3, 3), () => App.Engine.Rate(t, 1), on ? "Loved" : "Love " + t.Title, null, on ? "Loved" : "Love"); }
    /// Three piano keys. Windows has no picture of its own for this.
    public static FrameworkElement Piano(double size, Brush ink) { var g = Geometry.Parse("M0,0H18V14H0Z M1.6,1.6V12.4H5.4V8.6H4V1.6Z M7.2,1.6V8.6H6.8V12.4H11.2V8.6H10.8V1.6Z M14,1.6V8.6H12.6V12.4H16.4V1.6Z"); return new System.Windows.Shapes.Path { Data = g, Fill = ink, Width = size * 1.2, Height = size * 0.95, Stretch = Stretch.Fill, VerticalAlignment = VerticalAlignment.Center }; }
    public static ContextMenu Menu(Track t, Playlist? list = null)
    {
        var m = new ContextMenu(); var e = App.Engine; var p = App.Player; var nav = App.Nav; m.Opened += (_, _) =>
        {
            m.Items.Clear(); t = e.Track(t.Id) ?? t; void I(string n, Action a) { var i = new MenuItem { Header = n }; i.Click += (_, _) => a(); m.Items.Add(i); } void Gap() => m.Items.Add(new Separator());
            if (!t.Ready) { I("Write This Next", () => e.Write(t)); Gap(); I("Delete Song…", () => e.Delete(t)); return; }
            I("Play Next", () => p.PlayNext(t.Id)); I("Add to Up Next", () => p.PlayLast(t.Id)); I("Play the Keys", () => nav.Set(n => n.Game = t.Id)); Gap(); I(t.Rating == 1 ? "Remove Love" : "Love", () => e.Rate(t, 1)); I(t.Rating == -1 ? "Undo Not for Me" : "Not for Me", () => e.Rate(t, -1)); I("Ask for Changes…", () => { if (p.Id != t.Id) p.Play([t.Id]); nav.Rework(); }); Gap();
            var add = new MenuItem { Header = "Add to Playlist" }; foreach (var l in e.Lib?.Playlists ?? []) { var i = new MenuItem { Header = l.Name.Replace("_", "__") }; i.Click += (_, _) => e.Add(t.Id, l.Id); add.Items.Add(i); } if (add.Items.Count > 0) add.Items.Add(new Separator()); var made = new MenuItem { Header = "New Playlist" }; made.Click += (_, _) => e.Add(t.Id, null); add.Items.Add(made); m.Items.Add(add);
            if (list is { By: not "smart" }) I("Remove from This Playlist", () => e.Send("playlist", new { id = list.Id, drop = t.Id })); I("Go to Album", () => nav.ShowAlbum(t.AlbumId)); if (e.Of(t) is { } a) I("Go to " + a.Artist.Replace("_", "__"), () => nav.ShowBand(a.Artist)); I("Save a Copy…", () => Save(t)); Gap(); I("Replace with a New Song", () => e.Redo(t)); I("Delete Song…", () => e.Delete(t));
        }; m.Items.Add(new MenuItem()); return m;
    }
    static void Save(Track t)
    {
        var name = $"{App.Engine.Of(t)?.Artist ?? "Musique"} - {t.Title}"; foreach (var c in Path.GetInvalidFileNameChars()) name = name.Replace(c, '-'); var d = new SaveFileDialog { FileName = name + ".m4a", Filter = "MPEG-4 audio|*.m4a", DefaultExt = ".m4a" };
        if (d.ShowDialog(App.Window) == true) try { File.Copy(Paths.Track(t.Id, "audio.m4a"), d.FileName, true); App.Engine.Tell("Saved"); } catch (Exception e) when (e is IOException or UnauthorizedAccessException) { App.Engine.Tell("Couldn't save it: " + e.Message); }
    }
    /// A track in a list: click to play, right-click for more, drag onto a playlist.
    public static FrameworkElement Song(Track t, int number, string[] from, Brush ink, Playlist? list = null)
    {
        var e = App.Engine; var p = App.Player; var line = new Border { Background = ink, Opacity = 0.17, Height = 1, VerticalAlignment = VerticalAlignment.Top }; var wash = new Border { Background = ink, Opacity = 0 }; var g = new Grid { Height = 36, Background = Brushes.Transparent, Cursor = Cursors.Hand, Focusable = true, Tag = t.Id }; g.Children.Add(wash); g.Children.Add(line);
        FrameworkElement Face()
        {
            var x = e.Track(t.Id) ?? t; var on = p.Id == x.Id; var fade = x.Ready ? 1 : 0.8; var job = e.JobFor(x.Id); FrameworkElement end = job != null ? Ui.T(job.Progress, 13, Cut.Plain, null, 1) : !x.Ready ? Ui.Word(x.Status == "failed" ? "Didn't work, try again" : "Write This Next", () => e.Write(x), 13, Cut.Plain) : Ui.Row(6, Heart(x, 13, ReferenceEquals(ink, Look.Ink) ? Look.Hot : ink), Ui.T(Say.Clock(x.Duration), 15, Cut.Plain, null, 1).Also(c => { c.Width = 42; c.TextAlignment = TextAlignment.Right; }));
            return Ui.Cols((-34, on ? Ui.Icon(Glyph.Speaker, 11, ink).At(HorizontalAlignment.Left).Also(i => i.Opacity = p.Playing ? 1 : 0.5) : Ui.T(number.ToString(), 15, Cut.Plain, null, 1, fade).At(HorizontalAlignment.Left)), (1, Ui.T(x.Title, 15, on ? Cut.Bold : Cut.Plain, null, 1, fade).At(HorizontalAlignment.Stretch)), (null, end.Pad(8).At(HorizontalAlignment.Right))).Pad(6, 0, 6);
        }
        g.Children.Add(new Live(() => { var x = e.Track(t.Id); return (x?.Status, x?.Rating, x?.Title, x?.Duration, p.Id == t.Id, p.Id == t.Id && p.Playing, e.JobFor(t.Id)?.Progress); }, Face)); g.Ink(ink); AutomationProperties.SetName(g, t.Title);
        void Go() { var x = e.Track(t.Id) ?? t; if (x.Ready) p.Play(from, x.Id); else e.Write(x); } Point? down = null;
        g.MouseEnter += (_, _) => wash.Opacity = 0.09; g.MouseLeave += (_, _) => wash.Opacity = 0; g.MouseLeftButtonDown += (_, a) => down = a.GetPosition(g); g.MouseLeftButtonUp += (_, _) => { if (down != null) { down = null; Go(); } }; g.KeyDown += (_, a) => { if (a.Key == Key.Enter && ReferenceEquals(a.OriginalSource, g)) { Go(); a.Handled = true; } };
        g.MouseMove += (_, a) => { if (down is { } d && a.LeftButton == MouseButtonState.Pressed && (a.GetPosition(g) - d).Length > 8) { down = null; DragDrop.DoDragDrop(g, new DataObject("Musique.Track", t.Id), DragDropEffects.Copy | DragDropEffects.Move); } }; g.ContextMenu = Menu(t, list); return g;
    }
}

/// The record that's playing, always in view: the sleeve edge to edge, the whole song as its timeline, and the controls.
sealed class Stage : Decorator
{
    public Stage() { Child = new Live(() => (App.Player.Id, App.Player.Track != null), () => App.Player.Track is { } t && App.Engine.Of(t) is { } a ? new Record(t, a) : new Warming()); }
}
sealed class Record : Grid
{
    readonly FrameworkElement art; readonly Tap cover;
    public Record(Track track, Album album)
    {
        var t = new Tint(album); var nav = App.Nav; var p = App.Player; var id = track.Id; Track Now() => App.Engine.Track(id) ?? track; Background = t.Bg; this.Ink(t.Ink); ContextMenu = Bits.Menu(track); ClipToBounds = true;
        art = Ui.Cover(album.Id, 300); cover = new Tap(art, () => nav.Set(n => n.Now = !n.Now), "Watch the score, or go back to your library", null, "Watch the score (Ctrl+0)") { VerticalAlignment = VerticalAlignment.Top };
        var name = new Decorator(); void Name() => name.Child = Ui.Fitted(track.Title, 31, Math.Max(200, ActualWidth - 44), 2); 
        var middle = new Live(() => nav.Now, () => nav.Now ? Ui.Rows((1, new ScrollViewer { Content = About(Now()), VerticalScrollBarVisibility = ScrollBarVisibility.Auto, Focusable = false }), (null, new SeekBar(t.Ink).Pad(0, 12)), (null, new Clocks())) : Ui.Rows((1, new Strip(t) { MaxHeight = 130, MinHeight = 32, VerticalAlignment = VerticalAlignment.Stretch }), (null, new Clocks().Pad(0, 5)))).Pad(0, 12);
        var main = new Live(() => (Now().Rating, p.Playing), () => { var r = Now().Rating; Tap B(string g, string n, Action a) => new(Ui.Icon(g, 20).Pad(2, 2, 2, 2), a, n, null, n); return Ui.Cols((null, B(r == 1 ? Glyph.Full : Glyph.Heart, r == 1 ? "Loved" : "Love", () => App.Engine.Rate(Now(), 1))), (1, Bits.Keys(t).At(HorizontalAlignment.Center)), (null, B(Glyph.Broken, "Not for me", p.Dislike).Also(b => b.Opacity = r == -1 ? 1 : 0.7))); }).Pad(0, 10);
        var small = new Live(() => p.Shuffle, () => Ui.Cols((null, Ui.Row(16, new Tap(Ui.Icon(Glyph.Shuffle, 15).Also(i => i.Opacity = p.Shuffle ? 1 : 0.5).Pad(2, 2, 2, 2), () => p.Shuffle = !p.Shuffle, "Shuffle", null, p.Shuffle ? "Shuffle is on" : "Shuffle is off"), new Tap(Ui.Box(Bits.Piano(15, t.Ink), Brushes.Transparent, new Thickness(2)), () => nav.Set(n => n.Game = id), "Play the keys", null, "Play the keys (Ctrl+K)"), new Tap(Ui.Icon(Glyph.Mini, 15).Pad(2, 2, 2, 2), App.OpenMini, "Mini player", null, "Mini player"))), (1, null), (null, Ui.Row(8, Ui.Icon(Glyph.Speaker, 12), new Level(t.Ink))))).Pad(0, 14);
        var words = Ui.Rows((null, Ui.Col(0, name, Ui.Word(album.Artist, () => nav.ShowBand(album.Artist), 15, Cut.Medium, "More by " + album.Artist).Pad(0, 3))), (1, middle), (null, main), (null, small)).Pad(22, 14, 22, 20); if (track.About != null) name.ToolTip = track.About;
        RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto }); RowDefinitions.Add(new RowDefinition()); Children.Add(cover); SetRow(words, 1); Children.Add(words); SizeChanged += (_, _) => { Fit(); Name(); }; Loaded += (_, _) => App.Tick += Fit; Unloaded += (_, _) => App.Tick -= Fit; Name();
    }
    /// A short window with the score open gets a smaller sleeve, so what's said about the track still fits.
    void Fit()
    {
        if (ActualWidth < 1) return; var side = Math.Max(120, Math.Min(ActualWidth, ActualHeight - (App.Nav.Now ? 410 : 330))); if (Math.Abs(art.Width - side) < 0.5) return; art.Width = art.Height = side; var full = side >= ActualWidth - 1; cover.Margin = full ? default : new Thickness(22, 34, 0, 0);
    }
    static FrameworkElement About(Track t) => Ui.Col(6, t.About == null ? null : Ui.T(t.About, 14, Cut.Medium), Ui.T(string.Join(", ", new[] { t.Key, t.Bpm is { } b ? $"{(int)b} bpm" : null, t.Meter }.OfType<string>()), 13, Cut.Plain, null, 0, 0.85), Ui.T(string.Join(", ", t.Instruments.Concat(t.Drums == true ? ["drums"] : [])), 13, Cut.Plain, null, 0, 0.85));
}
/// Before the first track is finished, the stage shows it being written.
sealed class Warming : Border
{
    public Warming()
    {
        Background = Look.Brush(Look.Hex("#d1301a")); this.Ink(Brushes.White); Padding = new Thickness(22, 60, 22, 22); ClipToBounds = true;
        Child = Ui.Rows((null, Ui.Col(10, Ui.Title("Claude is writing your first track", 34), Ui.T("It takes a couple of minutes. It will be here, ready to play."))), (1, new Live(() => App.JobRevision, () => Code(App.Engine.Jobs.FirstOrDefault(j => j.Code.Length > 0)?.Code ?? "", 11)).Pad(0, 14)));
    }
    /// The last lines of a score as it arrives.
    public static FrameworkElement Code(string code, double size) { var c = new Canvas { ClipToBounds = true }; var t = new TextBlock { Text = string.Join("\n", code.TrimEnd().Split('\n').TakeLast(60)), FontFamily = Look.Mono, FontSize = size, LineHeight = size * 1.6 }; Canvas.SetBottom(t, 0); c.Children.Add(t); return c; }
}
/// The stage opened out: the same record, with its score or its code running beside it.
sealed class ScorePane : Border
{
    public ScorePane(Track track, Album album)
    {
        var t = new Tint(album); var nav = App.Nav; Background = t.Bg; this.Ink(t.Ink); Padding = new Thickness(32, 44, 32, 24); Tap Tab(string n, bool code) => Ui.Word(n, () => nav.Set(x => x.Code = code)).Also(b => b.Opacity = nav.Code == code ? 1 : 0.55);
        Child = Ui.Rows((null, new Live(() => nav.Code, () => Ui.Cols((null, Ui.Row(20, Tab("Notes", false), Tab("Code", true), Ui.Word("Play the Keys", () => nav.Set(n => n.Game = track.Id)).Also(b => b.Opacity = 0.55))), (1, null), (null, Ui.Word("Close", () => nav.Set(n => n.Now = false)))))), (1, new Live(() => nav.Code, () => nav.Code ? new CodeView(track.Id) : new Roll(t)).Pad(0, 22)));
        if (!Look.Still) { var m = new TranslateTransform(60, 0); RenderTransform = m; Loaded += (_, _) => m.BeginAnimation(TranslateTransform.XProperty, new DoubleAnimation(60, 0, TimeSpan.FromSeconds(0.22)) { EasingFunction = new CubicEase { EasingMode = EasingMode.EaseOut } }); }
    }
}
/// The score's own code, with the section that's playing picked out and kept in view.
sealed class CodeView : ScrollViewer
{
    public CodeView(string id)
    {
        VerticalScrollBarVisibility = HorizontalScrollBarVisibility = ScrollBarVisibility.Auto; Tag = "own"; var lines = new List<(TextBlock View, string Section)>(); var col = new StackPanel(); var section = ""; string text = ""; try { text = File.ReadAllText(Paths.Track(id, "score.txt")); } catch (IOException) { }
        foreach (var l in text.Replace("\r", "").Split('\n')) { if (l.StartsWith('[')) section = new string(l.Skip(1).TakeWhile(c => c is not (' ' or ']')).ToArray()); else if (l.StartsWith("form:")) section = "form:"; var v = new TextBlock { Text = l.Length == 0 ? " " : l, FontFamily = Look.Mono, FontSize = 12.5, LineHeight = 20, Opacity = 0.62 }; lines.Add((v, section)); col.Children.Add(v); }
        Content = col; string? now = null; var t = new DispatcherTimer(TimeSpan.FromSeconds(0.2), DispatcherPriority.Normal, (_, _) => Follow(), Dispatcher); t.Stop();
        void Follow() { var s = App.Player.Timeline?.Sections.LastOrDefault(x => x.T <= App.Player.Time + 0.05)?.Name ?? ""; if (s == now) return; now = s; TextBlock? first = null; foreach (var (v, own) in lines) { var on = own == s && s != ""; v.Opacity = on ? 1 : 0.62; v.FontWeight = on ? FontWeights.SemiBold : FontWeights.Normal; if (on) first ??= v; } if (first != null && IsLoaded) ScrollToVerticalOffset(Math.Max(0, first.TranslatePoint(default, col).Y - ViewportHeight * 0.1)); }
        Loaded += (_, _) => { t.Start(); Follow(); }; Unloaded += (_, _) => t.Stop();
    }
}
/// A small square that stays on top: the sleeve, with the controls when the mouse is over it.
sealed class MiniPlayer : Window
{
    public MiniPlayer(bool over = false)
    {
        Title = "Musique Mini Player"; Width = Height = 280; MinWidth = MinHeight = 200; MaxWidth = MaxHeight = 460; WindowStyle = WindowStyle.None; ResizeMode = ResizeMode.CanResize; Topmost = true; ShowInTaskbar = false; Background = Look.Ink; UseLayoutRounding = true; var area = SystemParameters.WorkArea; Left = area.Right - 300; Top = area.Bottom - 300; System.Windows.Shell.WindowChrome.SetWindowChrome(this, new System.Windows.Shell.WindowChrome { CaptionHeight = 0, ResizeBorderThickness = new Thickness(5), GlassFrameThickness = new Thickness(0, 0, 0, 1) });
        var body = new Live(() => (App.Player.Id, App.Player.Playing, App.Player.Track?.Rating, over), () =>
        {
            var tr = App.Player.Track; var a = App.Engine.Of(tr); var t = new Tint(a); var g = new Grid(); g.Children.Add(a != null ? Ui.Cover(a.Id) : Ui.Box(Ui.T("Nothing playing", 15, Cut.Plain, Brushes.White).At(HorizontalAlignment.Center), Look.Brush(Look.Hex("#d1301a")))); if (!over && a != null) return g;
            var x = new Tap(Ui.Box(Ui.Icon("\uE8BB", 10), t.Bg, new Thickness(9)), Close, "Close the mini player").Ink(t.Ink).At(HorizontalAlignment.Right, VerticalAlignment.Top); g.Children.Add(Ui.Box(Ui.Col(8, tr == null ? null : Ui.T(tr.Title, 15, Cut.Medium, null, 1).At(HorizontalAlignment.Center), tr == null ? null : Ui.T(a?.Artist ?? "", 13, Cut.Plain, null, 1).At(HorizontalAlignment.Center).Pad(0, -6), Ui.Row(16, tr == null ? null : Bits.Heart(tr, 16, t.Ink), Bits.Keys(t, 44), tr == null ? null : new Tap(Ui.Icon(Glyph.Broken, 16), App.Player.Dislike, "Not for me")).At(HorizontalAlignment.Center)), t.Bg, new Thickness(14, 10, 14, 12)).Ink(t.Ink).At(HorizontalAlignment.Stretch, VerticalAlignment.Bottom)); g.Children.Add(x); return g;
        }); Content = body; MouseEnter += (_, _) => { over = true; App.Nav.Touch(); }; MouseLeave += (_, _) => { over = false; App.Nav.Touch(); }; MouseLeftButtonDown += (_, e) => { if (e.ButtonState == MouseButtonState.Pressed) DragMove(); }; MouseDoubleClick += (_, _) => App.Window?.Activate();
        KeyDown += (_, e) => { if (e.Key == Key.Space) App.Player.Toggle(); if (e.Key == Key.Escape) Close(); }; SizeChanged += (_, e) => { if (e.WidthChanged && Math.Abs(Width - Height) > 1) Height = Width; };
    }
}

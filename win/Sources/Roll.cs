using System.Windows;
using System.Windows.Input;
using System.Windows.Media;

namespace Musique;

/// The song's clock, smoothed. The speakers report in small steps, so this runs on the screen's own frame times and is nudged into place.
sealed class Glide
{
    TimeSpan last; double at; bool moving;
    public int Jumps { get; private set; }
    public double Step(TimeSpan frame, double true_, bool playing)
    {
        if (!playing || !moving) { if (moving || !playing) Jumps++; moving = playing; last = frame; return at = true_; }
        at += (frame - last).TotalSeconds; last = frame; var off = true_ - at; if (Math.Abs(off) > 0.08) { Jumps++; return at = true_; } return at += off * 0.02;
    }
}
/// The score scrolling past a playhead. Notes are painted once into wide tiles, and each frame only moves them.
sealed class Roll : Drawn
{
    const double Tile = 512; readonly record struct Note(double Start, double End, Rect Box, Color Color, double Strength, bool Round);
    readonly Tint tint; readonly VisualCollection kids; readonly ContainerVisual past = new(), next = new(), pastTiles = new(), nextTiles = new(), lit = new(); readonly DrawingVisual line = new(); readonly TranslateTransform slide = new(), slideNext = new();
    readonly Dictionary<int, (DrawingVisual, DrawingVisual)> tiles = []; readonly Dictionary<int, DrawingVisual> lights = []; Note[] notes = []; (double X, string Name)[] sections = []; double px = 100, head; Timeline? shown; Size laid; readonly Glide glide = new();
    /// Where the score is on screen, for checking it against the music.
    public double At { get; private set; }
    public int Jumps => glide.Jumps;
    public Roll(Tint t) : base(0)
    {
        tint = t; Cursor = Cursors.SizeWE; ClipToBounds = true; kids = new VisualCollection(this) { past, next, lit, line }; past.Children.Add(pastTiles); next.Children.Add(nextTiles); past.Opacity = 0.5; pastTiles.Transform = nextTiles.Transform = lit.Transform = slide;
        Loaded += (_, _) => CompositionTarget.Rendering += Frame; Unloaded += (_, _) => CompositionTarget.Rendering -= Frame; System.Windows.Automation.AutomationProperties.SetName(this, "The notes as they play");
    }
    protected override int VisualChildrenCount => kids.Count; protected override Visual GetVisualChild(int i) => kids[i];
    protected override void OnRender(DrawingContext c) { }
    void Frame(object? s, EventArgs e) { var p = App.Player; Show(p.Scrub ?? glide.Step(((RenderingEventArgs)e).RenderingTime, p.Time, p.Playing && p.Scrub == null)); }
    /// Works out where every note goes, once per size and song.
    void Arrange()
    {
        laid = RenderSize; shown = App.Player.Timeline; double w = laid.Width, h = laid.Height; px = Math.Max(60, w / 9); head = Math.Round(w * 0.3); pastTiles.Children.Clear(); nextTiles.Children.Clear(); tiles.Clear(); lit.Children.Clear(); lights.Clear(); past.Clip = new RectangleGeometry(new Rect(0, 0, head, h)); next.Clip = new RectangleGeometry(new Rect(head, 0, Math.Max(0, w - head), h)); using (var c = line.RenderOpen()) { c.PushOpacity(0.55); c.DrawRectangle(tint.Ink, null, new Rect(head, 0, 1, h)); }
        var all = new List<Note>(); notes = []; sections = []; if (shown is not { } tl) return; var mel = tl.Tracks.Where(t => !t.Drum).ToArray(); var drums = tl.Tracks.Where(t => t.Drum).ToArray(); var pitches = mel.SelectMany(t => t.Notes).Select(n => n[2]).OfType<double>().ToArray(); double lo = (pitches.Length > 0 ? pitches.Min() : 40) - 1, hi = (pitches.Length > 0 ? pitches.Max() : 80) + 1;
        double dh = drums.Length == 0 ? 0 : Math.Min(h * 0.24, drums.Length * 13), top = 26, unit = (h - dh - top - 14) / (hi - lo + 1), size = Math.Clamp(unit * 0.85, 3, 13);
        for (var i = 0; i < mel.Length; i++) foreach (var n in mel[i].Notes) if (n is [{ } a, { } d, { } p, { } v, ..]) all.Add(new Note(a, a + d, new Rect(a * px, top + (hi - p) * unit - size / 2, Math.Max(3, d * px - 2), size), tint.Marks[i % tint.Marks.Length], 0.25 + v * 0.5, false));
        for (var i = 0; i < drums.Length; i++) { var y = h - dh + (i + 0.5) * dh / drums.Length; foreach (var n in drums[i].Notes) if (n[0] is { } a && n[3] is { } v) { var r = 1.5 + v * 3.2; all.Add(new Note(a, a + 0.13, new Rect(a * px - r, y - r, r * 2, r * 2), tint.Face, 0.55, true)); } }
        notes = [.. all.OrderBy(n => n.Start)]; sections = tl.Sections.Select(s => (s.T * px, s.Name)).ToArray();
    }
    public void Show(double t)
    {
        if (RenderSize.Width < 2) return; if (laid != RenderSize || shown != App.Player.Timeline) Arrange(); At = t; slide.X = head - t * px; double left = t * px - head; int first = (int)Math.Floor(left / Tile), last = (int)Math.Floor((left + laid.Width) / Tile) + 1;
        foreach (var i in tiles.Keys.Where(i => i < first - 1 || i > last + 1).ToArray()) { pastTiles.Children.Remove(tiles[i].Item1); nextTiles.Children.Remove(tiles[i].Item2); tiles.Remove(i); }
        for (var i = first; i <= last; i++) if (!tiles.ContainsKey(i)) { var pair = (Paint(i), Paint(i)); tiles[i] = pair; pastTiles.Children.Add(pair.Item1); nextTiles.Children.Add(pair.Item2); }
        // Notes light up while they sound. They ride on the same slide, so they never drift from their place.
        for (var i = 0; i < notes.Length && notes[i].Start <= t; i++) if (t < notes[i].End && !lights.ContainsKey(i)) { var n = notes[i]; var v = new DrawingVisual(); using (var c = v.RenderOpen()) Draw(c, n, n.Round ? Rect.Inflate(n.Box, n.Box.Width * 0.4, n.Box.Height * 0.4) : Rect.Inflate(n.Box, 0, n.Box.Height * 0.25), 1); lights[i] = v; lit.Children.Add(v); }
        foreach (var i in lights.Keys.Where(i => t < notes[i].Start || t >= notes[i].End).ToArray()) { lit.Children.Remove(lights[i]); lights.Remove(i); }
    }
    static void Draw(DrawingContext c, Note n, Rect r, double strength) { var b = Look.Brush(n.Color, strength); if (n.Round) c.DrawEllipse(b, null, new Point(r.X + r.Width / 2, r.Y + r.Height / 2), r.Width / 2, r.Height / 2); else c.DrawRectangle(b, null, r); }
    DrawingVisual Paint(int i)
    {
        double from = i * Tile, to = from + Tile; var v = new DrawingVisual { CacheMode = new BitmapCache(VisualTreeHelper.GetDpi(this).DpiScaleX) { SnapsToDevicePixels = false }, Clip = new RectangleGeometry(new Rect(from, 0, Tile, laid.Height)) }; using var c = v.RenderOpen(); foreach (var n in notes) if (n.Box.Right > from && n.Box.Left < to) Draw(c, n, n.Box, n.Strength);
        foreach (var (x, name) in sections) if (x > from - 200 && x < to + 1) { c.PushOpacity(0.25); c.DrawRectangle(tint.Ink, null, new Rect(x, 0, 1, laid.Height)); c.Pop(); c.DrawText(new FormattedText(name, System.Globalization.CultureInfo.CurrentUICulture, FlowDirection.LeftToRight, new Typeface(Look.Text, FontStyles.Normal, FontWeights.SemiBold, FontStretches.Normal), 13, tint.Ink, VisualTreeHelper.GetDpi(this).PixelsPerDip), new Point(x + 6, 0)); } return v;
    }
    // Pull the score along by hand, or click a note to hear it next.
    double from, start; bool pulled; protected override void Press(double x) { from = x; start = App.Player.Time; pulled = false; App.Player.ScrubCancel(); }
    protected override void Move(double x) { if (!pulled && Math.Abs(x - from) < 3) return; pulled = true; App.Player.ScrubTo(start - (x - from) / px); }
    protected override void Release(double x) { if (pulled) App.Player.ScrubEnd(); else App.Player.Seek(App.Player.Time + (x - head) / px); } protected override void Cancel() => App.Player.ScrubCancel();
}

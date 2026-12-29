using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;

namespace Musique;

/// What every page is made of.
static class Parts
{
    public static readonly Thickness Side = new(28, 0, 28, 0);
    public static FrameworkElement Page(params UIElement?[] kids) => Ui.Scroll(Ui.Col(38, kids).Also(c => c.Margin = new Thickness(28, 10, 28, 36)));
    public static TextBlock Quiet(string t, double size = 17) => Ui.T(t, size, Cut.Medium, Look.Soft);
    public static FrameworkElement? Section(string title, UIElement? body, double gap = 12) => body == null ? null : Ui.Col(gap, Ui.Title(title), body);
    public static Tiles Grid(double min, double max, double dx, double dy, IEnumerable<UIElement> kids, int least = 1) { var t = new Tiles(min, max, dx, dy, least); foreach (var k in kids) t.Children.Add(k); return t; }
    public static StackPanel Songs(Track[] songs, Brush ink, string[]? from = null, Playlist? list = null) { from ??= songs.Select(s => s.Id).ToArray(); return Ui.Col(0, songs.Select((s, i) => (UIElement)Bits.Song(s, i + 1, from, ink, list)).ToArray()); }
    /// A picture that gets a heavy frame under the mouse.
    public static FrameworkElement Framed(FrameworkElement art, bool open, out Action<bool> over) { var g = new Grid(); g.Children.Add(art); var r = new Border { BorderBrush = Look.Ink, BorderThickness = new Thickness(open ? 4 : 0) }; g.Children.Add(r); over = v => r.BorderThickness = new Thickness(open || v ? 4 : 0); return new Square { Child = g }; }
    public static Tap Album(Album a, bool open, Action go)
    {
        var e = App.Engine; var s = e.Songs(a.Id); var n = s.Count(t => t.Ready); var frame = Framed(Ui.Cover(a.Id), open, out var over);
        var b = new Tap(Ui.Col(0, frame, Ui.T(a.Title, 14, Cut.Bold, null, 1).Pad(0, 7), Ui.T(a.Artist, 13, Cut.Plain, Look.Soft, 1), n < s.Length ? Ui.T($"{n} of {s.Length} written", 13, Cut.Plain, Look.Soft, 1) : null), go, $"{a.Title} by {a.Artist}, {n} of {s.Length} written", null, $"{a.Title}, {a.Artist}") { HorizontalAlignment = HorizontalAlignment.Stretch, VerticalAlignment = VerticalAlignment.Top };
        b.MouseEnter += (_, _) => over(true); b.MouseLeave += (_, _) => over(false); var m = new ContextMenu(); void I(string t, Action x) { var i = new MenuItem { Header = t.Replace("_", "__") }; i.Click += (_, _) => x(); m.Items.Add(i); } I("Go to " + a.Artist, () => App.Nav.ShowBand(a.Artist)); I("New Album by " + a.Artist, () => App.Nav.NewAlbum(a.Artist, e)); I("Add a Song", () => e.More(a)); m.Items.Add(new Separator()); I("Delete Album…", () => e.Delete(a)); b.ContextMenu = m; return b;
    }
    /// Something being written: the score code itself, arriving live.
    public static FrameworkElement Work(string id) => new Live(() => (App.JobRevision, App.Revision), () =>
    {
        var e = App.Engine; if (e.Jobs.FirstOrDefault(x => x.Id == id) is not { } j) return new Grid(); var name = e.Track(j.TrackId)?.Title ?? (j.Kind == "album" ? j.Artist ?? (j.Genre is { } g ? Say.Named(g) : "A new band") : "Playlists");
        var code = Warming.Code(j.Code, 10); code.OpacityMask = new LinearGradientBrush(Colors.Transparent, Colors.Black, new Point(0, 0), new Point(0, 0.5));
        return Ui.Box(Ui.Rows((1, code), (null, Ui.T(name, 15, Cut.Bold, null, 1).Pad(0, 8)), (null, Ui.T(char.ToUpper(j.Progress[0]) + j.Progress[1..], 13, Cut.Plain, null, 1))), Look.Lift, new Thickness(14));
    }) { Height = 132 };
    public static FrameworkElement? Working(Func<Job, bool>? which = null) { var j = App.Engine.Jobs.Where(which ?? (_ => true)).ToArray(); return j.Length == 0 ? null : Grid(230, 9999, 18, 18, j.Select(x => Work(x.Id))); }
    public static string Works => string.Join(" ", App.Engine.Jobs.Select(j => j.Id));
    public static FrameworkElement Lists(Playlist[] lists) => Grid(260, 9999, 24, 18, lists.Select(p =>
    {
        var b = new Tap(Ui.Cols((null, Ui.Quad(App.Engine, p, 92)), (1, Ui.Col(3, Ui.T(p.Name, 15, Cut.Bold, null, 2), Ui.T(p.About == "" ? Count(p.Tracks.Length) : p.About, 13, Cut.Plain, Look.Soft, 3)).Pad(14).At(HorizontalAlignment.Stretch, VerticalAlignment.Top))), () => App.Nav.Set(n => { n.Page = Musique.Page.Playlists; n.Band = null; n.Making = null; n.List = p.Id; }), p.Name) { HorizontalAlignment = HorizontalAlignment.Stretch, VerticalAlignment = VerticalAlignment.Top };
        if (p.By != "smart") { b.AllowDrop = true; b.DragOver += (_, e) => { e.Effects = e.Data.GetDataPresent("Musique.Track") ? DragDropEffects.Copy : DragDropEffects.None; e.Handled = true; }; b.DragEnter += (_, _) => b.Opacity = 0.6; b.DragLeave += (_, _) => b.Opacity = 1; b.Drop += (_, e) => { b.Opacity = 1; if (e.Data.GetData("Musique.Track") is string id) App.Engine.Add(id, p.Id); }; } return (UIElement)b;
    }));
    public static string Count(int n) => n == 1 ? "1 track" : $"{n} tracks";
    public static FrameworkElement? Notice()
    {
        if (App.Engine.Stopped is not { } s) return null; var act = s.Action is { } a ? Ui.Link(a, () => { switch (a) { case "Resume": App.Engine.Send("settings", new { paused = false }); break; case "Settings": App.Settings(); break; default: App.Nav.Set(n => n.Account = true); break; } }) : null;
        return Ui.Box(Ui.Cols((1, Ui.T(s.Text, 14)), (null, act?.Pad(18))), Look.Lift, new Thickness(14, 10, 14, 11));
    }
}

sealed class HomePage : Decorator
{
    static object Key() => (App.Revision, Parts.Works);
    public HomePage() => Child = new Live(Key, Make);
    static UIElement Make()
    {
        var e = App.Engine; var fresh = e.Fresh; var albums = e.Albums; var lead = albums.FirstOrDefault(a => fresh.Any(t => t.AlbumId == a.Id)) ?? albums.FirstOrDefault(); var loved = e.ReadyTracks.Where(t => t.Rating == 1).TakeLast(8).Reverse().ToArray(); var lists = e.Lib?.Playlists ?? [];
        return Parts.Page(Parts.Notice(), lead == null ? Ui.T("Claude is planning your first albums.", 18, Cut.Medium) : Lead(lead, fresh.Length), Parts.Section("Being written", Parts.Working()),
            albums.Length < 2 ? null : Parts.Section("Your records", Parts.Grid(148, 220, 18, 20, albums.Where(a => a != lead).Select(a => Parts.Album(a, false, () => App.Nav.ShowAlbum(a.Id))))),
            lists.Length == 0 ? null : Parts.Section("Playlists", Parts.Lists(lists.Take(6).ToArray())), loved.Length == 0 ? null : Parts.Section("Loved", Parts.Songs(loved, Look.Ink), 10));
    }
    /// The newest record with something unheard on it.
    static FrameworkElement Lead(Album a, int fresh)
    {
        var nav = App.Nav; var g = new Grid(); g.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(250, GridUnitType.Star), MaxWidth = 250, MinWidth = 130 }); g.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(350, GridUnitType.Star), MinWidth = 200 }); 
        var art = new Tap(Ui.Cover(a.Id), () => nav.ShowAlbum(a.Id), a.Title) { HorizontalAlignment = HorizontalAlignment.Stretch, VerticalAlignment = VerticalAlignment.Top }; g.Children.Add(art); var title = new Decorator();
        var buttons = Ui.Wrap(18, 12, new[] { (FrameworkElement)Ui.Solid("Play Album", () => App.Player.Play(App.Engine.Songs(a.Id).Select(t => t.Id)), 15), fresh > 0 ? Ui.Link($"Play {fresh} Unheard", App.Player.PlayNew).Also(l => l.VerticalAlignment = VerticalAlignment.Center) : null }.OfType<FrameworkElement>()); buttons.Margin = new Thickness(0, 18, -18, -12);
        var words = Ui.Col(0, title, Ui.Word(a.Artist, () => nav.ShowBand(a.Artist), 16, Cut.Bold, null, Look.Hot).Pad(0, 5), Ui.T(a.About, 15, Cut.Plain, Look.Soft, 4).Pad(0, 8), buttons).Pad(26); words.MaxWidth = 486; words.HorizontalAlignment = HorizontalAlignment.Left; Grid.SetColumn(words, 1); g.Children.Add(words);
        double w = 0; void Fit(double x) { if (Math.Abs(x - w) < 2) return; w = x; title.Child = Ui.Fitted(a.Title, 40, Math.Clamp(x, 160, 460), 3); } Fit(420); g.SizeChanged += (_, s) => Fit(s.NewSize.Width - g.ColumnDefinitions[0].ActualWidth - 26); return g;
    }
}

sealed class AlbumsPage : Decorator
{
    double wide = 800; FrameworkElement? panel;
    public AlbumsPage()
    {
        string? was = null; Child = new Live(() => (App.Revision, App.Nav.Album, App.Nav.Search, Columns, wide > 700), Make); SizeChanged += (_, _) => { var c = Columns; var b = wide > 700; wide = ActualWidth; if (c != Columns || b != wide > 700) App.Nav.Touch(); };
        void Show() { var a = App.Nav.Album; if (a == was) return; was = a; if (a != null) App.Ui.BeginInvoke(System.Windows.Threading.DispatcherPriority.Background, () => panel?.BringIntoView()); } Loaded += (_, _) => { App.Tick += Show; Show(); }; Unloaded += (_, _) => App.Tick -= Show;
    }
    int Columns => Math.Max(3, (int)((wide - 56 + 18) / 176));
    UIElement Make()
    {
        var e = App.Engine; var nav = App.Nav; var q = nav.Search.Trim().ToLowerInvariant(); var all = e.Albums.Where(a => q == "" || string.Join(" ", e.Songs(a.Id).Select(t => t.Title).Append(a.Title).Append(a.Artist).Append(a.Genre)).ToLowerInvariant().Contains(q)).ToArray(); panel = null; var col = Ui.Col(22);
        if (all.Length == 0) return Parts.Quiet(q == "" ? "Claude is planning your first albums." : "No albums match that.").Pad(28, 20, 28); 
        foreach (var row in all.Chunk(Columns))
        {
            var g = new Tiles(1, 9999, 18, 0, 1) { }; var line = new System.Windows.Controls.Primitives.UniformGrid { Columns = Columns, Rows = 1, Margin = new Thickness(28, col.Children.Count > 0 ? 22 : 10, 10, 0) }; foreach (var a in row) line.Children.Add(Parts.Album(a, nav.Album == a.Id, () => nav.Set(n => n.Album = n.Album == a.Id ? null : a.Id)).Also(b => b.Margin = new Thickness(0, 0, 18, 0))); col.Children.Add(line);
            if (row.FirstOrDefault(a => a.Id == nav.Album) is { } open) col.Children.Add(panel = Panel(open).Pad(0, 22));
        }
        col.Children.Add(new Border { Height = 30 }); return Ui.Scroll(col);
    }
    /// Opens under its row in the sleeve's own colours, the way iTunes 11 did.
    FrameworkElement Panel(Album a)
    {
        var t = new Tint(a); var e = App.Engine; var songs = e.Songs(a.Id); var big = wide > 700; Tap W(string n, Action go) => Ui.Word(n, go);
        var words = Ui.Col(0, Ui.Title(a.Title, 38), Ui.Word(a.Artist, () => App.Nav.ShowBand(a.Artist), 16, Cut.Bold, "More by " + a.Artist).Pad(0, 4), Ui.T(a.About).Pad(0, 8).Also(x => { x.MaxWidth = 520; x.HorizontalAlignment = HorizontalAlignment.Left; }), Ui.Row(18, W("Play", () => App.Player.Play(songs.Select(s => s.Id))), W("More Like This", () => { App.Nav.Set(n => n.Side = Side.Talk); e.Send("talk", new { message = $"Make another album in the spirit of \"{a.Title}\" by {a.Artist}" }); }), W("Add a Song", () => e.More(a)), W("Delete Album…", () => e.Delete(a))).Pad(0, 14, 0, 14), Parts.Songs(songs, t.Ink));
        return Ui.Box(Ui.Cols((1, words), (big ? -290 : -0.01, big ? Ui.Cover(a.Id, 250).At(HorizontalAlignment.Right, VerticalAlignment.Top) : null)), t.Bg, new Thickness(28, 32, 28, 32)).Ink(t.Ink);
    }
}

/// Every song in one table, narrowed by genre, artist and instrument.
sealed class SongsPage : Grid
{
    string? genre, artist, instrument, picked; int sort; bool down; int turn; readonly ScrollViewer rows = Ui.Scroll(new Grid());
    sealed record Line(Track T, Album A);
    static readonly (string Name, double Width, Func<Line, IComparable> By)[] columns = [("Title", 1.5, l => l.T.Title), ("Artist", 1.1, l => l.A.Artist), ("Album", 1.2, l => l.A.Title), ("Key", -70, l => l.T.Key ?? ""), ("BPM", -48, l => l.T.Bpm ?? 0), ("Time", -50, l => l.T.Duration ?? 0), ("Love", -48, l => -l.T.Rating)];
    static (double?, UIElement?)[] Across(Func<int, UIElement> cell) => columns.Select((c, i) => ((double?)c.Width, (UIElement?)cell(i))).ToArray();
    public SongsPage()
    {
        Margin = new Thickness(28, 0, 28, 10); Children.Add(new Live(() => (App.Revision, App.Nav.Search, turn, App.Player.Id), Make));
    }
    void Again(Action a) { a(); turn++; App.Nav.Touch(); }
    UIElement Make()
    {
        var e = App.Engine; var q = App.Nav.Search.Trim().ToLowerInvariant(); var all = e.ReadyTracks.Select(t => (t, a: e.Of(t))).Where(x => x.a != null).Select(x => new Line(x.t, x.a!)).Where(l => q == "" || string.Join(" ", l.T.Instruments.Append(l.T.Title).Append(l.A.Artist).Append(l.A.Title).Append(l.A.Genre)).ToLowerInvariant().Contains(q)).ToArray();
        var g = all.Where(l => genre == null || l.A.Genre == genre).ToArray(); var a = g.Where(l => artist == null || l.A.Artist == artist).ToArray(); var i = a.Where(l => instrument == null || l.T.Instruments.Contains(instrument)); var shown = (down ? i.OrderByDescending(columns[sort].By) : i.OrderBy(columns[sort].By)).ToArray(); var ids = shown.Select(l => l.T.Id).ToArray();
        FrameworkElement Column(string n, IEnumerable<string> v, string? on, Action<string?> set) { var d = v.Distinct().Order().ToArray(); return Ui.Box(Ui.Scroll(Ui.Col(0, new string?[] { null }.Concat(d).Select(x => (UIElement)Pick(x == null ? $"All {n}s ({d.Length})" : n == "genre" ? Say.Named(x) : x, x == on, () => Again(() => set(x)))).ToArray()).Pad(0, 4, 0, 4)), Look.Lift).Also(b => AutomationProperties.SetName(b, n + " filter")); }
        var top = Ui.Box(Ui.Cols((1, Column("genre", all.Select(l => l.A.Genre), genre, v => { genre = v; artist = instrument = null; })), (-1, null), (1, Column("artist", g.Select(l => l.A.Artist), artist, v => { artist = v; instrument = null; })), (-1, null), (1, Column("instrument", a.SelectMany(l => l.T.Instruments), instrument, v => instrument = v))), Look.Rule, new Thickness(1)).Also(b => b.Height = 150);
        var head = Ui.Cols(Across(c => new Tap(Ui.T(columns[c].Name + (sort == c ? down ? " ↓" : " ↑" : ""), 13, sort == c ? Cut.Bold : Cut.Plain, Look.Soft, 1), () => Again(() => { if (sort == c) down = !down; else { sort = c; down = false; } }), "Sort by " + columns[c].Name.ToLower(), Look.Ink))).Pad(9, 14, 21, 6);
        if (shown.Length == 0) return Ui.Rows((null, top), (null, head), (1, Parts.Quiet(q == "" ? "Songs appear here as Claude finishes them." : "No songs match that.").At(HorizontalAlignment.Center)));
        // Only the lines in view are made, so a big library stays quick.
        var list = new ListBox { Background = Brushes.Transparent, BorderThickness = default, Padding = default, HorizontalContentAlignment = HorizontalAlignment.Stretch, ItemsSource = shown, FocusVisualStyle = null }; ScrollViewer.SetHorizontalScrollBarVisibility(list, ScrollBarVisibility.Disabled); ScrollViewer.SetVerticalScrollBarVisibility(list, ScrollBarVisibility.Visible); VirtualizingPanel.SetIsVirtualizing(list, true); VirtualizingPanel.SetScrollUnit(list, ScrollUnit.Pixel);
        var f = new FrameworkElementFactory(typeof(Row)); f.SetBinding(Row.LineProperty, new System.Windows.Data.Binding()); list.ItemTemplate = new DataTemplate { VisualTree = f };
        var style = new Style(typeof(ListBoxItem)); var face = new FrameworkElementFactory(typeof(Border)); face.SetValue(Border.BackgroundProperty, new TemplateBindingExtension(Control.BackgroundProperty)); face.AppendChild(new FrameworkElementFactory(typeof(ContentPresenter))); style.Setters.Add(new Setter(Control.TemplateProperty, new ControlTemplate(typeof(ListBoxItem)) { VisualTree = face })); style.Setters.Add(new Setter(Control.BackgroundProperty, Brushes.Transparent)); style.Setters.Add(new Setter(Control.HorizontalContentAlignmentProperty, HorizontalAlignment.Stretch));
        var on = new Trigger { Property = ListBoxItem.IsSelectedProperty, Value = true }; on.Setters.Add(new Setter(Control.BackgroundProperty, Look.Brush(Colors.Gray, 0.25))); // a style freezes its brushes, so never one of Look's own style.Triggers.Add(on); list.ItemContainerStyle = style;
        list.SelectedItem = shown.FirstOrDefault(l => l.T.Id == picked); list.SelectionChanged += (_, _) => picked = (list.SelectedItem as Line)?.T.Id; void Go() { if (list.SelectedItem is Line l) App.Player.Play(ids, l.T.Id); } list.MouseDoubleClick += (_, x) => { if (x.ChangedButton == MouseButton.Left && x.OriginalSource is DependencyObject o && ItemsControl.ContainerFromElement(list, o) != null) Go(); }; list.KeyDown += (_, x) => { if (x.Key == Key.Enter) { Go(); x.Handled = true; } };
        return Ui.Rows((null, top), (null, head), (1, list));
    }
    static Tap Pick(string s, bool on, Action go) => new(Ui.Box(Ui.T(s, 14, Cut.Plain, on ? Look.Paper : Look.Ink, 1), on ? Look.Ink : Brushes.Transparent, new Thickness(12, 3, 12, 3)), go, s) { HorizontalAlignment = HorizontalAlignment.Stretch };
    sealed class Row : Decorator
    {
        public static readonly DependencyProperty LineProperty = DependencyProperty.Register("Line", typeof(object), typeof(Row), new PropertyMetadata(null, (d, e) => ((Row)d).Show(e.NewValue as Line)));
        void Show(Line? l)
        {
            if (l == null) { Child = null; return; } var on = App.Player.Id == l.T.Id; TextBlock C(string s) => Ui.T(s, 14, on ? Cut.Bold : Cut.Plain, null, 1).Pad(0, 0, 8).At(HorizontalAlignment.Left);
            Child = Ui.Box(Ui.Cols(Across(c => c switch { 0 => Ui.Cols((null, on ? Ui.Icon(Glyph.Speaker, 11, Look.Hot).Pad(0, 0, 6) : null), (1, C(l.T.Title))), 1 => C(l.A.Artist), 2 => C(l.A.Title), 3 => C(l.T.Key ?? ""), 4 => C(l.T.Bpm is { } b ? ((int)b).ToString() : ""), 5 => C(Say.Clock(l.T.Duration)), _ => Bits.Heart(l.T) })), Brushes.Transparent, new Thickness(8, 5, 8, 5)); ContextMenu = Bits.Menu(l.T);
        }
    }
}

sealed class PlaylistsPage : Decorator
{
    public PlaylistsPage() => Child = new Live(() => (App.Nav.List, App.Engine.Playlists.Any(p => p.Id == App.Nav.List), App.Revision), () =>
    {
        if (App.Engine.Playlists.FirstOrDefault(p => p.Id == App.Nav.List) is { } l) return One(l);
        return Ui.Scroll(Ui.Col(18, Ui.Link("New Playlist", New), Parts.Lists(App.Engine.Playlists)).Also(c => c.Margin = new Thickness(28, 8, 28, 30)));
    });
    static async void New() { if (await App.Engine.Post("playlist") is { } r && r.TryGetProperty("id", out var id)) { await Task.Delay(250); App.Nav.Set(n => n.List = id.GetString()); } }
    static UIElement One(Playlist l)
    {
        var e = App.Engine; var songs = l.Tracks.Select(e.Track).OfType<Track>().ToArray(); var own = l.By != "smart"; FrameworkElement name = Ui.Title(l.Name, 40);
        if (own) { var f = Ui.Field("Name", out var box, l.Name.Length > 18 ? 28 : 40, null, true, Cut.Show); box.Text = l.Name; void Save() { var n = box.Text.Trim(); if (n != "" && n != l.Name) e.Send("playlist", new { id = l.Id, name = n }); } box.LostKeyboardFocus += (_, _) => Save(); box.PreviewKeyDown += (_, k) => { if (k.Key == Key.Enter) { k.Handled = true; Keyboard.ClearFocus(); } }; f.Margin = new Thickness(-3, 0, 0, 0); name = f; }
        var sum = Parts.Count(songs.Length) + ", " + Say.Clock(songs.Sum(t => t.Duration ?? 0)) + (l.By == "claude" ? ". Chosen by Claude" : ""); var head = Ui.Cols((null, Ui.Quad(e, l, 160)), (1, Ui.Col(4, name, l.About == "" ? null : Ui.T(l.About, 15, Cut.Plain, Look.Soft), Ui.T(sum, 15, Cut.Plain, Look.Soft), Ui.Row(18, Ui.Link("Play", () => App.Player.Play(l.Tracks)), own ? Ui.Link("Delete Playlist", () => { App.Nav.Set(n => n.List = null); e.Send("playlist", new { id = l.Id, remove = true }); }) : null).Pad(0, 8)).Pad(28).At(HorizontalAlignment.Stretch, VerticalAlignment.Bottom)));
        var list = Parts.Songs(songs, Look.Ink, l.Tracks, l); if (own) Sortable(list, l); return Ui.Scroll(Ui.Col(0, Ui.Link("All Playlists", () => App.Nav.Set(n => n.List = null)).Pad(0, 0, 0, 16), head.Pad(0, 0, 0, 20), songs.Length == 0 ? Parts.Quiet("Nothing here yet. Drag songs onto this playlist, or right-click a song to add it.") : list).Also(c => c.Margin = new Thickness(28, 8, 28, 30)));
    }
    /// Drag a line up or down to change the order.
    static void Sortable(StackPanel list, Playlist l)
    {
        list.AllowDrop = true; list.Background = Brushes.Transparent; Border? mark = null; void Clear() { if (mark != null) { ((Panel)mark.Parent).Children.Remove(mark); mark = null; } }
        int Spot(DragEventArgs e) => Math.Clamp((int)Math.Round(e.GetPosition(list).Y / 36), 0, list.Children.Count - (mark?.Parent == list ? 1 : 0));
        list.DragOver += (_, e) => { e.Handled = true; if (!e.Data.GetDataPresent("Musique.Track")) { e.Effects = DragDropEffects.None; return; } e.Effects = DragDropEffects.Move; Clear(); var at = Spot(e); if (list.Children.Count == 0) return; var row = (Grid)list.Children[Math.Min(at, list.Children.Count - 1)]; mark = new Border { Height = 3, Background = Look.Hot, IsHitTestVisible = false, VerticalAlignment = at == list.Children.Count ? VerticalAlignment.Bottom : VerticalAlignment.Top }; row.Children.Add(mark); };
        list.DragLeave += (_, _) => Clear(); list.Drop += (_, e) => { var to = Spot(e); Clear(); if (e.Data.GetData("Musique.Track") is not string id) return; e.Handled = true; var o = l.Tracks.ToList(); var from = o.IndexOf(id); if (from < 0) { App.Engine.Add(id, l.Id); return; } o.RemoveAt(from); o.Insert(Math.Min(from < to ? to - 1 : to, o.Count), id); App.Engine.Send("playlist", new { id = l.Id, order = o }); };
    }
}

/// Every band in the library, as a bill poster.
sealed class BandsPage : Decorator
{
    public BandsPage() => Child = new Live(() => (App.Revision, App.Nav.Search), () =>
    {
        var q = App.Nav.Search.Trim().ToLowerInvariant(); var all = App.Engine.Bands.Where(b => q == "" || (b.Name + " " + b.Genres).ToLowerInvariant().Contains(q)).ToArray();
        return Ui.Scroll(all.Length == 0 ? Parts.Quiet(q == "" ? "Bands turn up here with their first album." : "No bands match that.").Pad(28, 6, 28) : Ui.Col(0, all.Select(b => (UIElement)Line(b)).ToArray()).Pad(28, 6, 28, 36));
    });
    static FrameworkElement Line(Band b)
    {
        var name = new Decorator(); var sub = Ui.T(b.Genres + (b.Albums.Length > 1 ? $", {b.Albums.Length} albums" : ""), 14, Cut.Plain, Look.Soft, 1); var box = new Border { Padding = new Thickness(10), Background = Brushes.Transparent, BorderBrush = Look.Rule, BorderThickness = new Thickness(0, 0, 0, 1) }; var words = Ui.Col(1, name, sub).At(HorizontalAlignment.Stretch); double w = 0;
        void Fit(double x) { if (Math.Abs(x - w) < 2) return; w = x; name.Child = Ui.Fitted(b.Name, 38, x, 1); } Fit(400); words.SizeChanged += (_, s) => Fit(s.NewSize.Width);
        box.Child = Ui.Cols((1, words), (null, Ui.Row(4, b.Albums.Take(3).Select(a => (UIElement)Ui.Cover(a.Id, 76)).ToArray()).Pad(18))); box.MouseEnter += (_, _) => { box.Background = Look.Ink; box.Ink(Look.Paper); sub.Foreground = Look.Paper; }; box.MouseLeave += (_, _) => { box.Background = Brushes.Transparent; box.Ink(Look.Ink); sub.Foreground = Look.Soft; };
        return new Tap(box, () => App.Nav.ShowBand(b.Name), $"{b.Name}, {b.Genres}") { HorizontalAlignment = HorizontalAlignment.Stretch };
    }
}
/// One band: who they are, everything they've made, and a way to ask for more.
sealed class BandPage : Decorator
{
    double wide = 800; readonly string name;
    public BandPage(string name) { this.name = name; Child = new Live(() => (App.Revision, Parts.Works, (int)(wide / 40)), Make); SizeChanged += (_, _) => { var was = (int)(wide / 40); wide = ActualWidth; if (was != (int)(wide / 40)) App.Nav.Touch(); }; }
    UIElement Make()
    {
        var e = App.Engine; if (e.Band(name) is not { } b) return new Grid(); var all = b.Albums.SelectMany(a => e.Songs(a.Id)).Select(t => t.Id).ToArray(); var art = Math.Min(220, wide * 0.27);
        var kids = new List<UIElement?> { Ui.Col(0, Ui.Fitted(b.Name, Math.Clamp(wide * 0.105, 44, 84), wide - 56, 2), b.About is { } t ? Ui.T(t, 16).Pad(0, 6).Also(x => { x.MaxWidth = 600; x.HorizontalAlignment = HorizontalAlignment.Left; }) : Ui.T(b.Genres, 16, Cut.Plain, Look.Soft).Pad(0, 2), Ui.Row(18, Ui.Solid("New Album by This Band", () => App.Nav.NewAlbum(b.Name, e), 15), Ui.Link("Play Everything", () => App.Player.Play(all))).Pad(0, 18)), Parts.Working(j => j.Artist == b.Name) };
        foreach (var a in b.Albums) kids.Add(Ui.Cols((-art, new Tap(Ui.Cover(a.Id, art), () => App.Nav.ShowAlbum(a.Id), a.Title) { VerticalAlignment = VerticalAlignment.Top }), (1, Ui.Col(0, Ui.Title(a.Title, 28), Ui.T(a.About, 15, Cut.Plain, Look.Soft).Pad(0, 3, 0, 12), Parts.Songs(e.Songs(a.Id), Look.Ink)).Pad(24)))); return Parts.Page([.. kids]);
    }
}

/// New Album: who's playing, then Claude's questions, then it's written.
sealed class NewAlbumPage : Decorator
{
    static Pending? Asked => App.Engine.Lib?.Pending is { Kind: "album" } p ? p : null;
    public NewAlbumPage() => Child = new Live(() => Asked is { } p ? p.Id : App.Nav.Making is { Asking: true } m ? "wait" + m.Artist : "choose" + App.Revision, () => Asked is { } p ? Questions(p) : App.Nav.Making is { Asking: true } m ? Wait(m.Artist) : Choose());
    static FrameworkElement Head(string s, string sub) => Ui.Col(2, Ui.Title(s, 46), Ui.T(sub, 16, Cut.Plain, Look.Soft)).Pad(0, 0, 0, 24);
    static UIElement Choose()
    {
        var e = App.Engine; Tap Cell(string n, string sub, FrameworkElement art, Action go) { var f = Parts.Framed(art, false, out var over); var b = new Tap(Ui.Col(0, f, Ui.T(n, 14, Cut.Bold, null, 1).Pad(0, 7), Ui.T(sub, 13, Cut.Plain, Look.Soft, 1)), go, n) { HorizontalAlignment = HorizontalAlignment.Stretch, VerticalAlignment = VerticalAlignment.Top }; b.MouseEnter += (_, _) => over(true); b.MouseLeave += (_, _) => over(false); return b; }
        var fresh = Cell("Someone new", "Claude asks who they are", Ui.Box(Ui.Title("A new band", 36, Look.Paper).At(HorizontalAlignment.Left, VerticalAlignment.Bottom).Also(t => t.MaxWidth = 110), Look.Ink, new Thickness(14)), () => App.Nav.NewAlbum(null, e));
        return Ui.Scroll(Ui.Col(0, Head("Who's playing?", "Ask a band you know for another record, or have Claude invent one."), Parts.Grid(150, 220, 18, 22, e.Bands.Select(b => (UIElement)Cell(b.Name, $"{b.Genres}, {b.Albums.Length} {(b.Albums.Length == 1 ? "album" : "albums")}", Ui.Cover(b.Albums[0].Id), () => App.Nav.NewAlbum(b.Name, e))).Prepend(fresh)), Ui.Link("Never Mind", () => App.Nav.Set(n => n.Making = null)).Pad(0, 26)).Also(c => c.Margin = new Thickness(28, 14, 28, 30)));
    }
    static UIElement Wait(string? by) => Ui.Col(0, Head("One moment", by == null ? "Claude is thinking of what to ask about them." : $"Claude is going back over what {by} have made."), new Busy()).Pad(28, 14, 28);
    static UIElement Questions(Pending p) => Ui.Rows((null, Head(p.Artist == null ? "A new band" : "A new album", p.Artist == null ? "Answer these and Claude invents them, then plans their first record." : $"By {p.Artist}. Answer these and Claude plans it.")), (1, new Questions(p, "Start Writing", true, Look.Paper, async a =>
    {
        App.Nav.Set(n => { n.Making = null; n.Band = p.Artist; if (p.Artist == null) n.Page = Musique.Page.Home; }); await App.Engine.Post("answer", new { answers = a }); App.Engine.Tell(App.Engine.Stopped == null ? "Claude is planning it now" : "Saved. Claude plans it as soon as it can write again");
    })), (null, Ui.Link("Never Mind", () => { App.Nav.Set(n => n.Making = null); App.Engine.Send("unask"); }).Pad(0, 14))).Pad(28, 14, 28, 20);
}

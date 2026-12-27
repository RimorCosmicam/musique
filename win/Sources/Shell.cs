using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Media.Animation;
using System.Windows.Shell;
using System.Windows.Threading;

namespace Musique;

enum Page { Home, Albums, Songs, Bands, Playlists }
enum Side { Talk, Next }
/// Where a new album is up to: choosing who plays it, or waiting for Claude's questions.
record Making(bool Asking, string? Artist);

/// Which screen is showing.
sealed class Nav
{
    public event Action? Changed; public void Touch() => Changed?.Invoke();
    public Page Page; public string? Album, List, Band, Game; public Side? Side; public Making? Making; public bool Now, Code, Regenre, Account; public string Search = "", Draft = "";
    public void Set(Action<Nav> f) { f(this); Touch(); }
    public void ShowAlbum(string id) => Set(n => { n.Game = null; n.Now = false; n.Band = null; n.Making = null; n.Page = Page.Albums; n.Album = id; });
    public void ShowBand(string name) => Set(n => { n.Now = false; n.Making = null; n.Band = name; });
    public void Go(Page p) => Set(n => { n.Game = null; n.Now = false; n.Page = p; n.List = null; n.Band = null; n.Making = null; });
    public void Rework() => Set(n => { n.Side = Musique.Side.Talk; n.Draft = "Change this track: "; });
    /// Asks Claude for its questions. They arrive as the library's pending request.
    public async void NewAlbum(string? by, Engine e)
    {
        Set(n => { n.Now = false; n.Making = new(true, by); }); if (await e.Post("album", by == null ? new { } : new { artist = by }) == null) Set(n => n.Making = null);
    }
}

/// A piece of a screen that draws itself again only when what it shows has changed, and keeps its place when it does.
sealed class Live : Decorator
{
    readonly Func<object?> key; readonly Func<UIElement> make; object? shown; bool made;
    public Live(Func<object?> key, Func<UIElement> make) { this.key = key; this.make = make; Look(); Loaded += (_, _) => { App.Tick += Look; Look(); }; Unloaded += (_, _) => App.Tick -= Look; }
    void Look()
    {
        var k = key(); if (made && Equals(k, shown)) return; shown = k; made = true; var was = Child == null ? null : Find(Child)?.VerticalOffset; Child = make();
        if (was is > 0 and var y && Child is { } c) c.Dispatcher.BeginInvoke(DispatcherPriority.Loaded, () => { if (Find(c) is { Tag: null } s) s.ScrollToVerticalOffset(y); });
    }
    static ScrollViewer? Find(DependencyObject o) { if (o is ScrollViewer s) return s; for (var i = 0; i < VisualTreeHelper.GetChildrenCount(o); i++) if (Find(VisualTreeHelper.GetChild(o, i)) is { } f) return f; return null; }
}

/// The parts of the app that outlive any one screen.
static class App
{
    public static readonly Engine Engine = new(); public static readonly Nav Nav = new(); public static Player Player = null!; public static Dispatcher Ui = null!; public static Shell? Window; public static MiniPlayer? Mini;
    public static event Action? Tick; public static int Revision, JobRevision;
    static bool due; public static void Do(Action a) => Ui.BeginInvoke(a);
    /// Several changes in a row are drawn once.
    static void Soon() { if (due) return; due = true; Ui.BeginInvoke(DispatcherPriority.Render, () => { due = false; Tick?.Invoke(); }); }
    public static void Flush() { due = false; Tick?.Invoke(); }
    public static void Start()
    {
        Ui = Dispatcher.CurrentDispatcher; Player = new Player(Engine); Engine.Changed += () => { Revision++; Soon(); }; Engine.JobsChanged += () => { JobRevision++; Soon(); }; Player.Changed += Soon; Nav.Changed += Soon; Look.Switched += Soon;
    }
    static SettingsWindow? settings;
    public static void Settings() { if (settings is { IsLoaded: true }) { settings.Activate(); return; } settings = new SettingsWindow { Owner = Window }; settings.Show(); }
    public static void OpenMini() { if (Mini is { IsLoaded: true }) { Mini.Activate(); return; } Mini = new MiniPlayer(); Mini.Show(); }
}

/// Styles for the few controls that Windows draws itself.
static class Theme
{
    public static ResourceDictionary Make() => (ResourceDictionary)System.Windows.Markup.XamlReader.Parse("""
<ResourceDictionary xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation" xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml">
  <Style x:Key="Thumb" TargetType="Thumb"><Setter Property="Template"><Setter.Value><ControlTemplate TargetType="Thumb"><Border Background="Transparent" Padding="3,0"><Rectangle x:Name="r" Fill="#808080" Opacity="0.45"/></Border><ControlTemplate.Triggers><Trigger Property="IsMouseOver" Value="True"><Setter TargetName="r" Property="Opacity" Value="0.8"/></Trigger></ControlTemplate.Triggers></ControlTemplate></Setter.Value></Setter></Style>
  <Style x:Key="Gap" TargetType="RepeatButton"><Setter Property="Focusable" Value="False"/><Setter Property="Template"><Setter.Value><ControlTemplate TargetType="RepeatButton"><Border Background="Transparent"/></ControlTemplate></Setter.Value></Setter></Style>
  <Style TargetType="ScrollBar"><Setter Property="Width" Value="12"/><Setter Property="MinWidth" Value="12"/><Setter Property="Template"><Setter.Value><ControlTemplate TargetType="ScrollBar"><Track x:Name="PART_Track" IsDirectionReversed="True"><Track.DecreaseRepeatButton><RepeatButton Style="{StaticResource Gap}" Command="ScrollBar.PageUpCommand"/></Track.DecreaseRepeatButton><Track.Thumb><Thumb Style="{StaticResource Thumb}"/></Track.Thumb><Track.IncreaseRepeatButton><RepeatButton Style="{StaticResource Gap}" Command="ScrollBar.PageDownCommand"/></Track.IncreaseRepeatButton></Track></ControlTemplate></Setter.Value></Setter>
    <Style.Triggers><Trigger Property="Orientation" Value="Horizontal"><Setter Property="Width" Value="Auto"/><Setter Property="Height" Value="12"/><Setter Property="Template"><Setter.Value><ControlTemplate TargetType="ScrollBar"><Track x:Name="PART_Track"><Track.DecreaseRepeatButton><RepeatButton Style="{StaticResource Gap}" Command="ScrollBar.PageLeftCommand"/></Track.DecreaseRepeatButton><Track.Thumb><Thumb><Thumb.Template><ControlTemplate TargetType="Thumb"><Border Background="Transparent" Padding="0,3"><Rectangle Fill="#808080" Opacity="0.45"/></Border></ControlTemplate></Thumb.Template></Thumb></Track.Thumb><Track.IncreaseRepeatButton><RepeatButton Style="{StaticResource Gap}" Command="ScrollBar.PageRightCommand"/></Track.IncreaseRepeatButton></Track></ControlTemplate></Setter.Value></Setter></Trigger></Style.Triggers></Style>
</ResourceDictionary>
""");
}

/// The window: its own title bar area, so the sleeve can run to the very top.
sealed class Shell : Window
{
    /// Everything inside the window, title bar buttons included.
    public static Grid Face(Window? w) { var g = new Grid(); g.Children.Add(new RootView()); g.Children.Add(new Live(() => (w?.WindowState, App.Nav.Now, App.Nav.Game, App.Player.Id, App.Revision, RootView.Welcoming), () => Buttons(w))); return g; }
    public Shell()
    {
        Title = "Musique"; MinWidth = 880; MinHeight = 660; Width = Math.Min(1240, SystemParameters.WorkArea.Width); Height = Math.Min(820, SystemParameters.WorkArea.Height); WindowStartupLocation = WindowStartupLocation.CenterScreen; Background = Look.Paper; UseLayoutRounding = true; TextOptions.SetTextFormattingMode(this, TextFormattingMode.Ideal);
        WindowChrome.SetWindowChrome(this, new WindowChrome { CaptionHeight = 34, ResizeBorderThickness = new Thickness(6), GlassFrameThickness = new Thickness(0, 0, 0, 1), CornerRadius = default, UseAeroCaptionButtons = false });
        var g = Face(this); Content = g;
        StateChanged += (_, _) => { g.Margin = WindowState == WindowState.Maximized ? new Thickness(SystemParameters.WindowResizeBorderThickness.Left + SystemParameters.WindowNonClientFrameThickness.Left, SystemParameters.WindowResizeBorderThickness.Top + 2, SystemParameters.WindowResizeBorderThickness.Right + SystemParameters.WindowNonClientFrameThickness.Left, SystemParameters.WindowResizeBorderThickness.Bottom + 2) : default; App.Nav.Touch(); };
        SourceInitialized += (_, _) => { if (!Entry.Testing) App.Player.Remote(new WindowInteropHelper(this).Handle); }; Deactivated += (_, _) => Game.Current?.Pause(); PreviewKeyDown += Keys; Closed += (_, _) => { App.Mini?.Close(); if (!Entry.Testing) Application.Current.Shutdown(); };
    }
    static UIElement Buttons(Window? w)
    {
        var nav = App.Nav; var a = App.Engine.Of(App.Engine.Track(nav.Game) ?? (nav.Now ? App.Player.Track : null)); Brush ink = RootView.Welcoming ? Welcome.Cream : a != null ? new Tint(a).Ink : Look.Ink;
        Tap B(string glyph, string name, Action go, Brush over) { var icon = Ui.Icon(glyph, 10).At(HorizontalAlignment.Center); var b = new Border { Width = 46, Height = 32, Child = icon, Background = Brushes.Transparent }; b.MouseEnter += (_, _) => { b.Background = over; if (name == "Close") icon.Foreground = Brushes.White; }; b.MouseLeave += (_, _) => { b.Background = Brushes.Transparent; icon.ClearValue(TextBlock.ForegroundProperty); }; var t = new Tap(b, go, name) { Focusable = false, Cursor = Cursors.Arrow, VerticalAlignment = VerticalAlignment.Top }; WindowChrome.SetIsHitTestVisibleInChrome(t, true); return t; }
        var soft = Look.Brush(Colors.Gray, 0.25); return Ui.Row(0, B("\uE921", "Minimise", () => w!.WindowState = WindowState.Minimized, soft), B(w?.WindowState == WindowState.Maximized ? "\uE923" : "\uE922", w?.WindowState == WindowState.Maximized ? "Restore" : "Maximise", () => w!.WindowState = w.WindowState == WindowState.Maximized ? WindowState.Normal : WindowState.Maximized, soft), B("\uE8BB", "Close", () => w?.Close(), Look.Brush(Look.Hex("#c42b1c")))).At(HorizontalAlignment.Right, VerticalAlignment.Top).Ink(ink);
    }
    void Keys(object sender, KeyEventArgs e)
    {
        var nav = App.Nav; var p = App.Player; var typing = Keyboard.FocusedElement is TextBox; if (RootView.Welcoming) return;
        if (nav.Game != null) { if (Game.Current?.View?.Down(e) == true) e.Handled = true; return; } var m = Keyboard.Modifiers; var ctrl = m == ModifierKeys.Control; var both = m == (ModifierKeys.Control | ModifierKeys.Shift);
        bool Did(Action a) { a(); return true; }
        e.Handled = e.Key switch
        {
            Key.Space when m == ModifierKeys.None && !typing && Keyboard.FocusedElement is not Button => Did(p.Toggle),
            Key.Escape when nav.Now => Did(() => nav.Set(n => n.Now = false)),
            Key.P when ctrl => Did(p.Toggle), Key.Right when ctrl && !typing => Did(() => p.Skip()), Key.Left when ctrl && !typing => Did(p.Back), Key.Up when ctrl => Did(() => p.Volume += 0.08), Key.Down when ctrl => Did(() => p.Volume -= 0.08),
            Key.L when ctrl && p.Track is { } t => Did(() => App.Engine.Rate(t, 1)), Key.K when ctrl && p.Id != null => Did(() => nav.Set(n => n.Game = p.Id)), Key.D0 when ctrl && p.Track != null => Did(() => nav.Set(n => n.Now = !n.Now)),
            Key.U when ctrl => Did(() => nav.Set(n => { n.Now = false; n.Side = n.Side == Side.Next ? null : Side.Next; })), Key.T when ctrl => Did(() => nav.Set(n => { n.Now = false; n.Side = n.Side == Side.Talk ? null : Side.Talk; })), Key.M when both => Did(App.OpenMini), Key.OemComma when ctrl => Did(App.Settings),
            Key.N when ctrl => Did(() => { App.Engine.Send("playlist"); nav.Go(Page.Playlists); }), Key.N when both => Did(() => { nav.Go(Page.Home); nav.Set(n => n.Making = new(false, null)); }), Key.F when ctrl => Did(() => { nav.Set(n => n.Now = false); App.Do(() => TopBar.Search?.Focus()); }),
            >= Key.D1 and <= Key.D5 when ctrl => Did(() => nav.Go((Page)(e.Key - Key.D1))),
            _ => false
        };
    }
    protected override void OnPreviewKeyUp(KeyEventArgs e) { if (Game.Current?.View?.Up(e) == true) e.Handled = true; base.OnPreviewKeyUp(e); }
}

sealed class RootView : Grid
{
    public static bool Welcoming => App.Engine.Lib is { } l && !(l.Settings.Onboarded && !App.Nav.Regenre && !App.Nav.Account && l.Pending?.Kind != "genres" && l.Auth.Step is not ("asking" or "noting"));
    static string Screen => App.Engine.Lib == null ? "wait" + App.Engine.Trouble : Welcoming ? "welcome" : App.Engine.Track(App.Nav.Game) != null ? "game" + App.Nav.Game : "library";
    public RootView()
    {
        Background = Look.Paper; System.Windows.Documents.TextElement.SetForeground(this, Look.Ink); ClipToBounds = true;
        Children.Add(new Live(() => Screen, () => Screen switch
        {
            "welcome" => new Welcome(), "library" => new LibraryView(), var s when s.StartsWith("game") => new GamePane(App.Engine.Track(App.Nav.Game)!, App.Engine.Of(App.Engine.Track(App.Nav.Game))!),
            _ => Ui.Col(10, Ui.Title("Musique", 64), Ui.T(App.Engine.Trouble ?? "Tuning up", 16, Cut.Plain, Look.Soft).Also(t => t.TextAlignment = TextAlignment.Center)).At(HorizontalAlignment.Center).Pad(40, 40, 40, 40)
        }));
        var toast = new Border { Background = Look.Ink, Padding = new Thickness(18, 8, 18, 9), Margin = new Thickness(20, 0, 20, 26), HorizontalAlignment = HorizontalAlignment.Center, VerticalAlignment = VerticalAlignment.Bottom, Opacity = 0, IsHitTestVisible = false }; Children.Add(toast); var n = 0;
        System.Windows.Automation.AutomationProperties.SetLiveSetting(toast, System.Windows.Automation.AutomationLiveSetting.Polite);
        async void Tell(string m) { var mine = ++n; toast.Child = Ui.T(m, 15, Cut.Plain, Look.Paper); toast.BeginAnimation(OpacityProperty, new DoubleAnimation(1, TimeSpan.FromSeconds(0.15))); await Task.Delay(2600); if (mine == n) toast.BeginAnimation(OpacityProperty, new DoubleAnimation(0, TimeSpan.FromSeconds(0.2))); }
        Loaded += (_, _) => App.Engine.Said += Tell; Unloaded += (_, _) => App.Engine.Said -= Tell;
    }
}
/// The record that's playing on the left, the library or the score on the right.
sealed class LibraryView : Grid
{
    double side = -1; readonly ColumnDefinition left = new(), right = new() { Width = new GridLength(1, GridUnitType.Star) };
    public LibraryView()
    {
        ColumnDefinitions.Add(left); ColumnDefinitions.Add(right); Children.Add(new Stage()); var nav = App.Nav;
        var r = new Live(() => nav.Now && App.Player.Track != null ? "now" + App.Player.Id : "library", () => nav.Now && App.Player.Track is { } t ? new ScorePane(t, App.Engine.Of(t)!) : Ui.Rows((null, new TopBar()), (1, new Pages()))); SetColumn(r, 1); Children.Add(r);
        SizeChanged += (_, _) => Fit();
    }
    void Fit() { var s = Math.Min(400, Math.Max(296, ActualWidth * 0.325)); if (Math.Abs(s - side) > 0.5) left.Width = new GridLength(side = s); }
}
/// The page, with Up Next or Claude beside it when there's room, or in its place when there isn't.
sealed class Pages : Grid
{
    bool wide = true;
    public Pages()
    {
        var nav = App.Nav; ClipToBounds = true;
        Children.Add(new Live(() => (nav.Side, wide), () =>
        {
            FrameworkElement? s = nav.Side is { } side ? new SidePanel(side) : null; if (s != null && !wide) return s;
            return Ui.Cols((1, new Live(() => nav.Making != null || App.Engine.Lib?.Pending?.Kind == "album" && nav.Making != null ? "new" : App.Engine.Band(nav.Band) != null ? "band" + nav.Band : nav.Page.ToString(), Page)), (s == null ? -0.01 : -1, s == null ? null : new Border { Background = Look.Rule }), (s == null ? -0.01 : -300, s));
        }));
        SizeChanged += (_, _) => { var w = ActualWidth > 740; if (w != wide) { wide = w; App.Nav.Touch(); } };
    }
    static UIElement Page() { var nav = App.Nav; return nav.Making != null ? new NewAlbumPage() : App.Engine.Band(nav.Band) != null ? new BandPage(nav.Band!) : nav.Page switch { Musique.Page.Home => new HomePage(), Musique.Page.Albums => new AlbumsPage(), Musique.Page.Songs => new SongsPage(), Musique.Page.Bands => new BandsPage(), _ => new PlaylistsPage() }; }
}

sealed class TopBar : StackPanel
{
    public static TextBox? Search { get; private set; }
    public TopBar()
    {
        Margin = new Thickness(28, 40, 28, 14); var nav = App.Nav; var field = Ui.Field("Search", out var box); Search = box; box.Text = nav.Search;
        box.TextChanged += (_, _) => { nav.Search = box.Text; if (box.Text.Length > 0 && (nav.Page is not (Page.Albums or Page.Songs or Page.Bands) || nav.Band != null || nav.Making != null)) nav.Go(Page.Albums); else nav.Touch(); };
        var frame = new Border { Background = Look.Lift, BorderBrush = Look.Lift, BorderThickness = new Thickness(2), Height = 32, MaxWidth = 230, Width = 230, HorizontalAlignment = HorizontalAlignment.Left, Child = Ui.Cols((null, Ui.Icon("\uE721", 12, Look.Soft).Pad(8, 0, 7)), (1, field)) }; box.GotKeyboardFocus += (_, _) => frame.BorderBrush = Look.Ink; box.LostKeyboardFocus += (_, _) => frame.BorderBrush = Look.Lift;
        Children.Add(Ui.Cols((1, frame), (null, new Live(() => App.Revision, () => new Tap(new Gauge(App.Engine.Lib), App.Settings, "Settings and how much Claude has used", Look.Ink, "Settings"))), (null, Ui.Solid("New Album", () => nav.Set(n => { n.Side = null; n.Making = new(false, null); })).Pad(18))));
        Children.Add(new Live(() => (nav.Page, nav.Band, nav.Making != null, nav.Side), () =>
        {
            FrameworkElement Tab(string n, bool on, Brush mark, Action go, double size) => new Tap(new Border { BorderBrush = on ? mark : Brushes.Transparent, BorderThickness = new Thickness(0, 0, 0, 3), Padding = new Thickness(0, 0, 0, 4), Child = Ui.T(n, size, Cut.Bold, on ? mark : Look.Soft, 1) }, go, n, null).Also(t => System.Windows.Automation.AutomationProperties.SetItemStatus(t, on ? "selected" : ""));
            var pages = Ui.Row(20, Enum.GetValues<Page>().Select(p => Tab(p.ToString(), nav.Page == p && nav.Band == null && nav.Making == null, Look.Ink, () => { nav.Side = null; nav.Go(p); }, 16)).ToArray()); FrameworkElement S(string n, Side s) => Tab(n, nav.Side == s, Look.Hot, () => nav.Set(x => x.Side = x.Side == s ? null : s), 14);
            return Ui.Cols((1, pages), (null, Ui.Row(18, S("Up Next", Side.Next), S("Talk to Claude", Side.Talk))));
        }).Pad(0, 14));
    }
}
/// How much of the listener's allowance Claude has used, with a line where it stops.
sealed class Gauge : StackPanel
{
    public Gauge(Library? l)
    {
        Orientation = Orientation.Horizontal; var console = l?.Auth.Account == "console"; double spent = l?.Spent ?? 0, budget = l?.Settings.Budget ?? 5; var usage = console ? spent / budget : l?.Usage?.Now; var cap = console ? 1 : l?.Settings.Cap ?? 0.8;
        Children.Add(Ui.T(l?.Settings.Paused == true ? "paused" : console ? Say.Money(spent) + " today" : usage is { } u ? $"{Math.Round(u * 100)}% of 5 hours" : "Claude", 13, Cut.Plain, Look.Soft, 1).Pad(0, 0, 9).At(HorizontalAlignment.Left));
        var c = new Canvas { Width = 66, Height = 11, VerticalAlignment = VerticalAlignment.Center }; void Bar(double x, double y, double w, double h, Brush b) { var r = new System.Windows.Shapes.Rectangle { Width = Math.Max(0, w), Height = h, Fill = b }; Canvas.SetLeft(r, x); Canvas.SetTop(r, y); c.Children.Add(r); }
        Bar(0, 3, 64, 5, Look.Rule); Bar(0, 3, 64 * Math.Min(1, usage ?? 0), 5, Look.Ink); Bar(64 * cap, 0, 2, 11, Look.Hot); Children.Add(c); ToolTip = console ? "What Claude has cost today on your Console account, against your daily budget" : "How much of your 5-hour limit is used. The line is where Claude stops writing";
    }
}

using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Media.Animation;
using System.Windows.Threading;

namespace Musique;

/// Three squares taking turns while Claude is busy.
sealed class Busy : StackPanel
{
    public Busy(Brush? ink = null)
    {
        Orientation = Orientation.Horizontal; VerticalAlignment = VerticalAlignment.Center; HorizontalAlignment = HorizontalAlignment.Left; AutomationProperties.SetName(this, "Working");
        for (var i = 0; i < 3; i++) { var r = new Border { Width = 8, Height = 8, Margin = new Thickness(0, 0, 5, 0), Background = ink ?? Look.Ink, Opacity = 0.3 }; Children.Add(r); if (Look.Still) { r.Opacity = 1; continue; } var a = new DoubleAnimationUsingKeyFrames { RepeatBehavior = RepeatBehavior.Forever, Duration = TimeSpan.FromSeconds(0.9) }; foreach (var k in Enumerable.Range(0, 3)) a.KeyFrames.Add(new DiscreteDoubleKeyFrame(k == i ? 1 : 0.3, TimeSpan.FromSeconds(k * 0.3))); r.BeginAnimation(OpacityProperty, a); }
    }
}
sealed class SidePanel : Decorator
{
    public SidePanel(Side side)
    {
        var body = side == Side.Talk ? new Talk() : UpNext(); Child = Ui.Rows((null, Ui.Cols((1, Ui.Title(side == Side.Talk ? "Talk to Claude" : "Up Next")), (null, Ui.Word("Close", () => App.Nav.Set(n => n.Side = null), 14, Cut.Plain, null, Look.Ink).Ink(Look.Soft)))), (1, body.Pad(0, 10))).Pad(22, 8, 22, 20);
    }
    static FrameworkElement UpNext() => new Live(() => (string.Join(" ", App.Player.Next.Take(40)), App.Player.Index, App.Revision), () =>
    {
        var e = App.Engine; var p = App.Player; var at = p.Index; var q = p.Next.Take(40).Select((id, i) => (T: e.Track(id), I: i)).Where(x => x.T != null).ToArray(); if (q.Length == 0) return Ui.T("New tracks join here as Claude finishes them.", 15, Cut.Plain, Look.Soft);
        return Ui.Scroll(Ui.Col(8, q.Select(x => (UIElement)new Tap(Ui.Cols((null, Ui.Cover(x.T!.AlbumId, 40)), (1, Ui.Col(0, Ui.T(x.T.Title, 15, Cut.Medium, null, 1), Ui.T(e.Of(x.T)?.Artist ?? "", 13, Cut.Plain, Look.Soft, 1)).Pad(10).At(HorizontalAlignment.Stretch))), () => p.Jump(at + 1 + x.I), x.T.Title, Look.Hot) { HorizontalAlignment = HorizontalAlignment.Stretch, ContextMenu = Bits.Menu(x.T) }).ToArray()));
    });
}
sealed class Talk : Grid
{
    bool waiting; readonly TextBox box; static Pending? Asked => App.Engine.Lib?.Pending is { Kind: "talk" } p ? p : null;
    public Talk()
    {
        for (var i = 0; i < 3; i++) RowDefinitions.Add(new RowDefinition { Height = i == 0 ? new GridLength(1, GridUnitType.Star) : GridLength.Auto }); var nav = App.Nav;
        var chat = new Live(() => (App.Revision, waiting), () =>
        {
            var c = App.Engine.Lib?.Chat ?? []; var col = Ui.Col(12); if (c.Length == 0) col.Children.Add(Ui.T("Tell Claude what you like, ask for an album or a playlist, or have it change the track that's playing.", 15, Cut.Plain, Look.Soft));
            foreach (var l in c) { var you = l.Who == "you"; var t = Ui.T(l.Text, 15, Cut.Plain, you ? Look.Paper : Look.Ink); var b = Ui.Box(Ui.Col(2, t, l.Did == null ? null : Ui.T(l.Did, 13, Cut.Plain, Look.Hot)), you ? Look.Ink : null, you ? new Thickness(12, 7, 12, 8) : default); b.HorizontalAlignment = you ? HorizontalAlignment.Right : HorizontalAlignment.Left; b.Margin = new Thickness(you ? 20 : 0, col.Children.Count > 0 ? 12 : 0, 0, 0); col.Children.Add(b); }
            if (waiting) col.Children.Add(Ui.T("Thinking…", 15, Cut.Plain, Look.Soft).Pad(0, 12)); var s = Ui.Scroll(col.Pad(0, 0, 10, 12)); s.Tag = "own"; s.Loaded += (_, _) => s.ScrollToEnd(); return s;
        }); Children.Add(chat);
        var ask = new Live(() => (waiting ? null : Asked?.Id, App.Player.Track != null), () => !waiting && Asked is { } p
            ? Ui.Col(10, new Questions(p, "Write It", false, Look.Paper, async a => { Wait(true); await App.Engine.Post("answer", new { answers = a }); Wait(false); }) { MaxHeight = 420 }, Ui.Link("Never Mind", () => App.Engine.Send("unask")))
            : Ui.Wrap(14, 5, (App.Player.Track == null ? new[] { "Something for a rainy afternoon" } : ["More like this one", "Make this one slower and sparser"]).Append("Surprise me").Select(c => (FrameworkElement)Ui.Link(c, () => Say(c))))).Pad(0, 6); SetRow(ask, 1); Children.Add(ask);
        var field = Ui.Field("More upright bass, fewer bells", out box, 15, null, true); box.MaxHeight = 110; box.Text = nav.Draft; box.CaretIndex = box.Text.Length; box.VerticalScrollBarVisibility = ScrollBarVisibility.Hidden; box.TextChanged += (_, _) => nav.Draft = box.Text; box.PreviewKeyDown += (_, k) => { if (k.Key == Key.Enter && Keyboard.Modifiers == ModifierKeys.None) { k.Handled = true; Say(box.Text); } };
        var frame = new Border { Background = Look.Lift, BorderBrush = Look.Rule, BorderThickness = new Thickness(1.5), Padding = new Thickness(7, 7, 7, 8), Child = field }; box.GotKeyboardFocus += (_, _) => frame.BorderBrush = Look.Hot; box.LostKeyboardFocus += (_, _) => frame.BorderBrush = Look.Rule;
        var line = Ui.Cols((1, frame), (null, Ui.Link("Send", () => Say(box.Text)).Pad(10, 0, 0, 9).Also(b => b.VerticalAlignment = VerticalAlignment.Bottom))).Pad(0, 14); SetRow(line, 2); Children.Add(line); Loaded += (_, _) => box.Focus();
        void Draft() { if (nav.Draft != box.Text) { box.Text = nav.Draft; box.CaretIndex = box.Text.Length; box.Focus(); } } Loaded += (_, _) => App.Tick += Draft; Unloaded += (_, _) => App.Tick -= Draft;
    }
    void Wait(bool w) { waiting = w; App.Nav.Touch(); }
    async void Say(string m) { m = m.Trim(); if (m == "" || waiting) return; App.Nav.Draft = ""; box.Text = ""; Wait(true); await App.Engine.Post("talk", new { message = m, now = App.Player.Id ?? "" }); Wait(false); }
}

/// Claude's questions. Every one gets an answer, even if it's "You decide", before anything is written.
sealed class Questions : Grid
{
    public Questions(Pending p, string action, bool big, Brush back, Action<string[]> done, Brush? ink = null)
    {
        ink ??= Look.Ink; var picks = new string?[p.Questions.Length]; var own = new string[p.Questions.Length]; Array.Fill(own, ""); var refresh = new List<Action>(); string Answer(int i) => own[i].Trim() is { Length: > 0 } o ? o : picks[i] ?? ""; var button = new Decorator(); void Show() { foreach (var r in refresh) r(); var left = Enumerable.Range(0, picks.Length).Count(i => Answer(i) == ""); button.Child = Ui.Solid(left == 0 ? action : $"{left} more to answer", () => done(Enumerable.Range(0, picks.Length).Select(Answer).ToArray()), big ? 16 : 14, ink, back, left == 0); }
        var col = Ui.Col(0); for (var k = 0; k < p.Questions.Length; k++)
        {
            var i = k; var q = p.Questions[i]; var size = big ? 15 : 14; var field = Ui.Field("Or in your own words", out var box, size, ink == Look.Ink ? null : ink); AutomationProperties.SetName(box, q.Q);
            var options = Ui.Wrap(6, 6, q.Options.Append("You decide").Select(o =>
            {
                var t = Ui.T(o, size, Cut.Medium); var b = new Border { Child = t, BorderThickness = new Thickness(1.5), Padding = new Thickness(big ? 13 : 9, big ? 7 : 4, big ? 13 : 9, big ? 8 : 5) }; var line = ink.Clone(); line.Opacity = 0.35; var tap = new Tap(b, () => { picks[i] = Answer(i) == o ? null : o; own[i] = ""; box.Text = ""; Show(); }, o);
                refresh.Add(() => { var on = Answer(i) == o; b.Background = on ? ink : Brushes.Transparent; b.BorderBrush = on ? ink : line; t.Foreground = on ? back : ink; AutomationProperties.SetItemStatus(tap, on ? "selected" : ""); }); return (FrameworkElement)tap;
            }));
            box.TextChanged += (_, _) => { if (own[i] == box.Text) return; own[i] = box.Text; Show(); }; var under = ink.Clone(); under.Opacity = 0.35; var write = new Border { Child = field, BorderBrush = under, BorderThickness = new Thickness(0, 0, 0, 1), Padding = new Thickness(0, 4, 0, 5), HorizontalAlignment = big ? HorizontalAlignment.Left : HorizontalAlignment.Stretch }; if (big) write.Width = 420;
            box.GotKeyboardFocus += (_, _) => write.BorderBrush = ink; box.LostKeyboardFocus += (_, _) => write.BorderBrush = under;
            col.Children.Add(Ui.Col(0, Ui.T(q.Q, big ? 19 : 15, Cut.Bold).Pad(0, 0, 0, big ? 10 : 7), options, write.Pad(0, big ? 14 : 11)).Pad(0, i > 0 ? big ? 28 : 20 : 0));
        }
        RowDefinitions.Add(new RowDefinition { Height = new GridLength(1, GridUnitType.Star) }); RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto }); var s = Ui.Scroll(col.Pad(0, 0, 14)); Children.Add(s); button.Margin = new Thickness(0, big ? 20 : 14, 0, 0); button.HorizontalAlignment = HorizontalAlignment.Left; SetRow(button, 1); Children.Add(button); Show();
    }
}

/// Onboarding, set like a sleeve: one flat colour and very large type.
sealed class Welcome : Border
{
    public static readonly SolidColorBrush Red = Look.Brush(Look.Hex("#c92c17")), Cream = Look.Brush(Look.Hex("#fff6e8")); static List<string>? picks;
    static Library L => App.Engine.Lib!; double wide = 1000;
    static string Step => App.Nav.Account || !L.Auth.SignedIn && !L.Settings.Onboarded ? "sign" : L.Auth.Step is "asking" or "noting" ? "think" + L.Auth.Step : L.Pending is { Kind: "genres" } p ? "ask" + p.Id : "pick";
    public Welcome()
    {
        Background = Red; this.Ink(Cream); Child = new Live(() => (Step, Step == "sign" ? (L.Auth, L.Settings.Budget, App.Nav.Account, (int)wide / 20) : default), () => Step switch { "sign" => Sign(), "pick" => Pick(), var s when s.StartsWith("think") => Think(), _ => Ask(L.Pending!) }); SizeChanged += (_, _) => { wide = ActualWidth; App.Nav.Touch(); };
    }
    static TextBlock Say(string t, double size = 16, Cut cut = Cut.Plain) => Ui.T(t, size, cut).Also(x => { x.MaxWidth = 560; x.HorizontalAlignment = HorizontalAlignment.Left; });
    static Tap Quiet(string t, Action go) => new(Ui.T(t, 15, Cut.Bold, null, 1).Also(x => x.TextDecorations = TextDecorations.Underline), go, t);
    static Tap Main(string t, Action go, bool on = true) => Ui.Solid(t, go, 17, Cream, Red, on);
    UIElement Sign()
    {
        var big = Math.Min(132, wide * 0.115); var a = L.Auth; UIElement step = a.Step switch
        {
            "installing" => Ui.Row(14, new Busy(Cream), Ui.T("Installing Claude Code. This can take a few minutes.", 17, Cut.Medium)), "signing" => Ui.Row(14, new Busy(Cream), Ui.T("Finish signing in to Claude Code in your browser.", 17, Cut.Medium), Quiet("Cancel", () => App.Engine.Send("cancel"))),
            _ when !a.Installed => Ui.Col(10, Main("Install Claude Code", () => App.Engine.Send("install")), Say("Musique writes through Claude Code, Anthropic's own app. This runs Anthropic's installer, which puts it in your user folder.", 14)),
            _ => Ui.Col(20, a.Plans ? Ui.Col(8, Main("Sign In with a Claude Plan", () => Login("plan")), Say("Signs you in to Claude Code with your own Pro, Max, Ultra, Team or Enterprise plan. Music uses part of its limits.", 14)) : null, Ui.Col(8, a.Plans ? Quiet("Use a Claude Console Account", () => Login("console")) : Main("Sign In with Claude Console", () => Login("console")), Say($"Pay per use. Musique stops at {Musique.Say.Money(L.Settings.Budget)} a day, and you can change that in Settings.", 14)))
        };
        return Ui.Scroll(Ui.Col(22, Ui.Title("Music nobody\nhas heard yet", big).Also(t => t.TextWrapping = TextWrapping.NoWrap), Say("Claude writes every track in here for you, as code. Synths and recorded instruments play it.", 18), step, a.Problem != "" && a.Step == null ? Say(a.Problem, 15, Cut.Bold) : null, App.Nav.Account && a.Step == null ? Quiet("Back to the Music", () => App.Nav.Set(n => n.Account = false)) : null).Pad(52, 56, 52, 30));
    }
    static async void Login(string account) { if (await App.Engine.Post("login", new { account }) is { } r && r.TryGetProperty("ok", out var ok) && ok.ValueKind == System.Text.Json.JsonValueKind.True) App.Nav.Set(n => n.Account = false); }
    static UIElement Think() { var ask = L.Auth.Step == "asking"; return Ui.Col(16, Ui.Title(ask ? "One moment" : "Got it", 96), Ui.Row(14, new Busy(Cream), Ui.T(ask ? "Claude is thinking of what to ask you." : "Claude is taking notes, then it starts writing.", 17, Cut.Medium))).Pad(52, 56, 52); }
    static UIElement Ask(Pending p) => Ui.Rows((null, Ui.Col(2, Ui.Title("A few questions", 64), Ui.T("So the music is yours and nobody else's.", 17)).Pad(0, 0, 0, 24)), (1, new Questions(p, "Start Writing", true, Red, a => { App.Nav.Page = Musique.Page.Home; App.Engine.Send("answer", new { answers = a }); }, Cream)), (null, Quiet("Back to Genres", () => App.Engine.Send("unask")).Pad(0, 16))).Pad(52, 48, 52, 30);
    static UIElement Pick()
    {
        var chosen = picks ??= [.. L.Settings.Genres]; var hint = Ui.T("", 16, Cut.Medium, null, 2).At(HorizontalAlignment.Left); var next = new Decorator(); var faces = new List<Action>(); string? over = null;
        void Show() { foreach (var f in faces) f(); hint.Text = L.Genres.FirstOrDefault(g => g.Name == over)?.About ?? (chosen.Count == 0 ? "Point at a genre to see what it means here." : string.Join(", ", chosen.Select(Musique.Say.Named))); next.Child = Main(chosen.Count >= 5 ? "Next" : $"{5 - chosen.Count} more", async () => { var g = chosen.ToArray(); App.Nav.Set(n => n.Regenre = false); await App.Engine.Post("genres", new { genres = g }); picks = null; }, chosen.Count >= 5); }
        FrameworkElement One(Genre g)
        {
            var t = Ui.Title(Musique.Say.Named(g.Name), 23); var b = Ui.Box(t, Brushes.Transparent, new Thickness(10, 4, 10, 5)); var tap = new Tap(b, () => { if (!chosen.Remove(g.Name)) chosen.Add(g.Name); Show(); }, Musique.Say.Named(g.Name), null, g.About); tap.MouseEnter += (_, _) => { over = g.Name; Show(); }; tap.GotKeyboardFocus += (_, _) => { over = g.Name; Show(); };
            faces.Add(() => { var on = chosen.Contains(g.Name); b.Background = on ? Cream : Brushes.Transparent; t.Foreground = on ? Red : Cream; AutomationProperties.SetItemStatus(tap, on ? "selected" : ""); }); return tap;
        }
        // The genres under their headings, narrowed by what's typed.
        var groups = L.Genres.GroupBy(g => g.Group).Select(s => { var tags = s.Select(g => (Genre: g, Face: One(g))).ToArray(); var flow = Ui.Wrap(4, 2, tags.Select(x => x.Face)); flow.Margin = new Thickness(-10, 0, -4, 0); return (Name: s.Key, Tags: tags, Box: Ui.Col(4, Ui.T(s.Key, 15, Cut.Bold), flow).Also(c => c.Margin = new Thickness(0, 0, 0, 22))); }).ToArray();
        var none = Ui.T("Nothing by that name. Pick something close, and tell Claude what you meant in the questions that follow.", 17, Cut.Medium).Also(t => { t.MaxWidth = 480; t.HorizontalAlignment = HorizontalAlignment.Left; t.Visibility = Visibility.Collapsed; });
        var field = Ui.Field("Find a genre", out var find, 17, Cream, false, Cut.Medium); find.CaretBrush = Cream; AutomationProperties.SetName(find, "Find a genre");
        bool Hit(string text, string q) => System.Globalization.CultureInfo.InvariantCulture.CompareInfo.IndexOf(text, q, System.Globalization.CompareOptions.IgnoreCase | System.Globalization.CompareOptions.IgnoreNonSpace) >= 0;
        find.TextChanged += (_, _) => { var q = find.Text.Trim(); var some = false; foreach (var s in groups) { var any = false; foreach (var (g, face) in s.Tags) { var on = q == "" || Hit($"{g.Name} {g.Group} {g.About}", q); face.Visibility = on ? Visibility.Visible : Visibility.Collapsed; any |= on; } s.Box.Visibility = any ? Visibility.Visible : Visibility.Collapsed; some |= any; } none.Visibility = some ? Visibility.Collapsed : Visibility.Visible; };
        var line = new Border { BorderBrush = Cream, BorderThickness = new Thickness(0, 0, 0, 1), Width = 320, HorizontalAlignment = HorizontalAlignment.Left, Padding = new Thickness(0, 0, 0, 6), Margin = new Thickness(0, 0, 0, 22), Child = field };
        var all = Ui.Col(0, [line, none, .. groups.Select(s => (UIElement)s.Box)]); Show(); var rule = Cream.Clone(); rule.Opacity = 0.35;
        var foot = new Border { BorderBrush = rule, BorderThickness = new Thickness(0, 1, 0, 0), Height = 84, Padding = new Thickness(52, 0, 52, 0), Child = Ui.Cols((1, hint), (null, App.Nav.Regenre ? Quiet("Cancel", () => { picks = null; App.Nav.Set(n => n.Regenre = false); }).Pad(20, 0, 20) : null), (null, next.Also(n => n.VerticalAlignment = VerticalAlignment.Center))) };
        return Ui.Rows((1, Ui.Scroll(Ui.Col(0, Ui.Title("Pick five or more", 84), Ui.T("Claude asks you a few questions, then plans an album for each.", 17).Pad(0, 2, 0, 24), all).Pad(52, 48, 52, 20))), (null, foot));
    }
}

/// A plain level for a number in Settings.
sealed class Dial : Drawn
{
    readonly string name; readonly double min, max, step; double value; readonly Action<double> moved, done;
    public Dial(string name, double min, double max, double step, double value, Action<double> moved, Action<double> done) : base(0)
    {
        (this.name, this.min, this.max, this.step, this.value, this.moved, this.done) = (name, min, max, step, value, moved, done); Height = 24; Focusable = true;
        KeyDown += (_, e) => { var d = e.Key switch { Key.Left or Key.Down => -step, Key.Right or Key.Up => step, _ => 0 }; if (d == 0) return; e.Handled = true; Put(this.value + d); done(this.value); };
    }
    void Put(double v) { value = Math.Clamp(Math.Round(v / step) * step, min, max); moved(value); InvalidateVisual(); }
    protected override void Move(double x) => Put(min + (max - min) * x / Math.Max(1, ActualWidth)); protected override void Release(double x) => done(value);
    protected override void OnRender(DrawingContext c) { double w = ActualWidth, x = (value - min) / (max - min) * w; c.DrawRectangle(Look.Rule, null, new Rect(0, 10, w, 4)); c.DrawRectangle(Look.Ink, null, new Rect(0, 10, x, 4)); c.DrawRectangle(Look.Ink, null, new Rect(Math.Clamp(x - 3, 0, Math.Max(0, w - 6)), 3, 6, 18)); }
    protected override System.Windows.Automation.Peers.AutomationPeer OnCreateAutomationPeer() => new Slides(this, name, () => value, () => max, v => { Put(v); done(value); }, step);
}
sealed class SettingsWindow : Window
{
    public SettingsWindow() { Title = "Musique Settings"; Width = 540; Height = 700; MinWidth = 440; MinHeight = 400; Background = Look.Paper; ShowInTaskbar = false; WindowStartupLocation = WindowStartupLocation.CenterOwner; UseLayoutRounding = true; Content = Face(Close); KeyDown += (_, e) => { if (e.Key == Key.Escape) Close(); }; }
    public static FrameworkElement Face(Action close)
    {
        var e = App.Engine; var root = new Border { Background = Look.Paper }; root.Ink(Look.Ink); TextBox? taste = null; var typed = false;
        root.Child = new Live(() => e.Lib is { } l ? (l.Auth, string.Join(",", l.Settings.Genres), l.Settings with { Genres = [] }, l.Usage, l.Spent, typed ? "" : l.Taste) : null, () =>
        {
            if (e.Lib is not { } l) return new Busy().Pad(28, 28, 28, 28); var s = l.Settings; var console = l.Auth.Account == "console"; TextBlock Small(string t) => Ui.T(t, 13, Cut.Plain, Look.Soft); void Go(Action<Nav> f) { App.Nav.Set(f); close(); App.Window?.Activate(); }
            FrameworkElement Level(string name, double min, double max, double step, double v, Func<double, string> say, Func<double, object> send) { var t = Ui.T(say(v), 15); return Ui.Col(4, t, new Dial(name, min, max, step, v, x => t.Text = say(x), x => e.Send("settings", send(x)))); }
            FrameworkElement Choice(string n, string id) { var on = s.Model == id; return new Tap(Ui.Box(Ui.T(n, 15, Cut.Bold, on ? Look.Paper : Look.Ink, 1), on ? Look.Ink : Look.Lift, new Thickness(18, 6, 18, 7)), () => e.Send("settings", new { model = id }), n).Also(t => AutomationProperties.SetItemStatus(t, on ? "selected" : "")); }
            var plan = l.Auth.Plan is { Length: > 0 } p ? char.ToUpper(p[0]) + p[1..] + " " : ""; var field = Ui.Field("Nothing yet", out var box, 15, null, true); taste = box; box.Text = l.Taste; box.AcceptsReturn = true; box.VerticalContentAlignment = VerticalAlignment.Top; box.VerticalScrollBarVisibility = ScrollBarVisibility.Auto; box.GotKeyboardFocus += (_, _) => typed = true; box.LostKeyboardFocus += (_, _) => { typed = false; if (box.Text != l.Taste) e.Send("settings", new { taste = box.Text }); };
            return Ui.Scroll(Ui.Col(20, Ui.Title("Claude", 30),
                Ui.Cols((1, Ui.T(!l.Auth.SignedIn ? "Signed out" : console ? "Claude Console, pay per use" : $"Claude {plan}plan", 15)), (null, Ui.Link(l.Auth.SignedIn ? "Switch Account" : "Sign In", () => Go(n => n.Account = true)))),
                console ? Ui.Col(4, Level("Daily budget", 1, 30, 1, s.Budget, v => $"Spend about ${v:0} a day at most", v => new { budget = v }), Small($"{Say.Money(l.Spent)} so far today. Tracks already being written are finished, so it can end slightly over."))
                    : Ui.Col(4, Level("Share of your limit", 0.1, 1, 0.05, s.Cap, v => $"Claude may use up to {Math.Round(v * 100)}% of each 5 hours", v => new { cap = Math.Round(v, 2) }), l.Usage is { } u ? Small($"{Math.Round((u.Now ?? 0) * 100)}% is used right now across everything you do with Claude{(u.Week is { } w ? $", and {Math.Round(w.Used * 100)}% of the week" : "")}.") : null),
                Ui.Col(8, Ui.T("Who writes", 15), Ui.Row(0, Choice("Opus", "opus"), Choice("Sonnet", "sonnet"), Choice("Haiku", "haiku")), Small("Opus writes the richest tracks and sleeves. The others use less of your limit.")),
                Level("Unheard tracks to keep ready", 2, 20, 1, s.Ahead, v => $"Keep {v:0} unheard tracks ready", v => new { ahead = (int)v }), Ui.Cols((1, Ui.T(s.Paused ? "Writing is paused" : "Claude is writing ahead", 15)), (null, Ui.Link(s.Paused ? "Resume" : "Pause", () => e.Send("settings", new { paused = !s.Paused })))),
                Ui.Title("Your taste", 30).Pad(0, 14), Ui.Col(6, Ui.T("What Claude has picked up. Edit it however you like.", 15), new Border { Child = field, Background = Look.Lift, Padding = new Thickness(8), Height = 120 }),
                Ui.Cols((1, Ui.T(string.Join(", ", s.Genres.Select(Say.Named)), 15)), (null, Ui.Link("Change Genres", () => Go(n => n.Regenre = true)).Pad(18)))).Pad(28, 24, 28, 28));
        }); return root;
    }
}

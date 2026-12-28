using System.IO;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using Microsoft.Win32;
using SkiaSharp;
using Svg.Skia;
using Svg.Skia.TypefaceProviders;

namespace Musique;

enum Cut { Show, Plain, Medium, Bold }

/// Black, white and one red. Every other colour in the app comes from a sleeve.
static class Look
{
    public static readonly SolidColorBrush Paper = new(), Ink = new(), Soft = new(), Rule = new(), Lift = new(), Hot = new();
    public static readonly FontFamily Show = new(new Uri("pack://application:,,,/"), "./Fonts/#Musique Show, Segoe UI Black"), Text = new(new Uri("pack://application:,,,/"), "./Fonts/#Musique Text, Segoe UI"), Icons = new("Segoe Fluent Icons, Segoe MDL2 Assets"), Mono = new("Cascadia Mono, Consolas");
    public static bool Dark { get; private set; }
    public static event Action? Switched;
    public static void Start() { Apply(System()); SystemEvents.UserPreferenceChanged += (_, e) => { if (e.Category == UserPreferenceCategory.General) App.Do(() => { if (System() != Dark) Apply(System()); }); }; }
    static bool System() => Registry.GetValue(@"HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize", "AppsUseLightTheme", 1) is 0;
    public static void Apply(bool dark)
    {
        Dark = dark; void Set(SolidColorBrush b, string light, string night) => b.Color = Hex(dark ? night : light);
        Set(Paper, "#ffffff", "#131313"); Set(Ink, "#141414", "#f3f3f3"); Set(Soft, "#646464", "#a8a8a8"); Set(Rule, "#e0e0e0", "#303030"); Set(Lift, "#f2f2f2", "#1f1f1f"); Set(Hot, "#d1301a", "#ff6b4f"); Switched?.Invoke();
    }
    public static Color Hex(string h) => (Color)ColorConverter.ConvertFromString(h);
    public static SolidColorBrush Brush(Color c, double a = 1) { var b = new SolidColorBrush(c) { Opacity = a }; b.Freeze(); return b; }
    static double Lum(Color c) { static double F(byte x) { var s = x / 255.0; return s <= 0.04045 ? s / 12.92 : Math.Pow((s + 0.055) / 1.055, 2.4); } return 0.2126 * F(c.R) + 0.7152 * F(c.G) + 0.0722 * F(c.B); }
    /// How far apart two colours are in brightness, from 1 to 21.
    public static double Ratio(Color a, Color b) { double x = Lum(a), y = Lum(b); return (Math.Max(x, y) + 0.05) / (Math.Min(x, y) + 0.05); }
    public static Color Mix(Color a, Color b, double t) => Color.FromRgb((byte)(a.R + (b.R - a.R) * t), (byte)(a.G + (b.G - a.G) * t), (byte)(a.B + (b.B - a.B) * t));
    public static bool Still => !SystemParameters.ClientAreaAnimation;
}
/// Colours taken from a sleeve, with text always kept readable on it.
sealed class Tint
{
    public readonly Color Back, Face; public readonly Color[] Marks; public readonly SolidColorBrush Bg, Ink;
    public Tint(Album? a)
    {
        var p = (a?.Palette is { Length: > 0 } q ? q : ["#1b171c", "#f4eff5", "#ff3d86"]).Select(Look.Hex).ToArray(); Color white = Colors.White, black = Look.Hex("#141014");
        var safe = Look.Ratio(p[0], white) > Look.Ratio(p[0], black) ? white : black; var fit = p.Skip(1).Where(c => Look.Ratio(p[0], c) >= 4.8).ToArray();
        Back = p[0]; Face = fit.Length > 0 ? fit[0] : safe; Marks = p.Skip(1).Select(c => Look.Ratio(p[0], c) > 1.6 ? c : Face).DefaultIfEmpty(Face).ToArray(); Bg = Look.Brush(Back); Ink = Look.Brush(Face);
    }
}
/// Sleeves are SVG code drawn once, then kept as bitmaps.
static class Sleeve
{
    static readonly Dictionary<string, BitmapSource?> cache = [];
    /// Sleeves name fonts Windows doesn't have, so they get the closest one that comes with the app or the system.
    sealed class Fonts : ITypefaceProvider
    {
        static readonly Dictionary<string, SKTypeface> own = [];
        static SKTypeface Own(string f) { if (own.TryGetValue(f, out var t)) return t; using var s = Application.GetResourceStream(new Uri($"pack://application:,,,/Fonts/{f}.ttf")).Stream; using var m = new MemoryStream(); s.CopyTo(m); return own[f] = SKTypeface.FromData(SKData.CreateCopy(m.ToArray())); }
        public SKTypeface? FromFamilyName(string names, SKFontStyleWeight weight, SKFontStyleWidth width, SKFontStyleSlant slant)
        {
            foreach (var n in names.Split(',').Select(n => n.Trim(' ', '"', '\'').ToLowerInvariant()))
            {
                var heavy = (int)weight >= 700;
                // The drawing library asks again by the name of what it was given.
                if (n == "musique show") return Own("show"); if (n == "musique text") return Own(heavy ? "text-700" : (int)weight >= 600 ? "text-600" : "text-500");
                // On a Mac the heaviest Helvetica Neue is its condensed one.
                if (n.Contains("condensed") || n.Contains("impact") || n == "helvetica neue" && (int)weight >= 800) return Own("show"); if (n.StartsWith("futura")) return heavy && (int)weight >= 800 ? Own("show") : Own(heavy ? "text-700" : "text-500");
                if (n.StartsWith("avenir") || n is "gill sans" or "optima" or "copperplate") return Own(heavy ? "text-700" : (int)weight >= 600 ? "text-600" : "text-500");
                var there = n switch { "helvetica neue" or "helvetica" or "sans-serif" => "Arial", "didot" or "bodoni 72" or "serif" => "Georgia", "rockwell" or "american typewriter" => "Cambria", _ => n };
                var t = SKTypeface.FromFamilyName(there, weight, width, slant); if (t != null && string.Equals(t.FamilyName, there, StringComparison.OrdinalIgnoreCase)) return t;
            }
            return Own("text-500");
        }
    }
    public static BitmapSource? Image(string? id)
    {
        if (id == null) return null; if (cache.TryGetValue(id, out var hit)) return hit; const int px = 900;
        try
        {
            using var svg = new SKSvg(); svg.Settings.TypefaceProviders!.Insert(0, new Fonts()); using var pic = svg.Load(Paths.Cover(id)); if (pic == null) return null;
            using var bmp = new SKBitmap(px, px, SKColorType.Bgra8888, SKAlphaType.Premul); using (var c = new SKCanvas(bmp)) { var r = pic.CullRect; c.Clear(SKColors.Transparent); var k = px / Math.Max(1, Math.Max(r.Width, r.Height)); c.Scale(k); c.Translate(-r.Left, -r.Top); c.DrawPicture(pic); }
            var im = BitmapSource.Create(px, px, 96, 96, PixelFormats.Pbgra32, null, bmp.GetPixels(), bmp.ByteCount, bmp.RowBytes); im.Freeze(); return cache[id] = im;
        }
        catch (Exception e) { if (Entry.Testing) Console.Error.WriteLine($"Sleeve {id}: {e}"); return null; }
    }
}

/// A button that is only its label, with the pointer and hover colour people expect.
sealed class Tap : Button
{
    readonly Brush? hover; Brush? rest;
    static readonly ControlTemplate bare = Bare();
    static ControlTemplate Bare() { var b = new FrameworkElementFactory(typeof(Border)); b.SetValue(Border.BackgroundProperty, Brushes.Transparent); var c = new FrameworkElementFactory(typeof(ContentPresenter)); c.SetValue(ContentPresenter.RecognizesAccessKeyProperty, false); b.AppendChild(c); var t = new ControlTemplate(typeof(Button)) { VisualTree = b }; t.Seal(); return t; }
    public Tap(UIElement label, Action go, string? name = null, Brush? hover = null, string? tip = null)
    {
        Template = bare; Content = label; Cursor = Cursors.Hand; this.hover = hover; HorizontalAlignment = HorizontalAlignment.Left; VerticalAlignment = VerticalAlignment.Center; HorizontalContentAlignment = HorizontalAlignment.Stretch; SetResourceReference(FocusVisualStyleProperty, SystemParameters.FocusVisualStyleKey);
        Click += (_, _) => go(); if (name != null) System.Windows.Automation.AutomationProperties.SetName(this, name); if (tip != null) ToolTip = tip; ClearValue(ForegroundProperty);
        SetBinding(ForegroundProperty, new System.Windows.Data.Binding { RelativeSource = new(System.Windows.Data.RelativeSourceMode.FindAncestor, typeof(FrameworkElement), 1), Path = new PropertyPath(System.Windows.Documents.TextElement.ForegroundProperty) });
        IsEnabledChanged += (_, _) => Opacity = IsEnabled ? 1 : 0.5;
    }
    protected override void OnMouseEnter(MouseEventArgs e) { base.OnMouseEnter(e); if (hover != null && Content is DependencyObject d) { rest = (Brush)d.GetValue(System.Windows.Documents.TextElement.ForegroundProperty); d.SetValue(System.Windows.Documents.TextElement.ForegroundProperty, hover); } }
    protected override void OnMouseLeave(MouseEventArgs e) { base.OnMouseLeave(e); if (hover != null && rest != null && Content is DependencyObject d) d.SetValue(System.Windows.Documents.TextElement.ForegroundProperty, rest); }
    protected override void OnIsPressedChanged(DependencyPropertyChangedEventArgs e) { base.OnIsPressedChanged(e); if (Content is UIElement u) u.Opacity = IsPressed ? 0.6 : 1; }
}

/// Short names for the pieces every screen is made of.
static class Ui
{
    public static TextBlock T(string text, double size = 15, Cut cut = Cut.Plain, Brush? color = null, int lines = 0, double opacity = 1)
    {
        var t = new TextBlock { Text = text, FontSize = size, FontFamily = cut == Cut.Show ? Look.Show : Look.Text, FontWeight = cut switch { Cut.Bold => FontWeights.Bold, Cut.Medium => FontWeights.SemiBold, Cut.Show => FontWeights.Black, _ => FontWeights.Medium }, TextWrapping = lines == 1 ? TextWrapping.NoWrap : TextWrapping.Wrap, TextTrimming = lines > 0 ? TextTrimming.CharacterEllipsis : TextTrimming.None, Opacity = opacity };
        if (cut == Cut.Show) { t.LineHeight = size * 0.94; t.LineStackingStrategy = LineStackingStrategy.BlockLineHeight; } else { t.LineHeight = Math.Round(size * 1.34); }
        if (lines > 1) t.MaxHeight = t.LineHeight * lines + 1; if (color != null) t.Foreground = color; return t;
    }
    public static TextBlock Title(string text, double size = 26, Brush? color = null, int lines = 0) { var t = T(text, size, Cut.Show, color, lines); System.Windows.Automation.AutomationProperties.SetHeadingLevel(t, System.Windows.Automation.AutomationHeadingLevel.Level1); return t; }
    /// A heading that gets smaller until it fits.
    public static TextBlock Fitted(string text, double size, double width, int lines, Brush? color = null) { for (var s = size; ; s -= 2) { var t = Title(text, s, color); t.Measure(new Size(Math.Max(20, width), 9999)); if (t.DesiredSize.Height <= t.LineHeight * lines + 1 && !Breaks(text, s, width) || s <= size * 0.5) return t; } }
    static bool Breaks(string text, double size, double width) => text.Split(' ').Any(w => { var t = Title(w, size); t.TextWrapping = TextWrapping.NoWrap; t.Measure(new Size(9999, 9999)); return t.DesiredSize.Width > width; });
    public static TextBlock Icon(string glyph, double size = 14, Brush? color = null) { var t = new TextBlock { Text = glyph, FontSize = size, FontFamily = Look.Icons, VerticalAlignment = VerticalAlignment.Center }; if (color != null) t.Foreground = color; return t; }
    public static StackPanel Col(double gap, params UIElement?[] kids) => Pile(Orientation.Vertical, gap, kids);
    public static StackPanel Row(double gap, params UIElement?[] kids) { var p = Pile(Orientation.Horizontal, gap, kids); foreach (FrameworkElement k in p.Children) if (k.ReadLocalValue(FrameworkElement.VerticalAlignmentProperty) == DependencyProperty.UnsetValue) k.VerticalAlignment = VerticalAlignment.Center; return p; }
    static StackPanel Pile(Orientation o, double gap, UIElement?[] kids)
    {
        var p = new StackPanel { Orientation = o }; foreach (var k in kids) if (k is FrameworkElement f) { if (p.Children.Count > 0 && gap > 0) f.Margin = o == Orientation.Vertical ? new Thickness(f.Margin.Left, f.Margin.Top + gap, f.Margin.Right, f.Margin.Bottom) : new Thickness(f.Margin.Left + gap, f.Margin.Top, f.Margin.Right, f.Margin.Bottom); p.Children.Add(f); } return p;
    }
    /// Columns in a row: a number is a share of the width, null takes what it needs, and negative is an exact width.
    public static Grid Cols(params (double? Width, UIElement? Kid)[] c)
    {
        var g = new Grid(); for (var i = 0; i < c.Length; i++) { g.ColumnDefinitions.Add(new ColumnDefinition { Width = c[i].Width switch { null => GridLength.Auto, < 0 => new GridLength(-c[i].Width!.Value), _ => new GridLength(c[i].Width!.Value, GridUnitType.Star) } }); if (c[i].Kid is { } k) { Grid.SetColumn(k, i); g.Children.Add(k); } } return g;
    }
    public static Grid Rows(params (double? Height, UIElement? Kid)[] c)
    {
        var g = new Grid(); for (var i = 0; i < c.Length; i++) { g.RowDefinitions.Add(new RowDefinition { Height = c[i].Height switch { null => GridLength.Auto, < 0 => new GridLength(-c[i].Height!.Value), _ => new GridLength(c[i].Height!.Value, GridUnitType.Star) } }); if (c[i].Kid is { } k) { Grid.SetRow(k, i); g.Children.Add(k); } } return g;
    }
    public static Border Box(UIElement? kid, Brush? back = null, Thickness? pad = null) => new() { Child = kid, Background = back, Padding = pad ?? default };
    public static T Pad<T>(this T e, double left = 0, double top = 0, double right = 0, double bottom = 0) where T : FrameworkElement { e.Margin = new Thickness(left, top, right, bottom); return e; }
    public static T Also<T>(this T e, Action<T> f) { f(e); return e; }
    public static T At<T>(this T e, HorizontalAlignment h, VerticalAlignment v = VerticalAlignment.Center) where T : FrameworkElement { e.HorizontalAlignment = h; e.VerticalAlignment = v; return e; }
    public static T Ink<T>(this T e, Brush b) where T : FrameworkElement { System.Windows.Documents.TextElement.SetForeground(e, b); return e; }
    public static Tap Link(string t, Action go, double size = 14, Brush? color = null) => new(T(t, size, Cut.Bold, color ?? Look.Hot, 1), go, t, color == null ? Look.Ink : null);
    /// A quiet text button in whatever colour surrounds it.
    public static Tap Word(string t, Action go, double size = 15, Cut cut = Cut.Bold, string? tip = null, Brush? hover = null) => new(T(t, size, cut, null, 1), go, t, hover, tip);
    /// The one kind of solid button: flat, square, in the text colour.
    public static Tap Solid(string t, Action go, double size = 14, Brush? fill = null, Brush? text = null, bool on = true)
    {
        fill ??= Look.Ink; text ??= Look.Paper; var label = T(t, size, Cut.Bold, on ? text : null, 1, on ? 1 : 0.75); var b = new Border { Child = label, Padding = new Thickness(size * 1.15, size * 0.45, size * 1.15, size * 0.55), Background = on ? fill : Brushes.Transparent };
        UIElement face = b; if (!on) { var r = new System.Windows.Shapes.Rectangle { StrokeThickness = 1.5, StrokeDashArray = [3, 2], Opacity = 0.4 }; r.SetBinding(System.Windows.Shapes.Shape.StrokeProperty, new System.Windows.Data.Binding("Foreground") { Source = label }); var g = new Grid(); g.Children.Add(r); g.Children.Add(b); face = g; }
        return new Tap(face, go, t) { IsEnabled = on, Opacity = 1, Cursor = on ? Cursors.Hand : Cursors.Arrow };
    }
    public static FrameworkElement Cover(string? id, double? size = null)
    {
        var im = Sleeve.Image(id); FrameworkElement f = im == null ? new Border { Background = Look.Rule } : new Image { Source = im, Stretch = Stretch.Fill }.Also(i => RenderOptions.SetBitmapScalingMode(i, BitmapScalingMode.HighQuality));
        if (size is { } s) { f.Width = s; f.Height = s; return f; } return new Square { Child = f };
    }
    public static FrameworkElement Quad(Engine e, Playlist l, double size)
    {
        var a = l.Tracks.Select(t => e.Track(t)?.AlbumId).OfType<string>().Distinct().Take(4).ToArray(); if (a.Length < 4) return Cover(a.FirstOrDefault(), size);
        var g = new System.Windows.Controls.Primitives.UniformGrid { Rows = 2, Columns = 2, Width = size, Height = size }; foreach (var x in a) g.Children.Add(Cover(x, size / 2)); return g;
    }
    public static ScrollViewer Scroll(UIElement kid) => new() { Content = kid, VerticalScrollBarVisibility = ScrollBarVisibility.Auto, HorizontalScrollBarVisibility = ScrollBarVisibility.Disabled, Focusable = false, PanningMode = PanningMode.VerticalOnly };
    /// A text field drawn by its surroundings: no frame of its own, and a hint until something is typed.
    public static Grid Field(string hint, out TextBox box, double size = 15, Brush? color = null, bool many = false, Cut cut = Cut.Plain)
    {
        var b = box = new TextBox { FontSize = size, FontFamily = cut == Cut.Show ? Look.Show : Look.Text, FontWeight = cut == Cut.Show ? FontWeights.Black : FontWeights.Medium, Background = Brushes.Transparent, BorderThickness = default, Padding = default, TextWrapping = many ? TextWrapping.Wrap : TextWrapping.NoWrap, VerticalContentAlignment = VerticalAlignment.Center, Foreground = color ?? Look.Ink, CaretBrush = color ?? Look.Ink, FocusVisualStyle = null }; System.Windows.Automation.AutomationProperties.SetName(b, hint);
        var h = T(hint, size, Cut.Plain, color ?? Look.Soft, 1, color == null ? 1 : 0.65); h.IsHitTestVisible = false; h.Margin = new Thickness(3, 0, 0, 0); h.VerticalAlignment = many ? VerticalAlignment.Top : VerticalAlignment.Center; b.TextChanged += (_, _) => h.Visibility = b.Text.Length == 0 ? Visibility.Visible : Visibility.Collapsed; var g = new Grid(); g.Children.Add(h); g.Children.Add(b); return g;
    }
    public static WrapPanel Wrap(double dx, double dy, IEnumerable<FrameworkElement> kids) { var p = new WrapPanel { Margin = new Thickness(0, 0, -dx, -dy) }; foreach (var k in kids) { k.Margin = new Thickness(0, 0, dx, dy); p.Children.Add(k); } return p; }
}
/// Keeps its child square, as wide as there's room for.
sealed class Square : Decorator
{
    protected override Size MeasureOverride(Size s) { var w = double.IsInfinity(s.Width) ? double.IsInfinity(s.Height) ? 100 : s.Height : s.Width; Child?.Measure(new Size(w, w)); return new Size(w, w); }
    protected override Size ArrangeOverride(Size s) { var w = s.Width; Child?.Arrange(new Rect(0, 0, w, w)); return new Size(w, w); }
}
/// As many equal columns as fit, each at least so wide.
sealed class Tiles : Panel
{
    readonly double min, max, dx, dy; readonly int least; public Tiles(double min, double max = 9999, double dx = 18, double dy = 20, int least = 1) { this.min = min; this.max = max; this.dx = dx; this.dy = dy; this.least = least; }
    (int, double) Plan(double w) { var n = Math.Max(least, (int)((w + dx) / (min + dx))); return (n, Math.Min(max, (w - dx * (n - 1)) / n)); }
    protected override Size MeasureOverride(Size s) { var w = double.IsInfinity(s.Width) ? 800 : s.Width; var (n, c) = Plan(w); double y = 0, h = 0; for (var i = 0; i < InternalChildren.Count; i++) { if (i > 0 && i % n == 0) { y += h + dy; h = 0; } InternalChildren[i].Measure(new Size(Math.Max(1, c), double.PositiveInfinity)); h = Math.Max(h, InternalChildren[i].DesiredSize.Height); } return new Size(w, y + h); }
    protected override Size ArrangeOverride(Size s)
    {
        var (n, c) = Plan(s.Width); double y = 0; for (var i = 0; i < InternalChildren.Count; i += n) { var row = Enumerable.Range(i, Math.Min(n, InternalChildren.Count - i)).Select(k => InternalChildren[k]).ToArray(); var h = row.Max(k => k.DesiredSize.Height); for (var k = 0; k < row.Length; k++) row[k].Arrange(new Rect(k * (c + dx), y, Math.Max(1, c), h)); y += h + dy; } return s;
    }
}

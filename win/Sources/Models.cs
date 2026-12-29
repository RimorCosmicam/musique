using System.Diagnostics;
using System.IO;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace Musique;

record Track
{
    public string Id { get; init; } = ""; public string AlbumId { get; init; } = ""; public double N { get; init; } public string Title { get; init; } = ""; public string Status { get; init; } = "";
    public int Plays { get; init; } public int Skips { get; init; } public int Rating { get; set; }
    public double? Duration { get; init; } public double? Bpm { get; init; } public string? Key { get; init; } public string? Meter { get; init; } public string? About { get; init; } public string[]? Insts { get; init; }
    public bool? Drums { get; init; } public double? ReadyAt { get; init; } public double? Last { get; init; } public int? Keys { get; init; } public bool? KeysFailed { get; init; } public bool? Open { get; init; } public string? Replaces { get; init; }
    [JsonIgnore] public bool Ready => Status == "ready";
    [JsonIgnore] public bool Fresh => Ready && Plays == 0 && Skips == 0 && Last == null && Rating != -1;
    [JsonIgnore] public string[] Instruments => (Insts ?? []).Select(i => i.Replace('_', ' ')).ToArray();
}
record Album { public string Id { get; init; } = ""; public string Title { get; init; } = ""; public string Artist { get; init; } = ""; public string Genre { get; init; } = ""; public string About { get; init; } = ""; public string[] Palette { get; init; } = []; public double At { get; init; } public string? Band { get; init; } }
record Playlist { public string Id { get; init; } = ""; public string By { get; init; } = ""; public string Name { get; init; } = ""; public string About { get; init; } = ""; public string[] Tracks { get; init; } = []; }
record ChatLine { public string Who { get; init; } = ""; public string Text { get; init; } = ""; public string? Did { get; init; } public double At { get; init; } }
record Job
{
    public string Id { get; init; } = ""; public string Kind { get; init; } = ""; public string? Genre { get; init; } public string? Brief { get; init; } public string? Artist { get; init; } public string Stage { get; init; } = ""; public string? TrackId { get; init; } public int Notes { get; init; } public string Code { get; init; } = "";
    [JsonIgnore] public string Progress => Stage == "recording" ? "recording the instruments" : Kind == "album" ? "planning the album and its sleeve" : Kind == "playlists" ? "choosing playlists" : Notes > 0 ? $"{Notes} notes so far" : "thinking it through";
}
record Usage { public record W { public double Used { get; init; } public double ResetsAt { get; init; } } public W? Five { get; init; } public W? Week { get; init; } public double? Now { get; init; } }
record Prefs { public string[] Genres { get; init; } = []; public bool Onboarded { get; init; } public string Model { get; init; } = "opus"; public int Ahead { get; init; } public double Cap { get; init; } public double Budget { get; init; } public bool Paused { get; init; } }
record Auth { public bool Installed { get; init; } public bool SignedIn { get; init; } public string? Account { get; init; } public string? Plan { get; init; } public string? Step { get; init; } public string Problem { get; init; } = ""; public bool Plans { get; init; } }
record Pending { public record Question { public string Q { get; init; } = ""; public string[] Options { get; init; } = []; } public string Id { get; init; } = ""; public string Kind { get; init; } = ""; public string? Request { get; init; } public string? Artist { get; init; } public Question[] Questions { get; init; } = []; }
record Genre { public string Group { get; init; } = ""; public string Name { get; init; } = ""; public string About { get; init; } = ""; }
record Library
{
    public Prefs Settings { get; init; } = new(); public string Taste { get; init; } = ""; public Usage? Usage { get; init; } public Album[] Albums { get; init; } = []; public Track[] Tracks { get; init; } = []; public Playlist[] Playlists { get; init; } = []; public ChatLine[] Chat { get; init; } = [];
    public Pending? Pending { get; init; } public Auth Auth { get; init; } = new(); public double Spent { get; init; } public string? Why { get; init; } public double Until { get; init; } public string Note { get; init; } = ""; public Job[] Jobs { get; init; } = []; public Genre[] Genres { get; init; } = [];
}
record Timeline
{
    public record Section { public string Name { get; init; } = ""; public double T { get; init; } public double Bars { get; init; } }
    public record Part { public string Id { get; init; } = ""; public string Inst { get; init; } = ""; public bool Drum { get; init; } public double?[][] Notes { get; init; } = []; }
    public double Duration { get; init; } public Section[] Sections { get; init; } = []; public Part[] Tracks { get; init; } = [];
}
/// The keys made for a track when it was written: a lane part for each number of keys, and the special keys.
record Chart { public int Version { get; init; } public double[] Special { get; init; } = []; public Dictionary<string, double[][]> Keys { get; init; } = []; }

static class Json
{
    public static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web);
    public static T? Read<T>(string text) => JsonSerializer.Deserialize<T>(text, Web);
    public static T? File<T>(string path) where T : class { try { return Read<T>(System.IO.File.ReadAllText(path)); } catch { return null; } }
}
static class Paths
{
    public static readonly string Home = AppContext.BaseDirectory, Root = Path.Combine(Home, "engine"), Node = Path.Combine(Home, "node.exe");
    /// The library lives with the person's files, so replacing the app never touches it.
    public static readonly string Data = Environment.GetEnvironmentVariable("MUSIQUE_DATA") ?? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Musique");
    public static readonly bool Shared = !File.Exists(Path.Combine(Home, "personal"));
    public static string Track(string id, string file) => Path.Combine(Data, "tracks", id, file);
    public static string Cover(string id) => Path.Combine(Data, "covers", id + ".svg");
}
/// What the app remembers by itself, such as the volume and the queue.
static class Keep
{
    static readonly string file = Path.Combine(Paths.Data, "window.json");
    static readonly Dictionary<string, JsonElement> all = Json.File<Dictionary<string, JsonElement>>(file) ?? [];
    public static T Get<T>(string k, T other) { try { return all.TryGetValue(k, out var v) ? v.Deserialize<T>() ?? other : other; } catch { return other; } }
    public static void Set<T>(string k, T v)
    {
        if (Entry.Testing) return; all[k] = JsonSerializer.SerializeToElement(v);
        try { Directory.CreateDirectory(Paths.Data); File.WriteAllText(file + ".tmp", JsonSerializer.Serialize(all)); File.Move(file + ".tmp", file, true); } catch (Exception e) { Debug.WriteLine(e); }
    }
}
static class Say
{
    public static string Clock(double? s) => s is not { } v || !double.IsFinite(v) ? "" : $"{(int)v / 60}:{(int)v % 60:00}";
    /// Genres are stored in lower case; this is how they're written out.
    public static string Named(string g) => g switch { "uk garage" => "UK garage", "idm" => "IDM", "r&b" => "R&B", "new orleans brass" => "New Orleans brass", "southeast asian" => "Southeast Asian", "" => "", _ => char.ToUpper(g[0]) + g[1..] };
    public static string Percent(double v) => (v * 100).ToString("0.0") + "%";
    public static string Money(double v) => "$" + v.ToString("0.00", System.Globalization.CultureInfo.InvariantCulture);
}

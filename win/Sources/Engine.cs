using System.Diagnostics;
using System.IO;
using System.Net.Http;
using System.Text;
using System.Text.Json;
using System.Windows.Threading;

namespace Musique;

record Band(string Name, Album[] Albums)
{
    public string? About => Albums.FirstOrDefault(a => !string.IsNullOrEmpty(a.Band))?.Band;
    public string Genres => string.Join(", ", Albums.Select(a => Say.Named(a.Genre)).Distinct());
}
/// The link to the writing engine: starts it when needed, follows its events, sends it requests. Everything here happens on the window's thread.
sealed class Engine
{
    public Library? Lib { get; private set; }
    public string? Trouble { get; private set; }
    public List<Job> Jobs { get; private set; } = [];
    /// The library changed. Jobs change several times a second while Claude writes, so they have their own event.
    public event Action? Changed, JobsChanged, Ready;
    public event Action<string>? Said;
    public static readonly string Port = Environment.GetEnvironmentVariable("MUSIQUE_PORT") ?? "4747";
    readonly HttpClient web = new() { BaseAddress = new Uri($"http://127.0.0.1:{Port}/"), Timeout = Timeout.InfiniteTimeSpan };
    Dictionary<string, Album> albums = []; Dictionary<string, Track> tracks = []; Process? process; bool leaving;

    public Track? Track(string? id) => id != null && tracks.TryGetValue(id, out var t) ? t : null;
    public Album? Album(string? id) => id != null && albums.TryGetValue(id, out var a) ? a : null;
    public Album? Of(Track? t) => Album(t?.AlbumId);
    public Track[] Songs(string album) => (Lib?.Tracks ?? []).Where(t => t.AlbumId == album).OrderBy(t => t.N).ToArray();
    public Track[] ReadyTracks => (Lib?.Tracks ?? []).Where(t => t.Ready).ToArray();
    public Track[] Fresh => ReadyTracks.Where(t => t.Fresh).OrderBy(t => t.ReadyAt ?? 0).ToArray();
    public Album[] Albums => (Lib?.Albums ?? []).OrderByDescending(a => a.At).ToArray();
    /// Newest first, and each band's albums newest first.
    public Band[] Bands => Albums.GroupBy(a => a.Artist).Select(g => new Band(g.Key, g.ToArray())).ToArray();
    public Band? Band(string? n) => n == null ? null : Bands.FirstOrDefault(b => b.Name == n);
    public Playlist[] Playlists
    {
        get
        {
            var r = ReadyTracks; Playlist Make(string n, string a, IEnumerable<Track> t) => new() { Id = "s:" + n, By = "smart", Name = n, About = a, Tracks = t.Select(x => x.Id).ToArray() };
            return [.. Lib?.Playlists ?? [], .. new[] { Make("Loved", "Everything you gave a heart", r.Where(t => t.Rating == 1)), Make("Most played", "What you keep coming back to", r.Where(t => t.Plays > 1).OrderByDescending(t => t.Plays)), Make("Not heard yet", "Written for you, waiting", Fresh) }.Where(p => p.Tracks.Length > 0)];
        }
    }
    public Job? JobFor(string track) => Jobs.FirstOrDefault(j => j.TrackId == track);

    public void Set(Library l)
    {
        albums = l.Albums.GroupBy(a => a.Id).ToDictionary(g => g.Key, g => g.First()); tracks = l.Tracks.GroupBy(t => t.Id).ToDictionary(g => g.Key, g => g.First());
        Lib = l; Jobs = [.. l.Jobs]; Changed?.Invoke(); JobsChanged?.Invoke();
    }
    public async Task Run()
    {
        var misses = 0;
        while (!leaving)
        {
            try
            {
                using var quiet = new CancellationTokenSource(); quiet.CancelAfter(TimeSpan.FromSeconds(60));
                using var res = await web.GetAsync("api/events", HttpCompletionOption.ResponseHeadersRead, quiet.Token); res.EnsureSuccessStatusCode();
                using var r = new StreamReader(await res.Content.ReadAsStreamAsync(quiet.Token)); var type = ""; misses = 0; if (Trouble != null) { Trouble = null; Changed?.Invoke(); }
                while (await r.ReadLineAsync(quiet.Token) is { } line)
                {
                    quiet.CancelAfter(TimeSpan.FromSeconds(60)); // the engine says something at least every 20 seconds
                    if (line.StartsWith("event: ")) type = line[7..]; else if (line.StartsWith("data: ")) Handle(type, line[6..]);
                }
            }
            catch (Exception e) when (e is HttpRequestException or IOException or OperationCanceledException) { misses++; }
            if (leaving) return; if (misses == 1) Start();
            if (misses == 40) { Trouble = "The writing engine isn't starting. Close Musique and open it again. If that doesn't help, install a fresh copy."; misses = 0; Changed?.Invoke(); }
            await Task.Delay(300);
        }
    }
    void Handle(string type, string data)
    {
        switch (type)
        {
            case "state": try { if (Json.Read<Library>(data) is { } l) Set(l); } catch (JsonException e) { Trouble = "The library couldn't be read: " + e.Message; Changed?.Invoke(); } break;
            case "job": if (Json.Read<Job>(data) is { } j) { var i = Jobs.FindIndex(x => x.Id == j.Id); if (i >= 0) Jobs[i] = j; else Jobs.Add(j); JobsChanged?.Invoke(); } break;
            case "ready": Ready?.Invoke(); break;
        }
    }
    void Start()
    {
        if (process is { HasExited: false }) return;
        var p = new ProcessStartInfo(Paths.Node) { WorkingDirectory = Paths.Root, UseShellExecute = false, CreateNoWindow = true }; p.ArgumentList.Add(Path.Combine(Paths.Root, "server", "index.mjs"));
        p.Environment["MUSIQUE_PARENT"] = Environment.ProcessId.ToString(); p.Environment["MUSIQUE_DATA"] = Paths.Data; p.Environment["PORT"] = Port; p.Environment["MUSIQUE_SHARED"] = Paths.Shared ? "1" : "0"; p.Environment["MUSIQUE_CODEC"] = Environment.ProcessPath!; p.Environment.Remove("NODE_OPTIONS");
        try { process = Process.Start(p); } catch (Exception e) when (e is System.ComponentModel.Win32Exception or IOException) { Trouble = "Part of Musique is missing. Install a fresh copy."; Changed?.Invoke(); }
    }
    /// Lets the engine finish what it's saving. If it doesn't, it's ended.
    public void Stop()
    {
        leaving = true; if (process is not { HasExited: false } p) return;
        try { using var c = new CancellationTokenSource(1500); var r = new HttpRequestMessage(HttpMethod.Post, "api/quit"); r.Headers.Add("x-musique", "1"); web.Send(r, c.Token); } catch { }
        if (!p.WaitForExit(2000)) try { p.Kill(true); } catch { }
    }
    public async Task<JsonElement?> Post(string path, object? body = null)
    {
        try
        {
            using var c = new CancellationTokenSource(TimeSpan.FromSeconds(400)); using var r = new HttpRequestMessage(HttpMethod.Post, "api/" + path) { Content = new StringContent(JsonSerializer.Serialize(body ?? new { }), Encoding.UTF8, "application/json") }; r.Headers.Add("x-musique", "1");
            using var res = await web.SendAsync(r, c.Token); var text = await res.Content.ReadAsStringAsync(c.Token); JsonElement j = default; try { j = JsonSerializer.Deserialize<JsonElement>(text); } catch (JsonException) { }
            if (res.IsSuccessStatusCode) return j;
            Tell(j.ValueKind == JsonValueKind.Object && j.TryGetProperty("error", out var e) ? e.GetString()! : "That didn't work"); return null;
        }
        catch (Exception e) when (e is HttpRequestException or IOException or OperationCanceledException) { if (!leaving) Tell("The writing engine isn't answering"); return null; }
    }
    public void Send(string path, object? body = null) => _ = Post(path, body);
    public void Tell(string m) => Said?.Invoke(m);
    public void Rate(Track t, int r)
    {
        var v = Track(t.Id)?.Rating == r ? 0 : r; if (Track(t.Id) is { } own) own.Rating = v; if (v == 1) Tell("Loved. Claude will take note"); Changed?.Invoke(); Send("rate", new { id = t.Id, rating = v });
    }
    public void Redo(Track t) { Send("redo", new { id = t.Id }); Tell(Stopped == null ? "Claude is writing a new song in its place" : "Saved. Claude writes it as soon as it can"); }
    public void More(Album a) { Send("more", new { album = a.Id }); Tell(Stopped == null ? $"Claude is writing another song for \"{a.Title}\"" : "Saved. Claude writes it as soon as it can"); }
    /// Deleting is for good, so it always asks first.
    static bool Sure(string what, string detail) => System.Windows.MessageBox.Show(App.Window, detail, what, System.Windows.MessageBoxButton.OKCancel, System.Windows.MessageBoxImage.Warning, System.Windows.MessageBoxResult.Cancel) == System.Windows.MessageBoxResult.OK;
    public void Delete(Track t) { if (Sure("Delete Song", $"Delete \"{t.Title}\"? {(Songs(t.AlbumId).Length == 1 ? $"It's the last song on \"{Of(t)?.Title}\", so the album goes too. " : "")}This can't be undone.")) Send("remove", new { id = t.Id }); }
    public void Delete(Album a) { var n = Songs(a.Id).Length; if (Sure("Delete Album", $"Delete \"{a.Title}\" and its {(n == 1 ? "song" : $"{n} songs")}? This can't be undone.")) Send("remove", new { album = a.Id }); }
    public void Write(Track t) { Send("write", new { id = t.Id }); Tell($"\"{t.Title}\" is next in line"); }
    public void Add(string track, string? list) { if (list == null) Send("playlist", new { add = track }); else Send("playlist", new { id = list, add = track }); Tell("Added"); }

    /// What to tell the listener when Claude isn't writing, and what they can do about it.
    public (string Text, string? Action)? Stopped
    {
        get
        {
            if (Lib is not { Why: { } why } l) return null; string At(double? ms) => DateTimeOffset.FromUnixTimeMilliseconds((long)(ms ?? 0)).LocalDateTime.ToShortTimeString();
            return why switch
            {
                "paused" => ("Writing is paused.", "Resume"),
                "limit" => ($"Your 5-hour limit is used up. Claude starts writing again at {At(l.Until)}; everything here still plays.", null),
                "week" => ("Your weekly limit is nearly used up, so Claude has stopped writing. Everything here still plays.", null),
                "cap" => ($"Claude has used the share of your 5-hour limit you allowed. It carries on at {At(l.Usage?.Five?.ResetsAt)}.", "Settings"),
                "signin" => ("You're signed out of Claude, so nothing new is being written.", "Sign In"),
                "budget" => ($"Today's budget of {Say.Money(l.Settings.Budget)} is used up. Claude carries on tomorrow; everything here still plays.", "Settings"),
                "retry" => ($"Something went wrong and Claude will try again shortly. {l.Note}", null),
                _ => null
            };
        }
    }
}

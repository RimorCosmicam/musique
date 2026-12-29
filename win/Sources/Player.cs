using System.IO;
using System.Runtime.InteropServices.WindowsRuntime;
using System.Windows.Interop;
using System.Windows.Threading;
using Windows.Media;
using Windows.Storage.Streams;

namespace Musique;

/// Plays finished tracks from disk, keeps the queue, and answers media keys and Windows' own media controls.
sealed class Player
{
    readonly Engine engine; readonly Deck deck = new(); readonly DispatcherTimer timer; Listening? listening; SystemMediaTransportControls? system;
    List<string> queue = []; int index; bool mix, fresh, counted = true, want, shuffle = Keep.Get("shuffle", false); double volume = Keep.Get("volume", 0.85), start; int load; string? loaded; (string Id, Task<short[]> Sound)? upcoming; int saved;
    /// The track, the queue or whether it's playing changed. Where it is in the song isn't announced; ask for Time.
    public event Action? Changed;
    /// Set while the keys are being played: the player stays quiet, and anything that would start it pauses the game instead.
    public Action? Held;
    public Timeline? Timeline { get; private set; }
    /// Where a drag on a timeline is pointing. The music carries on until the drag ends, then jumps there.
    public double? Scrub { get; private set; } string? scrubbing;

    public Player(Engine e)
    {
        engine = e; deck.Volume = Level; timer = new DispatcherTimer(TimeSpan.FromMilliseconds(40), DispatcherPriority.Normal, (_, _) => Tick(), Dispatcher.CurrentDispatcher); timer.Stop();
        e.Ready += () => { if (mix) Extend(); if (Track == null) Prepare(); }; e.Changed += Tidy;
    }
    float Level => Entry.Testing ? 0 : (float)(volume * volume);
    public string? Id => index >= 0 && index < queue.Count ? queue[index] : null;
    public Track? Track => engine.Track(Id);
    public bool Playing => want;
    public double Time => loaded == Id && loaded != null ? deck.Time : start;
    public double Length => loaded == Id && deck.Frames > 0 ? deck.Length : Math.Max(1, Track?.Duration ?? 1);
    public string[] Next => queue.Skip(index + 1).ToArray();
    public int Index => index;
    public Deck Deck => deck;
    public double Volume { get => volume; set { volume = Math.Clamp(value, 0, 1); deck.Volume = Level; Keep.Set("volume", volume); Changed?.Invoke(); } }
    public bool Shuffle { get => shuffle; set { shuffle = value; Keep.Set("shuffle", value); if (value && index + 1 < queue.Count) { var rest = queue.Skip(index + 1).ToArray(); Random.Shared.Shuffle(rest); queue = [.. queue.Take(index + 1), .. rest]; } Changed?.Invoke(); } }

    public void ScrubTo(double t) { if (Scrub == null) { if (scrubbing != null) return; scrubbing = Id; } Scrub = scrubbing == Id ? Math.Clamp(t, 0, Math.Max(0, Length - 0.2)) : null; Changed?.Invoke(); }
    public void ScrubEnd() { if (Scrub is { } s && scrubbing == Id) Seek(s); ScrubCancel(); }
    public void ScrubCancel() { var had = Scrub != null; Scrub = null; scrubbing = null; if (had) Changed?.Invoke(); }

    /// Puts something new on the deck, ready to play.
    void Prepare() { var q = (engine.Fresh.Length == 0 ? Favourites : engine.Fresh).Select(t => t.Id).ToList(); if (q.Count == 0) return; queue = q; index = 0; mix = true; fresh = false; Load(false); }
    public void Restore()
    {
        var all = Keep.Get("queue", Array.Empty<string>()); var i = Keep.Get("index", 0); if (i < 0 || i >= all.Length || engine.Track(all[i])?.Ready != true) { Prepare(); return; }
        var now = all[i]; queue = all.Where(t => engine.Track(t)?.Ready == true).ToList(); index = Math.Max(0, queue.IndexOf(now)); mix = Keep.Get("mix", false); fresh = Keep.Get("new", false); Load(false, Keep.Get("at", 0.0));
    }
    void Save() { if (Entry.Testing) return; var cut = Math.Max(0, index - 100); Keep.Set("queue", queue.Skip(cut).ToArray()); Keep.Set("index", index - cut); Keep.Set("at", Time); Keep.Set("mix", mix); Keep.Set("new", fresh); }

    async void Load(bool play = true, double from = 0)
    {
        if (Id is not { } id) return; var mine = ++load; want = play; start = from; counted = false; deck.Pause(); loaded = null; ScrubCancel(); Timeline = Json.File<Timeline>(Paths.Track(id, "timeline.json")); Changed?.Invoke();
        try
        {
            var x = await (upcoming is { } u && u.Id == id ? u.Sound : Open(id)); if (mine != load) return;
            deck.Load(x); deck.Seek(start); loaded = id; upcoming = null; if (want) Go(); if (Next.FirstOrDefault() is { } n) upcoming = (n, Open(n)); timer.Start(); Info(); Save(); Changed?.Invoke();
        }
        catch (Exception e) { if (mine != load) return; want = false; upcoming = null; engine.Tell($"Couldn't open \"{Track?.Title ?? "that track"}\""); if (Entry.Testing) Console.Error.WriteLine(e); Changed?.Invoke(); }
    }
    static Task<short[]> Open(string id) => Task.Run(() => Pcm.Load(Paths.Track(id, "audio.m4a")));
    void Go() { deck.Volume = Level; deck.Play(); if (Deck.NoSpeakers != null && !Entry.Testing) engine.Tell("No speakers or headphones found"); }
    void Tick()
    {
        if (deck.Lost) deck.Reopen(); if (!want || loaded == null || Track is not { } t) return; var now = Time;
        if (!counted && now > Length * 0.6) { counted = true; engine.Send("played", new { id = t.Id, done = true }); }
        if ((int)now % 5 == 0 && (int)now != saved) { saved = (int)now; Save(); Info(); } if (deck.Ended) Skip(true);
    }
    /// Every song that was started is reported once: finished, skipped early, or left partway, so it never comes back as unheard.
    void Leave(bool ended = false) { if (!counted && Track is { } t && (ended || Time > 2)) engine.Send("played", new { id = t.Id, done = ended ? true : Time < Length * 0.35 ? false : (bool?)null }); counted = true; }

    public void Play(IEnumerable<string> ids, string? first = null, bool mixed = false, bool only = false)
    {
        if (Held is { } h) { h(); return; } var q = ids.Where(i => engine.Track(i)?.Ready == true).ToList(); if (q.Count == 0) { engine.Tell("Nothing written here yet"); return; }
        Leave(); var at = first == null ? 0 : Math.Max(0, q.IndexOf(first)); if (shuffle && !mixed && q.Count > 1) { var a = q.ToArray(); Random.Shared.Shuffle(a); if (first != null) { var f = q[at]; a = [f, .. a.Where(x => x != f)]; } q = [.. a]; at = 0; }
        queue = q; index = at; mix = mixed; fresh = only; Load();
    }
    Track[] Favourites => engine.ReadyTracks.Where(t => t.Rating != -1).OrderByDescending(t => t.Rating).ThenBy(t => t.Last ?? 0).ToArray();
    public void StartMix() { var f = engine.Fresh; Play((f.Length == 0 ? Favourites : f).Select(t => t.Id), null, true); }
    /// Only what hasn't been heard, each song once. New ones join as they're written, and then it stops. A song already playing carries on.
    public void PlayNew()
    {
        if (Held is { } h) { h(); return; } var f = engine.Fresh.Select(t => t.Id).ToList(); if (Id is not { } id || !f.Contains(id) || loaded != id) { Play(f, null, true, true); return; }
        queue = [id, .. f.Where(i => i != id)]; index = 0; mix = fresh = true; upcoming = null; if (want) { Save(); Changed?.Invoke(); } else Toggle();
    }
    /// Songs deleted from the library leave the queue. One that was regenerated is followed by its replacement, in the same place.
    void Tidy()
    {
        if (queue.Count == 0 || queue.All(i => engine.Track(i) != null)) return; var made = engine.ReadyTracks.Where(t => t.Replaces != null).GroupBy(t => t.Replaces!).ToDictionary(g => g.Key, g => g.First().Id);
        var was = Id; var now = queue.Select(i => engine.Track(i) != null ? i : made.GetValueOrDefault(i)).ToList(); var here = index < now.Count ? now[index] : null; var at = now.Take(index).Count(i => i != null);
        queue = now.OfType<string>().ToList(); index = at; upcoming = null; if (here == was) { Save(); Changed?.Invoke(); return; }
        counted = true; if (Id != null) { Load(want && Held == null); return; } load++; deck.Pause(); loaded = null; want = false; Timeline = null; queue = []; index = 0; Prepare(); Info(); Changed?.Invoke();
    }
    void Extend()
    {
        var have = queue.Skip(Math.Max(0, index - 20)).ToHashSet(); var more = engine.Fresh.Select(t => t.Id).Where(i => !have.Contains(i)).ToList();
        if (more.Count == 0 && !fresh && index >= queue.Count - 1) { var recent = queue.TakeLast(Math.Max(1, Math.Min(8, engine.ReadyTracks.Length - 1))).ToHashSet(); more = Favourites.Select(t => t.Id).Where(i => !recent.Contains(i)).Take(5).ToList(); }
        queue.AddRange(more);
    }
    public void Toggle()
    {
        if (Held is { } h) { h(); return; } if (Track == null) { StartMix(); return; }
        if (want) { want = false; deck.Pause(); Save(); } else { want = true; if (loaded == Id && loaded != null) Go(); else if (loaded == null) Load(true, start); } Info(); Changed?.Invoke();
    }
    public void Skip(bool auto = false)
    {
        if (Held is { } h) { h(); return; } Leave(auto); Extend();
        if (index + 1 < queue.Count) { index++; Load(); } else { deck.Pause(); deck.Seek(0); want = false; Info(); engine.Tell(fresh ? "That's everything new. Claude is writing more" : "That's everything written so far"); Changed?.Invoke(); }
    }
    public void Back() { if (Held is { } h) { h(); return; } if (Time > 4 || index == 0) Seek(0); else { Leave(); index--; Load(); } }
    public void Jump(int i) { if (Held is { } h) { h(); return; } if (i < 0 || i >= queue.Count) return; Leave(); index = i; Load(); }
    public void Seek(double t) { t = Math.Clamp(t, 0, Math.Max(0, Length - 0.2)); start = t; if (loaded == Id) deck.Seek(t); Info(); Changed?.Invoke(); }
    public void PlayNext(string id) { if (Track == null) { Play([id]); return; } queue.Insert(index + 1, id); upcoming = null; engine.Tell("Playing next"); Save(); Changed?.Invoke(); }
    public void PlayLast(string id) { if (Track == null) { Play([id]); return; } queue.Add(id); engine.Tell("Added to up next"); Save(); Changed?.Invoke(); }
    public void Dislike() { if (Track is not { } t) return; var was = t.Rating; engine.Rate(t, -1); if (was != -1) Skip(); }
    /// Puts a track in place without playing it.
    public void Cue(string id, double at) { queue = [id, .. engine.ReadyTracks.Select(t => t.Id).Where(i => i != id)]; index = 0; Load(false, at); counted = true; }
    public void Close() { Save(); load++; deck.Dispose(); timer.Stop(); }

    public void Remote(IntPtr window)
    {
        try { listening = new Listening(() => App.Do(() => deck.Reopen())); } catch { }
        try
        {
            var s = system = SystemMediaTransportControlsInterop.GetForWindow(window); s.IsPlayEnabled = s.IsPauseEnabled = s.IsNextEnabled = s.IsPreviousEnabled = true;
            s.ButtonPressed += (_, e) => App.Do(() => { switch (e.Button) { case SystemMediaTransportControlsButton.Play: if (!want) Toggle(); break; case SystemMediaTransportControlsButton.Pause: if (want) Toggle(); break; case SystemMediaTransportControlsButton.Next: Skip(); break; case SystemMediaTransportControlsButton.Previous: Back(); break; } });
            s.PlaybackPositionChangeRequested += (_, e) => App.Do(() => Seek(e.RequestedPlaybackPosition.TotalSeconds)); Info();
        }
        catch (Exception e) { System.Diagnostics.Debug.WriteLine(e); }
    }
    string? pictured;
    void Info()
    {
        if (system is not { } s || Entry.Testing) return; if (Track is not { } t || engine.Of(t) is not { } a) { s.IsEnabled = false; return; } s.IsEnabled = true; s.PlaybackStatus = want ? MediaPlaybackStatus.Playing : MediaPlaybackStatus.Paused;
        s.UpdateTimelineProperties(new SystemMediaTransportControlsTimelineProperties { StartTime = TimeSpan.Zero, MinSeekTime = TimeSpan.Zero, Position = TimeSpan.FromSeconds(Math.Max(0, Time)), MaxSeekTime = TimeSpan.FromSeconds(Length), EndTime = TimeSpan.FromSeconds(Length) });
        if (pictured == t.Id) return; pictured = t.Id; var d = s.DisplayUpdater; d.Type = MediaPlaybackType.Music; d.MusicProperties.Title = t.Title; d.MusicProperties.Artist = a.Artist; d.MusicProperties.AlbumTitle = a.Title;
        if (Sleeve.Image(a.Id) is { } im) { var png = new System.Windows.Media.Imaging.PngBitmapEncoder(); png.Frames.Add(System.Windows.Media.Imaging.BitmapFrame.Create(im)); var m = new MemoryStream(); png.Save(m); m.Position = 0; d.Thumbnail = RandomAccessStreamReference.CreateFromStream(m.AsRandomAccessStream()); } d.Update();
    }
}

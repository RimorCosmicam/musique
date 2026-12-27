using System.Diagnostics;
using System.IO;
using System.Text;
using NAudio.CoreAudioApi;
using NAudio.Wave;

namespace Musique;

/// A finished recording, opened out in memory so it can start, stop and jump on the exact sample.
static class Pcm
{
    public const int Rate = 44100;
    public static short[] Load(string file)
    {
        var (skip, real) = Span(file);
        using var r = new MediaFoundationReader(file, new MediaFoundationReader.MediaFoundationReaderSettings { RequestFloatOutput = false });
        if (r.WaveFormat.SampleRate != Rate || r.WaveFormat.Channels != 2 || r.WaveFormat.BitsPerSample != 16) throw new InvalidDataException("Not a Musique recording");
        using var m = new MemoryStream((int)Math.Min(int.MaxValue / 2, r.Length + 65536)); r.CopyTo(m); var from = Math.Min(m.Length, skip * 4); var n = Math.Min(m.Length - from, real == long.MaxValue ? long.MaxValue : real * 4) & ~3L;
        var x = new short[n / 2]; Buffer.BlockCopy(m.GetBuffer(), (int)from, x, 0, (int)n); return x;
    }
    /// Recordings made on a Mac start with a run-in that Windows doesn't skip by itself.
    static (long, long) Span(string file)
    {
        var b = File.ReadAllBytes(file); var i = b.AsSpan().IndexOf("iTunSMPB"u8); if (i < 0) return (0, long.MaxValue);
        var m = System.Text.RegularExpressions.Regex.Match(Encoding.Latin1.GetString(b, i, Math.Min(120, b.Length - i)), " [0-9A-F]{8} ([0-9A-F]{8}) [0-9A-F]{8} ([0-9A-F]{16})"); return m.Success ? (Convert.ToInt64(m.Groups[1].Value, 16), Convert.ToInt64(m.Groups[2].Value, 16)) : (0, long.MaxValue);
    }
}

/// Plays one or two recordings that belong together, and knows where in them the listener is hearing.
/// Both are mixed here, sample by sample, so they can't drift apart.
sealed class Deck : ISampleProvider, IDisposable
{
    interface IOut : IDisposable { long Heard { get; } bool Dead { get; } }
    public WaveFormat WaveFormat { get; } = WaveFormat.CreateIeeeFloatWaveFormat(Pcm.Rate, 2);
    readonly object gate = new(); readonly List<(long Out, long Song)> marks = []; short[][] parts = []; float[] now = [], want = [], step = []; long at, open, made; bool on; float volume = 1; IOut? device;
    /// Tests run without speakers, on the computer's own clock.
    public static bool Mute;
    public static string? NoSpeakers;
    public int Overruns;

    public long Frames => parts.Length == 0 ? 0 : parts[0].Length / 2;
    public double Length => Frames / (double)Pcm.Rate;
    public bool Playing => on;
    public float Volume { get => volume; set => volume = value; }
    public float Level(int part) { lock (gate) return part < now.Length ? now[part] : 0; }
    public void Load(params short[][] p) { lock (gate) { parts = p; now = p.Select(_ => 1f).ToArray(); want = [.. now]; step = p.Select(_ => 1f).ToArray(); at = open = 0; Mark(); } }
    void Mark() { marks.Add((made, at)); while (marks.Count > 40) marks.RemoveAt(0); }

    /// Where the listener is, in seconds. Sound takes a moment to come out, and that's taken off. Before a count-in ends it's earlier than the start.
    public double Time { get { lock (gate) { if (!on || device == null) return at / (double)Pcm.Rate; var h = device.Heard; var m = marks[0]; foreach (var k in marks) if (k.Out <= h) m = k; return Math.Min(Frames, m.Song + h - m.Out) / (double)Pcm.Rate; } } }
    public bool Ended => on && Frames > 0 && Time >= Length - 0.001;
    public void Seek(double t) { lock (gate) { at = open = (long)(Math.Clamp(t, 0, Math.Max(0, Length)) * Pcm.Rate); Mark(); } }
    /// Starts from where it stands, after a silent lead for a count-in.
    public void Play(double lead = 0)
    {
        lock (gate) { if (on) return; open = Math.Max(0, at); at = open - (long)(lead * Pcm.Rate); made = 0; marks.Clear(); Mark(); }
        device?.Dispose(); device = null; IOut d; try { d = Mute ? new Silent(this) : new Speakers(this); if (!Mute) NoSpeakers = null; } catch (Exception e) { NoSpeakers = e.Message; d = new Silent(this); } device = d; on = true;
    }
    public void Pause() { if (!on) return; var t = Time; on = false; device?.Dispose(); device = null; lock (gate) { at = (long)(Math.Max(open / (double)Pcm.Rate, t) * Pcm.Rate); } }
    /// The speakers went away or changed: carry on through whichever are there now.
    public void Reopen() { if (on) { Pause(); Play(); } }
    public bool Lost => on && device?.Dead == true;
    public void Fade(int part, float to, double seconds) { lock (gate) if (part < want.Length) { want[part] = to; step[part] = (float)(1 / Math.Max(1, seconds * Pcm.Rate)); } }
    public int Read(float[] buffer, int offset, int count)
    {
        lock (gate)
        {
            var n = count / 2; var v = volume / 32768f; var len = Frames;
            for (var i = 0; i < n; i++, at++)
            {
                float l = 0, r = 0; if (at >= open && at < len) for (var p = 0; p < parts.Length; p++) { var g = now[p]; if (g != want[p]) now[p] = g = g < want[p] ? Math.Min(want[p], g + step[p]) : Math.Max(want[p], g - step[p]); var x = parts[p]; var k = at * 2; if (k + 1 < x.Length) { l += x[k] * g; r += x[k + 1] * g; } }
                buffer[offset + 2 * i] = l * v; buffer[offset + 2 * i + 1] = r * v;
            }
            made += n; return count;
        }
    }
    public void Dispose() { on = false; device?.Dispose(); device = null; }

    sealed class Speakers : IOut
    {
        readonly WasapiOut o; volatile bool dead;
        public Speakers(Deck d) { o = new WasapiOut(AudioClientShareMode.Shared, true, 60); try { o.PlaybackStopped += (_, e) => dead = e.Exception != null; o.Init(d); o.Play(); } catch { o.Dispose(); throw; } }
        public long Heard { get { try { return o.GetPosition() / o.OutputWaveFormat.BlockAlign * Pcm.Rate / o.OutputWaveFormat.SampleRate; } catch { dead = true; return 0; } } }
        public bool Dead => dead;
        public void Dispose() { try { o.Dispose(); } catch { } }
    }
    /// Keeps time and reads the music as speakers would, without making a sound.
    sealed class Silent : IOut
    {
        const int Ahead = Pcm.Rate * 6 / 100; readonly Stopwatch w = Stopwatch.StartNew(); readonly Thread t; volatile bool stop;
        public Silent(Deck d) { t = new Thread(() => { var b = new float[882]; long n = 0; while (!stop) { while (n < Heard + Ahead && !stop) { d.Read(b, 0, b.Length); n += b.Length / 2; } Thread.Sleep(5); } }) { IsBackground = true, Priority = ThreadPriority.AboveNormal }; t.Start(); }
        public long Heard => (long)(w.Elapsed.TotalSeconds * Pcm.Rate);
        public bool Dead => false;
        public void Dispose() { stop = true; }
    }
}
/// Notices when the default speakers change, such as when headphones are plugged in.
sealed class Listening : NAudio.CoreAudioApi.Interfaces.IMMNotificationClient
{
    readonly MMDeviceEnumerator all = new(); readonly Action changed;
    public Listening(Action changed) { this.changed = changed; all.RegisterEndpointNotificationCallback(this); }
    public void OnDefaultDeviceChanged(DataFlow flow, Role role, string id) { if (flow == DataFlow.Render && role == Role.Multimedia) changed(); }
    public void OnDeviceStateChanged(string id, DeviceState s) { }
    public void OnDeviceAdded(string id) { }
    public void OnDeviceRemoved(string id) { }
    public void OnPropertyValueChanged(string id, PropertyKey key) { }
}

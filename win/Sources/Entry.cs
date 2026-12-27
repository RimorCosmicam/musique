using System.Windows;
using System.Windows.Threading;

namespace Musique;

static class Entry
{
    /// Set for `--snapshots` and `--check`: nothing is heard, and nothing about this computer is remembered.
    public static bool Testing { get; private set; }
    static Mutex? only;
    [STAThread]
    static int Main(string[] a)
    {
        if (a.Length > 2 && a[0] is ("--encode" or "--decode")) return Codec.Run(a);
        NAudio.MediaFoundation.MediaFoundationApi.Startup(); Testing = a.Length > 0 && a[0] is ("--snapshots" or "--check");
        // One window at a time: opening Musique again brings the first one forward.
        using var show = new EventWaitHandle(false, EventResetMode.AutoReset, @"Local\Musique.Show"); if (!Testing) { only = new Mutex(true, @"Local\Musique", out var first); if (!first) { show.Set(); return 0; } }
        var app = new Application { ShutdownMode = ShutdownMode.OnExplicitShutdown }; Look.Start(); app.Resources.MergedDictionaries.Add(Theme.Make()); App.Start(); var code = 0;
        if (Testing) app.Dispatcher.BeginInvoke(async () => { try { code = a[0] == "--snapshots" ? await Check.Snapshots(a[1]) : await Check.Run(); } catch (Exception e) { Console.Error.WriteLine(e); code = 1; } App.Engine.Stop(); app.Shutdown(); });
        else
        {
            app.DispatcherUnhandledException += (_, e) => { e.Handled = true; Trace(e.Exception); App.Engine.Tell("Something went wrong there: " + e.Exception.Message); }; App.Window = new Shell(); App.Window.Show(); _ = App.Engine.Run(); void First() { if (App.Engine.Lib == null) return; App.Engine.Changed -= First; App.Player.Restore(); } App.Engine.Changed += First;
            var wait = ThreadPool.RegisterWaitForSingleObject(show, (_, _) => App.Do(() => { if (App.Window is { } w) { if (w.WindowState == WindowState.Minimized) w.WindowState = WindowState.Normal; w.Activate(); } }), null, -1, false);
        }
        app.Run(); App.Player.Close(); App.Engine.Stop(); return code;
    }
    static void Trace(Exception e) { try { System.IO.File.AppendAllText(System.IO.Path.Combine(Paths.Data, "problems.txt"), $"{DateTime.Now:s} {e}\n\n"); } catch { } }
}

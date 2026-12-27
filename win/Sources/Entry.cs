namespace Musique;

static class Entry
{
    [STAThread]
    static int Main(string[] a)
    {
        if (a.Length > 2 && a[0] is "--encode" or "--decode") return Codec.Run(a);
        return 0;
    }
}

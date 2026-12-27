using NAudio.MediaFoundation;
using NAudio.Wave;
using NAudio.Wave.SampleProviders;

namespace Musique;

/// The engine's way to Windows' own AAC encoder and decoder: `Musique.exe --encode in.wav out.m4a 192000` and `--decode in.m4a out.wav`.
static class Codec
{
    public static int Run(string[] a)
    {
        try
        {
            MediaFoundationApi.Startup();
            if (a[0] == "--encode")
            {
                using var r = new WaveFileReader(a[1]);
                IWaveProvider pcm = r.WaveFormat.Encoding == WaveFormatEncoding.IeeeFloat ? new SampleToWaveProvider16(r.ToSampleProvider()) : r;
                MediaFoundationEncoder.EncodeToAac(pcm, a[2], int.Parse(a[3]));
            }
            else
            {
                using var r = new MediaFoundationReader(a[1], new MediaFoundationReader.MediaFoundationReaderSettings { RequestFloatOutput = false });
                WaveFileWriter.CreateWaveFile(a[2], r);
            }
            return 0;
        }
        catch (Exception e) { Console.Error.WriteLine(e.Message); return 1; }
        finally { try { MediaFoundationApi.Shutdown(); } catch { } }
    }
}

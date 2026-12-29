<img src="docs/icon.png" width="96" alt="">

# Musique

A native music player for Mac and Windows, where Claude writes all the music.

![Musique: the playing record on the left in its sleeve's colours, the library on the right](docs/home.png)

Pick five or more of 150 genres and answer a few questions. Claude plans an album for each, designs the sleeves, and writes the tracks as code. Recorded instruments, synths, drum machines and chopped breaks play them. The timeline is the whole song drawn as notes, and you click or drag it to seek. You can also play along: keys fall in time with the music, for 4, 5, 6 or 8 fingers. Every so often a wide special key comes down, and if you miss it the drums drop out until you catch the next one. Every band has a page where you can ask it for another album, or you can have a new band invented. You can add songs to an album, swap one for a new one, or delete what you don't want to keep. Claude keeps writing a few tracks ahead of you, and what you love, skip and say shapes what comes next. Before it makes anything you ask for, it asks you at least three questions.

| The notes, as they play | The code behind them |
|---|---|
| ![The score, with every note crossing a playhead](docs/now.png) | ![The score code, following the music](docs/code.png) |

![Playing the keys: a board in the sleeve's colours, with a special key on its way down](docs/keys.png)

![Musique on Windows, with an album open under its row of sleeves](docs/windows.png)

## Install

You need a [Claude Console](https://platform.claude.com) account. The Console charges per use: Musique stops at about $5 a day, which you can change in Settings.

**Mac** (Apple silicon, macOS 26 or later)

1. Download `Musique-mac.zip` from the latest release, unzip it, and move Musique to Applications.
2. Open it. macOS blocks it the first time, because it isn't signed with an Apple Developer ID. Go to System Settings > Privacy & Security and choose Open Anyway.

**Windows** (64-bit Windows 10 version 2004 or later, or Windows 11)

1. Download `Musique-windows.zip` from the latest release, right-click it and choose Extract All.
2. Open `Musique.exe` in the new folder. Windows may warn that it doesn't know the publisher, because the app isn't signed. Choose More info, then Run anyway. Keep the folder together: the app needs the files beside it.

On both, Musique installs [Claude Code](https://claude.com/claude-code) if you don't have it, using Anthropic's own installer, and then opens its sign-in.

Your library is in `~/Library/Application Support/Musique` on a Mac and `%LOCALAPPDATA%\Musique` on Windows. Replacing or deleting the app leaves it alone.

## Build it yourself

You need Node 20 or later. Unzip `sounds.zip` from the latest release into `data/`, so that `data/sounds/manifest.json` exists. On a Mac you also need the Xcode command line tools. Then:

```bash
npm run app
```

That makes `Musique.app`, the same as the released one. `bash mac/build.sh --personal` makes one for your own use only, which writes through the Claude Code you're already signed in to.

On Windows you also need the .NET 10 SDK, Python and Git Bash. In Git Bash:

```bash
pip install fonttools
python win/fonts.py win/Fonts
dotnet publish win/Musique.csproj -c Release -r win-x64 --self-contained -o out/Musique
win/pack.sh out/Musique
```

GitHub Actions does the same on every push, then tries the app out with a real mouse and keyboard and draws every screen.

Run the tests with `npm test`. They use a stand-in for Claude, so they cost nothing.

To rebuild the instruments from your own recordings instead, see `scripts/prepare.mjs`. That step also needs ffmpeg.

## How it works

| File | Job |
|---|---|
| `mac/Sources/` | The Mac app, in SwiftUI. `Musique --snapshots <folder>` draws every screen to images, and `--check` tests playback silently |
| `win/Sources/` | The Windows app, in C# and WPF, with the same two options. There, `--check` takes over the mouse and keyboard |
| `server/engine.mjs` | Decides what to plan and write next, asks the questions, keeps to your limits |
| `server/claude.mjs` | Runs Claude Code with no tools, and handles installing it and signing in. Musique never sees a password or token |
| `server/prompts.mjs`, `server/genres.mjs` | What Claude is told about composing, planning and each genre |
| `server/chart.mjs` | Makes the falling keys and the special keys from the notes of a finished track. No Claude needed |
| `server/score.mjs` | The score language. A mistake costs a bar, never the song |
| `server/players.mjs` | The musicians: how winds, strings, guitars, keys and drums phrase, lean on and leave each note |
| `server/render.mjs`, `server/synth.mjs`, `server/audio.mjs` | Turn a score into an `.m4a` |

Nothing leaves your computer except what Claude Code sends to Anthropic: your genres, taste notes, messages, and the titles and ratings of tracks.

## Sign-in and Claude plans

Musique signs in with a Claude Console account, which is what Anthropic recommends for apps. Anthropic [doesn't let other apps offer Claude.ai login](https://code.claude.com/docs/en/legal-and-compliance) or send requests through their users' Claude plans, so please don't give out builds made with `--personal`.

## Credits and licence

The code is under the [MIT licence](LICENSE). Musique is an independent project, not made or endorsed by Anthropic.

The instrument recordings are CC0 (public domain), with thanks to [VSCO 2 CE](https://github.com/sgossner/VSCO-2-CE), [VCSL](https://github.com/sgossner/VCSL), [Karoryfer Samples, Virtuosity Drums and others at sfzinstruments](https://github.com/sfzinstruments) and [FreePats](https://github.com/freepats). The Windows app is set in [Jost](https://github.com/indestructible-type/Jost) (SIL Open Font Licence). Licences for everything else are in `THIRD_PARTY_NOTICES.txt`: inside the Mac app in `Contents/Resources`, and beside `Musique.exe` on Windows.

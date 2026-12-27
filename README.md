# Musique

A native Mac music player where Claude writes all the music.

![Musique: the playing record on the left in its sleeve's colours, the library on the right](docs/home.png)

Pick five genres and answer a few questions. Claude plans an album for each, designs the sleeves, and writes the tracks as code. Recorded instruments, synths, drum machines and chopped breaks play them. The timeline is the whole song drawn as notes, and you click or drag it to seek. You can also play along: keys fall in time with the music, for 4, 5, 6 or 8 fingers. Every so often a wide special key comes down, and if you miss it the drums drop out until you catch the next one. Every band has a page where you can ask it for another album, or you can have a new band invented. Claude keeps writing a few tracks ahead of you, and what you love, skip and say shapes what comes next. Before it makes anything you ask for, it asks you at least three questions.

| The notes, as they play | The code behind them |
|---|---|
| ![The score, with every note crossing a playhead](docs/now.png) | ![The score code, following the music](docs/code.png) |

![Playing the keys: a board in the sleeve's colours, with a special key on its way down](docs/keys.png)

## Install

1. Download `Musique.zip` from the latest release, unzip it, and move Musique to Applications.
2. Open it. macOS blocks it the first time, because it isn't signed with an Apple Developer ID. Go to System Settings > Privacy & Security and choose Open Anyway.
3. Musique installs [Claude Code](https://claude.com/claude-code) if you don't have it, using Anthropic's own installer, and then opens its sign-in.

You need a Mac with Apple silicon, macOS 26 or later, and a [Claude Console](https://platform.claude.com) account. The Console charges per use: Musique stops at about $5 a day, which you can change in Settings.

Your library is in `~/Library/Application Support/Musique`.

## Build it yourself

You need Node 20 or later and the Xcode command line tools. Unzip `sounds.zip` from the latest release into `data/`, so that `data/sounds/manifest.json` exists. Then:

```bash
npm run app
```

That makes `Musique.app`, the same as the released one. `bash mac/build.sh --personal` makes one for your own use only, which writes through the Claude Code you're already signed in to.

Run the tests with `npm test`. They use a stand-in for Claude, so they cost nothing.

To rebuild the instruments from your own recordings instead, see `scripts/prepare.mjs`. That step also needs ffmpeg.

## How it works

| File | Job |
|---|---|
| `mac/Sources/` | The app, in SwiftUI. `Musique --snapshots <folder>` draws every screen to images, and `--check` tests playback silently |
| `server/engine.mjs` | Decides what to plan and write next, asks the questions, keeps to your limits |
| `server/claude.mjs` | Runs Claude Code with no tools, and handles installing it and signing in. Musique never sees a password or token |
| `server/prompts.mjs`, `server/genres.mjs` | What Claude is told about composing, planning and each genre |
| `server/chart.mjs` | Makes the falling keys and the special keys from the notes of a finished track. No Claude needed |
| `server/score.mjs` | The score language. A mistake costs a bar, never the song |
| `server/render.mjs`, `server/synth.mjs`, `server/audio.mjs` | Turn a score into an `.m4a` |

Nothing leaves your Mac except what Claude Code sends to Anthropic: your genres, taste notes, messages, and the titles and ratings of tracks.

## Sign-in and Claude plans

Musique signs in with a Claude Console account, which is what Anthropic recommends for apps. Anthropic [doesn't let other apps offer Claude.ai login](https://code.claude.com/docs/en/legal-and-compliance) or send requests through their users' Claude plans, so please don't give out builds made with `--personal`.

## Credits and licence

The code is under the [MIT licence](LICENSE). Musique is an independent project, not made or endorsed by Anthropic.

The instrument recordings are CC0 (public domain), with thanks to [VSCO 2 CE](https://github.com/sgossner/VSCO-2-CE), [VCSL](https://github.com/sgossner/VCSL), [Karoryfer Samples, Virtuosity Drums and others at sfzinstruments](https://github.com/sfzinstruments) and [FreePats](https://github.com/freepats). Licences for Node and its libraries are inside the app, in `Contents/Resources/THIRD_PARTY_NOTICES.txt`.

# Chords in a Key

A free guitar reference, practice companion and small recording studio. Choose a
key, see its chords, learn accurate shapes, practice with a backing band, and
record yourself. It works offline, needs no account, and keeps everything on your
device.

The app has four sections:

- **Library.** Every chord, searchable ("F#m7", "Ebmaj7", "sus4"), with filters for
  root, type, key, open or movable shape, difficulty, progress, favorites and recent.
  Each chord shows its shapes, how they relate, and lets you pick your own fingering.
- **Explore.** The circle of fifths and the chords of any key, plus barre chord,
  scale (five patterns, pentatonic, blues, modes), CAGED, arpeggio, capo and power
  chord tools. All of them use one shared fretboard and have a "Practice this" button.
- **Practice.** Timed exercises with suggestions drawn from your own history,
  routines, a beginner path, and measured drills (fretboard notes, chord changes per
  minute, rhythm timing). Also a metronome, a tuner, audio input setup, and
  **Jam Studio**: build a progression (or start from a Roman-numeral preset), play
  along with click, drums, bass and a melody line, and record takes over it.
- **My Progress.** Practice time, streaks, keys and patterns you've worked on, your
  projects, history, and data tools: full backup, restore, CSV export, and optional
  Google Drive backup.

On phones the sections sit in a bar at the bottom of the screen. On wide screens
they're in the top bar.

## Your data

Settings and practice history are saved in the browser. Projects and recordings are
saved in IndexedDB. **My Progress → Data** shows how much space is used, can ask the
browser to keep the data, and makes backups (a `.zip` with everything, including
audio). Nothing is uploaded unless you connect Google Drive yourself.

## Configuration

Everything works without configuration. The one optional setting:

| Variable | What it does |
| --- | --- |
| `VITE_GOOGLE_CLIENT_ID` | OAuth client ID that turns on Google Drive backup. Without it, the Drive card says it isn't set up. See [docs/GOOGLE_DRIVE.md](docs/GOOGLE_DRIVE.md). |

Copy `.env.example` to `.env.local` and fill it in. A client ID isn't a secret, but
never put a client *secret* or API key in a `VITE_` variable: it ends up in the
public bundle.

## Testing audio with real hardware

Automated tests can't reach a guitar interface. To check it yourself:

**iRig or another USB / Lightning interface**

1. Plug in the interface and open **Practice → Audio setup**. Allow microphone access.
2. Press **Refresh**, choose the interface under **Input device**, and press **Open input**.
3. Strum. The meter should move. If it stays flat, try the Left / Right channel
   options: many interfaces put the guitar on input 1 only. Set the interface's gain
   knob so loud strums peak around −12 dB, with no clipping warning.
4. Listen through the interface's headphone output and leave **Hear the input**
   off, or you'll hear an echo. With speakers, monitoring can feed back.
5. Use **Test recording** to hear a 5-second clip.
6. Press **Measure latency** with the output looped back into the input (or
   the speakers turned up a little). Then record a take in Jam Studio over the click
   and check that it lines up. Use the track's **Nudge** to fine-tune.
7. Check the **Tuner** with each open string.

**SoundShed (or another amp sim) on Linux**

Browsers can only record inputs, and SoundShed plays to an output, so route it
through a virtual device. The same steps are in **Audio setup → Setup guides**.

1. Create the virtual output and input:

   ```bash
   pactl load-module module-null-sink sink_name=amp_out sink_properties=device.description=AmpSim-Out
   ```

   ```bash
   pactl load-module module-remap-source master=amp_out.monitor source_name=amp_in source_properties=device.description=AmpSim-In
   ```

2. Send SoundShed's output to **AmpSim-Out** (in SoundShed, or with pavucontrol,
   Helvum or qpwgraph). To still hear it in your headphones:

   ```bash
   pactl load-module module-loopback source=amp_out.monitor
   ```

3. In the app, press **Refresh** and choose **AmpSim-In**. Then follow steps 3–7 above.
   Measure latency with SoundShed in the chain: it adds its own delay.
4. These modules last until you log out. To keep them, add the two `load-module`
   lines to `~/.config/pipewire/pipewire-pulse.conf.d/` (PipeWire) or
   `~/.config/pulse/default.pa` (PulseAudio).

Please note which interface, browser and OS you used, and whether takes lined up.
None of this has been tested on real hardware yet.

## Development

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # theory, chord shapes, audio math, storage, backup, UI
npm run build      # type-check + production build into dist/
```

React + TypeScript + Vite. The code is split into layers that don't depend on the
UI:

| Folder | What |
| --- | --- |
| `src/theory/` | Notes, keys, scales, diatonic chords, progressions, capo/power/scale-box helpers |
| `src/voicings/` | Tuning, curated shape data, validator, voicing generation |
| `src/state/` | Store, persistence, migration, progress filters |
| `src/audio/` | Synthesis, transport/scheduling, input, recorder, pitch detection, WAV, calibration |
| `src/practice/` | Exercises, practice log, statistics and recommendations, metronome |
| `src/jam/` | Jam Studio session, playhead, mixdown export |
| `src/storage/` | IndexedDB, projects and takes, zip, backup/restore, Google Drive |
| `src/views/`, `src/components/` | UI for each section |

[docs/THEORY.md](docs/THEORY.md) explains how the music theory is computed and how
every chord diagram is checked.

## Deploying

`npm run build` writes a static site to `dist/` (relative paths, so it works from a
sub-folder). `.github/workflows/deploy.yml` builds and publishes it to GitHub Pages
on every push to `main`. To turn that on, go to **Settings → Pages** in the repository
and set **Source** to **GitHub Actions**.

Created by Astral Studios LLC.

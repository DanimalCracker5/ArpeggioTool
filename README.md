# Chords in a Key

A free guitar tool for learning to play in different keys. Choose a key, see its
chords, learn accurate open and barre shapes, and track your progress. It works
offline, needs no account, and installs to your home screen.

- **Circle of fifths or key strip.** Both control the same key. The wheel turns so
  the selected key sits at 12 o'clock, and it highlights the key's chord family with
  Roman numerals.
- **Chords in the key.** The seven diatonic triads (or 7th chords) with their
  numeral, quality, notes, a diagram, and your progress. Natural minor is the
  default; harmonic minor is a labelled advanced option.
- **Chord detail.** Beginner shows the easiest accurate shape, with an explanation
  when no open shape exists. All positions shows barre, CAGED and compact shapes
  plus labelled triad inversions, and a 15-fret neck you can tap to jump between
  them. Tap Play or a note to hear it. A 1–5 rating is kept for each chord, and
  optionally for each shape.
- **Chord library.** Search ("F#m7", "Ebmaj7", "sus4"), browse by root and type,
  filter to the current key, by progress, or to favorites and recent chords.
- **Practice tools.** Common progressions, scale and solo patterns (five boxes,
  pentatonic, chord-tone arpeggios), a capo helper, and power chords.
- **Your data.** Saved in the browser, with backup export and import in Settings.

On phones, the chord you picked stays pinned at the bottom of the screen while you
scroll. On wide screens it stays in a side panel.

## Development

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # theory, every chord shape, storage, UI
npm run build      # type-check + production build into dist/
```

React + TypeScript + Vite. The code is split into layers that don't depend on the
UI:

| Folder | What |
| --- | --- |
| `src/theory/` | Notes, keys, scales, diatonic chords, progressions, capo/power/scale-box helpers |
| `src/voicings/` | Tuning, curated shape data, validator, voicing generation |
| `src/state/` | Store, persistence, migration, backup, progress filters |
| `src/audio/` | Plucked-string synthesis with the Web Audio API |
| `src/components/` | UI (chord diagram, fretboard, circle, strip, panels) |

[docs/THEORY.md](docs/THEORY.md) explains how the music theory is computed and how
every chord diagram is checked.

## Deploying

`npm run build` writes a static site to `dist/` (relative paths, so it works from a
sub-folder). `.github/workflows/deploy.yml` builds and publishes it to GitHub Pages
on every push to `main`. To turn that on, go to **Settings → Pages** in the repository
and set **Source** to **GitHub Actions**.

Created by Astral Studios LLC.

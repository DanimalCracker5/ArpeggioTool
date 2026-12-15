# Feature expansion — implementation plan

Goal: grow "Chords in a Key" into a guitar reference, practice companion and
lightweight recording studio, without losing what already works.

## 1. What existed before this work (inspection, 2026-12-14)

| Area | State | Reuse |
| --- | --- | --- |
| `src/theory/` notes, keys, chords | Computed, spelled, well tested (594 tests) | Keep as the single source of truth |
| `src/voicings/` | Curated open + movable shapes, exhaustive triad search, every shape validated note-by-note and finger-by-finger | Keep; expose `buildVoicing` so new tools (barre, CAGED) go through the same validator |
| `src/theory/scalePatterns.ts` | Five 7-note boxes, pentatonic filter, octave copies to the nut. Tests already prove all five boxes cover every scale note 0–15 | Keep the box data; generalise to more scale types, fingering, zoom, open position |
| `Fretboard.tsx` | Horizontal only, fret range always starts at 0 | Rewrite as the one shared neck (horizontal + vertical, any fret window) |
| `strum.ts` | Karplus–Strong plucks on a private AudioContext | Share one AudioContext app-wide; reuse plucks for accompaniment |
| `state/store.ts`, `persist.ts` | One external store, localStorage, sanitised import/export | Keep for small preferences; add IndexedDB for history, projects, audio |
| Circle of fifths, key strip, chord library, chord panel, capo, power, progressions | Working | Keep; move under the new navigation |

No partial work from the earlier agent exists in the repository (clean tree at
`b2ca756`). The "missing notes" report traces to the solo view showing only
patterns 1–2 by default with no hint that the other scale notes are hidden; the
note math itself is correct. The new neck marks hidden notes explicitly.

## 2. Architecture decisions

- **No new runtime dependencies.** Zip, WAV, pitch detection, scheduling and the
  IndexedDB wrapper are small and hand-written, so the app stays offline-first
  and auditable. (The machine also has no npm, so the lockfile cannot change.)
- **Theory stays pure** (`src/theory`, `src/voicings`, `src/practice/stats.ts`,
  `src/audio/timeline.ts`, `src/audio/pitch.ts`) and is unit-tested without a DOM.
- **Navigation**: four sections — Library, Explore, Practice, My Progress — with
  hash routes (`#/explore/barre`) so the back button and PWA deep links work.
  Bottom bar on phones, top bar on desktop.
- **Global key** lives in the store (`data.key`) and drives every tool. Tools that
  need it (Jam Studio projects, arpeggio chord) can override locally.
- **Storage**: localStorage for preferences (small, synchronous); IndexedDB for
  practice events, saved progressions, projects, takes and audio blobs; an
  in-memory fallback when IndexedDB is unavailable (tests, some private modes),
  with a visible warning.
- **Audio timing**: a look-ahead scheduler on `AudioContext.currentTime`
  (25 ms timer, 120 ms horizon). UI reads a queue of already-scheduled events in
  `requestAnimationFrame`, so visuals never drive musical time.
- **Recording**: an AudioWorklet captures PCM stamped with the audio clock, so
  takes line up with the transport to the sample (minus a calibrated latency).
  MediaRecorder is the compressed fallback. Chunks are written to IndexedDB while
  recording so a crash or closed tab can be recovered.
- **Monetisation-ready, not monetised**: `src/features.ts` is the one place a
  future entitlement check would go. Everything is enabled; no billing, no ads.

## 3. Milestones (in priority order)

1. Theory accuracy: shared fretboard math, scale types, generalised patterns,
   barre positions, CAGED forms, arpeggio regions, Roman-numeral presets. Tests
   for all 12 major and 12 natural-minor keys.
2. Shared `Fretboard` (orientation, fret window, hidden-note ghosts, labels) and
   global key bar; new navigation shell.
3. Library: difficulty and open/movable filters, difficulty on cards, voicing
   relationships, preferred fingering, practice button.
4. Explore: Key (existing), Barre, Scales, CAGED, Arpeggios, Capo, Power.
5. Practice system: exercise runner, self-assessment, measured drills
   (fretboard notes, one-minute changes, rhythm), local history, stats,
   recommendations, routines.
6. Jam Studio: progression builder, presets, saved progressions, transport,
   live view, focus mode, accompaniment (metronome, drums, strums, bass,
   melody grid), tempo ramp.
7. Audio input settings, tuner, recording with takes, crash recovery.
8. Projects and multitrack playback, latency calibration.
9. Export (WAV mixdown, native takes, project zip, full backup, practice
   history), import, optional Google Drive (`drive.file` scope).
10. PWA update flow, persistent storage, responsive checks, docs.

Progress is tracked in [PROGRESS.md](PROGRESS.md).

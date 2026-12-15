# Progress log

Status of each milestone in [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md).
Legend: ✅ done and tested · 🟡 done, needs real-device verification · ⏳ in progress · ❌ not done

| # | Milestone | Status | Notes |
| --- | --- | --- | --- |
| 1 | Inspection and theory accuracy | ✅ | Scales, patterns, barre roots, CAGED and numerals have unit tests (`tests/explore-theory.test.ts`). |
| 2 | Shared fretboard, global key, navigation | ✅ | Four sections with a top bar (desktop) and bottom bar (phones), a key bar, and hash routes. Tools can override the key. |
| 3 | Chord library improvements | ✅ | Shape and difficulty filters, preferred fingering, voicing relationships, "Practice this". |
| 4 | Barre, scale, arpeggio, CAGED explorers | ✅ | All use the shared fretboard. Each has "Practice this". |
| 5 | Practice system and local persistence | ✅ | Exercise runner, honest stats (count ≠ confidence), recommendations from your own log, routines, beginner path, measured drills. |
| 6 | Jam Studio builder and live practice | ✅ | Builder, Roman-numeral presets, live view, count-in, loop, tempo ramp, focus mode, backing band, melody grid. Scheduling uses the Web Audio clock. |
| 7 | Audio input and recording | 🟡 | Device picker, meters, gain, channel choice, monitoring, latency calibration, tuner. Tested only with the browser's default input in automated tests. No iRig, SoundShed or phone recording has been tested. |
| 8 | Projects and multitrack | 🟡 | Takes, active take per track, mute/solo/volume/nudge, waveform previews, crash recovery. Stored in IndexedDB (never localStorage). Needs a real recording session to confirm alignment. |
| 9 | Export/import, Google Drive | 🟡 | WAV mixdown, project zip, full backup, restore, CSV. MP3 is **not offered**: the app has no reliable in-browser encoder, so it says so instead. Google Drive needs `VITE_GOOGLE_CLIENT_ID` and hasn't been tested with a real account. |
| 10 | PWA and final testing | ✅ | Update banner (the service worker never forces a reload), manifest shortcuts, 725 tests, typecheck, production build. Layout checked at 375, 768 and 1024 px wide in a browser. |

## Not verified

These need a person with the hardware or account:

- iRig (or any USB/Lightning guitar interface) input, on desktop or phone.
- SoundShed (or any amp sim) routed in through PipeWire/PulseAudio on Linux.
- Recording on a real phone (iOS Safari and Android Chrome), including background/lock behaviour.
- Latency calibration with a real loopback, and that takes line up with the backing.
- Google Drive backup, list and restore with a real Google account and client ID.
- Screen wake lock in focus mode on a phone.

## Known limits

- The main JavaScript bundle is about 560 kB (171 kB gzipped). Vite warns about it; it isn't split yet.
- Pitch detection (tuner, fretboard quiz) hears single notes, not chords.
- Compressed recording uses whatever format the browser's MediaRecorder offers. Its start time is estimated, so WAV is the default.

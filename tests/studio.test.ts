import { beforeEach, describe, expect, it } from "vitest";
import { detectOnsets, measureLatency, timingError } from "../src/audio/calibrate";
import { closestString, detectPitch, nearestNote, NoteStabilizer } from "../src/audio/pitch";
import { drumHits, rampedTempo, stepAtBeat, strumHit, tickOffset, totalBeats } from "../src/audio/timeline";
import { loopBeats, renderArrangement, tickInfo, type Arrangement, type Channels } from "../src/audio/transport";
import { computePeaks, concatFloat32, decodeWav, encodeWavBytes } from "../src/audio/wav";
import { tapTempo } from "../src/practice/metronome";
import { exerciseItem, exerciseTitle, isExerciseSpec } from "../src/practice/exercises";
import { clearPracticeLog, logPractice, practiceEvents, resetPracticeLog } from "../src/practice/log";
import { beginnerPath, dailySeconds, familiarity, neglectedKeys, type PracticeEvent, recommendations, summarize, totals } from "../src/practice/stats";
import { daysSinceBackup, exportFullBackup, exportProjectZip, importProjects, practiceCsv, readArchive, restoreBackup } from "../src/storage/backup";
import { resetMemoryStore } from "../src/storage/db";
import {
  deleteProject,
  duplicateProject,
  getProject,
  getTakeAudio,
  listTakes,
  loadProjects,
  newProject,
  newTrack,
  resetProjectsCache,
  sanitizeProject,
  sanitizeTake,
  saveProject,
  saveTake,
  type TakeMeta,
} from "../src/storage/projects";
import { crc32, readZip, textEntry, writeZip } from "../src/storage/zip";
import { defaultData, sanitize } from "../src/state/persist";
import { hasFeature, currentTier } from "../src/features";
import { driveConfigured } from "../src/storage/drive";

const DAY = 86400000;

function sine(freq: number, sr: number, seconds: number, amp = 0.5): Float32Array {
  const out = new Float32Array(Math.round(sr * seconds));
  for (let i = 0; i < out.length; i++) out[i] = amp * Math.sin((2 * Math.PI * freq * i) / sr);
  return out;
}

function event(partial: Partial<PracticeEvent> & Pick<PracticeEvent, "spec">, start: number): PracticeEvent {
  return {
    id: `e${start}${Math.random()}`,
    start,
    durationSec: 300,
    kind: partial.spec.kind,
    item: exerciseItem(partial.spec),
    label: exerciseTitle(partial.spec),
    key: typeof partial.spec.key === "string" ? partial.spec.key : null,
    root: null,
    ...partial,
  };
}

beforeEach(() => {
  resetMemoryStore();
  resetProjectsCache();
  resetPracticeLog();
});

/* ------------------------------- audio math ------------------------------- */

describe("timeline", () => {
  const steps = [{ beats: 4 }, { beats: 2 }, { beats: 2 }];
  it("finds the chord under any beat", () => {
    expect(totalBeats(steps)).toBe(8);
    expect(stepAtBeat(steps, 0)).toMatchObject({ index: 0, beatInStep: 0 });
    expect(stepAtBeat(steps, 5)).toMatchObject({ index: 1, beatInStep: 1 });
    expect(stepAtBeat(steps, 7)).toMatchObject({ index: 2, beatInStep: 1 });
  });
  it("ramps tempo every N loops and stops at the ceiling", () => {
    const ramp = { enabled: true, step: 5, every: 2, max: 90 };
    expect(rampedTempo(80, 0, ramp)).toBe(80);
    expect(rampedTempo(80, 1, ramp)).toBe(80);
    expect(rampedTempo(80, 2, ramp)).toBe(85);
    expect(rampedTempo(80, 10, ramp)).toBe(90);
    expect(rampedTempo(80, 10, { ...ramp, enabled: false })).toBe(80);
  });
  it("swings only the off-beat eighth", () => {
    expect(tickOffset(0, 60, true)).toBe(0);
    expect(tickOffset(2, 60, true)).toBeCloseTo(1 / 6);
    expect(tickOffset(2, 60, false)).toBe(0);
  });
  it("places kick and snare on rock backbeats", () => {
    expect(drumHits("rock", 0, 4).kick).toBe(true);
    expect(drumHits("rock", 4, 4).snare).toBe(true);
    expect(drumHits("off", 0, 4)).toEqual({ kick: false, snare: false, hat: false });
  });
  it("strums once per chord in 'whole' style", () => {
    expect(strumHit("whole", 0, 0, 4)).toEqual({ dir: "down" });
    expect(strumHit("whole", 4, 4, 4)).toBeNull();
  });
});

describe("transport scheduling", () => {
  const arr: Arrangement = {
    bpm: 120,
    beatsPerBar: 4,
    chords: [
      { midis: [48, 52, 55], bassMidi: 36, beats: 4 },
      { midis: [53, 57, 60], bassMidi: 41, beats: 4 },
    ],
    loop: true,
    countInBars: 1,
    metronome: true,
    drums: "rock",
    strum: "whole",
    bass: true,
    melody: [{ step: 0, midi: 72, length: 2 }],
    ramp: null,
  };
  it("describes count-in and chord positions", () => {
    expect(loopBeats(arr)).toBe(8);
    const countIn = tickInfo(arr, -16, 0, 0, 120);
    expect(countIn.countIn).toBe(true);
    const second = tickInfo(arr, 4 * 5, 0, 0, 120);
    expect(second).toMatchObject({ countIn: false, beat: 5, stepIndex: 1, beatInStep: 1, bar: 1 });
  });
  it("renders passes on a fake context with the right length", () => {
    const calls: number[] = [];
    const node = () => {
      const n: Record<string, unknown> = {
        connect: () => n,
        start: (t: number) => calls.push(t),
        stop: () => undefined,
        frequency: { value: 0, setValueAtTime: () => undefined, exponentialRampToValueAtTime: () => undefined, linearRampToValueAtTime: () => undefined },
        gain: { value: 0, setValueAtTime: () => undefined, exponentialRampToValueAtTime: () => undefined, linearRampToValueAtTime: () => undefined, setTargetAtTime: () => undefined },
        Q: { value: 0 },
        playbackRate: { value: 1 },
        type: "",
        buffer: null,
      };
      return n;
    };
    const ctx = {
      sampleRate: 8000,
      currentTime: 0,
      createOscillator: node,
      createGain: node,
      createBiquadFilter: node,
      createBufferSource: node,
      createBuffer: (_c: number, len: number) => ({ getChannelData: () => new Float32Array(len) }),
    } as unknown as BaseAudioContext;
    const ch = { metronome: node(), drums: node(), chords: node(), bass: node(), melody: node() } as unknown as Channels;
    const end = renderArrangement(ctx, ch, arr, 2, 0.5);
    // 2 passes × 8 beats × 0.5 s, after a 0.5 s lead-in.
    expect(end).toBeCloseTo(8.5, 5);
    expect(calls.length).toBeGreaterThan(30);
    expect(Math.min(...calls)).toBeGreaterThanOrEqual(0.5);
  });
});

describe("WAV", () => {
  it("round-trips 16-bit stereo audio", () => {
    const l = sine(440, 8000, 0.1);
    const r = sine(220, 8000, 0.1);
    const decoded = decodeWav(encodeWavBytes([l, r], 8000))!;
    expect(decoded.sampleRate).toBe(8000);
    expect(decoded.channels).toHaveLength(2);
    expect(decoded.channels[0].length).toBe(l.length);
    for (let i = 0; i < l.length; i += 37) {
      expect(decoded.channels[0][i]).toBeCloseTo(l[i], 3);
      expect(decoded.channels[1][i]).toBeCloseTo(r[i], 3);
    }
  });
  it("round-trips 24-bit mono and clips safely", () => {
    const s = new Float32Array([0, 0.5, -0.5, 1.5, -1.5]);
    const d = decodeWav(encodeWavBytes([s], 44100, 24))!;
    expect(d.channels[0][1]).toBeCloseTo(0.5, 5);
    expect(d.channels[0][3]).toBeCloseTo(1, 3);
    expect(d.channels[0][4]).toBeCloseTo(-1, 3);
  });
  it("rejects non-WAV data", () => {
    expect(decodeWav(new ArrayBuffer(20))).toBeNull();
  });
  it("computes waveform peaks and concatenates chunks", () => {
    const peaks = computePeaks(sine(100, 8000, 1, 0.25), 50);
    expect(peaks).toHaveLength(50);
    // Peaks keep the true level (not normalized), so a quiet take looks quiet.
    expect(Math.max(...peaks)).toBeCloseTo(0.25, 2);
    expect(concatFloat32([new Float32Array([1, 2]), new Float32Array([3])])).toEqual(new Float32Array([1, 2, 3]));
  });
});

describe("pitch detection (single notes only)", () => {
  it.each([82.41, 110, 146.83, 196, 246.94, 329.63, 440])("hears %f Hz", (f) => {
    const sr = 44100;
    const p = detectPitch(sine(f, sr, 0.1), sr);
    expect(p).not.toBeNull();
    expect(Math.abs(p!.frequency - f) / f).toBeLessThan(0.01);
  });
  it("ignores silence", () => {
    expect(detectPitch(new Float32Array(4096), 44100)).toBeNull();
  });
  it("names notes, cents and strings", () => {
    expect(nearestNote(440)).toEqual({ midi: 69, cents: 0 });
    expect(nearestNote(445).cents).toBeGreaterThan(15);
    expect(closestString(82).number).toBe(6);
    expect(closestString(330).number).toBe(1);
  });
  it("stabilizes a note only after it holds", () => {
    const s = new NoteStabilizer(3);
    expect(s.push(60)).toBeNull();
    expect(s.push(60)).toBeNull();
    expect(s.push(60)).toBe(60);
    expect(s.push(60)).toBeNull();
    expect(s.push(null)).toBeNull();
  });
});

describe("latency calibration and timing", () => {
  it("finds click onsets and the delay between expected and heard", () => {
    const sr = 8000;
    const samples = new Float32Array(sr * 3);
    const delay = 0.123;
    const expected = [0.5, 1.0, 1.5, 2.0];
    for (const t of expected) {
      const at = Math.round((t + delay) * sr);
      for (let i = 0; i < 80; i++) samples[at + i] = 0.8 * Math.sin(i);
    }
    const onsets = detectOnsets(samples, sr).map((i) => i / sr);
    expect(onsets).toHaveLength(4);
    const m = measureLatency(onsets, expected)!;
    expect(Math.abs(m.latencyMs - 123)).toBeLessThanOrEqual(3);
    expect(m.matched).toBe(4);
  });
  it("refuses to guess when too few clicks were heard", () => {
    expect(measureLatency([0.6], [0.5, 1, 1.5, 2])).toBeNull();
  });
  it("measures average distance from the beat", () => {
    expect(timingError([1, 2, 3], 1)).toBe(0);
    expect(timingError([1.02, 1.98, 3.03], 1)).toBe(23);
    expect(timingError([], 1)).toBeNull();
  });
  it("computes tap tempo from recent taps", () => {
    expect(tapTempo([0, 500, 1000, 1500])).toBe(120);
    expect(tapTempo([0])).toBeNull();
    expect(tapTempo([0, 5000])).toBeNull();
  });
});

/* ------------------------------- practice ------------------------------- */

describe("practice statistics", () => {
  const now = new Date(2026, 5, 15, 18).getTime();
  it("totals today, the week and the streak", () => {
    const events = [0, 1, 2, 4].map((d) => event({ spec: { kind: "rhythm", bpm: 70 } }, now - d * DAY));
    const t = totals(events, now);
    expect(t.todaySec).toBe(300);
    expect(t.weekSec).toBe(1200);
    expect(t.streak).toBe(3);
    expect(t.practicedToday).toBe(true);
    expect(dailySeconds(events, 7, now).map((d) => d.seconds)).toEqual([0, 0, 300, 0, 300, 300, 300]);
  });
  it("keeps frequency apart from confidence", () => {
    const spec = { kind: "scale-pattern", root: "A", scale: "minorPentatonic", pattern: "0", key: "A-minor" } as const;
    const many = Array.from({ length: 9 }, (_, i) => event({ spec }, now - i * 3600000));
    const s = summarize(many).get("pattern:minorPentatonic:0")!;
    expect(s.count).toBe(9);
    expect(s.confidence).toBeNull();
    const text = familiarity(s, now);
    expect(text).toContain("Practiced 9×");
    expect(text).not.toMatch(/master/i);
  });
  it("starts beginners off with real first steps and no fake history", () => {
    const recs = recommendations([], now, "C-major");
    expect(recs.length).toBeGreaterThan(0);
    expect(recs.every((r) => isExerciseSpec(r.spec))).toBe(true);
    expect(beginnerPath([]).every((s) => !s.done)).toBe(true);
    expect(neglectedKeys([])).toEqual([]);
  });
  it("suggests moving a well-worn scale to a new root", () => {
    const spec = { kind: "scale-pattern", root: "A", scale: "minorPentatonic", pattern: "0", key: "A-minor" } as const;
    const events = Array.from({ length: 5 }, (_, i) => event({ spec, root: 9 }, now - i * DAY));
    const recs = recommendations(events, now, "A-minor");
    expect(recs.some((r) => /E minor pentatonic|D minor pentatonic/.test(r.text))).toBe(true);
    expect(recs.some((r) => /Pattern 2/.test(r.text))).toBe(true);
  });
  it("points out shaky changes using the measured result", () => {
    const spec = { kind: "transition", a: "C:maj", b: "G:maj" } as const;
    const recs = recommendations([event({ spec, measured: { metric: "changesPerMinute", value: 18 } }, now)], now, "C-major");
    expect(recs.some((r) => r.why.includes("18 changes/min"))).toBe(true);
  });
  it("ticks off beginner steps from logged practice", () => {
    const path = beginnerPath([event({ spec: { kind: "rhythm", bpm: 70 } }, now)]);
    expect(path.find((s) => s.id === "rhythm")!.done).toBe(true);
  });
  it("logs and clears sessions through the store", async () => {
    await logPractice({ spec: { kind: "chord", chord: "A:m" }, start: now, durationSec: 61.4, confidence: 3 });
    expect(practiceEvents()).toHaveLength(1);
    expect(practiceEvents()[0]).toMatchObject({ item: "chord:9:m", label: "Am chord", durationSec: 61, confidence: 3 });
    await clearPracticeLog();
    expect(practiceEvents()).toHaveLength(0);
  });
  it("exports history as CSV with escaping", () => {
    const csv = practiceCsv([event({ spec: { kind: "progression", name: 'Say "hi", ok' } }, now)]);
    expect(csv.split("\n")).toHaveLength(2);
    expect(csv).toContain('"Progression: Say ""hi"", ok"');
  });
});

/* -------------------------------- storage -------------------------------- */

describe("settings persistence", () => {
  it("fills new fields with safe defaults and rejects bad values", () => {
    const d = sanitize({ ...defaultData(), audio: { gain: 99, channel: "sideways", format: "mp3", latencyMs: "x" }, metronome: { bpm: 5000 }, routines: [{ nope: 1 }] });
    expect(d.audio.gain).toBeLessThanOrEqual(4);
    expect(d.audio.channel).toBe("mix");
    expect(d.audio.format).toBe("wav");
    expect(d.metronome.bpm).toBeLessThanOrEqual(260);
    expect(d.routines).toEqual([]);
  });
});

describe("projects (in-memory backend)", () => {
  it("saves, loads, duplicates with takes and deletes", async () => {
    const p = { ...newProject("Song", "G-major"), tracks: [newTrack("Guitar")] };
    await saveProject(p);
    const take: TakeMeta = {
      id: "take-1",
      projectId: p.id,
      trackId: p.tracks[0].id,
      name: "Take 1",
      createdAt: 1,
      durationSec: 1,
      sampleRate: 8000,
      mimeType: "audio/wav",
      startSec: 0.1,
      peaks: [0.5],
      bytes: 4,
      bpm: 80,
    };
    await saveTake(take, new Blob([new Uint8Array([1, 2, 3, 4])], { type: "audio/wav" }));
    await saveProject({ ...p, tracks: [{ ...p.tracks[0], activeTakeId: take.id }] });
    expect((await getProject(p.id))?.name).toBe("Song");
    expect(await listTakes(p.id)).toHaveLength(1);

    const copy = (await duplicateProject(p.id))!;
    expect(copy.id).not.toBe(p.id);
    const copyTakes = await listTakes(copy.id);
    expect(copyTakes).toHaveLength(1);
    expect(copy.tracks[0].activeTakeId).toBe(copyTakes[0].id);
    expect((await getTakeAudio(copyTakes[0].id))?.size).toBe(4);

    await deleteProject(p.id);
    expect(await getProject(p.id)).toBeNull();
    expect(await listTakes(p.id)).toHaveLength(0);
    expect(await getProject(copy.id)).not.toBeNull();
    await loadProjects(true);
  });
  it("sanitizes imported projects and takes", () => {
    expect(sanitizeProject({ nope: true })).toBeNull();
    const p = sanitizeProject({ id: "x", name: "", key: "Q-major", bpm: 9999, chords: [{ root: "C", quality: "maj", beats: 4 }, { root: "H", quality: "maj" }], mix: { drums: { style: "metal" } } })!;
    expect(p.name).toBe("Untitled");
    expect(p.key).toBe("C-major");
    expect(p.bpm).toBe(80);
    expect(p.chords).toHaveLength(1);
    expect(p.mix.drums.style).toBe("off");
    expect(sanitizeTake({ id: "t", projectId: "p" })).toBeNull();
  });
});

describe("zip archives", () => {
  it("computes the standard CRC-32", () => {
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
  });
  it("round-trips text and binary entries", async () => {
    const bin = new Uint8Array(1000).map((_, i) => i % 251);
    const zip = writeZip([textEntry("a.json", '{"ok":true}'), { name: "dir/b.bin", data: bin }]);
    const files = await readZip(zip.buffer);
    expect(new TextDecoder().decode(files.get("a.json"))).toBe('{"ok":true}');
    expect(files.get("dir/b.bin")).toEqual(bin);
  });
  it("detects corruption and non-zips", async () => {
    const zip = writeZip([textEntry("a.txt", "hello world")]);
    const broken = zip.slice();
    broken[35] ^= 0xff; // flip a byte inside the stored data
    await expect(readZip(broken.buffer)).rejects.toThrow(/corrupted/);
    await expect(readZip(new Uint8Array(30).buffer)).rejects.toThrow(/zip/);
  });
});

describe("backup and project files", () => {
  it("exports a full backup and restores it into an empty device", async () => {
    const p = { ...newProject("Backup me", "A-minor"), tracks: [newTrack("Lead")] };
    await saveProject(p);
    const meta: TakeMeta = { id: "tk", projectId: p.id, trackId: p.tracks[0].id, name: "Solo", createdAt: 1, durationSec: 0.5, sampleRate: 8000, mimeType: "audio/wav", startSec: 0, peaks: [], bytes: 3, bpm: 80 };
    await saveTake(meta, new Blob([new Uint8Array([9, 8, 7])]));
    await logPractice({ spec: { kind: "rhythm", bpm: 80 }, start: Date.now(), durationSec: 120 });
    const data = { ...defaultData(), favorites: ["9:m"] };
    const { blob, projects, takes } = await exportFullBackup(data);
    expect(projects).toBe(1);
    expect(takes).toBe(1);

    resetMemoryStore();
    resetProjectsCache();
    resetPracticeLog();
    const summary = await readArchive(blob);
    expect(summary.type).toBe("backup");
    expect(summary.settings?.favorites).toEqual(["9:m"]);
    expect(summary.practice).toHaveLength(1);
    expect(summary.projects[0].takes[0].audio.size).toBe(3);
    await restoreBackup(summary, { projects: true, practice: true });
    expect((await getProject(p.id))?.name).toBe("Backup me");
    expect((await getTakeAudio("tk"))?.size).toBe(3);
    expect(practiceEvents()).toHaveLength(1);
  });
  it("imports a project file as a new copy that never overwrites", async () => {
    const p = { ...newProject("Original", "C-major"), tracks: [newTrack("Gtr")] };
    await saveProject(p);
    const file = await exportProjectZip(p);
    const summary = await readArchive(file);
    expect(summary.type).toBe("project");
    const [id] = await importProjects(summary);
    expect(id).not.toBe(p.id);
    expect((await getProject(id))?.name).toBe("Original");
    expect((await getProject(p.id))?.name).toBe("Original");
  });
  it("rejects files from elsewhere", async () => {
    const zip = writeZip([textEntry("manifest.json", JSON.stringify({ app: "other" }))]);
    await expect(readArchive(new Blob([zip]))).rejects.toThrow(/wasn’t made by this app/);
  });
  it("tracks days since the last backup", () => {
    expect(daysSinceBackup(null)).toBeNull();
    expect(daysSinceBackup(new Date(Date.now() - 3 * DAY).toISOString())).toBe(3);
  });
});

describe("optional features", () => {
  it("keeps every feature free and Drive off without a client id", () => {
    expect(currentTier()).toBe("free");
    expect(hasFeature("recording")).toBe(true);
    expect(hasFeature("backup")).toBe(true);
    expect(driveConfigured()).toBe(false);
  });
});

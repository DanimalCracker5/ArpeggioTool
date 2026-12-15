/**
 * Jam Studio's live session: the open project (autosaved), the transport,
 * the mixer, take playback and recording. UI components subscribe with
 * `useJam()`; everything musical runs on the audio clock.
 */

import { useEffect, useSyncExternalStore } from "react";
import { getAudioContext, masterBus, outputLatency } from "../audio/engine";
import { currentInput, inputLatency } from "../audio/input";
import { Recorder, type RecordingResult } from "../audio/recorder";
import type { MelodyNote } from "../audio/timeline";
import { type Arrangement, type Channels, type TickInfo, Transport, type TransportState } from "../audio/transport";
import { computePeaks, encodeWav } from "../audio/wav";
import { voicingMidis } from "../components/ChordPanel";
import { actions, store } from "../state/store";
import { type Chord, chordTones } from "../theory/chords";
import { diatonicChords, parseKeyId } from "../theory/keys";
import { mod12, noteId, parseNoteId, pcOf } from "../theory/notes";
import { metronome } from "../practice/metronome";
import { type ProgressionPreset, resolvePreset } from "../theory/numerals";
import { chosenVoicing } from "../voicings/explain";
import { voicingsFor } from "../voicings/generate";
import { newId } from "../storage/db";
import {
  deleteTake,
  getProject,
  getTakeAudio,
  listTakes,
  newProject,
  newTrack,
  type Project,
  type ProjectChord,
  saveProject,
  saveTake,
  type TakeMeta,
  updateTake,
} from "../storage/projects";

interface JamState {
  project: Project | null;
  takes: TakeMeta[];
  transport: TransportState;
  recording: { trackId: string; seconds: number } | null;
  saveError: string | null;
  saving: boolean;
  message: string | null;
}

let state: JamState = { project: null, takes: [], transport: "stopped", recording: null, saveError: null, saving: false, message: null };
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
function set(patch: Partial<JamState>) {
  state = { ...state, ...patch };
  emit();
}

export function useJam(): JamState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
    () => state,
  );
}

export function jamState(): JamState {
  return state;
}

/* ------------------------------- autosave ------------------------------- */

let saveTimer: ReturnType<typeof setTimeout> | null = null;

function scheduleSave() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => void flushSave(), 600);
}

export async function flushSave(): Promise<void> {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = null;
  const p = state.project;
  if (!p) return;
  set({ saving: true });
  try {
    const saved = await saveProject(p);
    if (state.project?.id === saved.id) state = { ...state, project: { ...state.project, updatedAt: saved.updatedAt } };
    set({ saving: false, saveError: null });
  } catch (e) {
    set({ saving: false, saveError: e instanceof Error ? e.message : "Couldn't save the project." });
  }
}

export function updateProject(fn: (p: Project) => Project): void {
  if (!state.project) return;
  set({ project: fn(state.project) });
  scheduleSave();
}

/* ------------------------------ open / create ------------------------------ */

export async function openProject(id: string): Promise<boolean> {
  stop();
  await flushSave();
  const p = await getProject(id);
  if (!p) return false;
  const takes = await listTakes(id);
  set({ project: p, takes });
  if (store.get().data.activeProjectId !== id) actions.setActiveProject(id);
  return true;
}

export async function createProject(name: string, key: string, chords: ProjectChord[] = []): Promise<Project> {
  stop();
  await flushSave();
  const p = { ...newProject(name, key), chords };
  set({ project: p, takes: [] });
  await saveProject(p);
  actions.setActiveProject(p.id);
  return p;
}

export function closeProject(): void {
  stop();
  void flushSave();
  set({ project: null, takes: [] });
}

export async function reloadTakes(): Promise<void> {
  if (!state.project) return;
  set({ takes: await listTakes(state.project.id) });
}

/* ------------------------------ progression ------------------------------ */

export function chordOf(c: ProjectChord): Chord | null {
  const root = parseNoteId(c.root);
  return root ? { root, quality: c.quality } : null;
}

/** Numeral of a chord in a key, if it is one of the key's chords. */
export function numeralIn(chord: Chord, key: string): string | null {
  const k = parseKeyId(key);
  if (!k) return null;
  for (const size of ["triads", "sevenths"] as const) {
    const hit = diatonicChords(k, { size }).find((d) => pcOf(d.chord.root) === pcOf(chord.root) && d.chord.quality === chord.quality);
    if (hit) return hit.numeral;
  }
  return null;
}

export function makeChord(chord: Chord, beats: number, key: string, numeral?: string | null): ProjectChord {
  return { id: newId("ch"), root: noteId(chord.root), quality: chord.quality, numeral: numeral ?? numeralIn(chord, key), voicingId: null, beats };
}

export function presetChords(preset: ProgressionPreset, key: string, beatsPerBar: number): ProjectChord[] {
  const k = parseKeyId(key);
  if (!k) return [];
  const steps = resolvePreset(preset, k) ?? [];
  return steps.map((s) => makeChord(s.chord, Math.max(1, Math.round((s.beats / 4) * beatsPerBar)), key, s.numeral));
}

export const progressionActions = {
  add(chord: Chord, beats?: number) {
    updateProject((p) => ({ ...p, chords: [...p.chords, makeChord(chord, beats ?? p.beatsPerBar, p.key)] }));
  },
  remove(id: string) {
    updateProject((p) => ({ ...p, chords: p.chords.filter((c) => c.id !== id) }));
  },
  duplicate(id: string) {
    updateProject((p) => {
      const i = p.chords.findIndex((c) => c.id === id);
      if (i < 0) return p;
      const copy = { ...p.chords[i], id: newId("ch") };
      return { ...p, chords: [...p.chords.slice(0, i + 1), copy, ...p.chords.slice(i + 1)] };
    });
  },
  move(id: string, delta: number) {
    updateProject((p) => {
      const i = p.chords.findIndex((c) => c.id === id);
      const j = i + delta;
      if (i < 0 || j < 0 || j >= p.chords.length) return p;
      const chords = [...p.chords];
      [chords[i], chords[j]] = [chords[j], chords[i]];
      return { ...p, chords };
    });
  },
  setBeats(id: string, beats: number) {
    updateProject((p) => ({ ...p, chords: p.chords.map((c) => (c.id === id ? { ...c, beats: Math.max(1, Math.min(32, Math.round(beats))) } : c)) }));
  },
  setVoicing(id: string, voicingId: string | null) {
    updateProject((p) => ({ ...p, chords: p.chords.map((c) => (c.id === id ? { ...c, voicingId } : c)) }));
  },
  replace(chords: ProjectChord[]) {
    updateProject((p) => ({ ...p, chords }));
  },
  append(chords: ProjectChord[]) {
    updateProject((p) => ({ ...p, chords: [...p.chords, ...chords] }));
  },
  /** Change the project key; chords with numerals move with it, others stay. */
  setKey(key: string, transpose: boolean) {
    updateProject((p) => {
      const from = parseKeyId(p.key);
      const to = parseKeyId(key);
      if (!from || !to) return p;
      if (!transpose) return { ...p, key, chords: p.chords.map((c) => ({ ...c, numeral: chordOf(c) ? numeralIn(chordOf(c)!, key) : c.numeral })) };
      const shift = mod12(pcOf(to.tonic) - pcOf(from.tonic));
      const melodyShift = shift > 6 ? shift - 12 : shift;
      return {
        ...p,
        key,
        chords: p.chords.map((c) => {
          const chord = chordOf(c);
          if (!chord) return c;
          const moved = moveChord(chord, shift, to);
          return { ...c, root: noteId(moved.root), voicingId: null, numeral: numeralIn(moved, key) ?? c.numeral };
        }),
        melody: p.melody.map((n) => ({ ...n, midi: n.midi + melodyShift })),
      };
    });
  },
};

function moveChord(chord: Chord, shift: number, to: ReturnType<typeof parseKeyId>): Chord {
  const pc = mod12(pcOf(chord.root) + shift);
  // Spell the moved root the way the new key does if it's in the key.
  const inKey = to ? diatonicChords(to).find((d) => pcOf(d.chord.root) === pc) : undefined;
  const root = inKey ? inKey.chord.root : { letter: chord.root.letter, acc: chord.root.acc };
  if (!inKey) {
    const names = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];
    const parsed = parseNoteId(names[pc].replace("#", "s"));
    if (parsed) return { root: parsed, quality: chord.quality };
  }
  return { root, quality: chord.quality };
}

/* ------------------------------ arrangement ------------------------------ */

export function chordVoicing(c: ProjectChord) {
  const chord = chordOf(c);
  if (!chord) return null;
  if (c.voicingId) {
    const v = voicingsFor(chord).find((x) => x.id === c.voicingId);
    if (v) return v;
  }
  return chosenVoicing(chord, store.get().data.preferredVoicings);
}

let arrCache: { project: Project; preferred: unknown; arr: Arrangement } | null = null;

/** The playable arrangement for a project (cached: the scheduler asks every 25 ms). */
export function arrangementOf(p: Project): Arrangement {
  const preferred = store.get().data.preferredVoicings;
  if (arrCache && arrCache.project === p && arrCache.preferred === preferred) return arrCache.arr;
  const arr = buildArrangement(p);
  arrCache = { project: p, preferred, arr };
  return arr;
}

function buildArrangement(p: Project): Arrangement {
  return {
    bpm: p.bpm,
    beatsPerBar: p.beatsPerBar,
    chords: p.chords.map((c) => {
      const chord = chordOf(c);
      const v = chordVoicing(c);
      const pc = chord ? pcOf(chord.root) : 0;
      const midis = v ? voicingMidis(v) : chord ? chordTones(chord).map((t) => 60 + mod12(t.pc - 0)) : [];
      return { midis, bassMidi: 28 + mod12(pc - 4), beats: c.beats };
    }),
    loop: p.loop,
    countInBars: p.countInBars,
    metronome: p.mix.metronome.on,
    drums: p.mix.drums.style,
    strum: p.mix.chords.style,
    bass: p.mix.bass.on,
    melody: p.melody,
    ramp: p.ramp.enabled && !p.tracks.some((t) => t.activeTakeId) ? p.ramp : null,
  };
}

/* --------------------------------- mixer --------------------------------- */

interface Mixer {
  channels: Channels;
  tracks: GainNode;
  ctx: AudioContext;
}

let mixer: Mixer | null = null;

function getMixer(): Mixer | null {
  const ctx = getAudioContext();
  const out = masterBus();
  if (!ctx || !out) return null;
  if (mixer && mixer.ctx === ctx) return mixer;
  const g = () => {
    const n = ctx.createGain();
    n.connect(out);
    return n;
  };
  mixer = { ctx, channels: { metronome: g(), drums: g(), chords: g(), bass: g(), melody: g() }, tracks: g() };
  applyMix();
  return mixer;
}

/** Push the project's volume settings into the live mixer. */
export function applyMix(): void {
  const p = state.project;
  if (!mixer || !p) return;
  const t = mixer.ctx.currentTime;
  const set = (node: AudioNode, v: number) => (node as GainNode).gain.setTargetAtTime(v, t, 0.02);
  set(mixer.channels.metronome, p.mix.metronome.volume);
  set(mixer.channels.drums, p.mix.drums.volume);
  set(mixer.channels.chords, p.mix.chords.volume);
  set(mixer.channels.bass, p.mix.bass.volume);
  set(mixer.channels.melody, p.mix.melody.volume);
  set(mixer.tracks, p.mix.tracks.volume);
  for (const [trackId, node] of trackGains) {
    const track = p.tracks.find((x) => x.id === trackId);
    if (track) node.gain.setTargetAtTime(trackAudible(p, track.id) ? track.volume : 0, t, 0.02);
  }
}

export function trackAudible(p: Project, trackId: string): boolean {
  const track = p.tracks.find((t) => t.id === trackId);
  if (!track || track.muted) return false;
  const anySolo = p.tracks.some((t) => t.solo);
  return !anySolo || track.solo;
}

/* -------------------------------- transport -------------------------------- */

let transport: Transport | null = null;
const tickListeners = new Set<(info: TickInfo) => void>();

function getTransport(): Transport | null {
  const m = getMixer();
  if (!m) return null;
  if (!transport) {
    transport = new Transport(
      m.ctx,
      () => (state.project ? arrangementOf(state.project) : arrangementOf(newProject("", "C-major"))),
      () => getMixer()!.channels,
    );
    transport.onTick((info) => tickListeners.forEach((l) => l(info)));
    transport.onState((s) => {
      if (s !== "playing") stopTakes();
      if (s === "stopped" && state.recording) void finishRecording();
      set({ transport: s });
    });
  }
  return transport;
}

export function onTick(fn: (info: TickInfo) => void): () => void {
  tickListeners.add(fn);
  return () => tickListeners.delete(fn);
}

export function audioNow(): number {
  return mixer?.ctx.currentTime ?? 0;
}

export function play(options: { countIn?: boolean } = {}): void {
  const t = getTransport();
  if (!t || !state.project) return;
  metronome.stop();
  applyMix();
  t.start({ countIn: options.countIn ?? state.project.countInBars > 0 });
  void startTakes(t.zeroTime);
}

export function pause(): void {
  if (state.recording) return void stopRecordingAndTransport();
  transport?.pause();
}

export function stop(): void {
  transport?.stop();
}

export function restart(): void {
  transport?.stop();
  play();
}

export function setLiveBpm(bpm: number): void {
  transport?.setBpm(bpm);
}

export function transportBpm(): number {
  return transport?.bpm ?? state.project?.bpm ?? 80;
}

export function transportLoop(): number {
  return transport?.loop ?? 0;
}

/* ------------------------------ take playback ------------------------------ */

const decoded = new Map<string, AudioBuffer>();
const trackGains = new Map<string, GainNode>();
let playingSources: AudioBufferSourceNode[] = [];

export async function decodeTake(id: string): Promise<AudioBuffer | null> {
  const hit = decoded.get(id);
  if (hit) return hit;
  const ctx = getAudioContext();
  const blob = await getTakeAudio(id);
  if (!ctx || !blob) return null;
  try {
    const buf = await ctx.decodeAudioData(await blob.arrayBuffer());
    decoded.set(id, buf);
    return buf;
  } catch {
    return null;
  }
}

function trackGain(trackId: string): GainNode | null {
  const m = getMixer();
  if (!m) return null;
  let g = trackGains.get(trackId);
  if (!g) {
    g = m.ctx.createGain();
    g.connect(m.tracks);
    trackGains.set(trackId, g);
  }
  return g;
}

/** Latency to subtract from new takes: calibrated value, or the browser's estimate. */
export function effectiveLatencySec(): number {
  const prefs = store.get().data.audio;
  if (prefs.latencyCalibrated || prefs.latencyMs !== 0) return prefs.latencyMs / 1000;
  return outputLatency() + inputLatency();
}

async function startTakes(zeroTime: number) {
  const p = state.project;
  const m = getMixer();
  if (!p || !m) return;
  stopTakes();
  for (const track of p.tracks) {
    if (!track.activeTakeId) continue;
    const take = state.takes.find((t) => t.id === track.activeTakeId);
    if (!take) continue;
    const buf = await decodeTake(take.id);
    const g = trackGain(track.id);
    if (!buf || !g || transport?.state !== "playing") continue;
    g.gain.value = trackAudible(p, track.id) ? track.volume : 0;
    const when = zeroTime + take.startSec + track.offsetMs / 1000;
    const now = m.ctx.currentTime + 0.02;
    const src = m.ctx.createBufferSource();
    src.buffer = buf;
    src.connect(g);
    if (when >= now) src.start(when);
    else if (now - when < buf.duration) src.start(now, now - when);
    else continue;
    playingSources.push(src);
  }
}

function stopTakes() {
  for (const s of playingSources) {
    try {
      s.stop();
    } catch {
      /* not started */
    }
  }
  playingSources = [];
}

/** Audition one take on its own. */
export async function previewTake(id: string): Promise<AudioBufferSourceNode | null> {
  const m = getMixer();
  const buf = await decodeTake(id);
  if (!m || !buf) return null;
  const src = m.ctx.createBufferSource();
  src.buffer = buf;
  src.connect(m.tracks);
  src.start();
  return src;
}

/* -------------------------------- recording -------------------------------- */

let recorder: Recorder | null = null;
let recordTrackId: string | null = null;
let recordStartZero = 0;
let muteBackingWhileRecording = false;

export function setMuteBackingWhileRecording(on: boolean): void {
  muteBackingWhileRecording = on;
}

/**
 * Record a new take on a track while the progression plays (or silently if
 * `withBacking` is false; the metronome count-in still sounds).
 */
export async function startRecording(trackId: string | null, options: { withBacking: boolean }): Promise<string | null> {
  const p = state.project;
  const input = currentInput();
  if (!p) return "Open a project first.";
  if (!input) return "Choose an input in Audio setup first.";
  if (state.recording) return null;
  stop();
  metronome.stop();
  let track = p.tracks.find((t) => t.id === trackId);
  if (!track) {
    track = newTrack(`Track ${p.tracks.length + 1}`);
    updateProject((x) => ({ ...x, tracks: [...x.tracks, track!] }));
  }
  const t = getTransport();
  if (!t) return "Audio isn't available in this browser.";
  const prefs = store.get().data.audio;
  recorder = new Recorder(input.ctx, input.output, prefs.format, {
    projectId: p.id,
    trackId: track.id,
    trackName: track.name,
    startSec: null,
    bpm: p.bpm,
    startedAt: Date.now(),
  });
  recorder.onProgress = (seconds) => set({ recording: { trackId: track!.id, seconds } });
  recorder.onStorageError = () => set({ message: "Storage is full: the backup copy of this recording couldn't be saved. Stop soon and export your takes." });
  recordTrackId = track.id;
  await recorder.start();
  const m = getMixer()!;
  const mute = !options.withBacking || muteBackingWhileRecording;
  if (mute) {
    for (const k of ["drums", "chords", "bass", "melody"] as const) (m.channels[k] as GainNode).gain.value = 0;
    m.tracks.gain.value = 0;
  }
  set({ recording: { trackId: track.id, seconds: 0 } });
  actions.setBusy("A recording is in progress.");
  t.start({ countIn: true });
  recordStartZero = t.zeroTime;
  if (!mute) void startTakes(t.zeroTime);
  return null;
}

export async function stopRecordingAndTransport(): Promise<void> {
  if (!state.recording) return stop();
  await finishRecording();
  stop();
}

async function finishRecording(): Promise<void> {
  const rec = recorder;
  const trackId = recordTrackId;
  recorder = null;
  recordTrackId = null;
  if (!rec || !trackId) return;
  const result = await rec.stop();
  set({ recording: null });
  actions.setBusy(null);
  applyMix();
  try {
    await storeTake(result, trackId, recordStartZero);
    await rec.discardPending();
  } catch (e) {
    set({ message: `The take couldn't be saved (${e instanceof Error ? e.message : "storage error"}). Its backup copy is kept and can be recovered from My Progress → Data.` });
  }
}

async function storeTake(result: RecordingResult, trackId: string, zeroTime: number): Promise<void> {
  const p = state.project;
  if (!p) return;
  let blob: Blob;
  let peaks: number[] = [];
  let duration = result.durationSec;
  if (result.samples) {
    blob = encodeWav([result.samples], result.sampleRate);
    peaks = computePeaks(result.samples);
  } else {
    blob = result.blob!;
    try {
      const buf = await getAudioContext()!.decodeAudioData(await blob.arrayBuffer());
      duration = buf.duration;
      peaks = computePeaks(buf.getChannelData(0));
    } catch {
      /* keep the audio even if this browser can't decode it for a preview */
    }
  }
  const existing = state.takes.filter((t) => t.trackId === trackId).length;
  const meta: TakeMeta = {
    id: newId("take"),
    projectId: p.id,
    trackId,
    name: `Take ${existing + 1}`,
    createdAt: Date.now(),
    durationSec: duration,
    sampleRate: result.sampleRate,
    mimeType: result.mimeType,
    startSec: result.firstSampleTime - zeroTime - effectiveLatencySec(),
    peaks,
    bytes: blob.size,
    bpm: p.bpm,
  };
  await saveTake(meta, blob);
  updateProject((x) => ({ ...x, tracks: x.tracks.map((t) => (t.id === trackId ? { ...t, activeTakeId: meta.id } : t)) }));
  await flushSave();
  set({ takes: [...state.takes, meta], message: `Saved ${meta.name} (${duration.toFixed(1)} s).` });
}

/** Save a recovered (interrupted) recording as a take in its project. */
export async function saveRecoveredTake(meta: { projectId: string; trackId: string; trackName: string; bpm: number }, samples: Float32Array | null, blob: Blob | null, sampleRate: number, mimeType: string): Promise<void> {
  const audio = samples ? encodeWav([samples], sampleRate) : blob!;
  const take: TakeMeta = {
    id: newId("take"),
    projectId: meta.projectId,
    trackId: meta.trackId,
    name: "Recovered take",
    createdAt: Date.now(),
    durationSec: samples ? samples.length / sampleRate : 0,
    sampleRate,
    mimeType: samples ? "audio/wav" : mimeType,
    startSec: 0,
    peaks: samples ? computePeaks(samples) : [],
    bytes: audio.size,
    bpm: meta.bpm,
  };
  await saveTake(take, audio);
  const p = await getProject(meta.projectId);
  if (p && !p.tracks.some((t) => t.id === meta.trackId)) {
    await saveProject({ ...p, tracks: [...p.tracks, { ...newTrack(meta.trackName), id: meta.trackId, activeTakeId: take.id }] });
  }
  if (state.project?.id === meta.projectId) {
    const fresh = await getProject(meta.projectId);
    set({ project: fresh, takes: await listTakes(meta.projectId) });
  }
}

/** Delete a take and its audio; the track falls back to its newest remaining take. */
export async function removeTake(id: string): Promise<void> {
  await deleteTake(id);
  decoded.delete(id);
  const takes = state.takes.filter((t) => t.id !== id);
  set({ takes });
  updateProject((p) => ({
    ...p,
    tracks: p.tracks.map((t) => {
      if (t.activeTakeId !== id) return t;
      const rest = takes.filter((x) => x.trackId === t.id).sort((a, b) => b.createdAt - a.createdAt);
      return { ...t, activeTakeId: rest[0]?.id ?? null };
    }),
  }));
}

/** Delete a track and all of its takes. */
export async function removeTrack(trackId: string): Promise<void> {
  for (const t of state.takes.filter((x) => x.trackId === trackId)) await removeTake(t.id);
  updateProject((p) => ({ ...p, tracks: p.tracks.filter((t) => t.id !== trackId) }));
  trackGains.get(trackId)?.disconnect();
  trackGains.delete(trackId);
}

export async function renameTake(id: string, name: string): Promise<void> {
  const take = state.takes.find((t) => t.id === id);
  if (!take) return;
  const next = { ...take, name: name.slice(0, 80) || take.name };
  await updateTake(next);
  set({ takes: state.takes.map((t) => (t.id === id ? next : t)) });
}

export function clearMessage(): void {
  set({ message: null });
}

export function forgetDecoded(id: string): void {
  decoded.delete(id);
}

/* -------------------------------- helpers -------------------------------- */

export function setMelody(melody: MelodyNote[]): void {
  updateProject((p) => ({ ...p, melody }));
}

export function useAutoFlush(): void {
  useEffect(() => {
    const flush = () => void flushSave();
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, []);
}

/** Test helper. */
export function resetJam(): void {
  stop();
  transport = null;
  mixer = null;
  state = { project: null, takes: [], transport: "stopped", recording: null, saveError: null, saving: false, message: null };
  emit();
}

/**
 * Saved data: settings, the current key, progress ratings, favorites, recent
 * chords. Everything lives in localStorage; export/import moves it between
 * devices as a JSON file. Imports are sanitized field by field.
 */

import { parseChordId } from "../theory/chords";
import { CIRCLE, keyId, parseKeyId } from "../theory/keys";
import { pcOf } from "../theory/notes";
import { PATTERN_COUNT } from "../theory/scalePatterns";

export const STORAGE_KEY = "chordkey.v2";
export const LEGACY_STORAGE_KEY = "chordkey.v1";
export const RECENT_LIMIT = 12;

export type Theme = "dark" | "light" | "system";

export interface Settings {
  theme: Theme;
  positions: "beginner" | "all";
  keyView: "circle" | "strip";
  minorSystem: "natural" | "harmonic";
  chordSize: "triads" | "sevenths";
  neckLabels: "notes" | "degrees";
  sound: boolean;
  /** Show a separate 1–5 rating for each shape in the chord view. */
  shapeRatings: boolean;
}

export interface SoloSettings {
  patterns: boolean[];
  pentatonic: boolean;
  names: boolean;
}

export interface AudioPrefs {
  /** Selected input device id (browser-specific; may be stale after a reboot). */
  deviceId: string | null;
  /** Human label of that device, so it can be re-found if the id changes. */
  deviceLabel: string | null;
  channel: "mix" | "left" | "right";
  /** Recording gain as a multiplier, 0.25–4 (−12 dB … +12 dB). */
  gain: number;
  /** Round-trip latency to subtract from takes, in milliseconds. */
  latencyMs: number;
  latencyCalibrated: boolean;
  /** Recording format: lossless WAV (exact sync) or compressed (smaller). */
  format: "wav" | "compressed";
}

export interface RoutineItem {
  id: string;
  /** Serialized exercise spec (see practice/exercises.ts). */
  spec: Record<string, string | number>;
  label: string;
  createdAt: number;
}

export interface SavedData {
  version: 2;
  key: string;
  settings: Settings;
  /** chordId ("11:m") → 1–5. Absent means not rated yet. */
  progress: Record<string, number>;
  /** voicingId ("11:m@x24432") → 1–5. */
  shapeProgress: Record<string, number>;
  favorites: string[];
  recent: string[];
  /** Last chord opened, spelled: "Bs:m" style root id + quality. */
  lastChord: string | null;
  capo: number;
  solo: SoloSettings;
  /** chordId → voicingId: the fingering used in practice and Jam Studio. */
  preferredVoicings: Record<string, string>;
  audio: AudioPrefs;
  routines: RoutineItem[];
  metronome: { bpm: number; beats: number };
  activeProjectId: string | null;
  /** ISO time of the last full backup export, for reminders. */
  lastBackupAt: string | null;
}

export const DEFAULT_AUDIO: AudioPrefs = {
  deviceId: null,
  deviceLabel: null,
  channel: "mix",
  gain: 1,
  latencyMs: 0,
  latencyCalibrated: false,
  format: "wav",
};

export const DEFAULT_SETTINGS: Settings = {
  theme: "dark",
  positions: "beginner",
  keyView: "circle",
  minorSystem: "natural",
  chordSize: "triads",
  neckLabels: "notes",
  sound: true,
  shapeRatings: false,
};

export function defaultData(): SavedData {
  return {
    version: 2,
    key: "B-minor",
    settings: { ...DEFAULT_SETTINGS },
    progress: {},
    shapeProgress: {},
    favorites: [],
    recent: [],
    lastChord: null,
    capo: 0,
    solo: { patterns: [true, true, false, false, false], pentatonic: false, names: true },
    preferredVoicings: {},
    audio: { ...DEFAULT_AUDIO },
    routines: [],
    metronome: { bpm: 80, beats: 4 },
    activeProjectId: null,
    lastBackupAt: null,
  };
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

function pick<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

function validRating(v: unknown): v is number {
  return Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 5;
}

function validVoicingId(id: string): boolean {
  const [chord, frets] = id.split("@");
  return Boolean(parseChordId(chord) && frets && /^[x0-9-]{6,17}$/.test(frets));
}

function ratings(value: unknown, validKey: (k: string) => boolean): Record<string, number> {
  if (!isRecord(value)) return {};
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(value)) if (validKey(k) && validRating(v)) out[k] = v;
  return out;
}

function chordIdList(value: unknown, limit: number): string[] {
  if (!Array.isArray(value)) return [];
  const ids = value.filter((v): v is string => typeof v === "string" && Boolean(parseChordId(v)));
  return [...new Set(ids)].slice(0, limit);
}

function num(value: unknown, min: number, max: number, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) && value >= min && value <= max ? value : fallback;
}

function str(value: unknown, max = 300): string | null {
  return typeof value === "string" && value.length <= max ? value : null;
}

function preferred(value: unknown): Record<string, string> {
  if (!isRecord(value)) return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(value)) if (parseChordId(k) && typeof v === "string" && validVoicingId(v) && v.startsWith(`${k}@`)) out[k] = v;
  return out;
}

function audioPrefs(value: unknown): AudioPrefs {
  const a = isRecord(value) ? value : {};
  return {
    deviceId: str(a.deviceId),
    deviceLabel: str(a.deviceLabel),
    channel: pick(a.channel, ["mix", "left", "right"], DEFAULT_AUDIO.channel),
    gain: num(a.gain, 0.25, 4, DEFAULT_AUDIO.gain),
    latencyMs: num(a.latencyMs, -500, 1000, DEFAULT_AUDIO.latencyMs),
    latencyCalibrated: typeof a.latencyCalibrated === "boolean" ? a.latencyCalibrated : false,
    format: pick(a.format, ["wav", "compressed"], DEFAULT_AUDIO.format),
  };
}

function routines(value: unknown): RoutineItem[] {
  if (!Array.isArray(value)) return [];
  const out: RoutineItem[] = [];
  for (const r of value) {
    if (!isRecord(r) || !str(r.id, 80) || !str(r.label) || !isRecord(r.spec)) continue;
    const spec: Record<string, string | number> = {};
    for (const [k, v] of Object.entries(r.spec)) if ((typeof v === "string" && v.length < 200) || (typeof v === "number" && Number.isFinite(v))) spec[k] = v;
    out.push({ id: r.id as string, label: r.label as string, spec, createdAt: num(r.createdAt, 0, 8.64e15, 0) });
  }
  return out.slice(0, 100);
}

/** Turn anything (parsed JSON, old saves) into well-formed data. Never throws. */
export function sanitize(raw: unknown): SavedData {
  const base = defaultData();
  if (!isRecord(raw)) return base;
  const s = isRecord(raw.settings) ? raw.settings : {};
  const solo = isRecord(raw.solo) ? raw.solo : {};
  const patterns =
    Array.isArray(solo.patterns) && solo.patterns.length === PATTERN_COUNT && solo.patterns.every((p) => typeof p === "boolean")
      ? (solo.patterns as boolean[])
      : base.solo.patterns;
  return {
    version: 2,
    key: typeof raw.key === "string" && parseKeyId(raw.key) ? raw.key : base.key,
    settings: {
      theme: pick(s.theme, ["dark", "light", "system"], base.settings.theme),
      positions: pick(s.positions, ["beginner", "all"], base.settings.positions),
      keyView: pick(s.keyView, ["circle", "strip"], base.settings.keyView),
      minorSystem: pick(s.minorSystem, ["natural", "harmonic"], base.settings.minorSystem),
      chordSize: pick(s.chordSize, ["triads", "sevenths"], base.settings.chordSize),
      neckLabels: pick(s.neckLabels, ["notes", "degrees"], base.settings.neckLabels),
      sound: typeof s.sound === "boolean" ? s.sound : base.settings.sound,
      shapeRatings: typeof s.shapeRatings === "boolean" ? s.shapeRatings : base.settings.shapeRatings,
    },
    progress: ratings(raw.progress, (k) => Boolean(parseChordId(k))),
    shapeProgress: ratings(raw.shapeProgress, validVoicingId),
    favorites: chordIdList(raw.favorites, 500),
    recent: chordIdList(raw.recent, RECENT_LIMIT),
    lastChord: typeof raw.lastChord === "string" && /^[A-G](s{0,2}|b{0,2}):[A-Za-z0-9]+$/.test(raw.lastChord) ? raw.lastChord : null,
    capo: Number.isInteger(raw.capo) && (raw.capo as number) >= 0 && (raw.capo as number) <= 7 ? (raw.capo as number) : 0,
    solo: {
      patterns,
      pentatonic: typeof solo.pentatonic === "boolean" ? solo.pentatonic : base.solo.pentatonic,
      names: typeof solo.names === "boolean" ? solo.names : base.solo.names,
    },
    preferredVoicings: preferred(raw.preferredVoicings),
    audio: audioPrefs(raw.audio),
    routines: routines(raw.routines),
    metronome: {
      bpm: Math.round(num(isRecord(raw.metronome) ? raw.metronome.bpm : undefined, 30, 260, 80)),
      beats: Math.round(num(isRecord(raw.metronome) ? raw.metronome.beats : undefined, 1, 12, 4)),
    },
    activeProjectId: str(raw.activeProjectId, 80),
    lastBackupAt: typeof raw.lastBackupAt === "string" && !Number.isNaN(Date.parse(raw.lastBackupAt)) ? raw.lastBackupAt : null,
  };
}

/** Carry over the key and solo settings saved by the original single-page app. */
export function migrateLegacy(raw: unknown): SavedData | null {
  if (!isRecord(raw)) return null;
  const data = defaultData();
  if (Number.isInteger(raw.pc) && typeof raw.minor === "boolean") {
    const minor = raw.minor;
    const slot = CIRCLE.find((c) => pcOf(minor ? c.minor : c.major) === raw.pc);
    if (slot) data.key = keyId({ tonic: minor ? slot.minor : slot.major, mode: minor ? "minor" : "major" });
  }
  if (Number.isInteger(raw.capo) && (raw.capo as number) >= 0 && (raw.capo as number) <= 7) data.capo = raw.capo as number;
  if (typeof raw.names === "boolean") data.solo.names = raw.names;
  if (typeof raw.pentatonic === "boolean") data.solo.pentatonic = raw.pentatonic;
  if (Array.isArray(raw.patterns) && raw.patterns.length === PATTERN_COUNT && raw.patterns.every((p) => typeof p === "boolean")) {
    data.solo.patterns = raw.patterns as boolean[];
  }
  return data;
}

function storage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

export function loadData(): SavedData {
  const store = storage();
  if (!store) return defaultData();
  try {
    const current = store.getItem(STORAGE_KEY);
    if (current) return sanitize(JSON.parse(current));
    const legacy = store.getItem(LEGACY_STORAGE_KEY);
    if (legacy) return migrateLegacy(JSON.parse(legacy)) ?? defaultData();
  } catch {
    /* corrupted storage: start fresh */
  }
  return defaultData();
}

export function saveData(data: SavedData): boolean {
  const store = storage();
  if (!store) return false;
  try {
    store.setItem(STORAGE_KEY, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

export interface BackupFile {
  app: "chords-in-a-key";
  exportedAt: string;
  data: SavedData;
}

export function exportBackup(data: SavedData, now = new Date()): string {
  const file: BackupFile = { app: "chords-in-a-key", exportedAt: now.toISOString(), data };
  return JSON.stringify(file, null, 2);
}

/** Parse a backup file. Returns null if it isn't one of ours. */
export function importBackup(text: string): SavedData | null {
  try {
    const parsed: unknown = JSON.parse(text);
    if (!isRecord(parsed) || parsed.app !== "chords-in-a-key" || !isRecord(parsed.data)) return null;
    return sanitize(parsed.data);
  } catch {
    return null;
  }
}

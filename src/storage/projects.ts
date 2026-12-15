/**
 * Jam Studio projects, saved progressions, takes and their audio, all in
 * IndexedDB. Project metadata autosaves; audio is written once per finished
 * take (with crash-recovery chunks written while recording, see recorder).
 */

import { useEffect, useSyncExternalStore } from "react";
import type { DrumStyle, MelodyNote, RampConfig, StrumStyle } from "../audio/timeline";
import { QUALITIES, type QualityId } from "../theory/chords";
import { parseKeyId } from "../theory/keys";
import { parseNoteId } from "../theory/notes";
import { dbAll, dbByIndex, dbDelete, dbGet, dbPut, dbPutMany, newId } from "./db";

export interface ProjectChord {
  id: string;
  /** Root as a note id ("Bb", "Fs"). */
  root: string;
  quality: QualityId;
  /** Roman numeral when the chord came from the key or a preset, else null. */
  numeral: string | null;
  /** Chosen fingering (voicing id) or null for the default. */
  voicingId: string | null;
  beats: number;
}

export interface Track {
  id: string;
  name: string;
  /** 0–1.5 */
  volume: number;
  muted: boolean;
  solo: boolean;
  activeTakeId: string | null;
  /** Extra nudge on top of the global latency, ms (positive = later). */
  offsetMs: number;
}

export interface Mix {
  metronome: { on: boolean; volume: number };
  drums: { style: DrumStyle; volume: number };
  chords: { style: StrumStyle; volume: number };
  bass: { on: boolean; volume: number };
  melody: { volume: number };
  tracks: { volume: number };
}

export interface Project {
  id: string;
  version: 1;
  name: string;
  key: string;
  bpm: number;
  beatsPerBar: number;
  chords: ProjectChord[];
  loop: boolean;
  countInBars: number;
  mix: Mix;
  ramp: RampConfig;
  /** Beats before a change that the next chord is highlighted. */
  previewBeats: number;
  melody: MelodyNote[];
  tracks: Track[];
  createdAt: number;
  updatedAt: number;
}

export interface TakeMeta {
  id: string;
  projectId: string;
  trackId: string;
  name: string;
  createdAt: number;
  durationSec: number;
  sampleRate: number;
  mimeType: string;
  /** Where the take starts on the project timeline, seconds from beat 1 (after latency correction). */
  startSec: number;
  /** Peak level (0–1) per slice, for the waveform preview. */
  peaks: number[];
  bytes: number;
  /** BPM the take was recorded at (alignment only holds at this tempo). */
  bpm: number;
}

export interface SavedProgression {
  id: string;
  name: string;
  /** Saved relative to a key mode, as numerals, so it transposes. */
  mode: "major" | "minor";
  steps: { numeral: string | null; root: string; quality: QualityId; beats: number }[];
  createdAt: number;
}

export const DEFAULT_MIX: Mix = {
  metronome: { on: true, volume: 0.7 },
  drums: { style: "off", volume: 0.7 },
  chords: { style: "whole", volume: 0.8 },
  bass: { on: false, volume: 0.7 },
  melody: { volume: 0.8 },
  tracks: { volume: 1 },
};

export function newProject(name: string, key: string, now = Date.now()): Project {
  return {
    id: newId("proj"),
    version: 1,
    name,
    key,
    bpm: 80,
    beatsPerBar: 4,
    chords: [],
    loop: true,
    countInBars: 1,
    mix: structuredClone(DEFAULT_MIX),
    ramp: { enabled: false, step: 5, every: 2, max: 140 },
    previewBeats: 2,
    melody: [],
    tracks: [],
    createdAt: now,
    updatedAt: now,
  };
}

export function newTrack(name: string): Track {
  return { id: newId("trk"), name, volume: 1, muted: false, solo: false, activeTakeId: null, offsetMs: 0 };
}

/* ------------------------- validation (imports) ------------------------- */

const isRec = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const num = (v: unknown, min: number, max: number, d: number) => (typeof v === "number" && Number.isFinite(v) && v >= min && v <= max ? v : d);
const bool = (v: unknown, d: boolean) => (typeof v === "boolean" ? v : d);
const text = (v: unknown, d: string, max = 120) => (typeof v === "string" && v.trim() ? v.slice(0, max) : d);
const oneOf = <T extends string>(v: unknown, all: readonly T[], d: T): T => (all.includes(v as T) ? (v as T) : d);

export function sanitizeProject(raw: unknown): Project | null {
  if (!isRec(raw) || typeof raw.id !== "string") return null;
  const base = newProject("Untitled", "C-major");
  const m = isRec(raw.mix) ? raw.mix : {};
  const sub = (k: string) => (isRec(m[k]) ? (m[k] as Record<string, unknown>) : {});
  const chords: ProjectChord[] = Array.isArray(raw.chords)
    ? raw.chords.flatMap((c): ProjectChord[] => {
        if (!isRec(c) || typeof c.root !== "string" || !parseNoteId(c.root) || !(typeof c.quality === "string" && c.quality in QUALITIES)) return [];
        return [
          {
            id: text(c.id, newId("ch"), 80),
            root: c.root,
            quality: c.quality as QualityId,
            numeral: typeof c.numeral === "string" ? c.numeral.slice(0, 12) : null,
            voicingId: typeof c.voicingId === "string" ? c.voicingId.slice(0, 60) : null,
            beats: Math.round(num(c.beats, 1, 32, 4)),
          },
        ];
      }).slice(0, 64)
    : [];
  const tracks: Track[] = Array.isArray(raw.tracks)
    ? raw.tracks.flatMap((t): Track[] =>
        isRec(t) && typeof t.id === "string"
          ? [
              {
                id: t.id,
                name: text(t.name, "Track"),
                volume: num(t.volume, 0, 1.5, 1),
                muted: bool(t.muted, false),
                solo: bool(t.solo, false),
                activeTakeId: typeof t.activeTakeId === "string" ? t.activeTakeId : null,
                offsetMs: num(t.offsetMs, -2000, 2000, 0),
              },
            ]
          : [],
      ).slice(0, 16)
    : [];
  const melody: MelodyNote[] = Array.isArray(raw.melody)
    ? raw.melody.flatMap((n): MelodyNote[] => (isRec(n) ? [{ step: Math.round(num(n.step, 0, 4096, 0)), midi: Math.round(num(n.midi, 24, 108, 60)), length: Math.round(num(n.length, 1, 64, 1)) }] : [])).slice(0, 2000)
    : [];
  const ramp = isRec(raw.ramp) ? raw.ramp : {};
  return {
    id: raw.id.slice(0, 80),
    version: 1,
    name: text(raw.name, "Untitled"),
    key: typeof raw.key === "string" && parseKeyId(raw.key) ? raw.key : base.key,
    bpm: Math.round(num(raw.bpm, 30, 260, 80)),
    beatsPerBar: Math.round(num(raw.beatsPerBar, 2, 7, 4)),
    chords,
    loop: bool(raw.loop, true),
    countInBars: Math.round(num(raw.countInBars, 0, 2, 1)),
    mix: {
      metronome: { on: bool(sub("metronome").on, true), volume: num(sub("metronome").volume, 0, 1.5, 0.7) },
      drums: { style: oneOf(sub("drums").style, ["off", "rock", "pop", "shuffle", "four"] as const, "off"), volume: num(sub("drums").volume, 0, 1.5, 0.7) },
      chords: { style: oneOf(sub("chords").style, ["off", "whole", "beats", "folk", "arpeggio"] as const, "whole"), volume: num(sub("chords").volume, 0, 1.5, 0.8) },
      bass: { on: bool(sub("bass").on, false), volume: num(sub("bass").volume, 0, 1.5, 0.7) },
      melody: { volume: num(sub("melody").volume, 0, 1.5, 0.8) },
      tracks: { volume: num(sub("tracks").volume, 0, 1.5, 1) },
    },
    ramp: { enabled: bool(ramp.enabled, false), step: Math.round(num(ramp.step, 1, 20, 5)), every: Math.round(num(ramp.every, 1, 16, 2)), max: Math.round(num(ramp.max, 40, 260, 140)) },
    previewBeats: Math.round(num(raw.previewBeats, 0, 8, 2)),
    melody,
    tracks,
    createdAt: num(raw.createdAt, 0, 8.64e15, Date.now()),
    updatedAt: num(raw.updatedAt, 0, 8.64e15, Date.now()),
  };
}

export function sanitizeTake(raw: unknown): TakeMeta | null {
  if (!isRec(raw) || typeof raw.id !== "string" || typeof raw.projectId !== "string" || typeof raw.trackId !== "string") return null;
  return {
    id: raw.id.slice(0, 80),
    projectId: raw.projectId.slice(0, 80),
    trackId: raw.trackId.slice(0, 80),
    name: text(raw.name, "Take"),
    createdAt: num(raw.createdAt, 0, 8.64e15, Date.now()),
    durationSec: num(raw.durationSec, 0, 86400, 0),
    sampleRate: num(raw.sampleRate, 8000, 192000, 48000),
    mimeType: text(raw.mimeType, "audio/wav", 80),
    startSec: num(raw.startSec, -3600, 86400, 0),
    peaks: Array.isArray(raw.peaks) ? raw.peaks.filter((p): p is number => typeof p === "number").slice(0, 2000) : [],
    bytes: num(raw.bytes, 0, 1e12, 0),
    bpm: num(raw.bpm, 30, 260, 80),
  };
}

/* ------------------------------ reactive list ------------------------------ */

let projects: Project[] = [];
let loaded = false;
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function loadProjects(force = false): Promise<void> {
  if (loading && !force) return loading;
  loading = dbAll<Project>("projects").then((all) => {
    projects = all.map(sanitizeProject).filter((p): p is Project => Boolean(p)).sort((a, b) => b.updatedAt - a.updatedAt);
    loaded = true;
    emit();
  });
  return loading;
}

export function useProjects(): { projects: Project[]; loaded: boolean } {
  useEffect(() => {
    void loadProjects();
  }, []);
  const list = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => projects,
    () => projects,
  );
  return { projects: list, loaded };
}

export function cachedProject(id: string | null): Project | null {
  return id ? projects.find((p) => p.id === id) ?? null : null;
}

export async function saveProject(p: Project): Promise<Project> {
  const next = { ...p, updatedAt: Date.now() };
  projects = [next, ...projects.filter((x) => x.id !== p.id)];
  emit();
  await dbPut("projects", next);
  return next;
}

export async function getProject(id: string): Promise<Project | null> {
  const raw = await dbGet<Project>("projects", id);
  return raw ? sanitizeProject(raw) : null;
}

export async function deleteProject(id: string): Promise<void> {
  const takes = await listTakes(id);
  for (const t of takes) {
    await dbDelete("audio", t.id);
    await dbDelete("takes", t.id);
  }
  await dbDelete("projects", id);
  projects = projects.filter((p) => p.id !== id);
  emit();
}

/** Copy a project with all of its takes and audio. */
export async function duplicateProject(id: string, name?: string): Promise<Project | null> {
  const src = await getProject(id);
  if (!src) return null;
  const copy: Project = { ...structuredClone(src), id: newId("proj"), name: name ?? `${src.name} (copy)`, createdAt: Date.now(), updatedAt: Date.now() };
  const trackMap = new Map<string, string>();
  copy.tracks = copy.tracks.map((t) => {
    const nt = { ...t, id: newId("trk") };
    trackMap.set(t.id, nt.id);
    return nt;
  });
  const takes = await listTakes(id);
  const takeMap = new Map<string, string>();
  for (const t of takes) {
    const blob = await getTakeAudio(t.id);
    if (!blob) continue;
    const nid = newId("take");
    takeMap.set(t.id, nid);
    await dbPutMany([
      { store: "takes", value: { ...t, id: nid, projectId: copy.id, trackId: trackMap.get(t.trackId) ?? t.trackId } },
      { store: "audio", value: { id: nid, blob } },
    ]);
  }
  copy.tracks = copy.tracks.map((t) => ({ ...t, activeTakeId: t.activeTakeId ? takeMap.get(t.activeTakeId) ?? null : null }));
  return saveProject(copy);
}

/* --------------------------------- takes --------------------------------- */

export async function listTakes(projectId: string): Promise<TakeMeta[]> {
  const all = await dbByIndex<TakeMeta>("takes", "projectId", projectId);
  return all.map(sanitizeTake).filter((t): t is TakeMeta => Boolean(t)).sort((a, b) => a.createdAt - b.createdAt);
}

/** Save a finished take: metadata and audio in one transaction, so neither exists without the other. */
export async function saveTake(meta: TakeMeta, blob: Blob): Promise<void> {
  await dbPutMany([
    { store: "takes", value: meta },
    { store: "audio", value: { id: meta.id, blob } },
  ]);
}

export async function updateTake(meta: TakeMeta): Promise<void> {
  await dbPut("takes", meta);
}

export async function deleteTake(id: string): Promise<void> {
  await dbDelete("audio", id);
  await dbDelete("takes", id);
}

export async function getTakeAudio(id: string): Promise<Blob | null> {
  const rec = await dbGet<{ id: string; blob: Blob }>("audio", id);
  return rec?.blob ?? null;
}

/* --------------------------- saved progressions --------------------------- */

export async function listSavedProgressions(): Promise<SavedProgression[]> {
  return (await dbAll<SavedProgression>("progressions")).sort((a, b) => b.createdAt - a.createdAt);
}

export async function saveProgression(p: SavedProgression): Promise<void> {
  await dbPut("progressions", p);
}

export async function deleteProgression(id: string): Promise<void> {
  await dbDelete("progressions", id);
}

/** Test helper. */
export function resetProjectsCache(): void {
  projects = [];
  loaded = false;
  loading = null;
  emit();
}

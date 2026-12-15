/**
 * Full backups and single-project files, as ZIP archives:
 *
 *   manifest.json                       what this file is
 *   settings.json                       key, ratings, favorites, preferences (backup only)
 *   practice.json                       practice log (backup only)
 *   progressions.json                   saved progressions (backup only)
 *   projects/<id>/project.json          a Jam Studio project
 *   projects/<id>/takes.json            its takes' metadata
 *   projects/<id>/audio/<take id>.<ext> each take's audio, untouched
 *
 * Everything is validated on import; unknown or damaged parts are skipped
 * and reported rather than trusted.
 */

import { isExerciseSpec } from "../practice/exercises";
import { practiceEvents, replacePracticeLog } from "../practice/log";
import type { PracticeEvent } from "../practice/stats";
import { exportBackup, importBackup, type SavedData } from "../state/persist";
import { dbAll, dbPut, dbPutMany, newId } from "./db";
import {
  getTakeAudio,
  listTakes,
  loadProjects,
  type Project,
  sanitizeProject,
  sanitizeTake,
  type SavedProgression,
  type TakeMeta,
} from "./projects";
import { entryText, readZip, textEntry, writeZip, type ZipEntry } from "./zip";

export const APP_ID = "chords-in-a-key";
export const FORMAT_VERSION = 1;

interface Manifest {
  app: typeof APP_ID;
  type: "backup" | "project";
  version: number;
  createdAt: string;
  projects: number;
  takes: number;
}

function extFor(mime: string): string {
  if (mime.includes("wav")) return "wav";
  if (mime.includes("ogg")) return "ogg";
  if (mime.includes("mp4")) return "m4a";
  if (mime.includes("webm")) return "webm";
  return "bin";
}

async function projectEntries(p: Project): Promise<{ entries: ZipEntry[]; takes: number; missing: number }> {
  const takes = await listTakes(p.id);
  const entries: ZipEntry[] = [textEntry(`projects/${p.id}/project.json`, JSON.stringify(p, null, 2)), textEntry(`projects/${p.id}/takes.json`, JSON.stringify(takes, null, 2))];
  let missing = 0;
  for (const t of takes) {
    const blob = await getTakeAudio(t.id);
    if (!blob) {
      missing++;
      continue;
    }
    entries.push({ name: `projects/${p.id}/audio/${t.id}.${extFor(t.mimeType)}`, data: new Uint8Array(await blob.arrayBuffer()) });
  }
  return { entries, takes: takes.length - missing, missing };
}

/** One project with its audio, as a .zip Blob. */
export async function exportProjectZip(p: Project): Promise<Blob> {
  const { entries, takes } = await projectEntries(p);
  const manifest: Manifest = { app: APP_ID, type: "project", version: FORMAT_VERSION, createdAt: new Date().toISOString(), projects: 1, takes };
  return new Blob([writeZip([textEntry("manifest.json", JSON.stringify(manifest, null, 2)), ...entries])], { type: "application/zip" });
}

/** Everything: settings, practice log, progressions, projects and audio. */
export async function exportFullBackup(data: SavedData): Promise<{ blob: Blob; projects: number; takes: number; missing: number }> {
  const projects = (await dbAll<Project>("projects")).map(sanitizeProject).filter((p): p is Project => Boolean(p));
  const progressions = await dbAll<SavedProgression>("progressions");
  const all: ZipEntry[] = [textEntry("settings.json", exportBackup(data)), textEntry("practice.json", JSON.stringify(practiceEvents())), textEntry("progressions.json", JSON.stringify(progressions))];
  let takes = 0;
  let missing = 0;
  for (const p of projects) {
    const r = await projectEntries(p);
    all.push(...r.entries);
    takes += r.takes;
    missing += r.missing;
  }
  const manifest: Manifest = { app: APP_ID, type: "backup", version: FORMAT_VERSION, createdAt: new Date().toISOString(), projects: projects.length, takes };
  const blob = new Blob([writeZip([textEntry("manifest.json", JSON.stringify(manifest, null, 2)), ...all])], { type: "application/zip" });
  return { blob, projects: projects.length, takes, missing };
}

export interface ImportSummary {
  type: "backup" | "project";
  settings: SavedData | null;
  practice: PracticeEvent[];
  progressions: SavedProgression[];
  projects: { project: Project; takes: { meta: TakeMeta; audio: Blob }[] }[];
  warnings: string[];
  createdAt: string | null;
}

function sanitizeEvent(raw: unknown): PracticeEvent | null {
  if (typeof raw !== "object" || raw === null) return null;
  const e = raw as Record<string, unknown>;
  if (typeof e.id !== "string" || typeof e.start !== "number" || typeof e.durationSec !== "number" || !isExerciseSpec(e.spec)) return null;
  if (typeof e.item !== "string" || typeof e.label !== "string") return null;
  const n = (v: unknown, lo: number, hi: number) => (typeof v === "number" && v >= lo && v <= hi ? v : undefined);
  return {
    id: e.id.slice(0, 80),
    start: e.start,
    durationSec: Math.max(0, Math.min(86400, Math.round(e.durationSec))),
    kind: e.spec.kind,
    item: e.item.slice(0, 120),
    label: e.label.slice(0, 160),
    key: typeof e.key === "string" ? e.key : null,
    root: typeof e.root === "number" && e.root >= 0 && e.root < 12 ? e.root : null,
    spec: e.spec,
    confidence: n(e.confidence, 1, 5),
    difficulty: n(e.difficulty, 1, 5),
    measured: typeof e.measured === "object" && e.measured !== null && typeof (e.measured as { value?: unknown }).value === "number" ? (e.measured as PracticeEvent["measured"]) : undefined,
    bpm: n(e.bpm, 20, 300),
  };
}

function parseJson(text: string | null): unknown {
  if (text === null) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** Read and validate a backup or project zip without changing anything yet. */
export async function readArchive(file: Blob): Promise<ImportSummary> {
  const files = await readZip(await file.arrayBuffer());
  const manifest = parseJson(entryText(files, "manifest.json")) as Partial<Manifest> | null;
  if (!manifest || manifest.app !== APP_ID || (manifest.type !== "backup" && manifest.type !== "project")) throw new Error("This zip wasn’t made by this app.");
  if (typeof manifest.version === "number" && manifest.version > FORMAT_VERSION) throw new Error("This file was made by a newer version of the app. Update the app (reload) and try again.");
  const warnings: string[] = [];
  const settingsText = entryText(files, "settings.json");
  const settings = settingsText ? importBackup(settingsText) : null;
  if (settingsText && !settings) warnings.push("Settings were unreadable and will be skipped.");
  const practiceRaw = parseJson(entryText(files, "practice.json"));
  const practice = Array.isArray(practiceRaw) ? practiceRaw.map(sanitizeEvent).filter((e): e is PracticeEvent => Boolean(e)) : [];
  if (Array.isArray(practiceRaw) && practice.length < practiceRaw.length) warnings.push(`${practiceRaw.length - practice.length} practice entries were invalid and skipped.`);
  const progRaw = parseJson(entryText(files, "progressions.json"));
  const progressions = Array.isArray(progRaw)
    ? progRaw.filter((p): p is SavedProgression => typeof p === "object" && p !== null && typeof p.id === "string" && typeof p.name === "string" && Array.isArray(p.steps) && (p.mode === "major" || p.mode === "minor"))
    : [];

  const projectIds = new Set<string>();
  for (const name of files.keys()) {
    const m = /^projects\/([^/]+)\/project\.json$/.exec(name);
    if (m) projectIds.add(m[1]);
  }
  const projects: ImportSummary["projects"] = [];
  for (const id of projectIds) {
    const project = sanitizeProject(parseJson(entryText(files, `projects/${id}/project.json`)));
    if (!project) {
      warnings.push(`A project (${id}) was unreadable and skipped.`);
      continue;
    }
    const takesRaw = parseJson(entryText(files, `projects/${id}/takes.json`));
    const takes: { meta: TakeMeta; audio: Blob }[] = [];
    for (const raw of Array.isArray(takesRaw) ? takesRaw : []) {
      const meta = sanitizeTake(raw);
      if (!meta) continue;
      const audioName = [...files.keys()].find((n) => n.startsWith(`projects/${id}/audio/${meta.id}.`));
      const data = audioName ? files.get(audioName) : undefined;
      if (!data) {
        warnings.push(`Audio for “${meta.name}” in “${project.name}” is missing.`);
        continue;
      }
      takes.push({ meta, audio: new Blob([data as Uint8Array<ArrayBuffer>], { type: meta.mimeType }) });
    }
    projects.push({ project, takes });
  }
  return { type: manifest.type, settings, practice, progressions, projects, warnings, createdAt: typeof manifest.createdAt === "string" ? manifest.createdAt : null };
}

/** Give a project (and its tracks and takes) fresh ids so it never overwrites an existing one. */
function freshCopy(entry: ImportSummary["projects"][number]): ImportSummary["projects"][number] {
  const pid = newId("proj");
  const trackIds = new Map(entry.project.tracks.map((t) => [t.id, newId("trk")]));
  const takeIds = new Map(entry.takes.map((t) => [t.meta.id, newId("take")]));
  return {
    project: {
      ...entry.project,
      id: pid,
      tracks: entry.project.tracks.map((t) => ({ ...t, id: trackIds.get(t.id)!, activeTakeId: t.activeTakeId ? (takeIds.get(t.activeTakeId) ?? null) : null })),
    },
    takes: entry.takes.map((t) => ({ meta: { ...t.meta, id: takeIds.get(t.meta.id)!, projectId: pid, trackId: trackIds.get(t.meta.trackId) ?? t.meta.trackId }, audio: t.audio })),
  };
}

async function writeProject(entry: ImportSummary["projects"][number]): Promise<void> {
  await dbPut("projects", entry.project);
  for (const t of entry.takes) {
    await dbPutMany([
      { store: "takes", value: { ...t.meta, bytes: t.audio.size } },
      { store: "audio", value: { id: t.meta.id, blob: t.audio } },
    ]);
  }
}

/** Import projects from an archive as new copies. Returns their new ids. */
export async function importProjects(summary: ImportSummary): Promise<string[]> {
  const ids: string[] = [];
  for (const entry of summary.projects) {
    const copy = freshCopy(entry);
    await writeProject(copy);
    ids.push(copy.project.id);
  }
  await loadProjects(true);
  return ids;
}

/**
 * Restore a full backup. Practice entries and progressions are merged (by
 * id); projects with the same id are replaced by the backup's version.
 * Returns the settings to apply (the caller confirms that separately).
 */
export async function restoreBackup(summary: ImportSummary, options: { projects: boolean; practice: boolean }): Promise<void> {
  if (options.practice) {
    const merged = new Map(practiceEvents().map((e) => [e.id, e]));
    for (const e of summary.practice) merged.set(e.id, e);
    await replacePracticeLog([...merged.values()]);
    for (const p of summary.progressions) await dbPut("progressions", p);
  }
  if (options.projects) {
    for (const entry of summary.projects) await writeProject(entry);
    await loadProjects(true);
  }
}

export function backupFilename(kind: "backup" | "project", name = ""): string {
  const date = new Date().toISOString().slice(0, 10);
  return kind === "backup" ? `chords-in-a-key-backup-${date}.zip` : `${name.replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "-").slice(0, 60) || "project"}-${date}.zip`;
}

/** Days since the last full backup, or null if never. */
export function daysSinceBackup(lastBackupAt: string | null, now = Date.now()): number | null {
  if (!lastBackupAt) return null;
  const t = Date.parse(lastBackupAt);
  return Number.isFinite(t) ? Math.floor((now - t) / 86400000) : null;
}

/** Practice history as CSV (for spreadsheets). */
export function practiceCsv(events: readonly PracticeEvent[]): string {
  const esc = (v: unknown) => {
    const s = v === undefined || v === null ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const rows = [["date", "minutes", "kind", "exercise", "key", "confidence", "difficulty", "measured", "value", "bpm"]];
  for (const e of events) {
    rows.push([new Date(e.start).toISOString(), (e.durationSec / 60).toFixed(1), e.kind, e.label, e.key ?? "", String(e.confidence ?? ""), String(e.difficulty ?? ""), e.measured?.metric ?? "", e.measured ? String(Math.round(e.measured.value)) : "", String(e.bpm ?? "")]);
  }
  return rows.map((r) => r.map(esc).join(",")).join("\n");
}

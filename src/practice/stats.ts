/**
 * Practice statistics and recommendations, computed from the local practice
 * log. Pure functions: easy to test, nothing is sent anywhere.
 *
 * Frequency ("you practiced this 9 times") is always kept apart from
 * proficiency. Proficiency comes only from the player's own self-assessment
 * or from measured results (quiz accuracy, changes per minute, timing), and
 * is labelled with its source. Nothing is ever called "mastered" because it
 * was opened often.
 */

import { defaultKeys, keyId, keyName, parseKeyId } from "../theory/keys";
import { commonName, mod12, noteId, noteName } from "../theory/notes";
import { SCALE_TYPES, type ScaleTypeId } from "../theory/scales";
import type { ExerciseKind, ExerciseSpec } from "./exercises";

export interface Measured {
  metric: "accuracy" | "changesPerMinute" | "timingMs" | "notesCorrect";
  value: number;
  detail?: string;
}

export interface PracticeEvent {
  id: string;
  /** Start time, ms since epoch. */
  start: number;
  durationSec: number;
  kind: ExerciseKind;
  item: string;
  label: string;
  /** Key or scale context, as a key id ("A-minor"), when there is one. */
  key: string | null;
  /** Root pitch class of the scale/chord practiced. */
  root: number | null;
  spec: ExerciseSpec;
  /** Self-assessment, 1 (shaky) … 5 (solid). */
  confidence?: number;
  /** How hard it felt, 1 (easy) … 5 (very hard). */
  difficulty?: number;
  measured?: Measured;
  bpm?: number;
}

const DAY = 86400000;

export function dayKey(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function startOfDay(ts: number): number {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export interface Totals {
  todaySec: number;
  weekSec: number;
  sessions: number;
  totalSec: number;
  /** Consecutive days with practice, ending today (or yesterday if not yet today). */
  streak: number;
  practicedToday: boolean;
}

export function totals(events: readonly PracticeEvent[], now = Date.now()): Totals {
  const today = startOfDay(now);
  const weekStart = today - 6 * DAY;
  let todaySec = 0;
  let weekSec = 0;
  let totalSec = 0;
  const days = new Set<string>();
  for (const e of events) {
    totalSec += e.durationSec;
    if (e.start >= today) todaySec += e.durationSec;
    if (e.start >= weekStart) weekSec += e.durationSec;
    days.add(dayKey(e.start));
  }
  let streak = 0;
  const practicedToday = days.has(dayKey(now));
  // Walk back one calendar day at a time (setDate handles DST and month ends).
  const cursor = new Date(today);
  if (!practicedToday) cursor.setDate(cursor.getDate() - 1);
  while (days.has(dayKey(cursor.getTime()))) {
    streak++;
    cursor.setDate(cursor.getDate() - 1);
  }
  return { todaySec, weekSec, sessions: events.length, totalSec, streak, practicedToday };
}

/** Seconds per day for the last `n` days, oldest first. */
export function dailySeconds(events: readonly PracticeEvent[], n = 7, now = Date.now()): { day: string; seconds: number }[] {
  const out: { day: string; seconds: number }[] = [];
  const cursor = new Date(startOfDay(now));
  cursor.setDate(cursor.getDate() - (n - 1));
  for (let i = 0; i < n; i++) {
    const k = dayKey(cursor.getTime());
    out.push({ day: k, seconds: events.filter((e) => dayKey(e.start) === k).reduce((a, e) => a + e.durationSec, 0) });
    cursor.setDate(cursor.getDate() + 1);
  }
  return out;
}

export interface ItemSummary {
  item: string;
  label: string;
  kind: ExerciseKind;
  count: number;
  totalSec: number;
  last: number;
  /** Most recent self-assessment, if any. */
  confidence: number | null;
  /** Most recent measured result, if any. */
  measured: Measured | null;
  /** Best measured result (highest accuracy/changes, lowest timing error). */
  best: Measured | null;
  spec: ExerciseSpec;
}

function better(a: Measured, b: Measured): boolean {
  return a.metric === "timingMs" ? a.value < b.value : a.value > b.value;
}

export function summarize(events: readonly PracticeEvent[]): Map<string, ItemSummary> {
  const map = new Map<string, ItemSummary>();
  for (const e of [...events].sort((a, b) => a.start - b.start)) {
    const s = map.get(e.item) ?? {
      item: e.item,
      label: e.label,
      kind: e.kind,
      count: 0,
      totalSec: 0,
      last: 0,
      confidence: null,
      measured: null,
      best: null,
      spec: e.spec,
    };
    s.count++;
    s.totalSec += e.durationSec;
    s.last = e.start;
    s.label = e.label;
    s.spec = e.spec;
    if (e.confidence) s.confidence = e.confidence;
    if (e.measured) {
      s.measured = e.measured;
      if (!s.best || (s.best.metric === e.measured.metric && better(e.measured, s.best))) s.best = e.measured;
    }
    map.set(e.item, s);
  }
  return map;
}

export function keyCounts(events: readonly PracticeEvent[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const e of events) if (e.key) out.set(e.key, (out.get(e.key) ?? 0) + 1);
  return out;
}

/** Keys never (or least) practiced, once there is enough history to say. */
export function neglectedKeys(events: readonly PracticeEvent[], limit = 6): string[] {
  const counts = keyCounts(events);
  if (counts.size < 2 && events.length < 5) return [];
  return defaultKeys()
    .map((k) => keyId(k))
    .filter((id) => !counts.has(id))
    .slice(0, limit);
}

export function describeMeasured(m: Measured): string {
  switch (m.metric) {
    case "accuracy":
      return `${Math.round(m.value)}% correct`;
    case "changesPerMinute":
      return `${Math.round(m.value)} changes/min`;
    case "timingMs":
      return `±${Math.round(m.value)} ms from the beat`;
    case "notesCorrect":
      return `${Math.round(m.value)}% notes heard correctly`;
  }
}

/** Familiarity text that never confuses frequency with skill. */
export function familiarity(s: ItemSummary | undefined, now = Date.now()): string {
  if (!s) return "Not practiced yet";
  const days = Math.floor((startOfDay(now) - startOfDay(s.last)) / DAY);
  const when = days <= 0 ? "today" : days === 1 ? "yesterday" : `${days} days ago`;
  const parts = [`Practiced ${s.count}× (last ${when})`];
  if (s.confidence) parts.push(`you rated ${s.confidence}/5`);
  if (s.measured) parts.push(`measured: ${describeMeasured(s.measured)}`);
  return parts.join(" · ");
}

export interface Recommendation {
  id: string;
  text: string;
  why: string;
  spec: ExerciseSpec;
}

function scaleLabel(type: string): string {
  return SCALE_TYPES[type as ScaleTypeId]?.name.replace(/ scale$/, "").toLowerCase() ?? type;
}

function daysAgo(ts: number, now: number): number {
  return Math.floor((startOfDay(now) - startOfDay(ts)) / DAY);
}

/**
 * Suggestions drawn from real history. Each says why it is suggested.
 * With no history, a few gentle first steps are offered instead.
 */
export function recommendations(events: readonly PracticeEvent[], now = Date.now(), currentKey: string | null = null): Recommendation[] {
  const recs: Recommendation[] = [];
  const add = (r: Recommendation) => {
    if (!recs.some((x) => x.id === r.id)) recs.push(r);
  };
  const summary = summarize(events);
  const key = currentKey ?? "A-minor";

  if (!events.length) {
    add({ id: "start-chords", text: "Learn your first open chords: Em and Am", why: "Two easy shapes that share most of their fingering.", spec: { kind: "transition", a: "E:m", b: "A:m", key } });
    add({ id: "start-pent", text: "Try Pattern 1 of A minor pentatonic", why: "The first scale shape most guitarists learn for soloing.", spec: { kind: "scale-pattern", root: "A", scale: "minorPentatonic", pattern: "0", key: "A-minor" } });
    add({ id: "start-rhythm", text: "Strum along with a slow click", why: "Steady timing makes everything else sound better.", spec: { kind: "rhythm", bpm: 70 } });
    add({ id: "start-notes", text: "Learn where the notes are on the low E string", why: "A quick quiz that makes barre chords and scales easier to find.", spec: { kind: "fretboard-notes", strings: "low" } });
    return recs;
  }

  // 1. The same scale shape practiced in one root much more than another.
  const scaleEvents = events.filter((e) => (e.kind === "scale-pattern" || e.kind === "scale") && e.root !== null);
  const byScaleRoot = new Map<string, number>();
  for (const e of scaleEvents) {
    const k = `${String(e.spec.scale)}|${e.root}`;
    byScaleRoot.set(k, (byScaleRoot.get(k) ?? 0) + 1);
  }
  for (const [k, n] of byScaleRoot) {
    if (n < 3) continue;
    const [type, rootText] = k.split("|");
    const root = Number(rootText);
    // A 4th up (A → D) and a 5th up (A → E) are the most common neighbour keys.
    for (const other of [mod12(root + 7), mod12(root + 5)]) {
      if ((byScaleRoot.get(`${type}|${other}`) ?? 0) <= 1) {
        const from = noteName(commonName(root));
        const to = noteName(commonName(other));
        add({
          id: `scale-root-${type}-${other}`,
          text: `Try ${to} ${scaleLabel(type)} — same shapes, new place`,
          why: `You’ve practiced ${from} ${scaleLabel(type)} ${n} times but ${to} ${scaleLabel(type)} rarely.`,
          spec: { kind: "scale-pattern", root: noteId(commonName(other)), scale: type, pattern: "0", key },
        });
        break;
      }
    }
  }

  // 2. Patterns not visited lately, and the next pattern not yet tried.
  const patterns = [...summary.values()].filter((s) => s.kind === "scale-pattern");
  for (const p of patterns) {
    const d = daysAgo(p.last, now);
    if (d >= 4) {
      add({ id: `stale-${p.item}`, text: `Revisit ${p.label}`, why: `You haven’t practiced it in ${d} days.`, spec: p.spec });
    }
  }
  const tried = new Map<string, Set<string>>();
  for (const p of patterns) {
    const [, type, pat] = p.item.split(":");
    if (!tried.has(type)) tried.set(type, new Set());
    tried.get(type)!.add(pat);
  }
  for (const [type, set] of tried) {
    const next = ["0", "1", "2", "3", "4"].find((x) => !set.has(x));
    const sample = patterns.find((p) => p.item.startsWith(`pattern:${type}:`));
    if (next && sample && set.size >= 1) {
      add({
        id: `next-pattern-${type}-${next}`,
        text: `Learn ${scaleLabel(type)} Pattern ${Number(next) + 1}`,
        why: `You’ve worked on ${[...set].map((x) => (x === "open" ? "open position" : `Pattern ${Number(x) + 1}`)).join(", ")}; the next box connects to it.`,
        spec: { ...sample.spec, pattern: next },
      });
    }
  }

  // 3. Barre shape balance.
  const count = (item: string) => summary.get(item)?.count ?? 0;
  const eShapes = count("barre:E-maj") + count("barre:E-m");
  const aShapes = count("barre:A-maj") + count("barre:A-m");
  if (eShapes >= 3 && eShapes >= 2 * Math.max(1, aShapes)) {
    add({ id: "barre-a", text: "Give the A-shaped barre chords some time", why: `You’ve practiced E-shaped barres ${eShapes} times and A-shaped ${aShapes}.`, spec: { kind: "barre", shape: "A", quality: "maj", key } });
  } else if (aShapes >= 3 && aShapes >= 2 * Math.max(1, eShapes)) {
    add({ id: "barre-e", text: "Give the E-shaped barre chords some time", why: `You’ve practiced A-shaped barres ${aShapes} times and E-shaped ${eShapes}.`, spec: { kind: "barre", shape: "E", quality: "maj", key } });
  }

  // 4. Shaky transitions and chords (self-rated or measured).
  for (const s of summary.values()) {
    if (s.kind === "transition" && ((s.confidence !== null && s.confidence <= 2) || (s.measured?.metric === "changesPerMinute" && s.measured.value < 30))) {
      add({ id: `again-${s.item}`, text: `Try ${s.label} again`, why: s.measured ? `Last time: ${describeMeasured(s.measured)}. 30+ per minute is a good next goal.` : `You rated it ${s.confidence}/5.`, spec: s.spec });
    }
    if (s.kind === "chord" && s.confidence !== null && s.confidence <= 2 && daysAgo(s.last, now) <= 14) {
      add({ id: `again-${s.item}`, text: `Another round with ${s.label}`, why: `You rated it ${s.confidence}/5 recently.`, spec: s.spec });
    }
    if (s.kind === "fretboard-notes" && s.measured && s.measured.metric === "accuracy" && s.measured.value < 85) {
      add({ id: "notes-again", text: "Run the fretboard-notes quiz again", why: `Last score: ${describeMeasured(s.measured)}.`, spec: s.spec });
    }
    if (s.kind === "rhythm" && s.measured && s.measured.metric === "timingMs" && s.measured.value > 60) {
      add({ id: "rhythm-again", text: "Tighten your timing at a slower tempo", why: `Last time your strums were ${describeMeasured(s.measured)} on average.`, spec: { ...s.spec, bpm: Math.max(50, Number(s.spec.bpm ?? 70) - 10) } });
    }
  }

  // 5. Something comfortable, applied in a new key.
  for (const s of summary.values()) {
    if (s.kind !== "scale-pattern" || (s.confidence ?? 0) < 4) continue;
    const root = typeof s.spec.root === "string" ? s.spec.root : null;
    const others = defaultKeys().filter((k) => k.mode === (String(s.spec.scale).toLowerCase().includes("minor") || s.spec.scale === "blues" ? "minor" : "major") && noteId(k.tonic) !== root);
    const target = others[(s.count * 7) % others.length];
    if (target) {
      add({
        id: `transfer-${s.item}-${noteId(target.tonic)}`,
        text: `Play ${s.label.split(" · ")[1] ?? "that pattern"} in ${keyName(target)}`,
        why: `You rated ${s.label} ${s.confidence}/5. Moving a shape you know to a new key is a quick win.`,
        spec: { ...s.spec, root: noteId(target.tonic), key: keyId(target) },
      });
      break;
    }
  }

  // 6. Neglected keys.
  const neglected = neglectedKeys(events, 1);
  if (neglected.length) {
    const k = parseKeyId(neglected[0])!;
    add({
      id: `key-${neglected[0]}`,
      text: `Explore ${keyName(k)}`,
      why: "You haven’t practiced in this key yet.",
      spec: { kind: "scale-pattern", root: noteId(k.mode === "major" ? k.tonic : k.tonic), scale: k.mode === "major" ? "majorPentatonic" : "minorPentatonic", pattern: "0", key: neglected[0] },
    });
  }

  return recs.slice(0, 8);
}

export interface PathStep {
  id: string;
  title: string;
  done: boolean;
  spec: ExerciseSpec;
}

/** A gentle beginner route. Steps tick off from real practice; none are required. */
export function beginnerPath(events: readonly PracticeEvent[]): PathStep[] {
  const items = new Set(events.map((e) => e.item));
  const has = (prefix: string) => [...items].some((i) => i.startsWith(prefix));
  const chordDone = (id: string) => items.has(`chord:${id}`) || [...items].some((i) => i.startsWith("transition:") && i.includes(id));
  return [
    { id: "em-am", title: "Open Em and Am", done: chordDone("4:m") && chordDone("9:m"), spec: { kind: "transition", a: "E:m", b: "A:m" } },
    { id: "c-g-d", title: "Open C, G and D", done: chordDone("0:maj") && chordDone("7:maj") && chordDone("2:maj"), spec: { kind: "transition", a: "C:maj", b: "G:maj" } },
    { id: "changes", title: "One-minute chord changes", done: has("transition:"), spec: { kind: "transition", a: "G:maj", b: "D:maj" } },
    { id: "rhythm", title: "Strum in time with a click", done: has("rhythm"), spec: { kind: "rhythm", bpm: 70 } },
    { id: "pent1", title: "Minor pentatonic Pattern 1", done: items.has("pattern:minorPentatonic:0"), spec: { kind: "scale-pattern", root: "A", scale: "minorPentatonic", pattern: "0", key: "A-minor" } },
    { id: "e-barre", title: "E-shaped barre chords", done: has("barre:E-"), spec: { kind: "barre", shape: "E", quality: "maj" } },
    { id: "a-barre", title: "A-shaped barre chords", done: has("barre:A-"), spec: { kind: "barre", shape: "A", quality: "maj" } },
    { id: "notes", title: "Notes on the low E and A strings", done: has("fretboard-notes"), spec: { kind: "fretboard-notes", strings: "low" } },
    { id: "pent-more", title: "Connect Patterns 1 and 2", done: items.has("pattern:minorPentatonic:1"), spec: { kind: "scale-pattern", root: "A", scale: "minorPentatonic", pattern: "1", key: "A-minor" } },
    { id: "jam", title: "Play a progression in Jam Studio", done: has("progression:"), spec: { kind: "progression" } },
  ];
}

export function formatDuration(sec: number): string {
  if (sec < 60) return `${Math.round(sec)}s`;
  const m = Math.round(sec / 60);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  return `${h} h ${m % 60} min`;
}

/**
 * Builds the playable voicings for any chord:
 *
 * - curated open shapes (fixed, from shapes.ts),
 * - curated movable shapes placed at the one fret (1–12) where their root lands,
 * - three-string triads found by exhaustive search on adjacent string sets.
 *
 * Every candidate goes through `analyzeVoicing`; anything that fails is
 * dropped (and the test suite asserts curated data never fails).
 */

import { type Chord, chordId, chordTones, type QualityId } from "../theory/chords";
import { mod12, type Note, noteId, parseNote, pcOf } from "../theory/notes";
import { type Fingers, type Fret, formatFrets, MAX_FRET, parseFrets, TUNING } from "./guitar";
import { MOVABLE_SHAPES, OPEN_SHAPES, type ShapeFamily, TRIAD_QUALITIES, TRIAD_STRING_SETS } from "./shapes";
import { analyzeVoicing, type Barre, type Inversion, type ToneOnString } from "./validate";

export type VoicingKind = "open" | "barre" | "movable" | "partial" | "triad" | "power";

export interface Voicing {
  /** Stable across spellings: "11:m@x24432". Used for per-voicing progress. */
  id: string;
  chord: Chord;
  frets: Fret[];
  fingers: (number | null)[];
  barres: Barre[];
  kind: VoicingKind;
  family: ShapeFamily | "open" | "triad";
  label: string;
  /** Lowest fretted fret (1 for shapes that only use open strings). */
  baseFret: number;
  difficulty: number;
  complete: boolean;
  omitted: string[];
  inversion: Inversion;
  bass: { note: Note; degree: string };
  notes: ToneOnString[];
  stringCount: number;
  source: "curated" | "generated";
}

interface Candidate {
  frets: Fret[];
  fingers: (number | null)[];
  kind: VoicingKind;
  family: Voicing["family"];
  label: string;
  source: Voicing["source"];
}

export function voicingId(chord: Chord, frets: readonly Fret[]): string {
  return `${chordId(chord)}@${formatFrets(frets)}`;
}

function parseFingers(text: string): (number | null)[] {
  return text.split("").map((c) => (c === "x" ? null : Number(c)));
}

const STRING_SET_NAMES: Record<string, string> = {
  "3,4,5": "G·B·e strings",
  "2,3,4": "D·G·B strings",
  "1,2,3": "A·D·G strings",
};

function openCandidates(pc: number, quality: QualityId): Candidate[] {
  return OPEN_SHAPES.filter((s) => {
    const root = parseNote(s.root);
    return root && pcOf(root) === pc && s.quality === quality;
  }).map((s) => ({
    frets: parseFrets(s.frets),
    fingers: parseFingers(s.fingers),
    kind: quality === "5" ? "power" : "open",
    family: "open",
    label: s.label ?? (quality === "5" ? "Open power chord" : "Open position"),
    source: "curated",
  }));
}

function movableCandidates(pc: number, quality: QualityId): Candidate[] {
  const out: Candidate[] = [];
  for (const shape of MOVABLE_SHAPES) {
    if (shape.quality !== quality) continue;
    const rel = parseFrets(shape.offsets);
    const rootRel = rel[shape.rootString];
    if (rootRel === null) throw new Error(`${shape.id}: root string is muted`);
    let base = mod12(pc - TUNING[shape.rootString].midi - rootRel);
    if (base === 0) base = 12;
    const frets = rel.map((f) => (f === null ? null : f + base));
    if (frets.some((f) => f !== null && f > MAX_FRET)) continue;
    const fingers = parseFingers(shape.fingers);
    const fullBarre = rel.filter((f) => f !== null).length >= 5;
    const kind: VoicingKind =
      shape.family === "power" ? "power" : fullBarre ? "barre" : rel.filter((f) => f !== null).length === 4 ? "partial" : "movable";
    out.push({ frets, fingers, kind, family: shape.family, label: shape.label, source: "curated" });
  }
  return out;
}

/** Suggested fingering for a small shape: one finger per fret, never more than four. */
export function suggestFingers(frets: readonly Fret[]): (number | null)[] {
  const fretted = frets
    .map((fret, string) => ({ fret, string }))
    .filter((n): n is { fret: number; string: number } => n.fret !== null && n.fret > 0)
    .sort((a, b) => a.fret - b.fret || a.string - b.string);
  const fingers: (number | null)[] = frets.map((f) => (f === null ? null : 0));
  let finger = 0;
  let spare = 4 - fretted.length;
  let prev: number | null = null;
  for (const n of fretted) {
    const gap = prev === null ? 0 : n.fret - prev;
    finger += 1;
    if (gap >= 2 && spare > 0) {
      finger += 1;
      spare -= 1;
    }
    fingers[n.string] = finger;
    prev = n.fret;
  }
  return fingers;
}

function triadCandidates(chord: Chord): Candidate[] {
  if (!TRIAD_QUALITIES.includes(chord.quality)) return [];
  const pcs = chordTones(chord).map((t) => t.pc);
  const out: Candidate[] = [];
  const perms = [
    [0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0],
  ];
  for (const set of TRIAD_STRING_SETS) {
    for (const perm of perms) {
      const options = set.map((string, i) => {
        const base = mod12(pcs[perm[i]] - TUNING[string].midi);
        return [base, base + 12].filter((f) => f <= MAX_FRET);
      });
      for (const a of options[0]) {
        for (const b of options[1]) {
          for (const c of options[2]) {
            const local = [a, b, c];
            const fretted = local.filter((f) => f > 0);
            if (fretted.length && Math.max(...fretted) - Math.min(...fretted) > 3) continue;
            if (local.includes(0) && Math.max(...local) > 4) continue;
            const frets: Fret[] = [null, null, null, null, null, null];
            set.forEach((string, i) => {
              frets[string] = local[i];
            });
            out.push({
              frets,
              fingers: suggestFingers(frets),
              kind: "triad",
              family: "triad",
              label: `Triad on ${STRING_SET_NAMES[set.join(",")]}`,
              source: "generated",
            });
          }
        }
      }
    }
  }
  return out;
}

/** 1 (easiest) … 5 (hardest), from barres, fingers, span, and muted inner strings. */
export function difficultyOf(frets: readonly Fret[], fingers: Fingers, barres: readonly Barre[]): number {
  let d = 1;
  const fretted = frets.filter((f): f is number => f !== null && f > 0);
  const used = new Set(fingers.filter((f): f is number => f !== null && f > 0)).size;
  const barreLengths = barres.map((b) => b.to - b.from + 1).sort((a, b) => b - a);
  const longest = barreLengths[0] ?? 0;
  if (longest >= 5) d += 2;
  else if (longest >= 3) d += 1.25;
  else if (longest === 2) d += 0.5;
  d += Math.max(0, barreLengths.length - 1) * 0.5;
  if (used >= 4) d += 0.75;
  else if (used === 3) d += 0.25;
  const span = fretted.length ? Math.max(...fretted) - Math.min(...fretted) : 0;
  if (span >= 3) d += 1;
  else if (span === 2) d += 0.25;
  const first = frets.findIndex((f) => f !== null);
  const last = frets.length - 1 - [...frets].reverse().findIndex((f) => f !== null);
  for (let s = first + 1; s < last; s++) if (frets[s] === null) d += 0.5;
  if (fretted.length && Math.min(...fretted) >= 10) d += 0.25;
  return Math.max(1, Math.min(5, Math.round(d)));
}

function build(chord: Chord, c: Candidate): Voicing | null {
  const analysis = analyzeVoicing(c.frets, c.fingers, chord);
  if (!analysis.ok || !analysis.bass) return null;
  const fretted = c.frets.filter((f): f is number => f !== null && f > 0);
  return {
    id: voicingId(chord, c.frets),
    chord,
    frets: c.frets,
    fingers: c.fingers,
    barres: analysis.barres,
    kind: c.kind,
    family: c.family,
    label: c.label,
    baseFret: fretted.length ? Math.min(...fretted) : 1,
    difficulty: difficultyOf(c.frets, c.fingers, analysis.barres),
    complete: analysis.omitted.length === 0,
    omitted: analysis.omitted.map((t) => t.degree),
    inversion: analysis.inversion,
    bass: { note: analysis.bass.note, degree: analysis.bass.degree },
    notes: analysis.notes,
    stringCount: analysis.notes.length,
    source: c.source,
  };
}

/** Candidates before validation. Exposed so tests can prove nothing curated is rejected. */
export function rawCandidates(chord: Chord): Candidate[] {
  const pc = pcOf(chord.root);
  return [...openCandidates(pc, chord.quality), ...movableCandidates(pc, chord.quality), ...triadCandidates(chord)];
}

const cache = new Map<string, Voicing[]>();

/** All validated voicings for a chord, sorted up the neck. */
export function voicingsFor(chord: Chord): Voicing[] {
  const key = `${noteId(chord.root)}:${chord.quality}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const seen = new Set<string>();
  const list: Voicing[] = [];
  for (const candidate of rawCandidates(chord)) {
    const v = build(chord, candidate);
    if (!v || seen.has(v.id)) continue;
    seen.add(v.id);
    list.push(v);
  }
  // Up the neck; at the same fret, fuller shapes first (Bm barre before its 4-string version).
  list.sort((a, b) => kindRank(a) - kindRank(b) || a.baseFret - b.baseFret || b.stringCount - a.stringCount || a.difficulty - b.difficulty);
  cache.set(key, list);
  return list;
}

function kindRank(v: Voicing): number {
  return v.kind === "triad" ? 1 : 0;
}

/** Score for choosing a beginner shape: easy, root position, complete, low on the neck. */
function beginnerScore(v: Voicing): number {
  return v.difficulty + (v.inversion === "root" ? 0 : 0.6) + (v.complete ? 0 : 0.4) + v.baseFret * 0.15;
}

export interface BeginnerChoice {
  primary: Voicing | null;
  /** Up to two more shapes: other easy shapes, then the full barre as a next step. */
  alternates: Voicing[];
  hasOpenShape: boolean;
  /** Plain explanation when the easiest accurate shape is not an open chord. */
  note: string | null;
}

export function beginnerChoice(chord: Chord, chordLabel: string): BeginnerChoice {
  const all = voicingsFor(chord);
  const minStrings = chord.quality === "5" ? 2 : 4;
  const full = all.filter((v) => v.kind !== "triad" && v.stringCount >= minStrings);
  const byScore = (list: Voicing[]) => [...list].sort((a, b) => beginnerScore(a) - beginnerScore(b));
  const open = byScore(full.filter((v) => v.kind === "open" || (v.kind === "power" && v.frets.includes(0))));
  const ranked = byScore(full.length ? full : all);
  const primary = open[0] ?? ranked[0] ?? null;
  if (!primary) return { primary: null, alternates: [], hasOpenShape: false, note: null };

  const alternates: Voicing[] = [];
  for (const v of open.slice(1)) if (alternates.length < 1 && v.difficulty <= 2) alternates.push(v);
  const nextStep = byScore(full.filter((v) => v.kind === "barre" && v.inversion === "root" && v.id !== primary.id))[0];
  if (nextStep && !alternates.some((a) => a.id === nextStep.id)) alternates.push(nextStep);
  for (const v of ranked) {
    if (alternates.length >= 2) break;
    if (v.id !== primary.id && !alternates.some((a) => a.id === v.id) && v.difficulty <= 3) alternates.push(v);
  }

  let note: string | null = null;
  if (!open.length) {
    const parts = [`There's no open-position ${chordLabel} in standard tuning.`];
    if (primary.kind === "partial" || primary.stringCount < 5) {
      parts.push(
        primary.inversion === "root"
          ? `The easiest accurate version uses ${primary.stringCount} strings.`
          : `The easiest accurate version uses ${primary.stringCount} strings, with the ${primary.bass.degree === "5" ? "5th" : primary.bass.degree} in the bass.`,
      );
    } else if (primary.barres.length) {
      parts.push("The simplest accurate shape needs a barre.");
    }
    if (nextStep && nextStep.id !== primary.id) parts.push(`The full barre at fret ${nextStep.baseFret} is the next step.`);
    note = parts.join(" ");
  }
  return { primary, alternates: alternates.slice(0, 2), hasOpenShape: open.length > 0, note };
}

/** Every fret (0–maxFret) on every string where a chord tone sounds. */
export function chordTonePositions(chord: Chord, maxFret = MAX_FRET) {
  const tones = chordTones(chord);
  const out: { string: number; fret: number; degree: string; note: Note }[] = [];
  TUNING.forEach((s, string) => {
    for (let fret = 0; fret <= maxFret; fret++) {
      const tone = tones.find((t) => t.pc === mod12(s.midi + fret));
      if (tone) out.push({ string, fret, degree: tone.degree, note: tone.note });
    }
  });
  return out;
}

/** The shape shown when nothing specific is picked: easiest in Beginner, lowest full shape in All positions. */
export function defaultVoicing(chord: Chord, mode: "beginner" | "all"): Voicing | null {
  const name = `${chord.root.letter}${chord.quality}`;
  if (mode === "beginner") return beginnerChoice(chord, name).primary;
  return voicingsFor(chord)[0] ?? null;
}

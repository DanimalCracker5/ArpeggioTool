/**
 * The five connected scale boxes (carried over from the original app).
 *
 * Offsets are frets from the first-finger fret on the low E string of
 * pattern 1, low string to high. Major uses the same shapes, shifted so the
 * root falls under the fourth finger instead of the first. Tests check that
 * every placed note belongs to the scale.
 */

import { TUNING } from "../voicings/guitar";
import { mod12 } from "./notes";
import { boxRootPc, type Scale, SCALE_TYPES, spellScale } from "./scales";

const BOXES: readonly (readonly (readonly number[])[])[] = [
  [[0, 2, 3], [0, 2, 3], [0, 2], [-1, 0, 2], [0, 1, 3], [0, 2, 3]],
  [[2, 3, 5], [2, 3, 5], [2, 4, 5], [2, 4, 5], [3, 5], [2, 3, 5]],
  [[5, 7, 8], [5, 7], [4, 5, 7], [4, 5, 7], [5, 7, 8], [5, 7, 8]],
  [[7, 8, 10], [7, 9, 10], [7, 9, 10], [7, 9], [7, 8, 10], [7, 8, 10]],
  [[-2, 0], [-3, -2, 0], [-3, -2, 0], [-3, -1, 0], [-2, 0, 1], [-2, 0]],
];

export const PATTERN_COUNT = BOXES.length;

export function pentatonicSteps(minor: boolean): number[] {
  return minor ? [0, 3, 5, 7, 10] : [0, 2, 4, 7, 9];
}

export interface PatternNote {
  string: number;
  fret: number;
  pc: number;
}

function anchorFret(tonicPc: number, minor: boolean): number {
  const tonicFret = mod12(tonicPc - TUNING[0].midi);
  return minor ? tonicFret : tonicFret - 3;
}

/** Notes of one box, moved up an octave if it would start below the nut. */
export function placePattern(index: number, tonicPc: number, minor: boolean, pentatonic: boolean): PatternNote[] {
  const box = BOXES[index];
  const anchor = anchorFret(tonicPc, minor);
  const lowest = anchor + Math.min(...box.flat());
  const shift = lowest < 0 ? 12 * Math.ceil(-lowest / 12) : 0;
  const keep = pentatonic ? pentatonicSteps(minor) : null;
  const out: PatternNote[] = [];
  box.forEach((offsets, string) => {
    for (const off of offsets) {
      const fret = anchor + off + shift;
      const pc = mod12(TUNING[string].midi + fret);
      if (keep && !keep.includes(mod12(pc - tonicPc))) continue;
      out.push({ string, fret, pc });
    }
  });
  return out;
}

/**
 * Every copy of one box that touches frets 0..lastFret. The boxes repeat
 * every 12 frets, so a box sitting high on the neck also appears an octave
 * lower, where it may be cut off by the nut (open strings included).
 */
export function placePatternOnNeck(index: number, tonicPc: number, minor: boolean, pentatonic: boolean, lastFret = 15): PatternNote[] {
  const base = placePattern(index, tonicPc, minor, pentatonic);
  const out: PatternNote[] = [];
  for (let shift = -24; shift <= 24; shift += 12) {
    for (const n of base) {
      const fret = n.fret + shift;
      if (fret >= 0 && fret <= lastFret) out.push({ ...n, fret });
    }
  }
  return out;
}

/* ------------------------------------------------------------------ *
 * Generalised patterns for the scale explorer.
 *
 * Any scale whose notes come from one major scale (major, natural minor,
 * dorian, mixolydian and both pentatonics) is the same five boxes filtered to
 * its notes. The blues scales add their blue note inside each box's fret
 * range. Harmonic minor has no box set here and is shown on the full neck.
 * ------------------------------------------------------------------ */

export type PatternId = number | "open";

export interface ScalePatternNote extends PatternNote {
  midi: number;
  /** Degree label relative to the scale root: "1", "♭3", "♭5"… */
  label: string;
  isRoot: boolean;
  /** Suggested fretting finger: 0 open, 1 index … 4 little. */
  finger: number;
  /** True when the finger has to reach one fret outside its usual position. */
  stretch: boolean;
  /** The blues scale's added note. */
  blue: boolean;
}

export interface ScalePatternShape {
  id: PatternId;
  notes: ScalePatternNote[];
  /** Lowest and highest fret used (inclusive). */
  from: number;
  to: number;
  /** Fret under the index finger. */
  position: number;
}

export const PATTERN_NUMBERING_NOTE =
  "Pattern numbers here follow the minor pentatonic convention: Pattern 1 is the box where the minor root sits under your index finger on the low E string, and the numbers count up the neck from there. Major scales and major pentatonic use the same five shapes as their relative minor, so C major Pattern 1 is the same shape as A minor Pattern 1. Some teachers number major patterns from the major root instead (their Pattern 1 is our Pattern 2), and CAGED books name the same boxes by chord shape. The shapes are identical; only the labels differ.";

/** Does this scale have box patterns? */
export function hasPatterns(scale: Scale): boolean {
  return boxRootPc(scale) !== null;
}

function fingerNotes(raw: { string: number; fret: number }[]): { position: number; fingers: Map<string, { finger: number; stretch: boolean }> } {
  const fretted = raw.filter((n) => n.fret > 0).map((n) => n.fret);
  const fingers = new Map<string, { finger: number; stretch: boolean }>();
  if (!fretted.length) {
    raw.forEach((n) => fingers.set(`${n.string}-${n.fret}`, { finger: 0, stretch: false }));
    return { position: 1, fingers };
  }
  const lo = Math.min(...fretted);
  const hi = Math.max(...fretted);
  // Choose the index-finger fret that leaves the fewest notes outside a 4-fret window.
  let best = lo;
  let bestOut = Infinity;
  for (let p = Math.max(1, hi - 3); p <= lo; p++) {
    const out = fretted.filter((f) => f < p || f > p + 3).length;
    if (out < bestOut) {
      bestOut = out;
      best = p;
    }
  }
  if (hi - lo <= 3) best = lo;
  for (const n of raw) {
    if (n.fret === 0) {
      fingers.set(`${n.string}-${n.fret}`, { finger: 0, stretch: false });
      continue;
    }
    const rel = n.fret - best;
    const finger = Math.max(1, Math.min(4, rel + 1));
    fingers.set(`${n.string}-${n.fret}`, { finger, stretch: rel < 0 || rel > 3 });
  }
  return { position: best, fingers };
}

function decorate(scale: Scale, id: PatternId, raw: { string: number; fret: number; blue?: boolean }[]): ScalePatternShape {
  const spelled = spellScale(scale);
  const rootPc = spelled[0].pc;
  const { position, fingers } = fingerNotes(raw);
  const notes: ScalePatternNote[] = raw
    .map((n) => {
      const midi = TUNING[n.string].midi + n.fret;
      const pc = mod12(midi);
      const info = fingers.get(`${n.string}-${n.fret}`)!;
      return {
        string: n.string,
        fret: n.fret,
        pc,
        midi,
        label: spelled.find((s) => s.pc === pc)?.label ?? "?",
        isRoot: pc === rootPc,
        finger: info.finger,
        stretch: info.stretch,
        blue: Boolean(n.blue),
      };
    })
    .sort((a, b) => a.midi - b.midi || a.string - b.string);
  const frets = notes.map((n) => n.fret);
  return { id, notes, from: Math.min(...frets), to: Math.max(...frets), position };
}

/** The raw box for a scale at a given octave shift (frets may be negative). */
function rawBox(scale: Scale, index: number, shift: number): { string: number; fret: number; blue?: boolean }[] {
  const minorRoot = boxRootPc(scale);
  if (minorRoot === null) return [];
  const pcs = new Set(spellScale(scale).map((n) => n.pc));
  const blueSemis = SCALE_TYPES[scale.type].blueNote;
  const bluePc = blueSemis === null ? null : mod12(pcOf0(scale) + blueSemis);
  const box = placePattern(index, minorRoot, true, false).map((n) => ({ ...n, fret: n.fret + shift }));
  const kept: { string: number; fret: number; blue?: boolean }[] = box.filter((n) => pcs.has(n.pc) && n.pc !== bluePc).map((n) => ({ string: n.string, fret: n.fret }));
  if (bluePc !== null) {
    const lo = Math.min(...kept.map((n) => n.fret));
    const hi = Math.max(...kept.map((n) => n.fret));
    for (let string = 0; string < TUNING.length; string++) {
      for (let fret = lo; fret <= hi; fret++) {
        if (mod12(TUNING[string].midi + fret) === bluePc) kept.push({ string, fret, blue: true });
      }
    }
  }
  return kept;
}

function pcOf0(scale: Scale): number {
  return spellScale(scale)[0].pc;
}

/**
 * One box as a complete, playable shape: the copy closest to the nut that has
 * no notes below it. `octave` 1 moves it up 12 frets.
 */
export function scalePattern(scale: Scale, id: PatternId, octave = 0): ScalePatternShape | null {
  if (id === "open") return openPositionPattern(scale);
  if (!hasPatterns(scale)) return null;
  let shift = 0;
  let raw = rawBox(scale, id, shift);
  while (Math.min(...raw.map((n) => n.fret)) - 12 >= 0) {
    shift -= 12;
    raw = rawBox(scale, id, shift);
  }
  if (octave) raw = rawBox(scale, id, shift + 12 * octave);
  if (raw.some((n) => n.fret < 0)) return null;
  return decorate(scale, id, raw);
}

/** Every note of one box that falls between `from` and `to`, including copies cut off by the nut. */
export function scalePatternOnNeck(scale: Scale, id: number, from = 0, to = 15): ScalePatternNote[] {
  const out: ScalePatternNote[] = [];
  const seen = new Set<string>();
  for (let shift = -24; shift <= 24; shift += 12) {
    const raw = rawBox(scale, id, shift);
    if (!raw.length) continue;
    for (const n of decorate(scale, id, raw).notes) {
      if (n.fret < Math.max(0, from) || n.fret > to) continue;
      const k = `${n.string}-${n.fret}`;
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(n);
    }
  }
  return out;
}

/** Highest fret each string covers in open position before it repeats the next string's open note. */
const OPEN_LIMIT = [4, 4, 4, 3, 4, 4];

/** Open position: every scale note from the nut to fret 3 or 4, using open strings. */
export function openPositionPattern(scale: Scale): ScalePatternShape {
  const pcs = new Set(spellScale(scale).map((n) => n.pc));
  const blueSemis = SCALE_TYPES[scale.type].blueNote;
  const bluePc = blueSemis === null ? null : mod12(pcOf0(scale) + blueSemis);
  const raw: { string: number; fret: number; blue?: boolean }[] = [];
  for (let string = 0; string < TUNING.length; string++) {
    for (let fret = 0; fret <= OPEN_LIMIT[string]; fret++) {
      const pc = mod12(TUNING[string].midi + fret);
      if (pcs.has(pc)) raw.push({ string, fret, blue: pc === bluePc });
    }
  }
  return decorate(scale, "open", raw);
}

/** Every note of a scale on the whole neck (any scale type). */
export function fullScaleOnNeck(scale: Scale, from = 0, to = 15): ScalePatternNote[] {
  const raw: { string: number; fret: number; blue?: boolean }[] = [];
  const pcs = new Set(spellScale(scale).map((n) => n.pc));
  const blueSemis = SCALE_TYPES[scale.type].blueNote;
  const bluePc = blueSemis === null ? null : mod12(pcOf0(scale) + blueSemis);
  for (let string = 0; string < TUNING.length; string++) {
    for (let fret = Math.max(0, from); fret <= to; fret++) {
      const pc = mod12(TUNING[string].midi + fret);
      if (pcs.has(pc)) raw.push({ string, fret, blue: pc === bluePc });
    }
  }
  const spelled = spellScale(scale);
  return raw.map((n) => {
    const midi = TUNING[n.string].midi + n.fret;
    const pc = mod12(midi);
    return {
      string: n.string,
      fret: n.fret,
      pc,
      midi,
      label: spelled.find((s) => s.pc === pc)?.label ?? "?",
      isRoot: pc === spelled[0].pc,
      finger: 0,
      stretch: false,
      blue: Boolean(n.blue),
    };
  });
}

/** Notes of a pattern in playing order: low to high, then back down if asked. */
export function practiceOrder(notes: readonly ScalePatternNote[], direction: "up" | "down" | "updown" = "updown"): ScalePatternNote[] {
  const up = [...notes].sort((a, b) => a.midi - b.midi || a.string - b.string);
  // Same pitch on two strings: keep the lower string while ascending.
  const unique: ScalePatternNote[] = [];
  for (const n of up) if (!unique.some((u) => u.midi === n.midi)) unique.push(n);
  if (direction === "up") return unique;
  const down = [...unique].reverse();
  if (direction === "down") return down;
  return [...unique, ...down.slice(1)];
}

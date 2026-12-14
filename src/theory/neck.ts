/**
 * Every note on the guitar, computed from standard tuning.
 *
 * String 0 is the low E. Fret 0 is the open string. Pitch class is
 * `(open MIDI + fret) mod 12`, so each note repeats 12 frets higher and the
 * B string's first fret is C (MIDI 59 + 1 = 60). Scale views filter these
 * notes; they never store a hand-written list of note names.
 */

import { pcAt, STRING_COUNT, TUNING } from "../voicings/guitar";
import { type KeyRef, type MinorSystem, scaleFor } from "./keys";
import { mod12, type Note, pcOf, transpose } from "./notes";
import { PATTERN_COUNT, placePattern } from "./scalePatterns";

/** B is the 2nd string: index 4, between G and the high e. */
export const B_STRING = TUNING.findIndex((s) => s.label === "B");

export type ScaleKind = "major" | "natural" | "harmonic" | "major-pentatonic" | "minor-pentatonic";

export const SCALE_KIND_STEPS: Readonly<Record<ScaleKind, readonly number[]>> = {
  major: [0, 2, 4, 5, 7, 9, 11],
  natural: [0, 2, 3, 5, 7, 8, 10],
  harmonic: [0, 2, 3, 5, 7, 8, 11],
  "major-pentatonic": [0, 2, 4, 7, 9],
  "minor-pentatonic": [0, 3, 5, 7, 10],
};

const SCALE_KIND_DEGREES: Readonly<Record<ScaleKind, readonly string[]>> = {
  major: ["1", "2", "3", "4", "5", "6", "7"],
  natural: ["1", "2", "♭3", "4", "5", "♭6", "♭7"],
  harmonic: ["1", "2", "♭3", "4", "5", "♭6", "7"],
  "major-pentatonic": ["1", "2", "3", "5", "6"],
  "minor-pentatonic": ["1", "♭3", "4", "5", "♭7"],
};

/** Letter steps from the tonic, so pentatonic notes keep a proper spelling. */
const SCALE_KIND_LETTERS: Readonly<Record<ScaleKind, readonly number[]>> = {
  major: [0, 1, 2, 3, 4, 5, 6],
  natural: [0, 1, 2, 3, 4, 5, 6],
  harmonic: [0, 1, 2, 3, 4, 5, 6],
  "major-pentatonic": [0, 1, 2, 4, 5],
  "minor-pentatonic": [0, 2, 3, 4, 6],
};

export function diatonicKind(mode: KeyRef["mode"], system: MinorSystem): ScaleKind {
  if (mode === "major") return "major";
  return system === "harmonic" ? "harmonic" : "natural";
}

/** The pentatonic that belongs to this key, and the parallel one. */
export function pentatonicKind(mode: KeyRef["mode"], parallel = false): ScaleKind {
  const minor = mode === "minor";
  return (parallel ? !minor : minor) ? "minor-pentatonic" : "major-pentatonic";
}

export function scaleLabel(kind: ScaleKind): string {
  switch (kind) {
    case "major":
      return "major scale";
    case "natural":
      return "natural minor scale";
    case "harmonic":
      return "harmonic minor scale";
    case "major-pentatonic":
      return "major pentatonic";
    case "minor-pentatonic":
      return "minor pentatonic";
  }
}

export interface NeckNote {
  string: number;
  fret: number;
  /** MIDI note. Open low E is 40. */
  midi: number;
  pc: number;
  /** Semitones above the tonic, 0–11. */
  interval: number;
  /** Scale degree label, such as "1" or "♭3". */
  degree: string;
  note: Note;
}

export function degreeFor(kind: ScaleKind, interval: number): string | null {
  const index = SCALE_KIND_STEPS[kind].indexOf(mod12(interval));
  return index < 0 ? null : SCALE_KIND_DEGREES[kind][index];
}

/** Spell one scale tone from the tonic. Diatonic kinds use the key's own scale. */
export function spellScaleTone(tonic: Note, kind: ScaleKind, interval: number, keyScale?: readonly Note[]): Note {
  const pc = mod12(pcOf(tonic) + interval);
  if (keyScale) {
    const found = keyScale.find((n) => pcOf(n) === pc);
    if (found) return found;
  }
  const index = SCALE_KIND_STEPS[kind].indexOf(mod12(interval));
  if (index < 0) throw new Error(`Interval ${interval} is not in ${kind}`);
  return transpose(tonic, { semis: interval, steps: SCALE_KIND_LETTERS[kind][index] });
}

/**
 * Every fret of `kind` from the open strings through `maxFret`.
 * Fret 12 on a string is the same pitch class as fret 0.
 */
export function scaleNotesOnNeck(tonic: Note, kind: ScaleKind, maxFret = 12, keyScale?: readonly Note[]): NeckNote[] {
  const steps = SCALE_KIND_STEPS[kind];
  const tonicPc = pcOf(tonic);
  const out: NeckNote[] = [];
  for (let string = 0; string < STRING_COUNT; string++) {
    for (let fret = 0; fret <= maxFret; fret++) {
      const midi = TUNING[string].midi + fret;
      const pc = mod12(midi);
      const interval = mod12(pc - tonicPc);
      if (!steps.includes(interval)) continue;
      out.push({
        string,
        fret,
        midi,
        pc,
        interval,
        degree: degreeFor(kind, interval) ?? "",
        note: spellScaleTone(tonic, kind, interval, keyScale),
      });
    }
  }
  return out;
}

/** Notes of the key's scale, spelled the way the rest of the app spells that key. */
export function keyScaleOnNeck(key: KeyRef, system: MinorSystem, maxFret = 12): NeckNote[] {
  const kind = diatonicKind(key.mode, system);
  const spelled = key.mode === "minor" || kind === "major" ? scaleFor(key, kind === "harmonic" ? "harmonic" : "natural") : scaleFor(key);
  return scaleNotesOnNeck(key.tonic, kind, maxFret, spelled);
}

export interface ScaleCoverage {
  /** Scale notes that sit on a fret one of the five patterns actually plays. */
  inPattern: NeckNote[];
  /** Scale notes the patterns leave out. Open strings below the boxes are the usual case. */
  outsidePattern: NeckNote[];
  /**
   * Notes a pattern plays that are not in `kind`.
   * Empty for the major scale and for natural minor — the boxes were built
   * for those. For a pentatonic scale these are the two diatonic notes the
   * pentatonic drops on purpose, not missing frets.
   */
  patternOutsideScale: { string: number; fret: number; pc: number; interval: number }[];
}

/**
 * Split a scale into "inside a selected pattern" and "left out on purpose".
 * `minorBoxes` picks the minor or major placement of the five boxes. It is
 * not the same thing as the scale's interval list.
 */
export function coverScale(tonic: Note, kind: ScaleKind, minorBoxes: boolean, maxFret = 15): ScaleCoverage {
  const onNeck = scaleNotesOnNeck(tonic, kind, maxFret);
  const steps = new Set(SCALE_KIND_STEPS[kind]);
  const tonicPc = pcOf(tonic);
  const inCells = new Set<string>();
  const patternOutsideScale: ScaleCoverage["patternOutsideScale"] = [];
  for (let i = 0; i < PATTERN_COUNT; i++) {
    for (const n of placePattern(i, tonicPc, minorBoxes, false)) {
      if (n.fret > maxFret) continue;
      const interval = mod12(n.pc - tonicPc);
      if (!steps.has(interval)) patternOutsideScale.push({ string: n.string, fret: n.fret, pc: n.pc, interval });
      else inCells.add(`${n.string}:${n.fret}`);
    }
  }
  const inPattern: NeckNote[] = [];
  const outsidePattern: NeckNote[] = [];
  for (const n of onNeck) (inCells.has(`${n.string}:${n.fret}`) ? inPattern : outsidePattern).push(n);
  return { inPattern, outsidePattern, patternOutsideScale };
}

/**
 * Scale notes that fall between a pattern's lowest and highest fret on a
 * string but are not in that pattern's offset list. Each one must belong to
 * another pattern; otherwise the box has a hole.
 */
export function inSpanGaps(tonicPc: number, steps: readonly number[], minorBoxes: boolean): { string: number; fret: number; pattern: number }[] {
  const gaps: { string: number; fret: number; pattern: number }[] = [];
  for (let i = 0; i < PATTERN_COUNT; i++) {
    const notes = placePattern(i, tonicPc, minorBoxes, false);
    for (let string = 0; string < STRING_COUNT; string++) {
      const frets = notes.filter((n) => n.string === string).map((n) => n.fret);
      if (!frets.length) continue;
      const have = new Set(frets);
      for (let fret = Math.min(...frets); fret <= Math.max(...frets); fret++) {
        if (have.has(fret)) continue;
        const interval = mod12(pcAt(string, fret) - tonicPc);
        if (steps.includes(interval)) gaps.push({ string, fret, pattern: i + 1 });
      }
    }
  }
  return gaps;
}

/** True when some pattern plays this exact string and fret. */
export function fretInSomePattern(tonicPc: number, minorBoxes: boolean, string: number, fret: number, maxFret = 15): boolean {
  for (let i = 0; i < PATTERN_COUNT; i++) {
    if (placePattern(i, tonicPc, minorBoxes, false).some((n) => n.string === string && n.fret === fret && n.fret <= maxFret)) return true;
  }
  return false;
}

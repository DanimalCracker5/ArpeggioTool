/**
 * Barre-chord positions for a key.
 *
 * Four movable shapes cover every major and minor chord:
 *   E-shaped major  (root on the 6th string)  — the open E chord moved up
 *   E-shaped minor  (root on the 6th string)  — the open Em chord moved up
 *   A-shaped major  (root on the 5th string)  — the open A chord moved up
 *   A-shaped minor  (root on the 5th string)  — the open Am chord moved up
 *
 * The root fret is computed from the string's open note, so positions repeat
 * every 12 frets. Fret 0 is the open chord itself, not a barre. Every shape is
 * built and checked by the shared voicing validator.
 */

import { buildVoicing, type Voicing } from "../voicings/generate";
import { type Fret, TUNING } from "../voicings/guitar";
import { type Chord, chordName } from "./chords";
import { type DiatonicChord, diatonicChords, type KeyRef } from "./keys";
import { mod12, pcOf } from "./notes";

export type BarreShape = "E" | "A";
export type BarreQuality = "maj" | "m";

export interface BarreShapeDef {
  shape: BarreShape;
  quality: BarreQuality;
  name: string;
  /** String index (0 = low E) where the root lies. */
  rootString: number;
  /** Frets relative to the root fret. null = muted. */
  rel: readonly (number | null)[];
  fingers: readonly (number | null)[];
  openFingers: readonly (number | null)[];
  how: string;
}

export const BARRE_SHAPES: readonly BarreShapeDef[] = [
  {
    shape: "E",
    quality: "maj",
    name: "E-shaped major",
    rootString: 0,
    rel: [0, 2, 2, 1, 0, 0],
    fingers: [1, 3, 4, 2, 1, 1],
    openFingers: [0, 2, 3, 1, 0, 0],
    how: "Index finger barres all six strings; the other three fingers make an open E chord in front of it.",
  },
  {
    shape: "E",
    quality: "m",
    name: "E-shaped minor",
    rootString: 0,
    rel: [0, 2, 2, 0, 0, 0],
    fingers: [1, 3, 4, 1, 1, 1],
    openFingers: [0, 2, 3, 0, 0, 0],
    how: "Same as the E-shaped major with the middle finger lifted: the barre now frets the G string, lowering the 3rd by a half step.",
  },
  {
    shape: "A",
    quality: "maj",
    name: "A-shaped major",
    rootString: 1,
    rel: [null, 0, 2, 2, 2, 0],
    fingers: [null, 1, 3, 3, 3, 1],
    openFingers: [null, 0, 1, 2, 3, 0],
    how: "Index finger barres strings 5 to 1; the ring finger flattens across the D, G and B strings two frets up. Don't play the low E.",
  },
  {
    shape: "A",
    quality: "m",
    name: "A-shaped minor",
    rootString: 1,
    rel: [null, 0, 2, 2, 1, 0],
    fingers: [null, 1, 3, 4, 2, 1],
    openFingers: [null, 0, 2, 3, 1, 0],
    how: "An open Am chord moved up, with the index finger barring where the nut was. Don't play the low E.",
  },
];

export function shapeDef(shape: BarreShape, quality: BarreQuality): BarreShapeDef {
  return BARRE_SHAPES.find((s) => s.shape === shape && s.quality === quality)!;
}

/** Root fret (0–11) of a chord on the shape's root string. */
export function rootFret(pc: number, shape: BarreShape): number {
  return mod12(pc - TUNING[shape === "E" ? 0 : 1].midi);
}

/** Build the verified voicing of a barre shape at a root fret (0 = the open chord). */
export function barreVoicing(chord: Chord, shape: BarreShape, fret: number): Voicing | null {
  const def = shapeDef(shape, chord.quality === "m" ? "m" : "maj");
  const frets: Fret[] = def.rel.map((r) => (r === null ? null : r + fret));
  const fingers = fret === 0 ? def.openFingers : def.fingers;
  return buildVoicing(chord, frets, fingers, {
    kind: fret === 0 ? "open" : "barre",
    family: shape,
    label: fret === 0 ? `Open ${chordName(chord)} (${def.name} at the nut)` : `${def.name} barre`,
  });
}

export interface BarrePosition {
  shape: BarreShape;
  quality: BarreQuality;
  /** Fret of the root on the 6th (E) or 5th (A) string; 0 = open chord. */
  fret: number;
  chord: Chord;
  numeral: string;
  degree: number;
  open: boolean;
  voicing: Voicing;
}

/**
 * Every place the four shapes fit the key's major and minor chords, from the
 * nut to `maxFret`. Diminished chords have no E/A barre shape and are skipped.
 */
export function barrePositions(key: KeyRef, maxFret = 12): BarrePosition[] {
  const out: BarrePosition[] = [];
  for (const d of diatonicChords(key)) {
    const quality = d.chord.quality;
    if (quality !== "maj" && quality !== "m") continue;
    for (const shape of ["E", "A"] as const) {
      const base = rootFret(pcOf(d.chord.root), shape);
      for (let fret = base; fret <= maxFret; fret += 12) {
        // A shape's highest note sits 2 frets above the root.
        if (fret + 2 > 15) continue;
        const voicing = barreVoicing(d.chord, shape, fret);
        if (!voicing) continue;
        out.push({ shape, quality, fret, chord: d.chord, numeral: d.numeral, degree: d.degree, open: fret === 0, voicing });
      }
    }
  }
  return out.sort((a, b) => a.fret - b.fret || (a.shape === "E" ? -1 : 1));
}

/** Diatonic chords that the four shapes cannot play (the diminished chord). */
export function chordsWithoutBarre(key: KeyRef): DiatonicChord[] {
  return diatonicChords(key).filter((d) => d.chord.quality !== "maj" && d.chord.quality !== "m");
}

export interface ZonePlan {
  steps: BarrePosition[];
  /** Total frets the hand travels between chord changes. */
  movement: number;
}

/**
 * The cheapest way to play a progression with these shapes: for each chord
 * pick an E- or A-shape position so the total hand movement is smallest
 * (dynamic programming over all positions). `only` restricts to one shape.
 */
export function planProgression(chords: readonly Chord[], key: KeyRef, options: { only?: BarreShape; maxFret?: number; allowOpen?: boolean } = {}): ZonePlan | null {
  const all = barrePositions(key, options.maxFret ?? 12).filter((p) => (options.allowOpen ?? true) || !p.open);
  const candidates = chords.map((c) =>
    all.filter((p) => pcOf(p.chord.root) === pcOf(c.root) && p.quality === (c.quality === "m" ? "m" : "maj") && (c.quality === "m" || c.quality === "maj") && (!options.only || p.shape === options.only)),
  );
  if (!candidates.length || candidates.some((c) => !c.length)) return null;
  // Cost of moving from one position to the next. Open chords sit around fret 1.
  const where = (p: BarrePosition) => (p.open ? 1 : p.fret);
  let costs = candidates[0].map(() => 0);
  const back: number[][] = [];
  for (let i = 1; i < candidates.length; i++) {
    const row: number[] = [];
    const prev: number[] = [];
    for (const cur of candidates[i]) {
      let best = Infinity;
      let arg = 0;
      candidates[i - 1].forEach((p, j) => {
        const c = costs[j] + Math.abs(where(cur) - where(p));
        if (c < best) {
          best = c;
          arg = j;
        }
      });
      row.push(best);
      prev.push(arg);
    }
    costs = row;
    back.push(prev);
  }
  let idx = costs.indexOf(Math.min(...costs));
  const movement = costs[idx];
  const steps: BarrePosition[] = [candidates[candidates.length - 1][idx]];
  for (let i = back.length - 1; i >= 0; i--) {
    idx = back[i][idx];
    steps.unshift(candidates[i][idx]);
  }
  return { steps, movement };
}

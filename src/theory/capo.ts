/**
 * Capo helper (carried over from the original app): find a capo position
 * where the key's most-used chords become open shapes you already know.
 */

import { type QualityId } from "./chords";
import { type DiatonicChord, type Mode } from "./keys";
import { mod12, pcOf } from "./notes";

/** Open shapes most players know, by the pitch class they sound with no capo. */
const OPEN_SHAPES_BY_PC: Partial<Record<QualityId, Record<number, string>>> = {
  maj: { 0: "C", 2: "D", 4: "E", 7: "G", 9: "A" },
  m: { 2: "Dm", 4: "Em", 9: "Am" },
};

/**
 * How much it matters that a degree is playable as an open chord.
 * Major songs lean on I, IV and V, then vi. Minor guitar songs lean on i and
 * iv, then VI and VII, then III, then v.
 */
const WEIGHT: Record<Mode, readonly number[]> = {
  major: [5, 2, 1, 5, 5, 3, 0],
  minor: [5, 0, 3, 5, 2, 4, 4],
};

/** A higher capo has to unlock a clearly better set, not just one more chord. */
const CAPO_SWITCH_MARGIN = 3;
export const MAX_CAPO = 7;

/** The open shape to finger so that, with this capo, the chord sounds right. */
export function capoShape(pc: number, quality: QualityId, capo: number): string | null {
  const table = OPEN_SHAPES_BY_PC[quality];
  if (!table) return null;
  return table[mod12(pc - capo)] ?? null;
}

export interface CapoOption {
  capo: number;
  score: number;
  tonicOpen: boolean;
  shapes: { degree: number; shape: string }[];
}

export function capoOption(chords: readonly DiatonicChord[], mode: Mode, capo: number): CapoOption {
  let score = 0;
  let tonicOpen = false;
  const shapes: CapoOption["shapes"] = [];
  for (const d of chords) {
    const shape = capoShape(pcOf(d.chord.root), d.chord.quality, capo);
    if (!shape) continue;
    if (d.degree === 0) tonicOpen = true;
    score += WEIGHT[mode][d.degree];
    shapes.push({ degree: d.degree, shape });
  }
  return { capo, score, tonicOpen, shapes };
}

/** Best capo (0–7) for open shapes, or null if none puts the home chord in an open shape. */
export function recommendCapo(chords: readonly DiatonicChord[], mode: Mode): CapoOption | null {
  let best: CapoOption | null = null;
  for (let capo = 0; capo <= MAX_CAPO; capo++) {
    const option = capoOption(chords, mode, capo);
    if (!option.tonicOpen) continue;
    const margin = best && option.capo > best.capo ? CAPO_SWITCH_MARGIN : 0;
    if (!best || option.score > best.score + margin) best = option;
  }
  return best;
}

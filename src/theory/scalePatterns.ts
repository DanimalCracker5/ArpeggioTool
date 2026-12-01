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

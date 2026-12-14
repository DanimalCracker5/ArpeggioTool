/**
 * The five connected scale boxes (carried over from the original app).
 *
 * Offsets are frets from the first-finger fret on the low E string of
 * pattern 1, low string to high. Major uses the same shapes, shifted so the
 * root falls under the fourth finger instead of the first.
 *
 * The offsets are a fingering filter, not a list of note names. Every pitch
 * is `open-string MIDI + fret` from standard tuning (see `pcAt`). A note can
 * be missing from a pattern on purpose — it falls outside that box — while
 * the full scale on the neck is generated separately in `neck.ts`.
 */

import { pcAt, TUNING } from "../voicings/guitar";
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
  /** Fret relative to pattern 1's index finger, before the octave shift. */
  offset: number;
  /** 1 index … 4 little. Notes behind the index finger stay on finger 1. */
  finger: number;
}

/** Index-finger fret of pattern 1 on the low E string, before any octave shift. */
export function anchorFret(tonicPc: number, minor: boolean): number {
  const tonicFret = mod12(tonicPc - TUNING[0].midi);
  return minor ? tonicFret : tonicFret - 3;
}

/** One finger per fret. A reach behind the index finger is still finger 1. */
export function fingerForOffset(offset: number): number {
  if (offset <= 0) return 1;
  if (offset >= 3) return 4;
  return offset + 1;
}

/**
 * How far a whole box must slide up so every note is at fret 0 or higher.
 * The box stays together: notes that would have fitted below the nut move
 * with it, and the full-neck scale (not this function) still shows them.
 */
export function patternShift(index: number, tonicPc: number, minor: boolean): number {
  const anchor = anchorFret(tonicPc, minor);
  const lowest = anchor + Math.min(...BOXES[index].flat());
  return lowest < 0 ? 12 * Math.ceil(-lowest / 12) : 0;
}

/** Inclusive fret span of one box after it has been moved onto the neck. */
export function patternSpan(index: number, tonicPc: number, minor: boolean): { min: number; max: number } {
  const anchor = anchorFret(tonicPc, minor);
  const shift = patternShift(index, tonicPc, minor);
  const offsets = BOXES[index].flat();
  const frets = offsets.map((off) => anchor + off + shift);
  return { min: Math.min(...frets), max: Math.max(...frets) };
}

/** Notes of one box. Pitches come from the tuning; the box only chooses frets. */
export function placePattern(index: number, tonicPc: number, minor: boolean, pentatonic: boolean): PatternNote[] {
  const box = BOXES[index];
  const anchor = anchorFret(tonicPc, minor);
  const shift = patternShift(index, tonicPc, minor);
  const keep = pentatonic ? pentatonicSteps(minor) : null;
  const out: PatternNote[] = [];
  box.forEach((offsets, string) => {
    for (const off of offsets) {
      const fret = anchor + off + shift;
      const pc = pcAt(string, fret);
      if (keep && !keep.includes(mod12(pc - tonicPc))) continue;
      out.push({ string, fret, pc, offset: off, finger: fingerForOffset(off) });
    }
  });
  return out;
}

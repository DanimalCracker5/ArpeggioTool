/**
 * The fretboard, computed. Every position's note comes from the open-string
 * MIDI number plus the fret, so notes repeat exactly every 12 frets and open
 * strings (fret 0) are always included. Spelling is chosen from context: a
 * key's own spelling when the note is in the key, otherwise the key's
 * preferred accidental, otherwise the everyday guitar name.
 */

import { TUNING } from "../voicings/guitar";
import { type KeyRef, prefersFlats, scaleFor } from "./keys";
import { commonName, flatName, mod12, type Note, pcOf, sharpName } from "./notes";

/** Highest fret drawn anywhere in the app (a 22-fret neck). */
export const NECK_FRETS = 22;

export interface FretPosition {
  /** 0 = low E (6th string) … 5 = high e (1st string). */
  string: number;
  /** 0 = open string. */
  fret: number;
  midi: number;
  pc: number;
}

export function positionAt(string: number, fret: number): FretPosition {
  const midi = TUNING[string].midi + fret;
  return { string, fret, midi, pc: mod12(midi) };
}

/** Every position from `from` to `to` (inclusive) on every string. */
export function allPositions(from = 0, to = NECK_FRETS): FretPosition[] {
  const out: FretPosition[] = [];
  for (let string = 0; string < TUNING.length; string++) {
    for (let fret = Math.max(0, from); fret <= to; fret++) out.push(positionAt(string, fret));
  }
  return out;
}

/** Positions whose pitch class is in `pcs`, from `from` to `to`. */
export function positionsOf(pcs: Iterable<number>, from = 0, to = NECK_FRETS): FretPosition[] {
  const set = new Set([...pcs].map(mod12));
  return allPositions(from, to).filter((p) => set.has(p.pc));
}

/** Frets (0…to) on one string where a pitch class sounds. Repeats every 12. */
export function fretsFor(pc: number, string: number, to = NECK_FRETS): number[] {
  const first = mod12(pc - TUNING[string].midi);
  const out: number[] = [];
  for (let f = first; f <= to; f += 12) out.push(f);
  return out;
}

/** A speller that names pitch classes the way a key writes them. */
export function spellerFor(key: KeyRef | null): (pc: number) => Note {
  if (!key) return commonName;
  const scale = scaleFor(key, "natural");
  const byPc = new Map<number, Note>(scale.map((n) => [pcOf(n), n]));
  const flats = prefersFlats(key);
  return (pc: number) => byPc.get(mod12(pc)) ?? (flats ? flatName(pc) : sharpName(pc));
}

/** Interval names for degree labels relative to a tonic, used on the neck. */
const DEGREE_LABELS = ["1", "♭2", "2", "♭3", "3", "4", "♭5", "5", "♭6", "6", "♭7", "7"];

export function degreeLabel(pc: number, tonicPc: number): string {
  return DEGREE_LABELS[mod12(pc - tonicPc)];
}

/** Fret range [lo, hi] covering a set of positions, optionally padded. */
export function fretSpan(positions: readonly { fret: number }[], pad = 0, max = NECK_FRETS): [number, number] {
  if (!positions.length) return [0, Math.min(max, 4)];
  const frets = positions.map((p) => p.fret);
  return [Math.max(0, Math.min(...frets) - pad), Math.min(max, Math.max(...frets) + pad)];
}

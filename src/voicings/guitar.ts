/** Standard tuning and fretboard arithmetic. String 0 is the low E (6th string). */

import { mod12 } from "../theory/notes";

export interface GuitarString {
  /** Display label, low to high: E A D G B e. */
  label: string;
  /** Guitar string number as players count them: 6 (low E) … 1 (high e). */
  number: number;
  /** MIDI note of the open string. E2 = 40. */
  midi: number;
}

export const TUNING: readonly GuitarString[] = [
  { label: "E", number: 6, midi: 40 },
  { label: "A", number: 5, midi: 45 },
  { label: "D", number: 4, midi: 50 },
  { label: "G", number: 3, midi: 55 },
  { label: "B", number: 2, midi: 59 },
  { label: "e", number: 1, midi: 64 },
];

export const STRING_COUNT = 6;

/** Highest fret any stored or generated voicing may use. */
export const MAX_FRET = 15;

/** A fret per string, low E first. null = muted, 0 = open. */
export type Fret = number | null;
export type Frets = readonly Fret[];
/** Finger per string: null muted, 0 open, 1 index … 4 pinky. */
export type Fingers = readonly (number | null)[];

export function midiAt(stringIndex: number, fret: number): number {
  return TUNING[stringIndex].midi + fret;
}

export function pcAt(stringIndex: number, fret: number): number {
  return mod12(midiAt(stringIndex, fret));
}

/** Parse "x32010" (single-digit frets) or "x-3-2-0-1-0" / "10-12-12-11-10-10". */
export function parseFrets(text: string): Fret[] {
  const parts = text.includes("-") || text.includes(" ") ? text.split(/[-\s]+/) : text.split("");
  if (parts.length !== STRING_COUNT) throw new Error(`Expected 6 strings in "${text}"`);
  return parts.map((p) => (p === "x" || p === "X" ? null : Number(p)));
}

export function formatFrets(frets: Frets): string {
  const wide = frets.some((f) => f !== null && f > 9);
  return frets.map((f) => (f === null ? "x" : String(f))).join(wide ? "-" : "");
}

export interface SoundingNote {
  string: number;
  fret: number;
  midi: number;
  pc: number;
}

export function soundingNotes(frets: Frets): SoundingNote[] {
  const out: SoundingNote[] = [];
  frets.forEach((fret, string) => {
    if (fret === null) return;
    const midi = midiAt(string, fret);
    out.push({ string, fret, midi, pc: mod12(midi) });
  });
  return out;
}

const NOTE_NAMES_FOR_FREQ = 440;

export function midiToFrequency(midi: number): number {
  return NOTE_NAMES_FOR_FREQ * 2 ** ((midi - 69) / 12);
}

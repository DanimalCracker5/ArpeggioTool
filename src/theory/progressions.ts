/**
 * Common progressions, written as scale degrees (0 = I/i). They are resolved
 * against the current key's diatonic chords, so they never mix minor systems:
 * the harmonic-minor list only uses harmonic-minor chords.
 */

import type { Mode, MinorSystem } from "./keys";

export interface Progression {
  name: string;
  degrees: number[];
  hint: string;
}

const MAJOR: Progression[] = [
  { name: "Pop anthem", degrees: [0, 4, 5, 3], hint: "I–V–vi–IV, behind countless pop songs." },
  { name: "Three-chord rock", degrees: [0, 3, 4], hint: "I–IV–V, the backbone of rock, folk and blues." },
  { name: "Doo-wop", degrees: [0, 5, 3, 4], hint: "I–vi–IV–V, the classic ’50s loop." },
  { name: "Sad pop", degrees: [5, 3, 0, 4], hint: "vi–IV–I–V: the pop loop started on the minor chord." },
  { name: "Jazz cadence", degrees: [1, 4, 0], hint: "ii–V–I, the most common way to land on home." },
];

const NATURAL_MINOR: Progression[] = [
  { name: "Epic minor", degrees: [0, 5, 2, 6], hint: "i–VI–III–VII, big and cinematic." },
  { name: "Minor rock", degrees: [0, 6, 5, 6], hint: "i–VII–VI–VII, a rocking back-and-forth." },
  { name: "Minor blues shape", degrees: [0, 3, 4], hint: "i–iv–v, the minor version of three-chord rock." },
  { name: "Descending", degrees: [0, 6, 5], hint: "i–VII–VI, stepping down to the VI." },
  { name: "Circle", degrees: [0, 3, 6, 2], hint: "i–iv–VII–III, moving around the circle of fifths." },
];

const HARMONIC_MINOR: Progression[] = [
  { name: "Minor cadence", degrees: [0, 3, 4, 0], hint: "i–iv–V–i: the major V pulls hard back to i." },
  { name: "Dramatic", degrees: [0, 5, 4], hint: "i–VI–V, a tense turn to the major V." },
  { name: "Classical minor", degrees: [0, 1, 4, 0], hint: "i–ii°–V–i, the textbook minor cadence." },
];

export function progressionsFor(mode: Mode, system: MinorSystem): Progression[] {
  if (mode === "major") return MAJOR;
  return system === "harmonic" ? HARMONIC_MINOR : NATURAL_MINOR;
}

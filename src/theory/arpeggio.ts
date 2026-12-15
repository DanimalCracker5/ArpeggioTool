/**
 * Arpeggios: a chord's tones laid out on the neck, by role (root, 3rd, 5th,
 * 7th, extensions), optionally limited to one fret window, and put in a
 * playing order.
 */

import { TUNING } from "../voicings/guitar";
import { type Chord, chordTones, type SpelledTone } from "./chords";
import { mod12 } from "./notes";

export type ToneRole = "root" | "third" | "fifth" | "seventh" | "ext";

/** Color role of a chord tone. 2nd/4th count as the 3rd they replace in sus chords. */
export function toneRole(degree: string): ToneRole {
  if (degree === "1") return "root";
  if (degree === "3" || degree === "♭3" || degree === "2" || degree === "4") return "third";
  if (degree === "5" || degree === "♭5" || degree === "♯5") return "fifth";
  if (degree === "7" || degree === "♭7" || degree === "𝄫7") return "seventh";
  return "ext";
}

export interface ArpeggioNote {
  string: number;
  fret: number;
  midi: number;
  pc: number;
  tone: SpelledTone;
  role: ToneRole;
}

export function arpeggioNotes(chord: Chord, from = 0, to = 15): ArpeggioNote[] {
  const tones = chordTones(chord);
  const out: ArpeggioNote[] = [];
  TUNING.forEach((s, string) => {
    for (let fret = Math.max(0, from); fret <= to; fret++) {
      const midi = s.midi + fret;
      const tone = tones.find((t) => t.pc === mod12(midi));
      if (tone) out.push({ string, fret, midi, pc: tone.pc, tone, role: toneRole(tone.degree) });
    }
  });
  return out;
}

/** Ascending, descending or both, with unison duplicates removed. */
export function arpeggioOrder(notes: readonly ArpeggioNote[], direction: "up" | "down" | "updown" = "updown"): ArpeggioNote[] {
  const up: ArpeggioNote[] = [];
  for (const n of [...notes].sort((a, b) => a.midi - b.midi || a.string - b.string)) {
    if (!up.some((u) => u.midi === n.midi)) up.push(n);
  }
  if (direction === "up") return up;
  const down = [...up].reverse();
  return direction === "down" ? down : [...up, ...down.slice(1)];
}

/** Tones two chords share (by pitch class): the notes that can ring through a chord change. */
export function commonTones(a: Chord, b: Chord): number[] {
  const bp = new Set(chordTones(b).map((t) => t.pc));
  return chordTones(a)
    .map((t) => t.pc)
    .filter((pc) => bp.has(pc));
}

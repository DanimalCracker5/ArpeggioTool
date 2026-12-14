/**
 * Movable E-shape and A-shape chords in a key.
 *
 * The fret is where the root sits: low E for the E shape, A string for the
 * A shape. Fret 0 is the open chord. When that root is the open string, the
 * same shape also sits at fret 12.
 */

import type { Voicing } from "../voicings/generate";
import { voicingsFor } from "../voicings/generate";
import { type Chord, chordName } from "./chords";
import { diatonicChords, type KeyRef, type MinorSystem } from "./keys";
import { mod12, pcOf } from "./notes";

export type BarreFamily = "E" | "A";

export interface BarreSpot {
  id: string;
  family: BarreFamily;
  quality: "maj" | "m";
  /** 0 = open chord. 12 = that open shape an octave higher. */
  fret: number;
  chord: Chord;
  numeral: string;
  degree: number;
  rootString: number;
}

/** Root-relative frets, low E to high e. null = muted. */
const RELATIVE: Record<BarreFamily, Record<"maj" | "m", readonly (number | null)[]>> = {
  E: {
    maj: [0, 2, 2, 1, 0, 0],
    m: [0, 2, 2, 0, 0, 0],
  },
  A: {
    maj: [null, 0, 2, 2, 2, 0],
    m: [null, 0, 2, 2, 1, 0],
  },
};

const OPEN_PC: Record<BarreFamily, number> = { E: 4, A: 9 };
const ROOT_STRING: Record<BarreFamily, number> = { E: 0, A: 1 };

export function barreShapeFrets(family: BarreFamily, quality: "maj" | "m", fret: number): (number | null)[] {
  return RELATIVE[family][quality].map((f) => (f === null ? null : f + fret));
}

/**
 * Every major and minor diatonic chord, as an E shape and as an A shape,
 * from the nut through fret 12.
 */
export function barreSpots(key: KeyRef, system: MinorSystem = "natural"): BarreSpot[] {
  const spots: BarreSpot[] = [];
  for (const d of diatonicChords(key, { system, size: "triads" })) {
    if (d.chord.quality !== "maj" && d.chord.quality !== "m") continue;
    for (const family of ["E", "A"] as const) {
      const base = mod12(pcOf(d.chord.root) - OPEN_PC[family]);
      const frets = base === 0 ? [0, 12] : [base];
      for (const fret of frets) {
        spots.push({
          id: `${family}:${fret}:${d.degree}`,
          family,
          quality: d.chord.quality,
          fret,
          chord: d.chord,
          numeral: d.numeral,
          degree: d.degree,
          rootString: ROOT_STRING[family],
        });
      }
    }
  }
  spots.sort((a, b) => a.fret - b.fret || a.rootString - b.rootString || a.degree - b.degree);
  return spots;
}

/** The verified E-shape or A-shape voicing at this fret, never a different grip that happens to share the root fret. */
export function voicingForSpot(spot: BarreSpot): Voicing | null {
  const want = barreShapeFrets(spot.family, spot.quality, spot.fret);
  return (
    voicingsFor(spot.chord).find((v) => v.inversion === "root" && v.frets.length === want.length && v.frets.every((f, i) => f === want[i])) ??
    null
  );
}

export function spotLabel(spot: BarreSpot): string {
  const where = spot.fret === 0 ? "open chord" : `fret ${spot.fret}`;
  return `${chordName(spot.chord)}, ${spot.numeral}, ${spot.family}-shape, ${where}`;
}

/** Diminished (and augmented) chords in the key, which have no E or A barre shape. */
export function chordsWithoutBarre(key: KeyRef, system: MinorSystem = "natural"): { numeral: string; name: string }[] {
  return diatonicChords(key, { system, size: "triads" })
    .filter((d) => d.chord.quality !== "maj" && d.chord.quality !== "m")
    .map((d) => ({ numeral: d.numeral, name: chordName(d.chord) }));
}

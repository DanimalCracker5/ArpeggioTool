/**
 * Deterministic validation for every chord voicing the app shows.
 *
 * 1. Work out each string's sounding note from the tuning and fret.
 * 2. Reject any note that is not in the chord.
 * 3. Require the root and every non-optional chord tone.
 * 4. Report omitted optional tones (an incomplete voicing).
 * 5. Name the bass note and the inversion.
 * 6. Check the fingering is physically consistent: one fret per finger,
 *    barres only over strings fretted at or above the barre, lower fingers
 *    never above higher fingers, and a hand span of at most four frets.
 */

import { type Chord, chordTones, type SpelledTone } from "../theory/chords";
import { mod12 } from "../theory/notes";
import { type Fingers, type Frets, MAX_FRET, STRING_COUNT, soundingNotes, type SoundingNote } from "./guitar";

export interface Barre {
  finger: number;
  fret: number;
  /** Lowest and highest string index the barre covers (0 = low E). */
  from: number;
  to: number;
}

export interface ToneOnString extends SoundingNote {
  tone: SpelledTone;
}

export interface VoicingAnalysis {
  ok: boolean;
  errors: string[];
  notes: ToneOnString[];
  missing: SpelledTone[];
  /** Optional tones left out (e.g. the 5th of a 7th chord). */
  omitted: SpelledTone[];
  bass: SpelledTone | null;
  inversion: Inversion;
  barres: Barre[];
}

export type Inversion = "root" | "first" | "second" | "third" | "other";

export const INVERSION_LABEL: Readonly<Record<Inversion, string>> = {
  root: "Root position",
  first: "1st inversion",
  second: "2nd inversion",
  third: "3rd inversion",
  other: "Other tone in the bass",
};

/** Which inversion a chord is in, from the degree of its lowest note. */
export function inversionOf(degree: string): Inversion {
  if (degree === "1") return "root";
  if (degree === "3" || degree === "♭3") return "first";
  if (degree === "5" || degree === "♭5" || degree === "♯5") return "second";
  if (degree === "7" || degree === "♭7" || degree === "𝄫7") return "third";
  return "other";
}

/** Barres implied by a fingering: one finger on 2+ strings at the same fret. */
export function barresFrom(frets: Frets, fingers: Fingers): Barre[] {
  const byFinger = new Map<number, number[]>();
  fingers.forEach((finger, string) => {
    if (finger === null || finger === 0) return;
    const list = byFinger.get(finger) ?? [];
    list.push(string);
    byFinger.set(finger, list);
  });
  const barres: Barre[] = [];
  byFinger.forEach((strings, finger) => {
    if (strings.length < 2) return;
    const fret = frets[strings[0]];
    if (fret === null) return;
    barres.push({ finger, fret, from: Math.min(...strings), to: Math.max(...strings) });
  });
  return barres.sort((a, b) => a.fret - b.fret || a.from - b.from);
}

export function checkFingering(frets: Frets, fingers: Fingers): string[] {
  const errors: string[] = [];
  if (fingers.length !== STRING_COUNT) return ["Fingering must cover 6 strings"];

  frets.forEach((fret, s) => {
    const finger = fingers[s];
    if (fret === null && finger !== null) errors.push(`String ${s}: muted string has a finger`);
    if (fret === 0 && finger !== 0) errors.push(`String ${s}: open string has a finger`);
    if (fret !== null && fret > 0) {
      if (finger === null || finger === 0 || !Number.isInteger(finger) || finger < 1 || finger > 4) {
        errors.push(`String ${s}: fretted note needs finger 1–4`);
      }
    }
  });
  if (errors.length) return errors;

  // Each finger sits at a single fret.
  const fretOfFinger = new Map<number, number>();
  frets.forEach((fret, s) => {
    const finger = fingers[s];
    if (fret === null || fret === 0 || finger === null || finger === 0) return;
    const seen = fretOfFinger.get(finger);
    if (seen !== undefined && seen !== fret) errors.push(`Finger ${finger} is on two different frets`);
    fretOfFinger.set(finger, fret);
  });

  // Barres can only lie over strings fretted at or above the barre fret.
  for (const barre of barresFrom(frets, fingers)) {
    for (let s = barre.from; s <= barre.to; s++) {
      const fret = frets[s];
      if (fret === null || fret < barre.fret) {
        errors.push(`Barre at fret ${barre.fret} crosses string ${s}, which is ${fret === null ? "muted" : fret === 0 ? "open" : `at fret ${fret}`}`);
      }
    }
  }

  // Lower-numbered fingers never sit above higher-numbered ones, and the
  // distance between two fingers stays within a normal stretch.
  const placed = [...fretOfFinger.entries()].sort((a, b) => a[0] - b[0]);
  for (let i = 0; i < placed.length; i++) {
    for (let j = i + 1; j < placed.length; j++) {
      const [fa, ra] = placed[i];
      const [fb, rb] = placed[j];
      if (ra > rb) errors.push(`Finger ${fa} (fret ${ra}) sits above finger ${fb} (fret ${rb})`);
      if (rb - ra > fb - fa + 1) errors.push(`Stretch from finger ${fa} to ${fb} is too wide`);
    }
  }

  const fretted = frets.filter((f): f is number => f !== null && f > 0);
  if (fretted.length && Math.max(...fretted) - Math.min(...fretted) > 3) {
    errors.push("Hand span exceeds four frets");
  }
  return errors;
}

export function analyzeVoicing(frets: Frets, fingers: Fingers, chord: Chord): VoicingAnalysis {
  const errors: string[] = [];
  if (frets.length !== STRING_COUNT) errors.push("Voicing must cover 6 strings");
  frets.forEach((fret, s) => {
    if (fret !== null && (!Number.isInteger(fret) || fret < 0 || fret > MAX_FRET)) {
      errors.push(`String ${s}: fret ${fret} out of range`);
    }
  });

  const tones = chordTones(chord);
  const sounding = soundingNotes(frets);
  const notes: ToneOnString[] = [];
  for (const n of sounding) {
    const tone = tones.find((t) => t.pc === n.pc);
    if (!tone) errors.push(`String ${n.string} fret ${n.fret} sounds a note outside the chord`);
    else notes.push({ ...n, tone });
  }
  const minStrings = chord.quality === "5" ? 2 : 3;
  if (sounding.length < minStrings) errors.push(`Needs at least ${minStrings} sounding strings`);

  const present = new Set(notes.map((n) => n.tone.pc));
  const missing = tones.filter((t) => !present.has(t.pc));
  const required = missing.filter((t) => !t.optional);
  if (required.length) errors.push(`Missing ${required.map((t) => t.degree).join(", ")}`);
  const omitted = missing.filter((t) => t.optional);

  errors.push(...checkFingering(frets, fingers));

  const lowest = notes.length ? notes.reduce((a, b) => (b.midi < a.midi ? b : a)) : null;
  const bass = lowest ? lowest.tone : null;
  return {
    ok: errors.length === 0,
    errors,
    notes,
    missing: required,
    omitted,
    bass,
    inversion: bass ? inversionOf(bass.degree) : "root",
    barres: barresFrom(frets, fingers),
  };
}

/** Pitch-class set of a voicing; used to prove two shapes are the same chord. */
export function pcSet(frets: Frets): number[] {
  return [...new Set(soundingNotes(frets).map((n) => mod12(n.pc)))].sort((a, b) => a - b);
}

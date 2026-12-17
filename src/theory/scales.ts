/**
 * Scale types beyond the key's own scale: pentatonics, blues and two common
 * modes. Each degree is an interval with a letter step, so scales are spelled
 * from the root the same way chords are (A blues = A C D E♭ E G).
 *
 * `boxMinorOffset` links a scale to the five connected box patterns: the box
 * shapes are drawn from a natural-minor root, and every scale here whose notes
 * come from one major scale (or adds one "blue" note to a pentatonic) reuses
 * those boxes, anchored at that relative-minor root.
 */

import type { KeyRef } from "./keys";
import { type Interval, mod12, type Note, noteName, pcOf, transpose } from "./notes";

export type ScaleTypeId =
  | "major"
  | "naturalMinor"
  | "majorPentatonic"
  | "minorPentatonic"
  | "blues"
  | "majorBlues"
  | "harmonicMinor"
  | "dorian"
  | "mixolydian";

export interface ScaleDegree extends Interval {
  label: string;
}

export interface ScaleType {
  id: ScaleTypeId;
  name: string;
  short: string;
  degrees: readonly ScaleDegree[];
  /** Semitones from the scale root up to the natural-minor root whose boxes it uses; null = no box patterns. */
  boxMinorOffset: number | null;
  /** Degrees (semitones from the root) that are pentatonic-only subsets of the box, or null for all 7. */
  blueNote: number | null;
  /** Shows by default in the scale picker; "more" hides behind a toggle. */
  tier: "core" | "more";
  blurb: string;
}

const d = (semis: number, steps: number, label: string): ScaleDegree => ({ semis, steps, label });

const ROOT = d(0, 0, "1");
const M2 = d(2, 1, "2");
const m3 = d(3, 2, "♭3");
const M3 = d(4, 2, "3");
const P4 = d(5, 3, "4");
const d5 = d(6, 4, "♭5");
const P5 = d(7, 4, "5");
const m6 = d(8, 5, "♭6");
const M6 = d(9, 5, "6");
const m7 = d(10, 6, "♭7");
const M7 = d(11, 6, "7");

export const SCALE_TYPES: Readonly<Record<ScaleTypeId, ScaleType>> = {
  major: {
    id: "major",
    name: "Major scale",
    short: "major",
    degrees: [ROOT, M2, M3, P4, P5, M6, M7],
    boxMinorOffset: 9,
    blueNote: null,
    tier: "core",
    blurb: "The seven notes of a major key: do re mi fa sol la ti.",
  },
  naturalMinor: {
    id: "naturalMinor",
    name: "Natural minor scale",
    short: "minor",
    degrees: [ROOT, M2, m3, P4, P5, m6, m7],
    boxMinorOffset: 0,
    blueNote: null,
    tier: "core",
    blurb: "The seven notes of a minor key. Same notes as its relative major, starting somewhere else.",
  },
  majorPentatonic: {
    id: "majorPentatonic",
    name: "Major pentatonic",
    short: "major pent.",
    degrees: [ROOT, M2, M3, P5, M6],
    boxMinorOffset: 9,
    blueNote: null,
    tier: "core",
    blurb: "The major scale without its 4th and 7th. Five notes that almost never clash with a major-key song.",
  },
  minorPentatonic: {
    id: "minorPentatonic",
    name: "Minor pentatonic",
    short: "minor pent.",
    degrees: [ROOT, m3, P4, P5, m7],
    boxMinorOffset: 0,
    blueNote: null,
    tier: "core",
    blurb: "The natural minor without its 2nd and ♭6th. The first scale most guitarists solo with.",
  },
  blues: {
    id: "blues",
    name: "Blues scale",
    short: "blues",
    degrees: [ROOT, m3, P4, d5, P5, m7],
    boxMinorOffset: 0,
    blueNote: 6,
    tier: "core",
    blurb: "Minor pentatonic plus the ♭5 “blue note”. Pass through it rather than landing on it.",
  },
  majorBlues: {
    id: "majorBlues",
    name: "Major blues",
    short: "major blues",
    degrees: [ROOT, M2, m3, M3, P5, M6],
    boxMinorOffset: 9,
    blueNote: 3,
    tier: "more",
    blurb: "Major pentatonic plus the ♭3, slid up into the major 3rd for a country-blues sound.",
  },
  harmonicMinor: {
    id: "harmonicMinor",
    name: "Harmonic minor",
    short: "harmonic minor",
    degrees: [ROOT, M2, m3, P4, P5, m6, M7],
    boxMinorOffset: null,
    blueNote: null,
    tier: "more",
    blurb: "Natural minor with a raised 7th, which makes the V chord major. Exotic, classical sound.",
  },
  dorian: {
    id: "dorian",
    name: "Dorian mode",
    short: "dorian",
    degrees: [ROOT, M2, m3, P4, P5, M6, m7],
    boxMinorOffset: 7,
    blueNote: null,
    tier: "more",
    blurb: "Minor with a raised 6th: a brighter, funkier minor. Same notes as the major scale a whole step down.",
  },
  mixolydian: {
    id: "mixolydian",
    name: "Mixolydian mode",
    short: "mixolydian",
    degrees: [ROOT, M2, M3, P4, P5, M6, m7],
    boxMinorOffset: 2,
    blueNote: null,
    tier: "more",
    blurb: "Major with a ♭7, the sound of dominant-7th rock and blues. Same notes as the major scale a 4th up.",
  },
};

export const SCALE_ORDER: readonly ScaleTypeId[] = [
  "major",
  "naturalMinor",
  "majorPentatonic",
  "minorPentatonic",
  "blues",
  "majorBlues",
  "harmonicMinor",
  "dorian",
  "mixolydian",
];

export interface Scale {
  root: Note;
  type: ScaleTypeId;
}

export interface SpelledScaleNote {
  note: Note;
  pc: number;
  label: string;
}

export function spellScale(scale: Scale): SpelledScaleNote[] {
  const root = scale.root;
  const rootPc = pcOf(root);
  return SCALE_TYPES[scale.type].degrees.map((deg) => ({
    note: transpose(root, deg),
    pc: mod12(rootPc + deg.semis),
    label: deg.label,
  }));
}

export function scalePcs(scale: Scale): number[] {
  return spellScale(scale).map((n) => n.pc);
}

const SCALE_LABEL: Readonly<Record<ScaleTypeId, string>> = {
  major: "major",
  naturalMinor: "natural minor",
  majorPentatonic: "major pentatonic",
  minorPentatonic: "minor pentatonic",
  blues: "blues",
  majorBlues: "major blues",
  harmonicMinor: "harmonic minor",
  dorian: "dorian",
  mixolydian: "mixolydian",
};

/** "A minor pentatonic", "C major", "E blues". */
export function scaleName(scale: Scale): string {
  return `${noteName(scale.root)} ${SCALE_LABEL[scale.type]}`;
}

/** The natural-minor root whose five boxes cover this scale, or null if none do. */
export function boxRootPc(scale: Scale): number | null {
  const offset = SCALE_TYPES[scale.type].boxMinorOffset;
  return offset === null ? null : mod12(pcOf(scale.root) + offset);
}

/** The relative minor (for major-family scales) or relative major tonic, for explanations. */
export function relativeOf(scale: Scale): { root: Note; type: ScaleTypeId } | null {
  const swap: Partial<Record<ScaleTypeId, [number, number, ScaleTypeId]>> = {
    major: [9, 5, "naturalMinor"],
    naturalMinor: [3, 2, "major"],
    majorPentatonic: [9, 5, "minorPentatonic"],
    minorPentatonic: [3, 2, "majorPentatonic"],
  };
  const hit = swap[scale.type];
  if (!hit) return null;
  return { root: transpose(scale.root, { semis: hit[0], steps: hit[1] }), type: hit[2] };
}

export interface ScaleSuggestion {
  scale: Scale;
  why: string;
}

/**
 * Scales that fit a key, most useful first. For C major: C major, C major
 * pentatonic, A minor pentatonic (same notes), A blues, C major blues.
 */
export function scalesForKey(key: KeyRef): ScaleSuggestion[] {
  const tonic = key.tonic;
  if (key.mode === "major") {
    const relMinor = transpose(tonic, { semis: 9, steps: 5 });
    return [
      { scale: { root: tonic, type: "major" }, why: "Every note of the key." },
      { scale: { root: tonic, type: "majorPentatonic" }, why: "The five safest notes of the key." },
      { scale: { root: relMinor, type: "minorPentatonic" }, why: `Same five notes as ${noteName(tonic)} major pentatonic, centered on the relative minor.` },
      { scale: { root: tonic, type: "majorBlues" }, why: "Major pentatonic with a bluesy ♭3." },
      { scale: { root: tonic, type: "mixolydian" }, why: "For songs that use a major chord on ♭VII." },
    ];
  }
  const relMajor = transpose(tonic, { semis: 3, steps: 2 });
  return [
    { scale: { root: tonic, type: "naturalMinor" }, why: "Every note of the key." },
    { scale: { root: tonic, type: "minorPentatonic" }, why: "The five safest notes of the key." },
    { scale: { root: tonic, type: "blues" }, why: "Minor pentatonic plus the ♭5 blue note." },
    { scale: { root: relMajor, type: "majorPentatonic" }, why: `Same five notes as ${noteName(tonic)} minor pentatonic, centered on the relative major.` },
    { scale: { root: tonic, type: "dorian" }, why: "For minor songs whose IV chord is major." },
    { scale: { root: tonic, type: "harmonicMinor" }, why: "For minor songs with a major V chord." },
  ];
}

export function sameScale(a: Scale, b: Scale): boolean {
  return a.type === b.type && a.root.letter === b.root.letter && a.root.acc === b.root.acc;
}

export type ScaleDepth = "pentatonic" | "full";

/** Five-note scale of the same root, for scales that live in the box patterns. */
const COMPACT_SCALE: Partial<Record<ScaleTypeId, ScaleTypeId>> = {
  major: "majorPentatonic",
  majorPentatonic: "majorPentatonic",
  majorBlues: "majorPentatonic",
  mixolydian: "majorPentatonic",
  naturalMinor: "minorPentatonic",
  minorPentatonic: "minorPentatonic",
  blues: "minorPentatonic",
  dorian: "minorPentatonic",
};

/** Seven-note scale those five notes come from. Modes keep their own full scale. */
const FULL_SCALE: Partial<Record<ScaleTypeId, ScaleTypeId>> = {
  major: "major",
  majorPentatonic: "major",
  majorBlues: "major",
  mixolydian: "mixolydian",
  naturalMinor: "naturalMinor",
  minorPentatonic: "naturalMinor",
  blues: "naturalMinor",
  dorian: "dorian",
};

/**
 * The same root, shown as its pentatonic or as the full scale those notes
 * belong to. A blues scale stays intact on the pentatonic layer so its blue
 * note is not removed. Harmonic minor has no pentatonic partner and is unchanged.
 */
export function scaleAtDepth(scale: Scale, depth: ScaleDepth): Scale {
  if (depth === "pentatonic" && (scale.type === "blues" || scale.type === "majorBlues")) return scale;
  const type = (depth === "pentatonic" ? COMPACT_SCALE : FULL_SCALE)[scale.type];
  if (!type || type === scale.type) return scale;
  return { root: scale.root, type };
}

/** Minor pentatonic of this key: where the scale page starts. */
export function homeScale(suggestions: readonly ScaleSuggestion[]): Scale {
  return suggestions.find((s) => s.scale.type === "minorPentatonic")?.scale ?? suggestions[0].scale;
}

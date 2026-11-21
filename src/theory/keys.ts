/**
 * Keys, scales, the circle of fifths, and diatonic harmony.
 *
 * Everything is computed: a scale is spelled one letter per degree, and each
 * diatonic chord's quality is identified from the semitone distances of the
 * scale notes stacked in thirds. Nothing about chord qualities is hard-coded
 * per key.
 */

import { type Chord, type QualityId, qualityFromOffsets } from "./chords";
import { LETTERS, mod12, type Note, note, noteId, noteName, parseNoteId, pcOf, sameNote, spellOnLetter } from "./notes";

export type Mode = "major" | "minor";
export type MinorSystem = "natural" | "harmonic";
export type ChordSize = "triads" | "sevenths";

export interface KeyRef {
  tonic: Note;
  mode: Mode;
}

export const SCALE_STEPS: Readonly<Record<"major" | MinorSystem, readonly number[]>> = {
  major: [0, 2, 4, 5, 7, 9, 11],
  natural: [0, 2, 3, 5, 7, 8, 10],
  harmonic: [0, 2, 3, 5, 7, 8, 11],
};

export interface CircleSlot {
  /** Position clockwise from 12 o'clock, 0–11. */
  index: number;
  major: Note;
  minor: Note;
  /** Second accepted spelling at the bottom of the circle (F♯/G♭ etc.). */
  majorAlt?: Note;
  minorAlt?: Note;
}

/**
 * Circle of fifths, clockwise from C. Each step clockwise adds a sharp (or
 * removes a flat). The three slots around 6 o'clock have two practical
 * spellings; the first is the default.
 */
export const CIRCLE: readonly CircleSlot[] = [
  { index: 0, major: note("C"), minor: note("A") },
  { index: 1, major: note("G"), minor: note("E") },
  { index: 2, major: note("D"), minor: note("B") },
  { index: 3, major: note("A"), minor: note("F", 1) },
  { index: 4, major: note("E"), minor: note("C", 1) },
  { index: 5, major: note("B"), minor: note("G", 1), majorAlt: note("C", -1), minorAlt: note("A", -1) },
  { index: 6, major: note("F", 1), minor: note("D", 1), majorAlt: note("G", -1), minorAlt: note("E", -1) },
  { index: 7, major: note("D", -1), minor: note("B", -1), majorAlt: note("C", 1), minorAlt: note("A", 1) },
  { index: 8, major: note("A", -1), minor: note("F") },
  { index: 9, major: note("E", -1), minor: note("C") },
  { index: 10, major: note("B", -1), minor: note("G") },
  { index: 11, major: note("F"), minor: note("D") },
];

/** All 30 spellable keys (12 + 3 alternates, per mode). */
export function allKeys(mode: Mode): KeyRef[] {
  return CIRCLE.flatMap((slot) => {
    const main = mode === "major" ? slot.major : slot.minor;
    const alt = mode === "major" ? slot.majorAlt : slot.minorAlt;
    return alt ? [{ tonic: main, mode }, { tonic: alt, mode }] : [{ tonic: main, mode }];
  });
}

/** The 24 default keys: 12 major + 12 natural minor. */
export function defaultKeys(): KeyRef[] {
  return CIRCLE.flatMap((slot) => [
    { tonic: slot.major, mode: "major" as const },
    { tonic: slot.minor, mode: "minor" as const },
  ]);
}

export function circleIndex(key: KeyRef): number {
  const majorPc = key.mode === "major" ? pcOf(key.tonic) : mod12(pcOf(key.tonic) + 3);
  return CIRCLE.findIndex((slot) => pcOf(slot.major) === majorPc);
}

/** Is this spelling one of the circle's accepted spellings for its key? */
export function isSupportedKey(key: KeyRef): boolean {
  return allKeys(key.mode).some((k) => sameNote(k.tonic, key.tonic));
}

/** Default spelling for a key on a circle slot. */
export function keyAt(index: number, mode: Mode): KeyRef {
  const slot = CIRCLE[mod12(index)];
  return { tonic: mode === "major" ? slot.major : slot.minor, mode };
}

/** Keep the same circle slot but swap to the relative major/minor. */
export function relativeKey(key: KeyRef): KeyRef {
  const slot = CIRCLE[circleIndex(key)];
  const usingAlt =
    key.mode === "major"
      ? slot.majorAlt && sameNote(slot.majorAlt, key.tonic)
      : slot.minorAlt && sameNote(slot.minorAlt, key.tonic);
  if (key.mode === "major") return { tonic: usingAlt && slot.minorAlt ? slot.minorAlt : slot.minor, mode: "minor" };
  return { tonic: usingAlt && slot.majorAlt ? slot.majorAlt : slot.major, mode: "major" };
}

/** The other spelling of the same key, if the circle offers one (F♯ ↔ G♭). */
export function enharmonicKey(key: KeyRef): KeyRef | null {
  const slot = CIRCLE[circleIndex(key)];
  const main = key.mode === "major" ? slot.major : slot.minor;
  const alt = key.mode === "major" ? slot.majorAlt : slot.minorAlt;
  if (!alt) return null;
  return { tonic: sameNote(main, key.tonic) ? alt : main, mode: key.mode };
}

export function keyId(key: KeyRef): string {
  return `${noteId(key.tonic)}-${key.mode}`;
}

export function parseKeyId(id: string): KeyRef | null {
  const [tonicId, mode] = id.split("-");
  const tonic = parseNoteId(tonicId ?? "");
  if (!tonic || (mode !== "major" && mode !== "minor")) return null;
  const key = { tonic, mode } as KeyRef;
  return isSupportedKey(key) ? key : null;
}

export function keyName(key: KeyRef): string {
  return `${noteName(key.tonic)} ${key.mode}`;
}

/** Short label: "B♭" for major, "Gm" for minor. */
export function keyShortName(key: KeyRef): string {
  return noteName(key.tonic) + (key.mode === "minor" ? "m" : "");
}

export function sameKey(a: KeyRef, b: KeyRef): boolean {
  return a.mode === b.mode && sameNote(a.tonic, b.tonic);
}

/** Spell a seven-note scale with one letter per degree. */
export function buildScale(tonic: Note, steps: readonly number[]): Note[] {
  const start = LETTERS.indexOf(tonic.letter);
  const tonicPc = pcOf(tonic);
  return steps.map((semis, degree) => {
    const letter = LETTERS[(start + degree) % 7];
    const spelled = spellOnLetter(letter, tonicPc + semis);
    if (!spelled) throw new Error(`Cannot spell degree ${degree + 1} of ${noteName(tonic)}`);
    return spelled;
  });
}

export function scaleFor(key: KeyRef, system: MinorSystem = "natural"): Note[] {
  return buildScale(key.tonic, key.mode === "major" ? SCALE_STEPS.major : SCALE_STEPS[system]);
}

export interface KeySignature {
  sharps: number;
  flats: number;
  /** Accidentals in signature order (F♯ C♯ G♯… or B♭ E♭ A♭…). */
  notes: Note[];
}

const SHARP_ORDER = "FCGDAEB";
const FLAT_ORDER = "BEADGCF";

/** Key signature, derived from the natural (major or natural minor) scale. */
export function keySignature(key: KeyRef): KeySignature {
  const scale = scaleFor(key, "natural");
  const sharps = scale.filter((n) => n.acc > 0);
  const flats = scale.filter((n) => n.acc < 0);
  const order = sharps.length ? SHARP_ORDER : FLAT_ORDER;
  const notes = [...sharps, ...flats].sort((a, b) => order.indexOf(a.letter) - order.indexOf(b.letter));
  return { sharps: sharps.length, flats: flats.length, notes };
}

export function signatureLabel(sig: KeySignature): string {
  if (sig.sharps) return `${sig.sharps}♯`;
  if (sig.flats) return `${sig.flats}♭`;
  return "no ♯/♭";
}

const NUMERALS = ["I", "II", "III", "IV", "V", "VI", "VII"];

const DEGREE_NAMES = ["tonic", "supertonic", "mediant", "subdominant", "dominant", "submediant", "leading tone"];

export interface DiatonicChord {
  degree: number; // 0–6
  numeral: string; // "ii°", "V7", "III+"
  chord: Chord;
  notes: Note[];
  /** Semitones from each stacked note to the next (3 = minor 3rd, 4 = major 3rd). */
  stack: number[];
  function: string;
}

function numeralFor(degree: number, quality: QualityId): string {
  const base = NUMERALS[degree];
  const lower = base.toLowerCase();
  switch (quality) {
    case "maj":
      return base;
    case "m":
      return lower;
    case "dim":
      return `${lower}°`;
    case "aug":
      return `${base}+`;
    case "maj7":
      return `${base}maj7`;
    case "7":
      return `${base}7`;
    case "m7":
      return `${lower}7`;
    case "m7b5":
      return `${lower}ø7`;
    case "dim7":
      return `${lower}°7`;
    case "mMaj7":
      return `${lower}(maj7)`;
    case "maj7s5":
      return `${base}+maj7`;
    default:
      return base;
  }
}

/** Seven diatonic chords, built by stacking every other scale note. */
export function diatonicChords(
  key: KeyRef,
  options: { system?: MinorSystem; size?: ChordSize } = {},
): DiatonicChord[] {
  const system = key.mode === "minor" ? options.system ?? "natural" : "natural";
  const scale = scaleFor(key, system);
  const count = options.size === "sevenths" ? 4 : 3;
  return scale.map((root, degree) => {
    const notes = Array.from({ length: count }, (_, i) => scale[(degree + i * 2) % 7]);
    const rootPc = pcOf(root);
    const offsets = notes.map((n) => mod12(pcOf(n) - rootPc));
    const quality = qualityFromOffsets(offsets);
    if (!quality) throw new Error(`Unrecognized chord on degree ${degree + 1}`);
    const stack = notes.slice(1).map((n, i) => mod12(pcOf(n) - pcOf(notes[i])));
    let fn = DEGREE_NAMES[degree];
    // The 7th degree is a "leading tone" only when it sits a half step below the tonic.
    if (degree === 6 && mod12(pcOf(key.tonic) - pcOf(root)) === 2) fn = "subtonic";
    return {
      degree,
      numeral: numeralFor(degree, quality),
      chord: { root, quality },
      notes,
      stack,
      function: fn,
    };
  });
}

/**
 * Angle (degrees) to rotate the wheel so `index` sits at 12 o'clock, taking
 * the shortest path from the current angle. Slot i is drawn at i × 30°.
 */
export function rotationFor(index: number, current: number): number {
  const target = -index * 30;
  let delta = (target - current) % 360;
  if (delta > 180) delta -= 360;
  if (delta < -180) delta += 360;
  return current + delta;
}

/** Circle slots whose chords belong to the key (I, IV, V and their relatives). */
export function familySlots(key: KeyRef): number[] {
  const i = circleIndex(key);
  return [mod12(i - 1), i, mod12(i + 1)];
}

/** "Sharps" or "flats": which accidental the key's own spelling favors. */
export function prefersFlats(key: KeyRef): boolean {
  const sig = keySignature(key);
  if (sig.flats) return true;
  if (sig.sharps) return false;
  return key.tonic.acc < 0;
}

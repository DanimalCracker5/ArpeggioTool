/**
 * Chord qualities and chord spelling.
 *
 * Every chord tone is an interval with both a semitone size and a letter-step
 * count, so tones are spelled from the root's letter (B–D–F♯, not B–D–G♭).
 */

import {
  commonName,
  enharmonicAlias,
  type Interval,
  mod12,
  type Note,
  noteName,
  parseNotePrefix,
  pcOf,
  transpose,
} from "./notes";

export type QualityId =
  | "maj"
  | "m"
  | "dim"
  | "aug"
  | "7"
  | "m7"
  | "maj7"
  | "m7b5"
  | "dim7"
  | "5"
  | "sus2"
  | "sus4"
  | "6"
  | "m6"
  | "add9"
  | "mMaj7"
  | "maj7s5";

export interface ChordTone extends Interval {
  /** Degree label relative to the chord root: "1", "♭3", "5", "♭7"… */
  degree: string;
  /** A voicing may leave this tone out and still be a usable (incomplete) chord. */
  optional?: boolean;
}

export interface Quality {
  id: QualityId;
  /** Suffix after the root: "", "m", "dim", "7"… */
  symbol: string;
  /** Plain-language name: "minor", "dominant 7th"… */
  name: string;
  tones: readonly ChordTone[];
  /** "core" types are shown by default; "more" sit behind a filter. */
  tier: "core" | "more";
  /** Extra spellings people type into search. Matched case-insensitively unless listed in `caseSensitive`. */
  aliases: readonly string[];
  caseSensitive?: readonly string[];
  /** One-line explanation of what gives the chord its sound. */
  blurb: string;
}

const R: ChordTone = { semis: 0, steps: 0, degree: "1" };
const m3: ChordTone = { semis: 3, steps: 2, degree: "♭3" };
const M3: ChordTone = { semis: 4, steps: 2, degree: "3" };
const P5: ChordTone = { semis: 7, steps: 4, degree: "5" };
const P5opt: ChordTone = { ...P5, optional: true };
const d5: ChordTone = { semis: 6, steps: 4, degree: "♭5" };
const A5: ChordTone = { semis: 8, steps: 4, degree: "♯5" };
const M2: ChordTone = { semis: 2, steps: 1, degree: "2" };
const P4: ChordTone = { semis: 5, steps: 3, degree: "4" };
const M6: ChordTone = { semis: 9, steps: 5, degree: "6" };
const d7: ChordTone = { semis: 9, steps: 6, degree: "𝄫7" };
const m7: ChordTone = { semis: 10, steps: 6, degree: "♭7" };
const M7: ChordTone = { semis: 11, steps: 6, degree: "7" };
const M9: ChordTone = { semis: 14, steps: 8, degree: "9" };

export const QUALITIES: Readonly<Record<QualityId, Quality>> = {
  maj: {
    id: "maj",
    symbol: "",
    name: "major",
    tones: [R, M3, P5],
    tier: "core",
    aliases: ["maj", "major", "M"],
    caseSensitive: ["M"],
    blurb: "A major 3rd (4 half steps) above the root gives it a bright, settled sound.",
  },
  m: {
    id: "m",
    symbol: "m",
    name: "minor",
    tones: [R, m3, P5],
    tier: "core",
    aliases: ["m", "min", "minor", "-"],
    blurb: "A minor 3rd (3 half steps) above the root gives it a darker, sadder sound.",
  },
  dim: {
    id: "dim",
    symbol: "dim",
    name: "diminished",
    tones: [R, m3, d5],
    tier: "core",
    aliases: ["dim", "diminished", "°", "o"],
    blurb: "Two minor 3rds stacked: a minor 3rd plus a flattened 5th. Tense and unstable.",
  },
  "7": {
    id: "7",
    symbol: "7",
    name: "dominant 7th",
    tones: [R, M3, P5opt, m7],
    tier: "core",
    aliases: ["7", "dom7", "dominant"],
    blurb: "A major triad plus a ♭7. Bluesy, and it pulls strongly toward the chord a 5th below.",
  },
  m7: {
    id: "m7",
    symbol: "m7",
    name: "minor 7th",
    tones: [R, m3, P5opt, m7],
    tier: "core",
    aliases: ["m7", "min7", "-7", "minor7"],
    blurb: "A minor triad plus a ♭7. Softer and jazzier than a plain minor chord.",
  },
  maj7: {
    id: "maj7",
    symbol: "maj7",
    name: "major 7th",
    tones: [R, M3, P5opt, M7],
    tier: "core",
    aliases: ["maj7", "major7", "M7", "Δ", "Δ7", "ma7"],
    caseSensitive: ["M7"],
    blurb: "A major triad plus the note a half step below the octave. Dreamy and open.",
  },
  m7b5: {
    id: "m7b5",
    symbol: "m7♭5",
    name: "half-diminished",
    tones: [R, m3, d5, m7],
    tier: "more",
    aliases: ["m7b5", "m7♭5", "ø", "ø7", "half-diminished", "halfdim"],
    blurb: "A diminished triad plus a ♭7. The 7th chord built on the ii of a minor key.",
  },
  dim7: {
    id: "dim7",
    symbol: "dim7",
    name: "diminished 7th",
    tones: [R, m3, d5, d7],
    tier: "more",
    aliases: ["dim7", "°7", "o7"],
    blurb: "Stacked minor 3rds all the way up. Every note is the same distance apart.",
  },
  aug: {
    id: "aug",
    symbol: "aug",
    name: "augmented",
    tones: [R, M3, A5],
    tier: "more",
    aliases: ["aug", "augmented", "+"],
    blurb: "A major triad with a raised 5th. Two major 3rds stacked, dreamy and unresolved.",
  },
  "5": {
    id: "5",
    symbol: "5",
    name: "power chord",
    tones: [R, P5],
    tier: "more",
    aliases: ["5", "power"],
    blurb: "Just the root and 5th, no 3rd, so it is neither major nor minor.",
  },
  sus2: {
    id: "sus2",
    symbol: "sus2",
    name: "suspended 2nd",
    tones: [R, M2, P5],
    tier: "more",
    aliases: ["sus2"],
    blurb: "The 3rd is replaced by the 2nd, so it sounds open and neither major nor minor.",
  },
  sus4: {
    id: "sus4",
    symbol: "sus4",
    name: "suspended 4th",
    tones: [R, P4, P5],
    tier: "more",
    aliases: ["sus4", "sus"],
    blurb: "The 3rd is replaced by the 4th, which wants to fall back to the 3rd.",
  },
  "6": {
    id: "6",
    symbol: "6",
    name: "major 6th",
    tones: [R, M3, P5, M6],
    tier: "more",
    aliases: ["6", "maj6"],
    blurb: "A major triad plus the 6th. Sweet and vintage.",
  },
  m6: {
    id: "m6",
    symbol: "m6",
    name: "minor 6th",
    tones: [R, m3, P5, M6],
    tier: "more",
    aliases: ["m6", "min6"],
    blurb: "A minor triad plus a major 6th. Moody, a little noir.",
  },
  add9: {
    id: "add9",
    symbol: "add9",
    name: "added 9th",
    tones: [R, M3, P5, M9],
    tier: "more",
    aliases: ["add9", "add2"],
    blurb: "A major triad with the 9th (the 2nd, an octave up) added. Shimmery.",
  },
  mMaj7: {
    id: "mMaj7",
    symbol: "m(maj7)",
    name: "minor-major 7th",
    tones: [R, m3, P5opt, M7],
    tier: "more",
    aliases: ["mmaj7", "m(maj7)", "minmaj7", "m/maj7"],
    blurb: "A minor triad with a major 7th. The i chord of harmonic minor with its 7th.",
  },
  maj7s5: {
    id: "maj7s5",
    symbol: "maj7♯5",
    name: "augmented major 7th",
    tones: [R, M3, A5, M7],
    tier: "more",
    aliases: ["maj7#5", "maj7♯5", "+maj7", "augmaj7"],
    blurb: "An augmented triad with a major 7th. The III chord of harmonic minor with its 7th.",
  },
};

export const QUALITY_ORDER: readonly QualityId[] = [
  "maj", "m", "dim", "7", "m7", "maj7",
  "5", "sus2", "sus4", "aug", "m7b5", "dim7", "6", "m6", "add9", "mMaj7", "maj7s5",
];

export const CORE_QUALITIES = QUALITY_ORDER.filter((q) => QUALITIES[q].tier === "core");
export const MORE_QUALITIES = QUALITY_ORDER.filter((q) => QUALITIES[q].tier === "more");

export interface Chord {
  root: Note;
  quality: QualityId;
}

export interface SpelledTone {
  note: Note;
  pc: number;
  degree: string;
  optional: boolean;
}

/** Progress, favorites, and voicings are keyed by sound, so C♯ and D♭ share them. */
export function chordId(chord: Chord): string {
  return `${pcOf(chord.root)}:${chord.quality}`;
}

export function parseChordId(id: string): { pc: number; quality: QualityId } | null {
  const [pcText, quality] = id.split(":");
  const pc = Number(pcText);
  if (!Number.isInteger(pc) || pc < 0 || pc > 11) return null;
  if (!(quality in QUALITIES)) return null;
  return { pc, quality: quality as QualityId };
}

/** A chord from an id, spelled with the everyday root name. */
export function chordFromId(id: string): Chord | null {
  const parsed = parseChordId(id);
  if (!parsed) return null;
  return { root: commonName(parsed.pc), quality: parsed.quality };
}

export function chordName(chord: Chord, ascii: unknown = false): string {
  return noteName(chord.root, ascii) + QUALITIES[chord.quality].symbol;
}

/** "B minor", "C♯ diminished", "G dominant 7th". */
export function chordLongName(chord: Chord): string {
  return `${noteName(chord.root)} ${QUALITIES[chord.quality].name}`;
}

export function chordTones(chord: Chord): SpelledTone[] {
  return QUALITIES[chord.quality].tones.map((tone) => {
    const spelled = transpose(chord.root, tone);
    return {
      note: spelled,
      pc: mod12(pcOf(chord.root) + tone.semis),
      degree: tone.degree,
      optional: Boolean(tone.optional),
    };
  });
}

export function chordPcs(chord: Chord): number[] {
  return chordTones(chord).map((t) => t.pc);
}

/** The same chord under its other common name, e.g. "D♭" for "C♯", if any. */
export function chordAlias(chord: Chord): Chord | null {
  const alias = enharmonicAlias(chord.root);
  if (!alias || Math.abs(alias.acc) > 1) return null;
  return { root: alias, quality: chord.quality };
}

/**
 * Identify a triad or seventh chord from semitone offsets above its root.
 * Used to derive diatonic chord qualities from a scale.
 */
export function qualityFromOffsets(offsets: readonly number[]): QualityId | null {
  const key = offsets.map(mod12).join(",");
  const table: Record<string, QualityId> = {
    "0,4,7": "maj",
    "0,3,7": "m",
    "0,3,6": "dim",
    "0,4,8": "aug",
    "0,4,7,11": "maj7",
    "0,4,7,10": "7",
    "0,3,7,10": "m7",
    "0,3,6,10": "m7b5",
    "0,3,6,9": "dim7",
    "0,3,7,11": "mMaj7",
    "0,4,8,11": "maj7s5",
  };
  return table[key] ?? null;
}

export interface ParsedChordQuery {
  root: Note | null;
  qualities: QualityId[];
}

/** Forms compared case-insensitively ("M" and "M7" only count when typed as capitals). */
function looseForms(q: Quality): string[] {
  return [q.symbol, q.name, ...q.aliases.filter((a) => !q.caseSensitive?.includes(a))].map(normalizeSuffix).filter(Boolean);
}

function normalizeSuffix(text: string): string {
  return text.replace(/\s+/g, "").replace(/♯/g, "#").replace(/♭/g, "b").toLowerCase();
}

function qualitiesForSuffix(rawSuffix: string): QualityId[] {
  const compact = rawSuffix.replace(/\s+/g, "");
  if (compact === "") return [...QUALITY_ORDER];
  const exactCase = QUALITY_ORDER.filter((id) => QUALITIES[id].caseSensitive?.includes(compact));
  if (exactCase.length) return exactCase;
  const suffix = normalizeSuffix(compact);
  const exact = QUALITY_ORDER.filter((id) => looseForms(QUALITIES[id]).includes(suffix));
  const prefixed = QUALITY_ORDER.filter((id) => {
    if (exact.includes(id)) return false;
    const q = QUALITIES[id];
    if (exact.length) {
      // "Em" also offers Em7, Em6, Em(maj7) — but not Emaj7, which only shares a letter.
      const symbol = normalizeSuffix(q.symbol);
      return symbol.startsWith(suffix) && !/[a-z]/.test(symbol.charAt(suffix.length));
    }
    return looseForms(q).some((form) => form.startsWith(suffix));
  });
  // Exact matches first ("Em" → Em), then types that start with it (Em7, Em6…).
  return [...exact, ...prefixed];
}

/**
 * Parse a search query like "Bm", "f# min7", "Ebmaj7", "CM7", "sus4", "minor".
 * Returns a root (if the query starts with one) and the matching qualities.
 */
export function parseChordQuery(query: string): ParsedChordQuery | null {
  const text = query.trim();
  if (!text) return null;
  const prefix = parseNotePrefix(text);
  if (prefix) {
    const rest = text.slice(prefix.length);
    // "B" + "minor" is root + quality; but "b" alone is the root B.
    const qualities = qualitiesForSuffix(rest);
    if (qualities.length) return { root: prefix.note, qualities };
    // "Dim" or "Aug": the leading letter was part of a quality word.
  }
  const qualities = qualitiesForSuffix(text);
  if (qualities.length && qualities.length < QUALITY_ORDER.length) return { root: null, qualities };
  return null;
}

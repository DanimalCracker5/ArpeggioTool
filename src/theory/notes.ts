/**
 * Pitch classes, letter names, and enharmonic spelling.
 *
 * A spelled note keeps its letter so that scales and chords can be spelled
 * correctly (F♯ in D major, G♭ in E♭ minor, E♯ in F♯ major). Pitch-class
 * arithmetic happens on integers 0–11 with C = 0.
 */

export type Letter = "C" | "D" | "E" | "F" | "G" | "A" | "B";

export const LETTERS: readonly Letter[] = ["C", "D", "E", "F", "G", "A", "B"];

export const LETTER_PC: Readonly<Record<Letter, number>> = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
};

/** A spelled note. `acc` is −2…2 (double flat … double sharp). */
export interface Note {
  letter: Letter;
  acc: number;
}

export const mod12 = (n: number): number => ((n % 12) + 12) % 12;

export function pcOf(note: Note): number {
  return mod12(LETTER_PC[note.letter] + note.acc);
}

export function note(letter: Letter, acc = 0): Note {
  return { letter, acc };
}

export function sameNote(a: Note, b: Note): boolean {
  return a.letter === b.letter && a.acc === b.acc;
}

/** Accidental needed to make `letter` sound as `pc`, in −6…5. */
function rawAccidental(letter: Letter, pc: number): number {
  const diff = mod12(pc - LETTER_PC[letter]);
  return diff > 6 ? diff - 12 : diff;
}

/** Spell `pc` on a given letter, or null if it needs more than a double accidental. */
export function spellOnLetter(letter: Letter, pc: number): Note | null {
  const acc = rawAccidental(letter, pc);
  if (Math.abs(acc) > 2) return null;
  return { letter, acc };
}

const SHARP_NAMES: readonly Note[] = [
  note("C"), note("C", 1), note("D"), note("D", 1), note("E"), note("F"),
  note("F", 1), note("G"), note("G", 1), note("A"), note("A", 1), note("B"),
];
const FLAT_NAMES: readonly Note[] = [
  note("C"), note("D", -1), note("D"), note("E", -1), note("E"), note("F"),
  note("G", -1), note("G"), note("A", -1), note("A"), note("B", -1), note("B"),
];

/**
 * The everyday guitar name for a pitch class when no key context exists:
 * C, C♯, D, E♭, E, F, F♯, G, A♭, A, B♭, B.
 */
const COMMON_NAMES: readonly Note[] = [
  note("C"), note("C", 1), note("D"), note("E", -1), note("E"), note("F"),
  note("F", 1), note("G"), note("A", -1), note("A"), note("B", -1), note("B"),
];

export function sharpName(pc: number): Note {
  return SHARP_NAMES[mod12(pc)];
}

export function flatName(pc: number): Note {
  return FLAT_NAMES[mod12(pc)];
}

export function commonName(pc: number): Note {
  return COMMON_NAMES[mod12(pc)];
}

/** The other common single-accidental spelling of a black key, if any. */
export function enharmonicAlias(n: Note): Note | null {
  const pc = pcOf(n);
  const options = [SHARP_NAMES[pc], FLAT_NAMES[pc]];
  const other = options.find((o) => !sameNote(o, n));
  if (!other) return null;
  if (sameNote(SHARP_NAMES[pc], FLAT_NAMES[pc])) return null;
  return other;
}

export const SHARP = "♯";
export const FLAT = "♭";
export const DOUBLE_SHARP = "𝄪";
export const DOUBLE_FLAT = "𝄫";

export function accidentalText(acc: number, ascii: unknown = false): string {
  if (ascii === true) {
    if (acc > 0) return "#".repeat(acc);
    if (acc < 0) return "b".repeat(-acc);
    return "";
  }
  switch (acc) {
    case 1:
      return SHARP;
    case 2:
      return DOUBLE_SHARP;
    case -1:
      return FLAT;
    case -2:
      return DOUBLE_FLAT;
    default:
      return "";
  }
}

/** "F♯", "B♭", "C𝄪". Pass ascii=true for "F#", "Bb", "C##". */
export function noteName(n: Note, ascii: unknown = false): string {
  return n.letter + accidentalText(n.acc, ascii);
}

/** ASCII id-safe form: "Fs", "Bb", "Css". Used in URLs and storage keys. */
export function noteId(n: Note): string {
  if (n.acc > 0) return n.letter + "s".repeat(n.acc);
  if (n.acc < 0) return n.letter + "b".repeat(-n.acc);
  return n.letter;
}

const ACCIDENTAL_CHARS: Readonly<Record<string, number>> = {
  "#": 1,
  [SHARP]: 1,
  x: 2,
  [DOUBLE_SHARP]: 2,
  b: -1,
  [FLAT]: -1,
  [DOUBLE_FLAT]: -2,
};

/**
 * Parse "C", "c#", "C♯", "Db", "D♭", "Cx", "C##", "C𝄪", "Ebb".
 * Returns the note and how many UTF-16 units were consumed.
 */
export function parseNotePrefix(text: string): { note: Note; length: number } | null {
  const first = text[0]?.toUpperCase();
  if (!first || !"CDEFGAB".includes(first)) return null;
  const letter = first as Letter;
  let length = 1;
  let acc = 0;
  for (const ch of text.slice(1)) {
    const step = ACCIDENTAL_CHARS[ch];
    if (step === undefined) break;
    if (Math.abs(acc + step) > 2) break;
    acc += step;
    length += ch.length;
  }
  return { note: { letter, acc }, length };
}

export function parseNote(text: string): Note | null {
  const trimmed = text.trim();
  const parsed = parseNotePrefix(trimmed);
  if (!parsed || parsed.length !== trimmed.length) return null;
  return parsed.note;
}

/** Inverse of noteId: "Fs" → F♯, "Bb" → B♭, "Css" → C𝄪. */
export function parseNoteId(id: string): Note | null {
  const match = /^([A-G])(s{0,2}|b{0,2})$/.exec(id);
  if (!match) return null;
  const marks = match[2];
  const acc = marks.startsWith("s") ? marks.length : -marks.length;
  return { letter: match[1] as Letter, acc };
}

/** Interval as semitones plus letter steps, so spelling is preserved. */
export interface Interval {
  semis: number;
  steps: number;
}

export function transpose(n: Note, interval: Interval): Note {
  const letterIndex = LETTERS.indexOf(n.letter);
  const letter = LETTERS[(letterIndex + interval.steps) % 7];
  const pc = pcOf(n) + interval.semis;
  return { letter, acc: rawAccidental(letter, pc) };
}

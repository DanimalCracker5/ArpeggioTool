/**
 * CAGED: the five open major chord shapes (C, A, G, E, D) moved up the neck.
 *
 * For any major chord, each shape fits in exactly one place per octave, and
 * the five places link end to end in the order C–A–G–E–D. Each form is placed
 * from the fret of its root on its root string, then built and checked by the
 * shared voicing validator.
 *
 * Minor chords are different: the Em, Am and Dm shapes move up the neck as
 * practical grips, the C-minor form is an awkward partial grip, and the
 * G-minor form is only useful as an outline of chord tones (it needs more
 * fingers than a hand has). That is shown honestly instead of pretending all
 * five minor forms are equal.
 */

import { buildVoicing, type Voicing } from "../voicings/generate";
import { type Fret, TUNING } from "../voicings/guitar";
import { type Chord, chordTones } from "./chords";
import { mod12, pcOf } from "./notes";
import { placePattern, PATTERN_COUNT } from "./scalePatterns";

export type CagedLetter = "C" | "A" | "G" | "E" | "D";
export const CAGED_ORDER: readonly CagedLetter[] = ["C", "A", "G", "E", "D"];

export type Practicality = "full" | "partial" | "outline";

interface FormDef {
  letter: CagedLetter;
  rootString: number;
  /** Frets relative to the root fret. */
  rel: readonly (number | null)[];
  fingers: readonly (number | null)[] | null;
  practicality: Practicality;
  note: string;
}

const MAJOR_FORMS: readonly FormDef[] = [
  { letter: "C", rootString: 1, rel: [null, 0, -1, -3, -2, -3], fingers: [null, 4, 3, 1, 2, 1], practicality: "full", note: "The open C chord moved up: root under the ring or little finger on the 5th string, index finger barring below it." },
  { letter: "A", rootString: 1, rel: [null, 0, 2, 2, 2, 0], fingers: [null, 1, 3, 3, 3, 1], practicality: "full", note: "The A-shaped barre: root under the index finger on the 5th string." },
  { letter: "G", rootString: 0, rel: [0, -1, -3, -3, -3, 0], fingers: [3, 2, 1, 1, 1, 4], practicality: "full", note: "The open G chord moved up. A stretch as a full grip, so players often use just part of it." },
  { letter: "E", rootString: 0, rel: [0, 2, 2, 1, 0, 0], fingers: [1, 3, 4, 2, 1, 1], practicality: "full", note: "The E-shaped barre (like F at fret 1): root under the index finger on the 6th string." },
  { letter: "D", rootString: 2, rel: [null, null, 0, 2, 3, 2], fingers: [null, null, 1, 2, 4, 3], practicality: "full", note: "The open D chord moved up: root on the 4th string, top four strings only." },
];

const MINOR_FORMS: readonly FormDef[] = [
  { letter: "C", rootString: 1, rel: [null, 0, -2, -3, -2, null], fingers: [null, 4, 2, 1, 3, null], practicality: "partial", note: "There is no open C minor chord, so this form is a partial grip on four strings. Useful, but awkward." },
  { letter: "A", rootString: 1, rel: [null, 0, 2, 2, 1, 0], fingers: [null, 1, 3, 4, 2, 1], practicality: "full", note: "The Am-shaped barre: the most common minor grip with the root on the 5th string." },
  { letter: "G", rootString: 0, rel: [0, -2, -3, -3, 0, 0], fingers: null, practicality: "outline", note: "No practical full grip: it needs three fingers on one fret plus a barre. Use it as a map of chord tones for arpeggios, not as a chord to strum." },
  { letter: "E", rootString: 0, rel: [0, 2, 2, 0, 0, 0], fingers: [1, 3, 4, 1, 1, 1], practicality: "full", note: "The Em-shaped barre: the most common minor grip with the root on the 6th string." },
  { letter: "D", rootString: 2, rel: [null, null, 0, 2, 3, 1], fingers: [null, null, 1, 3, 4, 2], practicality: "full", note: "The open Dm chord moved up: top four strings." },
];

export type CagedFamily = "major" | "minor";

/** Major-type chords use the major forms; minor-type use the minor adaptations. */
export function cagedFamily(chord: Chord): CagedFamily | null {
  const tones = chordTones(chord);
  const has = (semis: number) => tones.some((t) => mod12(t.pc - pcOf(chord.root)) === semis);
  if (has(4) && has(7)) return "major";
  if (has(3) && has(7)) return "minor";
  return null;
}

export interface CagedForm {
  letter: CagedLetter;
  family: CagedFamily;
  practicality: Practicality;
  note: string;
  rootString: number;
  rootFret: number;
  /** Frets of the grip or outline, per string. */
  frets: Fret[];
  /** Verified chord voicing, or null for outline-only forms. */
  voicing: Voicing | null;
  /** Fret window the form occupies. */
  from: number;
  to: number;
}

function placeForm(def: FormDef, chord: Chord, family: CagedFamily, octave: number): CagedForm | null {
  const pc = pcOf(chord.root);
  let rootFret = mod12(pc - TUNING[def.rootString].midi);
  const lowest = Math.min(...def.rel.filter((r): r is number => r !== null));
  while (rootFret + lowest < 0) rootFret += 12;
  rootFret += 12 * octave;
  const frets: Fret[] = def.rel.map((r) => (r === null ? null : rootFret + r));
  const used = frets.filter((f): f is number => f !== null);
  const from = Math.min(...used);
  const to = Math.max(...used);
  if (to > 15) return null;
  let voicing: Voicing | null = null;
  if (def.fingers) {
    const hasOpen = used.includes(0);
    const fingers = hasOpen ? openFingers(frets) : def.fingers;
    voicing = buildVoicing(chord, frets, fingers, {
      kind: hasOpen ? "open" : used.length >= 5 ? "barre" : "movable",
      family: def.letter,
      label: `${def.letter} form${family === "minor" ? " (minor)" : ""}`,
    });
  }
  return { letter: def.letter, family, practicality: def.practicality, note: def.note, rootString: def.rootString, rootFret, frets, voicing, from, to };
}

/** Fingering for a form that lands in open position: open strings take no finger. */
function openFingers(frets: readonly Fret[]): (number | null)[] {
  const fretted = [...new Set(frets.filter((f): f is number => f !== null && f > 0))].sort((a, b) => a - b);
  // One finger per string in open position; order by fret then string.
  const order = frets
    .map((f, s) => ({ f, s }))
    .filter((x): x is { f: number; s: number } => x.f !== null && x.f > 0)
    .sort((a, b) => a.f - b.f || a.s - b.s);
  const out: (number | null)[] = frets.map((f) => (f === null ? null : 0));
  if (order.length <= 4) {
    order.forEach((x, i) => (out[x.s] = i + 1));
    return out;
  }
  // More than four fretted notes: barre the lowest fret with the index.
  const lowFret = fretted[0];
  let next = 2;
  for (const x of order) out[x.s] = x.f === lowFret ? 1 : Math.min(4, next++);
  return out;
}

/** The five forms of a major or minor chord, in CAGED order starting nearest the nut. */
export function cagedForms(chord: Chord): CagedForm[] {
  const family = cagedFamily(chord);
  if (!family) return [];
  const defs = family === "major" ? MAJOR_FORMS : MINOR_FORMS;
  const triad: Chord = { root: chord.root, quality: family === "major" ? "maj" : "m" };
  const forms: CagedForm[] = [];
  for (const def of defs) {
    for (let octave = 0; octave <= 1; octave++) {
      const f = placeForm(def, triad, family, octave);
      if (f) forms.push(f);
    }
  }
  return forms.sort((a, b) => a.from - b.from || a.rootFret - b.rootFret);
}

/** The lowest instance of each letter. */
export function cagedFormSet(chord: Chord): CagedForm[] {
  const all = cagedForms(chord);
  const out: CagedForm[] = [];
  for (const letter of CAGED_ORDER) {
    const hit = all.find((f) => f.letter === letter);
    if (hit) out.push(hit);
  }
  return out.sort((a, b) => a.from - b.from);
}

export interface PatternMatch {
  pattern: number;
  /** Form notes that fall inside the box. */
  inside: number;
  total: number;
  /** The box instance's fret range. */
  from: number;
  to: number;
}

/**
 * Which of the five scale boxes the form actually sits inside, measured by
 * counting the form's notes that are also notes of that box on the same
 * string and fret. Nothing is assumed from the letter names.
 */
export function patternForForm(form: CagedForm, chord: Chord): PatternMatch | null {
  const family = form.family;
  const rootPc = pcOf(chord.root);
  // Box patterns are anchored on the natural-minor root: the chord root for minor, a minor 3rd below for major.
  const minorRoot = family === "minor" ? rootPc : mod12(rootPc - 3);
  const notes = form.frets.flatMap((f, s) => (f === null ? [] : [{ string: s, fret: f }]));
  let best: PatternMatch | null = null;
  for (let i = 0; i < PATTERN_COUNT; i++) {
    for (let shift = -24; shift <= 24; shift += 12) {
      const box = placePattern(i, minorRoot, true, true).map((n) => ({ ...n, fret: n.fret + shift }));
      const frets = box.map((n) => n.fret);
      const lo = Math.min(...frets);
      const hi = Math.max(...frets);
      if (hi < form.from - 1 || lo > form.to + 1) continue;
      const inside = notes.filter((n) => box.some((b) => b.string === n.string && b.fret === n.fret)).length;
      const center = Math.abs((lo + hi) / 2 - (form.from + form.to) / 2);
      if (!best || inside > best.inside || (inside === best.inside && center < Math.abs((best.from + best.to) / 2 - (form.from + form.to) / 2))) {
        best = { pattern: i, inside, total: notes.length, from: lo, to: hi };
      }
    }
  }
  return best;
}

export interface CagedRegion {
  letter: CagedLetter;
  from: number;
  to: number;
  rootString: number;
  rootFret: number;
}

/** Fret windows for the five positions of any chord root, used to isolate arpeggio shapes. */
export function cagedRegions(chord: Chord): CagedRegion[] {
  const family = cagedFamily(chord) ?? "major";
  const triad: Chord = { root: chord.root, quality: family === "major" ? "maj" : "m" };
  const defs = family === "major" ? MAJOR_FORMS : MINOR_FORMS;
  const out: CagedRegion[] = [];
  for (const def of defs) {
    const f = placeForm(def, triad, family, 0);
    if (!f) continue;
    out.push({ letter: def.letter, from: Math.max(0, f.from - 1), to: f.to + 1, rootString: f.rootString, rootFret: f.rootFret });
  }
  return out.sort((a, b) => a.from - b.from);
}

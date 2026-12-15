/**
 * Roman-numeral progressions that transpose to any key.
 *
 * A numeral names a scale degree of the key (I = 1st note, V = 5th note).
 * Upper case means a major chord on that degree, lower case minor, ° adds
 * diminished, and a 7 adds a seventh (V7 dominant, ii7 minor 7th, Imaj7 major
 * 7th). A ♭ or ♯ in front moves the root off the scale (♭VII in a major key).
 * Numerals are read against the key's own scale, so in A minor "VII" is G.
 */

import { type Chord, type QualityId } from "./chords";
import { type KeyRef, scaleFor } from "./keys";
import { transpose } from "./notes";

export interface ParsedNumeral {
  degree: number; // 0–6
  shift: number; // −1 flat, +1 sharp
  quality: QualityId;
  text: string;
}

const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII"];

export function parseNumeral(text: string): ParsedNumeral | null {
  const m = /^([♭b♯#]?)(VII|VI|IV|V|III|II|I|vii|vi|iv|v|iii|ii|i)(°7|°|ø7|ø|\+|maj7|7|sus4|sus2|5|6)?$/.exec(text.trim());
  if (!m) return null;
  const [, acc, roman, suffix = ""] = m;
  const upper = roman === roman.toUpperCase();
  const degree = ROMAN.indexOf(roman.toUpperCase());
  const shift = acc === "♭" || acc === "b" ? -1 : acc === "♯" || acc === "#" ? 1 : 0;
  let quality: QualityId;
  switch (suffix) {
    case "°":
      quality = "dim";
      break;
    case "°7":
      quality = "dim7";
      break;
    case "ø":
    case "ø7":
      quality = "m7b5";
      break;
    case "+":
      quality = "aug";
      break;
    case "maj7":
      quality = upper ? "maj7" : "mMaj7";
      break;
    case "7":
      quality = upper ? "7" : "m7";
      break;
    case "6":
      quality = upper ? "6" : "m6";
      break;
    case "sus4":
      quality = "sus4";
      break;
    case "sus2":
      quality = "sus2";
      break;
    case "5":
      quality = "5";
      break;
    default:
      quality = upper ? "maj" : "m";
  }
  return { degree, shift, quality, text: text.trim() };
}

/** The chord a numeral names in a key, spelled from the key's scale. */
export function resolveNumeral(numeral: string, key: KeyRef): Chord | null {
  const parsed = parseNumeral(numeral);
  if (!parsed) return null;
  const scale = scaleFor(key, "natural");
  let root = scale[parsed.degree];
  if (parsed.shift) root = transpose(root, { semis: parsed.shift, steps: 0 });
  return { root, quality: parsed.quality };
}

export interface ProgressionStep {
  numeral: string;
  /** Beats this chord lasts. */
  beats: number;
}

export interface ProgressionPreset {
  id: string;
  name: string;
  mode: "major" | "minor";
  steps: ProgressionStep[];
  hint: string;
}

const s = (text: string, beats = 4): ProgressionStep[] =>
  text.split(/[–\- ]+/).filter(Boolean).map((numeral) => ({ numeral, beats }));

export const PROGRESSION_PRESETS: readonly ProgressionPreset[] = [
  { id: "I-IV-V", name: "I–IV–V", mode: "major", steps: s("I IV V"), hint: "The backbone of rock, folk, country and blues." },
  { id: "I-IV-V-I", name: "I–IV–V–I", mode: "major", steps: s("I IV V I"), hint: "Three-chord song that lands back home." },
  { id: "I-V-vi-IV", name: "I–V–vi–IV", mode: "major", steps: s("I V vi IV"), hint: "The “four-chord” pop loop behind countless hits." },
  { id: "vi-IV-I-V", name: "vi–IV–I–V", mode: "major", steps: s("vi IV I V"), hint: "The same four chords starting on the minor one: moodier." },
  { id: "I-vi-IV-V", name: "I–vi–IV–V", mode: "major", steps: s("I vi IV V"), hint: "The ’50s doo-wop loop." },
  { id: "ii-V-I", name: "ii–V–I", mode: "major", steps: [...s("ii V"), { numeral: "I", beats: 8 }], hint: "The most common way to land on home in jazz." },
  { id: "ii7-V7-Imaj7", name: "ii7–V7–Imaj7", mode: "major", steps: [...s("ii7 V7"), { numeral: "Imaj7", beats: 8 }], hint: "The jazz cadence with seventh chords." },
  { id: "I-IV-vi-V", name: "I–IV–vi–V", mode: "major", steps: s("I IV vi V"), hint: "Bright and hopeful pop movement." },
  { id: "I-bVII-IV", name: "I–♭VII–IV", mode: "major", steps: s("I ♭VII IV I"), hint: "Classic rock: borrows the ♭VII from the parallel minor." },
  {
    id: "12-bar-blues",
    name: "12-bar blues",
    mode: "major",
    steps: s("I7 I7 I7 I7 IV7 IV7 I7 I7 V7 IV7 I7 V7"),
    hint: "Twelve bars of dominant-7th chords: the blues form. Each chord lasts one bar.",
  },
  { id: "i-VI-III-VII", name: "i–VI–III–VII", mode: "minor", steps: s("i VI III VII"), hint: "Big and cinematic." },
  { id: "i-VII-VI-VII", name: "i–VII–VI–VII", mode: "minor", steps: s("i VII VI VII"), hint: "A rocking back-and-forth." },
  { id: "i-iv-v", name: "i–iv–v", mode: "minor", steps: s("i iv v"), hint: "The minor version of three-chord rock." },
  { id: "i-iv-V", name: "i–iv–V", mode: "minor", steps: s("i iv V i"), hint: "A major V pulls hard back to i (borrowed from harmonic minor)." },
  { id: "i-VII-VI-V", name: "i–VII–VI–V", mode: "minor", steps: s("i VII VI V"), hint: "The “Andalusian” descent, ending on a major V." },
  { id: "i-VI-VII", name: "i–VI–VII", mode: "minor", steps: s("i VI VII i"), hint: "Epic rock climb back to the home chord." },
  { id: "i-iv-VII-III", name: "i–iv–VII–III", mode: "minor", steps: s("i iv VII III"), hint: "Moves around the circle of fifths." },
  {
    id: "minor-blues",
    name: "Minor 12-bar blues",
    mode: "minor",
    steps: s("i7 i7 i7 i7 iv7 iv7 i7 i7 VI7 V7 i7 V7"),
    hint: "The blues form in a minor key.",
  },
];

export const NUMERAL_EXPLANATION =
  "Roman numerals name chords by their place in the key instead of by letter. I is the chord built on the key's 1st note, IV on its 4th, V on its 5th. Upper case (IV) means a major chord, lower case (vi) means minor, and ° means diminished. Because the numbers describe positions, the same progression works in every key: I–IV–V is C–F–G in C major and G–C–D in G major.";

export function presetsFor(mode: "major" | "minor"): ProgressionPreset[] {
  return PROGRESSION_PRESETS.filter((p) => p.mode === mode);
}

/** Resolve a preset in a key; null if any numeral can't be resolved. */
export function resolvePreset(preset: ProgressionPreset, key: KeyRef): { chord: Chord; numeral: string; beats: number }[] | null {
  const out: { chord: Chord; numeral: string; beats: number }[] = [];
  for (const step of preset.steps) {
    const chord = resolveNumeral(step.numeral, key);
    if (!chord) return null;
    out.push({ chord, numeral: step.numeral, beats: step.beats });
  }
  return out;
}

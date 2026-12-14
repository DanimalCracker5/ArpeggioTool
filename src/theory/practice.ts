/**
 * Short drills in the current key. Positions come from the barre and scale
 * engines, so a key change moves every exercise together.
 */

import type { Voicing } from "../voicings/generate";
import { describeFingering } from "../voicings/describe";
import { beginnerChoice } from "../voicings/generate";
import { barreSpots, type BarreFamily, type BarreSpot, voicingForSpot } from "./barre";
import { chordName, chordTones } from "./chords";
import { diatonicChords, type DiatonicChord, type KeyRef, keyName, type MinorSystem } from "./keys";
import { diatonicKind, SCALE_KIND_STEPS } from "./neck";
import { mod12, noteName, pcOf } from "./notes";
import { type Progression } from "./progressions";
import { placePattern } from "./scalePatterns";
import { pcAt, STRING_COUNT } from "../voicings/guitar";

export interface Grip {
  chord: DiatonicChord["chord"];
  numeral: string;
  degree: number;
  family: BarreFamily | "other";
  fret: number;
  open: boolean;
  voicing: Voicing | null;
}

function gripFromSpot(spot: BarreSpot): Grip {
  return {
    chord: spot.chord,
    numeral: spot.numeral,
    degree: spot.degree,
    family: spot.family,
    fret: spot.fret,
    open: spot.fret === 0,
    voicing: voicingForSpot(spot),
  };
}

function gripsFor(chord: DiatonicChord, spots: readonly BarreSpot[]): Grip[] {
  const own = spots.filter((s) => s.degree === chord.degree).map(gripFromSpot);
  if (own.length) return own;
  const voicing = beginnerChoice(chord.chord, chordName(chord.chord)).primary;
  const fretted = voicing?.frets.filter((f): f is number => f !== null && f > 0) ?? [];
  return [
    {
      chord: chord.chord,
      numeral: chord.numeral,
      degree: chord.degree,
      family: "other",
      fret: fretted.length ? Math.min(...fretted) : 0,
      open: Boolean(voicing?.frets.includes(0)),
      voicing,
    },
  ];
}

/** What to do with your fretting hand for one barre (or the open chord it comes from). */
export function learnSteps(spot: BarreSpot): string[] {
  const voicing = voicingForSpot(spot);
  const name = chordName(spot.chord);
  const intro =
    spot.fret === 0
      ? `${name} at fret 0 is the open ${spot.family} shape. The barre chords are this shape moved up the neck, so learn the open chord first.`
      : `${name} is the ${spot.family} shape at fret ${spot.fret}. Your index finger barres that fret, and the root ${noteName(spot.chord.root)} is on the ${spot.family === "E" ? "low E" : "A"} string.`;
  const fingers = voicing ? describeFingering(voicing) : ["No verified fingering for this shape."];
  return [intro, ...fingers, "Strum slowly. If a string buzzes, press just behind the fret and roll the barre finger slightly onto its side."];
}

export interface SwitchDrill {
  from: Grip;
  to: Grip;
  jump: number;
  sameChord: boolean;
  advice: string;
}

function switchAdvice(from: Grip, to: Grip, jump: number, sameChord: boolean): string {
  if (jump === 0 && !sameChord) {
    return `Stay at fret ${from.fret === 0 ? "0 (open)" : from.fret}. Change from the ${from.family} shape to the ${to.family} shape.`;
  }
  if (sameChord) {
    return `${chordName(from.chord)} has both shapes. Use whichever one sits closer to the next chord.`;
  }
  const dir = to.fret >= from.fret ? "up" : "down";
  return `Slide ${dir} ${jump} fret${jump === 1 ? "" : "s"}, from the ${from.family} shape to the ${to.family} shape.`;
}

/**
 * Four E-shape → A-shape changes: the tonic in both shapes, then switches
 * that stay on one fret, then the smallest slides.
 */
export function switchDrills(key: KeyRef, system: MinorSystem = "natural"): SwitchDrill[] {
  const spots = barreSpots(key, system);
  const drills: SwitchDrill[] = [];
  for (const left of spots.filter((s) => s.family === "E")) {
    for (const right of spots.filter((s) => s.family === "A")) {
      const from = gripFromSpot(left);
      const to = gripFromSpot(right);
      const jump = Math.abs(from.fret - to.fret);
      const sameChord = from.degree === to.degree;
      drills.push({ from, to, jump, sameChord, advice: switchAdvice(from, to, jump, sameChord) });
    }
  }
  const byEase = (a: SwitchDrill, b: SwitchDrill) => a.jump - b.jump || a.from.fret - b.from.fret || a.from.degree - b.from.degree || a.to.degree - b.to.degree;
  const same = drills.filter((d) => d.sameChord).sort(byEase);
  const parked = drills.filter((d) => d.jump === 0 && !d.sameChord).sort(byEase);
  const slides = drills.filter((d) => d.jump > 0 && !d.sameChord).sort(byEase);
  const picked: SwitchDrill[] = [];
  const tonic = same.find((d) => d.from.degree === 0) ?? same[0];
  if (tonic) picked.push(tonic);
  for (const d of [...parked, ...slides]) {
    if (picked.length >= 4) break;
    if (picked.some((p) => p.from.degree === d.from.degree && p.to.degree === d.to.degree && p.jump === d.jump)) continue;
    picked.push(d);
  }
  return picked;
}

export interface PathStep {
  grip: Grip;
  movement: string;
}

function movement(prev: Grip | null, next: Grip): string {
  if (!prev) return next.open ? "Start with the open chord." : `Start at fret ${next.fret}.`;
  const jump = next.fret - prev.fret;
  const abs = Math.abs(jump);
  if (abs === 0 && next.family !== prev.family) return "Stay on this fret and change shape.";
  if (abs === 0) return "Keep your hand here.";
  const dir = jump > 0 ? "up" : "down";
  return `Move ${dir} ${abs} fret${abs === 1 ? "" : "s"}.`;
}

/**
 * One grip per chord, chosen so each chord sits as close as possible to the
 * one before it. Diminished chords use their easiest verified shape.
 */
export function minimalPath(key: KeyRef, system: MinorSystem, progression: Progression): PathStep[] {
  const chords = diatonicChords(key, { system, size: "triads" });
  const spots = barreSpots(key, system);
  const choices = progression.degrees.map((degree) => gripsFor(chords[degree], spots));
  const prefer = (list: Grip[], prev: Grip | null): Grip => {
    return list.slice().sort((a, b) => {
      if (!prev) return a.fret - b.fret || (a.family === "E" ? -1 : 1);
      const ja = Math.abs(a.fret - prev.fret);
      const jb = Math.abs(b.fret - prev.fret);
      if (ja !== jb) return ja - jb;
      const fa = a.family === prev.family ? 0 : 1;
      const fb = b.family === prev.family ? 0 : 1;
      return fa - fb || a.fret - b.fret;
    })[0];
  };
  const steps: PathStep[] = [];
  let prev: Grip | null = null;
  for (const list of choices) {
    const grip = prefer(list, prev);
    steps.push({ grip, movement: movement(prev, grip) });
    prev = grip;
  }
  return steps;
}

export interface ToneFocus {
  pattern: number;
  numeral: string;
  chord: DiatonicChord["chord"];
  /** Pattern frets whose pitch is a tone of the chord. */
  targets: { string: number; fret: number; pc: number; degree: string }[];
  /** The other scale notes in the same pattern. */
  rest: { string: number; fret: number; pc: number }[];
}

/**
 * Chord tones inside one scale box. Every natural/major box contains all
 * seven pitch classes, so each triad has a target in every pattern. Harmonic
 * minor also keeps a chord tone that falls inside the box's fret span when
 * the natural-minor shape would have skipped the raised 7th.
 */
export function toneFocus(key: KeyRef, patternIndex: number, chord: DiatonicChord, system: MinorSystem = "natural"): ToneFocus {
  const tonicPc = pcOf(key.tonic);
  const tones = chordTones(chord.chord);
  const kind = diatonicKind(key.mode, key.mode === "minor" ? system : "natural");
  const steps = new Set(SCALE_KIND_STEPS[kind]);
  const notes = placePattern(patternIndex, tonicPc, key.mode === "minor", false);
  const targets: ToneFocus["targets"] = [];
  const rest: ToneFocus["rest"] = [];
  const seen = new Set<string>();
  const consider = (string: number, fret: number, pc: number) => {
    const id = `${string}:${fret}`;
    if (seen.has(id)) return;
    const interval = mod12(pc - tonicPc);
    if (!steps.has(interval)) return;
    seen.add(id);
    const tone = tones.find((item) => item.pc === pc);
    if (tone) targets.push({ string, fret, pc, degree: tone.degree });
    else rest.push({ string, fret, pc });
  };
  for (const n of notes) consider(n.string, n.fret, n.pc);
  if (kind === "harmonic") {
    for (let string = 0; string < STRING_COUNT; string++) {
      const frets = notes.filter((n) => n.string === string).map((n) => n.fret);
      if (!frets.length) continue;
      for (let fret = Math.min(...frets); fret <= Math.max(...frets); fret++) consider(string, fret, pcAt(string, fret));
    }
  }
  return { pattern: patternIndex + 1, numeral: chord.numeral, chord: chord.chord, targets, rest };
}

export function practiceKeyLine(key: KeyRef, system: MinorSystem): string {
  const minor = key.mode === "minor" ? (system === "harmonic" ? " harmonic minor" : " natural minor") : "";
  return `Everything here follows ${keyName(key)}${minor}. Change the key above and these drills move with it.`;
}

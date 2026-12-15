/**
 * Plain-language explanations of how a chord's voicings relate, and the
 * "which fingering do I use" choice shared by practice and Jam Studio.
 */

import { type Chord, chordId, chordName } from "../theory/chords";
import { noteName } from "../theory/notes";
import { beginnerChoice, type Voicing, voicingsFor } from "./generate";

/** The player's preferred fingering, else the beginner shape. */
export function chosenVoicing(chord: Chord, preferred: Readonly<Record<string, string>>): Voicing | null {
  const id = preferred[chordId(chord)];
  if (id) {
    const hit = voicingsFor(chord).find((v) => v.id === id);
    if (hit) return hit;
  }
  return beginnerChoice(chord, chordName(chord)).primary;
}

const FAMILY_OPEN: Record<string, string> = { E: "E", A: "A", D: "D", C: "C", G: "G" };

/** One or two sentences on where this shape comes from and how it relates to the others. */
export function voicingRelation(v: Voicing): string {
  const name = chordName(v.chord);
  const minor = v.chord.quality === "m" || v.chord.quality === "m7" || v.chord.quality === "m6";
  const parts: string[] = [];
  if (v.kind === "open") {
    parts.push(`An open-position ${name}: open strings ring and fill out the sound.`);
  } else if (v.kind === "triad") {
    parts.push(
      `Just three notes on adjacent strings: the smallest complete ${name}. ${
        v.inversion === "root" ? "The root is lowest." : `${noteName(v.bass.note)} is lowest, so it's an inversion: same chord, different order of notes.`
      }`,
    );
  } else if (v.kind === "power") {
    parts.push("Root and 5th only. No 3rd, so it fits both major and minor songs.");
  } else if (v.family in FAMILY_OPEN) {
    const open = FAMILY_OPEN[v.family] + (minor ? "m" : "");
    parts.push(
      `The open ${open} chord shape moved up to fret ${v.baseFret}${v.barres.some((b) => b.to - b.from >= 4) ? ", with your index finger barring where the nut used to be" : ""}. Same shape, different chord: every fret you slide it up raises the chord a half step.`,
    );
  } else {
    parts.push(`A compact movable ${name} shape based at fret ${v.baseFret}. Slide it to play the same chord type on other roots.`);
  }
  if (!v.complete) parts.push(`It leaves out the ${v.omitted.join(" and ")}, which is common and still sounds like ${name}.`);
  if (v.inversion !== "root" && v.kind !== "triad") parts.push(`${noteName(v.bass.note)} is the lowest note, so it's written ${name}/${noteName(v.bass.note)}.`);
  return parts.join(" ");
}

/** Voicings grouped for comparison: open, barre (by family), compact, triads. */
export function voicingGroups(chord: Chord): { title: string; items: Voicing[] }[] {
  const all = voicingsFor(chord);
  const groups: { title: string; items: Voicing[] }[] = [
    { title: "Open position", items: all.filter((v) => v.kind === "open" || (v.kind === "power" && v.frets.includes(0))) },
    { title: "Full barre chords", items: all.filter((v) => v.kind === "barre") },
    { title: "Movable and partial shapes", items: all.filter((v) => v.kind === "movable" || v.kind === "partial" || (v.kind === "power" && !v.frets.includes(0))) },
    { title: "Three-string triads", items: all.filter((v) => v.kind === "triad") },
  ];
  return groups.filter((g) => g.items.length);
}

export function difficultyWord(d: number): "Easy" | "Medium" | "Hard" {
  return d <= 2 ? "Easy" : d === 3 ? "Medium" : "Hard";
}

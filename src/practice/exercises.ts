/**
 * Exercise specs: small flat records (so they can live in URLs, routines and
 * backups) describing one thing to practice, plus the canonical item id each
 * one is logged under.
 */

import { chordName, chordId as idOfChord } from "../theory/chords";
import { chordFromRef } from "../state/store";
import { keyName, parseKeyId } from "../theory/keys";
import { noteName, parseNoteId, pcOf } from "../theory/notes";
import { SCALE_TYPES, type ScaleTypeId } from "../theory/scales";

export type ExerciseKind =
  | "chord"
  | "transition"
  | "barre"
  | "scale-pattern"
  | "scale"
  | "caged"
  | "arpeggio"
  | "fretboard-notes"
  | "progression"
  | "rhythm";

export type ExerciseSpec = Record<string, string | number> & { kind: ExerciseKind };

export const KIND_LABEL: Readonly<Record<ExerciseKind, string>> = {
  chord: "Chord",
  transition: "Chord change",
  barre: "Barre shape",
  "scale-pattern": "Scale pattern",
  scale: "Whole scale",
  caged: "CAGED form",
  arpeggio: "Arpeggio",
  "fretboard-notes": "Fretboard notes",
  progression: "Progression",
  rhythm: "Rhythm & timing",
};

export function isExerciseSpec(value: unknown): value is ExerciseSpec {
  return typeof value === "object" && value !== null && typeof (value as { kind?: unknown }).kind === "string" && (value as { kind: string }).kind in KIND_LABEL;
}

const str = (v: unknown) => (typeof v === "string" ? v : String(v ?? ""));

function scaleTitle(root: string, type: string): string {
  const n = parseNoteId(root);
  const t = SCALE_TYPES[type as ScaleTypeId];
  return `${n ? noteName(n) : root} ${t ? t.name.replace(/ scale$/, "").replace("Natural minor", "natural minor").replace("Major", "major").replace("Minor", "minor") : type}`;
}

/** Human title: "A minor pentatonic · Pattern 1". */
export function exerciseTitle(spec: ExerciseSpec): string {
  switch (spec.kind) {
    case "chord": {
      const c = chordFromRef(str(spec.chord));
      return c ? `${chordName(c)} chord` : "Chord";
    }
    case "transition": {
      const a = chordFromRef(str(spec.a));
      const b = chordFromRef(str(spec.b));
      return a && b ? `${chordName(a)} ↔ ${chordName(b)}` : "Chord change";
    }
    case "barre":
      return `${spec.shape}-shaped ${spec.quality === "m" ? "minor" : "major"} barre`;
    case "scale-pattern":
      return `${scaleTitle(str(spec.root), str(spec.scale))} · ${spec.pattern === "open" ? "Open position" : `Pattern ${Number(spec.pattern) + 1}`}`;
    case "scale":
      return `${scaleTitle(str(spec.root), str(spec.scale))} · whole neck`;
    case "caged": {
      const n = parseNoteId(str(spec.root));
      return `${n ? noteName(n) : ""}${spec.quality === "m" ? "m" : ""} · ${spec.form} form`;
    }
    case "arpeggio": {
      const n = parseNoteId(str(spec.root));
      const c = n ? { root: n, quality: str(spec.quality) as never } : null;
      return `${c ? chordName(c) : "Chord"} arpeggio · ${spec.region} position`;
    }
    case "fretboard-notes":
      return "Find notes on the fretboard";
    case "progression":
      return `Progression${spec.name ? `: ${spec.name}` : ""}`;
    case "rhythm":
      return `Strum in time · ${spec.bpm ?? 70} bpm`;
  }
}

/** The id practice is counted under, independent of key where that makes sense. */
export function exerciseItem(spec: ExerciseSpec): string {
  switch (spec.kind) {
    case "chord": {
      const c = chordFromRef(str(spec.chord));
      return c ? `chord:${idOfChord(c)}` : "chord:?";
    }
    case "transition": {
      const ids = [str(spec.a), str(spec.b)].map((r) => {
        const c = chordFromRef(r);
        return c ? idOfChord(c) : r;
      });
      return `transition:${ids.sort().join(">")}`;
    }
    case "barre":
      return `barre:${spec.shape}-${spec.quality}`;
    case "scale-pattern":
      return `pattern:${spec.scale}:${spec.pattern}`;
    case "scale":
      return `scale:${spec.scale}`;
    case "caged":
      return `caged:${spec.quality === "m" ? "minor" : "major"}:${spec.form}`;
    case "arpeggio":
      return `arpeggio:${spec.quality}:${spec.region}`;
    case "fretboard-notes":
      return "fretboard-notes";
    case "progression":
      return `progression:${spec.preset ?? "custom"}`;
    case "rhythm":
      return "rhythm";
  }
}

/** Pitch class of the exercise's root (scale root, chord root), when it has one. */
export function exerciseRootPc(spec: ExerciseSpec): number | null {
  if (spec.kind === "chord") {
    const c = chordFromRef(str(spec.chord));
    return c ? pcOf(c.root) : null;
  }
  const n = typeof spec.root === "string" ? parseNoteId(spec.root) : null;
  return n ? pcOf(n) : null;
}

export function exerciseKeyLabel(spec: ExerciseSpec): string | null {
  const k = typeof spec.key === "string" ? parseKeyId(spec.key) : null;
  return k ? keyName(k) : null;
}

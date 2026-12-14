/**
 * Turn a scale and a set of pattern boxes into fretboard marks.
 * The scale notes come from tuning math. A pattern only decides which of
 * those notes to show, and which were left out on purpose.
 */

import { SCALE_KIND_STEPS, type ScaleKind, scaleNotesOnNeck } from "../theory/neck";
import { mod12, type Note, noteName } from "../theory/notes";
import { placePattern, type PatternNote } from "../theory/scalePatterns";
import type { NeckMark } from "./Fretboard";

export interface ScaleMarkOptions {
  tonic: Note;
  tonicPc: number;
  kind: ScaleKind;
  /** Key spelling for notes that belong to the key. Pentatonic notes outside it are spelled from the tonic. */
  keyScale?: readonly Note[];
  minorBoxes: boolean;
  mode: "full" | "one" | "several";
  patternIndexes: number[];
  /** When two patterns share a fret, this pattern supplies the fingering. */
  focus: number;
  names: boolean;
  degrees: boolean;
  roots: boolean;
  fingering: boolean;
  /** Ghost the scale notes a pattern leaves out, inside the zoomed window. */
  background: boolean;
  maxFret?: number;
}

export interface ScaleMarkModel {
  marks: NeckMark[];
  window: [number, number];
  fit: boolean;
  patternNotes: PatternNote[];
}

export function buildScaleMarks(opts: ScaleMarkOptions): ScaleMarkModel {
  const maxFret = opts.maxFret ?? 12;
  const steps = new Set(SCALE_KIND_STEPS[opts.kind]);
  const neck = scaleNotesOnNeck(opts.tonic, opts.kind, maxFret, opts.keyScale);
  const indexes = opts.mode === "full" ? [] : opts.patternIndexes;
  const byCell = new Map<string, PatternNote>();
  const patternNotes: PatternNote[] = [];
  for (const index of indexes) {
    for (const note of placePattern(index, opts.tonicPc, opts.minorBoxes, false)) {
      if (note.fret > maxFret) continue;
      if (!steps.has(mod12(note.pc - opts.tonicPc))) continue;
      patternNotes.push(note);
      const id = `${note.string}:${note.fret}`;
      if (!byCell.has(id) || index === opts.focus) byCell.set(id, note);
    }
  }

  let window: [number, number] = [0, maxFret];
  let fit = false;
  if (opts.mode !== "full" && patternNotes.length) {
    const frets = patternNotes.map((n) => n.fret);
    const min = Math.min(...frets);
    const max = Math.max(...frets);
    window = [min, max];
    fit = max - min <= 7;
  }

  const marks: NeckMark[] = [];
  for (const note of neck) {
    const id = `${note.string}:${note.fret}`;
    const pattern = byCell.get(id);
    const inPattern = opts.mode === "full" || Boolean(pattern);
    const inWindow = note.fret >= window[0] && note.fret <= window[1];
    if (!inPattern && !(opts.background && opts.mode !== "full" && inWindow)) continue;
    const showFinger = Boolean(opts.fingering && opts.mode === "one" && pattern);
    let label = "";
    if (inPattern) {
      if (showFinger) label = String(pattern!.finger);
      else if (opts.degrees) label = note.degree;
      else if (opts.names) label = noteName(note.note);
    }
    const outside = inPattern ? "" : " · outside this pattern";
    marks.push({
      string: note.string,
      fret: note.fret,
      kind: !inPattern ? "scale-ghost" : note.interval === 0 && opts.roots ? "root" : "scale",
      label,
      title: `${noteName(note.note)} · ${note.degree}${pattern ? ` · finger ${pattern.finger}` : ""}${outside}`,
    });
  }
  return { marks, window, fit, patternNotes };
}

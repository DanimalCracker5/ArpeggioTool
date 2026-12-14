/**
 * The five CAGED forms, placed by root and checked against the tuner.
 *
 * Each form is the open C, A, G, E, or D shape slid up the neck. Pitches are
 * the open-string MIDI note plus the fret — the same rule as every other
 * voicing. Scale-pattern numbers are not assigned from the letter: a form
 * "connects" to a pattern only where they share a string and a fret.
 */

import { realizeVoicing, type Voicing, type VoicingKind } from "../voicings/generate";
import { MAX_FRET, TUNING } from "../voicings/guitar";
import type { ShapeFamily } from "../voicings/shapes";
import { type Chord, chordTones } from "./chords";
import { type KeyRef, type MinorSystem, scaleFor } from "./keys";
import { degreeFor, diatonicKind, pentatonicKind, spellScaleTone } from "./neck";
import { mod12, noteName, pcOf } from "./notes";
import { PATTERN_COUNT, placePattern } from "./scalePatterns";

export type CagedId = "C" | "A" | "G" | "E" | "D";

interface Template {
  id: CagedId;
  quality: "maj" | "m";
  /** Frets of the open form. null = muted. */
  frets: readonly (number | null)[];
  openFingers: readonly (number | null)[];
  /** Fingers once the open strings have become a barre. */
  movableFingers: readonly (number | null)[];
  rootString: number;
}

const t = (
  id: CagedId,
  quality: "maj" | "m",
  frets: string,
  openFingers: string,
  movableFingers: string,
  rootString: number,
): Template => ({
  id,
  quality,
  frets: parseShape(frets),
  openFingers: parseFingers(openFingers),
  movableFingers: parseFingers(movableFingers),
  rootString,
});

function parseShape(text: string): (number | null)[] {
  return text.split("").map((c) => (c === "x" ? null : Number(c)));
}
function parseFingers(text: string): (number | null)[] {
  return text.split("").map((c) => (c === "x" ? null : Number(c)));
}

/**
 * Open-form templates. Minor C and G have no everyday open chord in the
 * library; these are the movable C and G forms, checked by the same validator
 * as every other shape. C minor leaves the high e off so the grip stays
 * inside four frets without a finger crossing a lower string.
 */
const TEMPLATES: readonly Template[] = [
  t("C", "maj", "x32010", "x32010", "x43121", 1),
  t("A", "maj", "x02220", "x01230", "x13331", 1),
  t("G", "maj", "320003", "210003", "321114", 0),
  t("E", "maj", "022100", "023100", "134211", 0),
  t("D", "maj", "xx0232", "xx0132", "xx1243", 2),
  t("C", "m", "x3101x", "x3102x", "x4213x", 1),
  t("A", "m", "x02210", "x02310", "x13421", 1),
  t("G", "m", "310033", "210033", "321144", 0),
  t("E", "m", "022000", "023000", "134111", 0),
  t("D", "m", "xx0231", "xx0231", "xx1342", 2),
];

export interface CagedForm {
  id: CagedId;
  label: string;
  shift: number;
  /** Lowest and highest sounding fret, so the neck can zoom here. */
  low: number;
  high: number;
  rootString: number;
  octave: boolean;
  voicing: Voicing;
}

export function cagedForms(chord: Chord): CagedForm[] {
  if (chord.quality !== "maj" && chord.quality !== "m") return [];
  const rootPc = pcOf(chord.root);
  const forms: CagedForm[] = [];
  for (const template of TEMPLATES) {
    if (template.quality !== chord.quality) continue;
    const rootRel = template.frets[template.rootString];
    if (rootRel === null) continue;
    const openPc = mod12(TUNING[template.rootString].midi);
    const shift = mod12(mod12(rootPc - openPc) - rootRel);
    const maxOffset = Math.max(...template.frets.filter((f): f is number => f !== null));
    const shifts = [shift];
    if (shift + 12 + maxOffset <= MAX_FRET) shifts.push(shift + 12);
    for (const s of shifts) {
      const frets = template.frets.map((f) => (f === null ? null : f + s));
      const fingers = s === 0 ? template.openFingers : template.movableFingers;
      const sounding = frets.filter((f): f is number => f !== null);
      const kind: VoicingKind = s === 0 ? "open" : template.id === "E" || template.id === "A" ? "barre" : "movable";
      const octave = s >= 12;
      const label = `${template.id} shape${octave ? ", octave" : ""}`;
      const voicing = realizeVoicing(chord, frets, fingers, { kind, family: template.id as ShapeFamily, label });
      if (!voicing) continue;
      forms.push({
        id: template.id,
        label,
        shift: s,
        low: Math.min(...sounding),
        high: Math.max(...sounding),
        rootString: template.rootString,
        octave,
        voicing,
      });
    }
  }
  const seen = new Set<string>();
  return forms
    .filter((f) => {
      const key = f.voicing.frets.join(",");
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => a.low - b.low || a.high - b.high || a.id.localeCompare(b.id));
}

export interface PatternLink {
  /** 1–5, matching the scale-box numbers. */
  pattern: number;
  /** Chord-tone frets that are the same string and fret as a note in that box. */
  sharedFrets: number;
  rootShared: boolean;
}

/** Patterns that physically share frets with this form. Empty when the shape sits between the boxes. */
export function linkFormToPatterns(form: CagedForm, tonicPc: number, minorBoxes: boolean): PatternLink[] {
  const cells = new Map<string, { pc: number; degree: string }>();
  for (const n of form.voicing.notes) cells.set(`${n.string}:${n.fret}`, { pc: n.pc, degree: n.tone.degree });
  const links: PatternLink[] = [];
  for (let i = 0; i < PATTERN_COUNT; i++) {
    let sharedFrets = 0;
    let rootShared = false;
    for (const n of placePattern(i, tonicPc, minorBoxes, false)) {
      const hit = cells.get(`${n.string}:${n.fret}`);
      if (!hit || hit.pc !== n.pc) continue;
      sharedFrets += 1;
      if (hit.degree === "1") rootShared = true;
    }
    if (sharedFrets > 0) links.push({ pattern: i + 1, sharedFrets, rootShared });
  }
  return links.sort((a, b) => b.sharedFrets - a.sharedFrets || a.pattern - b.pattern);
}

export function linkSentence(links: PatternLink[]): string {
  if (!links.length) {
    return "This shape sits between the five scale boxes. A scale layer shows the notes around it anyway.";
  }
  const bits = links.map((l) => {
    const notes = `${l.sharedFrets} shared ${l.sharedFrets === 1 ? "note" : "notes"}`;
    return `pattern ${l.pattern} (${notes}${l.rootShared ? ", including the root" : ""})`;
  });
  return `These frets also belong to ${bits.join(" and ")}. Pattern numbers come from that overlap, not from matching CAGED letters to box numbers.`;
}

export type CagedLayer = "fingering" | "roots" | "arpeggio" | "pentatonic" | "diatonic";

export interface LayerCell {
  string: number;
  fret: number;
  pc: number;
  role: "grip" | "root" | "arp" | "pentatonic" | "scale";
  finger?: number;
  /** Chord degree ("1", "♭3") or scale degree, depending on the role. */
  degree: string;
  name: string;
}

/**
 * Notes to draw for the selected layers, inside the shape's fret window.
 * A fret keeps the most specific role: the grip, then a chord tone, then a
 * root, then a pentatonic note, then any other scale note.
 */
export function layerCells(
  form: CagedForm,
  chord: Chord,
  key: KeyRef,
  system: MinorSystem,
  layers: ReadonlySet<CagedLayer>,
  frets: readonly [number, number],
): LayerCell[] {
  const [start, end] = frets;
  const inWindow = (fret: number) => fret >= start && fret <= end;
  const cells = new Map<string, LayerCell>();
  const put = (cell: LayerCell, rank: number) => {
    const keyId = `${cell.string}:${cell.fret}`;
    const prev = cells.get(keyId);
    if (prev && (prevRank.get(keyId) ?? 0) >= rank) return;
    prevRank.set(keyId, rank);
    cells.set(keyId, cell);
  };
  const prevRank = new Map<string, number>();

  const chordTone = new Map(chordTones(chord).map((tone) => [tone.pc, tone]));
  const diatonic = diatonicKind(key.mode, system);
  const penta = pentatonicKind(key.mode);
  const spelled = scaleFor(key, system);

  if (layers.has("diatonic")) {
    for (let string = 0; string < 6; string++) {
      for (let fret = start; fret <= end; fret++) {
        const pc = mod12(TUNING[string].midi + fret);
        const interval = mod12(pc - pcOf(key.tonic));
        const degree = degreeFor(diatonic, interval);
        if (!degree) continue;
        put(
          {
            string,
            fret,
            pc,
            role: "scale",
            degree,
            name: noteName(spellScaleTone(key.tonic, diatonic, interval, spelled)),
          },
          1,
        );
      }
    }
  }

  if (layers.has("pentatonic")) {
    for (let string = 0; string < 6; string++) {
      for (let fret = start; fret <= end; fret++) {
        const pc = mod12(TUNING[string].midi + fret);
        const interval = mod12(pc - pcOf(key.tonic));
        const degree = degreeFor(penta, interval);
        if (!degree) continue;
        put(
          {
            string,
            fret,
            pc,
            role: "pentatonic",
            degree,
            name: noteName(spellScaleTone(key.tonic, penta, interval)),
          },
          2,
        );
      }
    }
  }

  if (layers.has("roots") || layers.has("arpeggio")) {
    for (let string = 0; string < 6; string++) {
      for (let fret = start; fret <= end; fret++) {
        const pc = mod12(TUNING[string].midi + fret);
        const tone = chordTone.get(pc);
        if (!tone) continue;
        const isRoot = tone.degree === "1";
        if (isRoot && layers.has("roots")) {
          put({ string, fret, pc, role: "root", degree: tone.degree, name: noteName(tone.note) }, 3);
        }
        if (layers.has("arpeggio")) {
          put({ string, fret, pc, role: isRoot ? "root" : "arp", degree: tone.degree, name: noteName(tone.note) }, 4);
        }
      }
    }
  }

  if (layers.has("fingering")) {
    for (const n of form.voicing.notes) {
      if (!inWindow(n.fret)) continue;
      const finger = form.voicing.fingers[n.string];
      put(
        {
          string: n.string,
          fret: n.fret,
          pc: n.pc,
          role: "grip",
          finger: finger && finger > 0 ? finger : undefined,
          degree: n.tone.degree,
          name: noteName(n.tone.note),
        },
        5,
      );
    }
  }

  return [...cells.values()];
}

/** Fret window that contains the shape. `pad` adds one fret of context for scale layers. */
export function formWindow(form: CagedForm, pad: boolean): [number, number] {
  const start = pad ? Math.max(0, form.low - 1) : form.low;
  const end = pad ? Math.min(MAX_FRET, Math.max(form.high, form.low) + 1) : form.high;
  return [start, end];
}

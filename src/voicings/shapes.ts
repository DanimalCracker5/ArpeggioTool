/**
 * Curated chord-shape data.
 *
 * These are standard, widely taught guitar shapes (open chords, CAGED-family
 * barre shapes, and common compact voicings). They are hand-entered and then
 * checked by `validate.ts` — every shape is converted to sounding notes from
 * the tuning and compared against the chord formula, and its fingering is
 * checked for physical consistency. The test suite fails if any entry is wrong.
 *
 * Notation: one character per string, low E → high e. "x" = muted, "0" = open.
 * Fingers: 1 index, 2 middle, 3 ring, 4 pinky; the same finger on several
 * strings at one fret is a barre.
 */

import type { QualityId } from "../theory/chords";

export interface OpenShapeDef {
  root: string;
  quality: QualityId;
  frets: string;
  fingers: string;
  /** Optional short label override, e.g. "Open (one finger)". */
  label?: string;
}

/** Shape family used for labels and CAGED grouping. */
export type ShapeFamily = "E" | "A" | "D" | "C" | "G" | "compact" | "power";

export interface MovableShapeDef {
  id: string;
  quality: QualityId;
  family: ShapeFamily;
  /** Short label shown on the diagram. */
  label: string;
  /** String (0 = low E) whose note is the root at the template's fret. */
  rootString: number;
  /** Frets relative to the shape's base fret (base fret ≥ 1 when placed). */
  offsets: string;
  fingers: string;
}

const o = (root: string, quality: QualityId, frets: string, fingers: string, label?: string): OpenShapeDef => ({
  root,
  quality,
  frets,
  fingers,
  label,
});

export const OPEN_SHAPES: readonly OpenShapeDef[] = [
  // Major
  o("C", "maj", "x32010", "x32010"),
  o("D", "maj", "xx0232", "xx0132"),
  o("E", "maj", "022100", "023100"),
  o("G", "maj", "320003", "210003"),
  o("G", "maj", "320033", "210034", "Open (rock G)"),
  o("A", "maj", "x02220", "x01230"),
  // Minor
  o("A", "m", "x02210", "x02310"),
  o("D", "m", "xx0231", "xx0231"),
  o("E", "m", "022000", "023000"),
  // Diminished
  o("D", "dim", "xx0131", "xx0132"),
  o("E", "dim", "0120xx", "0120xx"),
  // Dominant 7th
  o("C", "7", "x32310", "x32410"),
  o("D", "7", "xx0212", "xx0213"),
  o("E", "7", "020100", "020100"),
  o("E", "7", "022130", "023140", "Open (with D on top)"),
  o("G", "7", "320001", "320001"),
  o("A", "7", "x02020", "x02030"),
  o("B", "7", "x21202", "x21304"),
  // Minor 7th
  o("A", "m7", "x02010", "x02010"),
  o("D", "m7", "xx0211", "xx0211"),
  o("E", "m7", "020000", "020000", "Open (one finger)"),
  o("E", "m7", "022030", "023040"),
  o("B", "m7", "x20202", "x10203"),
  // Major 7th
  o("C", "maj7", "x32000", "x32000"),
  o("D", "maj7", "xx0222", "xx0123"),
  o("E", "maj7", "021100", "031200"),
  o("F", "maj7", "xx3210", "xx3210"),
  o("G", "maj7", "320002", "320001"),
  o("A", "maj7", "x02120", "x02130"),
  // Half-diminished and diminished 7th
  o("B", "m7b5", "x20201", "x20301"),
  o("A", "m7b5", "x0101x", "x0102x"),
  o("D", "dim7", "xx0101", "xx0102"),
  // Augmented
  o("C", "aug", "x32110", "x43120"),
  o("D", "aug", "xx0332", "xx0231"),
  o("G", "aug", "321003", "321004"),
  o("A", "aug", "x03221", "x04231"),
  // Power chords
  o("E", "5", "022xxx", "012xxx"),
  o("A", "5", "x022xx", "x012xx"),
  o("D", "5", "xx023x", "xx012x"),
  // Suspended
  o("A", "sus2", "x02200", "x01200"),
  o("D", "sus2", "xx0230", "xx0130"),
  o("C", "sus2", "x30033", "x20034"),
  o("E", "sus2", "024400", "013400"),
  o("G", "sus2", "300033", "200034"),
  o("A", "sus4", "x02230", "x01230"),
  o("D", "sus4", "xx0233", "xx0123"),
  o("E", "sus4", "022200", "023400"),
  o("C", "sus4", "x33011", "x34011"),
  // Sixths
  o("A", "6", "x02222", "x01111"),
  o("D", "6", "xx0202", "xx0203"),
  o("E", "6", "022120", "023140"),
  o("G", "6", "320000", "210000"),
  o("A", "m6", "x02212", "x02314"),
  o("D", "m6", "xx0201", "xx0201"),
  o("E", "m6", "022020", "023040"),
  // Add 9
  o("C", "add9", "x32033", "x21034"),
  o("G", "add9", "3x0203", "2x0103"),
  o("E", "add9", "024100", "024100"),
  o("A", "add9", "x02420", "x01420"),
  // Harmonic-minor colors
  o("A", "mMaj7", "x02110", "x03120"),
  o("E", "mMaj7", "021000", "021000"),
  o("D", "mMaj7", "xx0221", "xx0231"),
  o("C", "maj7s5", "x32100", "x32100"),
];

const m = (
  id: string,
  quality: QualityId,
  family: ShapeFamily,
  label: string,
  rootString: number,
  offsets: string,
  fingers: string,
): MovableShapeDef => ({ id, quality, family, label, rootString, offsets, fingers });

export const MOVABLE_SHAPES: readonly MovableShapeDef[] = [
  // Major
  m("maj-E", "maj", "E", "E-shape barre", 0, "022100", "134211"),
  m("maj-A", "maj", "A", "A-shape barre", 1, "x02220", "x13331"),
  m("maj-C", "maj", "C", "C-shape barre", 1, "x32010", "x43121"),
  m("maj-D", "maj", "D", "D shape", 2, "xx0232", "xx1243"),
  m("maj-E4", "maj", "E", "E shape, top 4 strings", 2, "xx2100", "xx3211"),
  m("maj-A4", "maj", "A", "A shape, top 4 strings", 3, "xx2220", "xx2341"),
  m("maj-G4", "maj", "G", "G shape, top 4 strings", 3, "xx0003", "xx1114"),
  // Minor
  m("m-E", "m", "E", "Em-shape barre", 0, "022000", "134111"),
  m("m-A", "m", "A", "Am-shape barre", 1, "x02210", "x13421"),
  m("m-D", "m", "D", "Dm shape", 2, "xx0231", "xx1342"),
  m("m-E4", "m", "E", "Em shape, top 4 strings", 2, "xx2000", "xx3111"),
  m("m-A4", "m", "A", "Am shape, top 4 strings", 3, "xx2210", "xx3421"),
  // Diminished
  m("dim-A", "dim", "compact", "Root on 5th string", 1, "x0121x", "x1243x"),
  m("dim-E", "dim", "compact", "Root on 6th string", 0, "0120xx", "2341xx"),
  m("dim-D", "dim", "compact", "Root on 4th string", 2, "xx0131", "xx1243"),
  // Augmented
  m("aug-A", "aug", "compact", "Root on 5th string", 1, "x2100x", "x4312x"),
  m("aug-D", "aug", "compact", "Root on 4th string", 2, "xx0332", "xx1342"),
  // Power chords
  m("5-E", "5", "power", "Root on 6th string", 0, "022xxx", "134xxx"),
  m("5-A", "5", "power", "Root on 5th string", 1, "x022xx", "x134xx"),
  m("5-D", "5", "power", "Root on 4th string", 2, "xx023x", "xx134x"),
  // Dominant 7th
  m("7-E", "7", "E", "E7-shape barre", 0, "020100", "131211"),
  m("7-A", "7", "A", "A7-shape barre", 1, "x02020", "x13141"),
  m("7-D", "7", "D", "D7 shape", 2, "xx0212", "xx1324"),
  m("7-C", "7", "C", "C7 shape (no 5th)", 1, "x2120x", "x3241x"),
  // Minor 7th
  m("m7-E", "m7", "E", "Em7-shape barre", 0, "020000", "131111"),
  m("m7-A", "m7", "A", "Am7-shape barre", 1, "x02010", "x13121"),
  m("m7-D", "m7", "D", "Dm7 shape", 2, "xx0211", "xx1322"),
  // Major 7th
  m("maj7-E", "maj7", "E", "Root on 6th string", 0, "0x110x", "1x342x"),
  m("maj7-A", "maj7", "A", "Amaj7-shape barre", 1, "x02120", "x13241"),
  m("maj7-D", "maj7", "D", "Dmaj7 shape", 2, "xx0222", "xx1333"),
  // Half-diminished
  m("m7b5-A", "m7b5", "compact", "Root on 5th string", 1, "x0101x", "x1324x"),
  m("m7b5-E", "m7b5", "compact", "Root on 6th string", 0, "1x110x", "2x341x"),
  m("m7b5-D", "m7b5", "compact", "Root on 4th string", 2, "xx0111", "xx1234"),
  // Diminished 7th
  m("dim7-D", "dim7", "compact", "Root on 4th string", 2, "xx0101", "xx1324"),
  m("dim7-A", "dim7", "compact", "Root on 5th string", 1, "x1202x", "x2314x"),
  m("dim7-E", "dim7", "compact", "Root on 6th string", 0, "1x010x", "2x131x"),
  // Suspended
  m("sus2-A", "sus2", "A", "Asus2-shape barre", 1, "x02200", "x13411"),
  m("sus2-D", "sus2", "D", "Dsus2 shape", 2, "xx0230", "xx1341"),
  m("sus4-E", "sus4", "E", "Esus4-shape barre", 0, "022200", "123411"),
  m("sus4-A", "sus4", "A", "Asus4-shape barre", 1, "x02230", "x12341"),
  m("sus4-D", "sus4", "D", "Dsus4 shape", 2, "xx0233", "xx1234"),
  // Sixths
  m("6-A", "6", "A", "A6-shape barre", 1, "x02222", "x13333"),
  m("6-E", "6", "compact", "Root on 6th string", 0, "1x021x", "2x143x"),
  m("m6-A", "m6", "A", "Am6-shape barre", 1, "x02212", "x13324"),
  m("m6-E", "m6", "compact", "Root on 6th string", 0, "1x011x", "2x134x"),
  // Add 9
  m("add9-A", "add9", "compact", "Root on 5th string", 1, "x3203x", "x3214x"),
  // Harmonic-minor colors
  m("mMaj7-E", "mMaj7", "E", "Em(maj7)-shape barre", 0, "021000", "132111"),
  m("mMaj7-A", "mMaj7", "A", "Am(maj7)-shape barre", 1, "x02110", "x14231"),
  m("mMaj7-D", "mMaj7", "D", "Dm(maj7) shape", 2, "xx0221", "xx1342"),
  m("maj7s5-E", "maj7s5", "compact", "Root on 6th string", 0, "0x111x", "1x234x"),
];

/** Qualities that get algorithmically searched three-string triad shapes. */
export const TRIAD_QUALITIES: readonly QualityId[] = ["maj", "m", "dim", "aug", "sus2", "sus4"];

/** Adjacent string sets for triads, low string first. */
export const TRIAD_STRING_SETS: readonly (readonly [number, number, number])[] = [
  [3, 4, 5],
  [2, 3, 4],
  [1, 2, 3],
];

import { describe, expect, it } from "vitest";
import { type Chord, chordName, chordTones, QUALITY_ORDER, type QualityId } from "../src/theory/chords";
import { commonName, noteName, parseNote, pcOf } from "../src/theory/notes";
import { allKeys, diatonicChords } from "../src/theory/keys";
import { formatFrets, parseFrets, soundingNotes } from "../src/voicings/guitar";
import { MOVABLE_SHAPES, OPEN_SHAPES } from "../src/voicings/shapes";
import { analyzeVoicing, checkFingering } from "../src/voicings/validate";
import { beginnerChoice, rawCandidates, suggestFingers, voicingsFor } from "../src/voicings/generate";

const chord = (root: string, quality: QualityId): Chord => ({ root: parseNote(root)!, quality });
const fingers = (text: string) => text.split("").map((c) => (c === "x" ? null : Number(c)));
const sounding = (frets: string) => soundingNotes(parseFrets(frets)).map((n) => n.pc);

describe("fretboard arithmetic", () => {
  it("computes sounding notes from standard tuning", () => {
    // x32010 = C E G C E
    expect(sounding("x32010")).toEqual([0, 4, 7, 0, 4]);
    // 022100 = E B E G♯ B E
    expect(sounding("022100")).toEqual([4, 11, 4, 8, 11, 4]);
    // x24432 = B F♯ B D F♯
    expect(sounding("x24432")).toEqual([11, 6, 11, 2, 6]);
  });
});

describe("validator", () => {
  it("accepts a correct chord", () => {
    const a = analyzeVoicing(parseFrets("x32010"), fingers("x32010"), chord("C", "maj"));
    expect(a.ok).toBe(true);
    expect(a.inversion).toBe("root");
    expect(a.notes.map((n) => noteName(n.tone.note))).toEqual(["C", "E", "G", "C", "E"]);
  });

  it("rejects wrong notes, missing tones, and impossible fingerings", () => {
    // x33010 adds an F to C major.
    expect(analyzeVoicing(parseFrets("x33010"), fingers("x34010"), chord("C", "maj")).ok).toBe(false);
    // xx0010 has no third... (D G C E) – also has wrong notes.
    expect(analyzeVoicing(parseFrets("x30010"), fingers("x30010"), chord("C", "maj")).errors.join()).toMatch(/outside|Missing/);
    // Em with the 3rd missing: 022xxx is a power chord, not E minor.
    expect(analyzeVoicing(parseFrets("022xxx"), fingers("012xxx"), chord("E", "m")).errors.join()).toMatch(/Missing ♭3/);
    // A barre cannot lie over an open string.
    expect(checkFingering(parseFrets("131011"), fingers("131011")).join()).toMatch(/Barre/);
    // One finger cannot hold two frets.
    expect(checkFingering(parseFrets("x32010"), fingers("x31010")).join()).toMatch(/two different frets/);
    // Five-fret stretch is rejected.
    expect(checkFingering(parseFrets("x15xxx"), fingers("x14xxx")).join()).toMatch(/span|Stretch/);
    // Finger order: index above middle.
    expect(checkFingering(parseFrets("x31xxx"), fingers("x12xxx")).join()).toMatch(/sits above/);
  });

  it("labels inversions by the lowest note", () => {
    expect(analyzeVoicing(parseFrets("xx4432"), fingers("xx3421"), chord("B", "m")).inversion).toBe("second");
    expect(analyzeVoicing(parseFrets("x24432"), fingers("x13421"), chord("B", "m")).inversion).toBe("root");
    // C/E: 032010
    expect(analyzeVoicing(parseFrets("032010"), fingers("032010"), chord("C", "maj")).inversion).toBe("first");
  });

  it("flags omitted optional tones as incomplete", () => {
    const a = analyzeVoicing(parseFrets("x32310"), fingers("x32410"), chord("C", "7"));
    expect(a.ok).toBe(true);
    expect(a.omitted.map((t) => t.degree)).toEqual(["5"]);
  });
});

describe("curated shape data", () => {
  for (const s of OPEN_SHAPES) {
    it(`open ${s.root}${s.quality} ${s.frets} is the declared chord`, () => {
      const c = chord(s.root, s.quality);
      const a = analyzeVoicing(parseFrets(s.frets), fingers(s.fingers), c);
      expect(a.errors).toEqual([]);
      // Required tones all present; nothing extra.
      const pcs = new Set(chordTones(c).filter((t) => !t.optional).map((t) => t.pc));
      for (const pc of pcs) expect(sounding(s.frets)).toContain(pc);
      for (const pc of sounding(s.frets)) expect(chordTones(c).map((t) => t.pc)).toContain(pc);
    });
  }

  for (const s of MOVABLE_SHAPES) {
    it(`movable ${s.id} is valid at all 12 roots`, () => {
      for (let pc = 0; pc < 12; pc++) {
        const c: Chord = { root: commonName(pc), quality: s.quality };
        const placed = rawCandidates(c).filter((cand) => cand.label === s.label && cand.source === "curated" && cand.kind !== "open");
        expect(placed.length).toBeGreaterThan(0);
        for (const cand of placed) {
          const a = analyzeVoicing(cand.frets, cand.fingers, c);
          expect(a.errors, `${chordName(c)} ${formatFrets(cand.frets)}`).toEqual([]);
        }
      }
    });
  }
});

describe("every chord in the library", () => {
  for (let pc = 0; pc < 12; pc++) {
    for (const q of QUALITY_ORDER) {
      const c: Chord = { root: commonName(pc), quality: q };
      it(`${chordName(c)} has validated voicings with correct notes`, () => {
        const list = voicingsFor(c);
        expect(list.length).toBeGreaterThan(0);
        // Nothing curated is silently dropped.
        const curated = rawCandidates(c).filter((x) => x.source === "curated");
        for (const cand of curated) {
          expect(analyzeVoicing(cand.frets, cand.fingers, c).errors, formatFrets(cand.frets)).toEqual([]);
        }
        const allowed = chordTones(c).map((t) => t.pc);
        const required = chordTones(c).filter((t) => !t.optional).map((t) => t.pc);
        for (const v of list) {
          const pcs = soundingNotes(v.frets).map((n) => n.pc);
          for (const p of pcs) expect(allowed).toContain(p);
          for (const p of required) expect(pcs).toContain(p);
          expect(analyzeVoicing(v.frets, v.fingers, c).ok).toBe(true);
          expect(v.frets.every((f) => f === null || (f >= 0 && f <= 15))).toBe(true);
          // The stated bass note really is the lowest sounding note.
          const lowest = soundingNotes(v.frets).reduce((a, b) => (b.midi < a.midi ? b : a));
          expect(pcOf(v.bass.note)).toBe(lowest.pc);
          expect(v.difficulty).toBeGreaterThanOrEqual(1);
          expect(v.difficulty).toBeLessThanOrEqual(5);
        }
        expect(new Set(list.map((v) => v.id)).size).toBe(list.length);
      });
    }
  }
});

describe("every diatonic chord in every key has a diagram", () => {
  for (const mode of ["major", "minor"] as const) {
    for (const k of allKeys(mode)) {
      for (const system of mode === "minor" ? (["natural", "harmonic"] as const) : (["natural"] as const)) {
        for (const size of ["triads", "sevenths"] as const) {
          it(`${noteName(k.tonic)} ${mode} ${system} ${size}`, () => {
            for (const d of diatonicChords(k, { system, size })) {
              const list = voicingsFor(d.chord);
              expect(list.length, chordName(d.chord)).toBeGreaterThan(0);
              // Notes are spelled in the key's own spelling (E♯, not F, in F♯ major).
              const spelled = list[0].notes.map((n) => noteName(n.tone.note));
              for (const name of spelled) expect(d.notes.map(noteName)).toContain(name);
              expect(beginnerChoice(d.chord, chordName(d.chord)).primary).not.toBeNull();
            }
          });
        }
      }
    }
  }
});

describe("beginner mode", () => {
  it("uses the familiar open shapes when they exist", () => {
    const expectations: [string, QualityId, string][] = [
      ["C", "maj", "x32010"],
      ["G", "maj", "320003"],
      ["D", "maj", "xx0232"],
      ["A", "maj", "x02220"],
      ["E", "maj", "022100"],
      ["A", "m", "x02210"],
      ["E", "m", "022000"],
      ["D", "m", "xx0231"],
    ];
    for (const [root, q, frets] of expectations) {
      const pick = beginnerChoice(chord(root, q), root);
      expect(formatFrets(pick.primary!.frets), `${root}${q}`).toBe(frets);
      expect(pick.hasOpenShape).toBe(true);
      expect(pick.note).toBeNull();
    }
  });

  it("teaches the real barre chord when there is no open shape, with the shortcut only as an easier version", () => {
    const bm = beginnerChoice(chord("B", "m"), "Bm");
    expect(bm.hasOpenShape).toBe(false);
    expect(formatFrets(bm.primary!.frets)).toBe("x24432");
    expect(bm.primary!.inversion).toBe("root");
    expect(bm.note).toMatch(/no open-position Bm, so it's played as a barre chord: your index finger lies across fret 2/);
    const bmShortcut = bm.alternates.find((v) => formatFrets(v.frets) === "xx4432")!;
    expect(bm.roles[bmShortcut.id]).toBe("Easier version");

    // F in C major: the full barre, not the four-string "cheat" F.
    const f = beginnerChoice(chord("F", "maj"), "F");
    expect(formatFrets(f.primary!.frets)).toBe("133211");
    expect(f.roles[f.primary!.id]).toBe("Barre chord");
    expect(f.alternates.map((v) => formatFrets(v.frets))).toContain("xx3211");

    for (const [root, q, frets] of [
      ["B", "maj", "x24442"],
      ["F#", "m", "244222"],
      ["Bb", "maj", "x13331"],
      ["F", "7", "131211"],
    ] as const) {
      expect(formatFrets(beginnerChoice(chord(root, q), root).primary!.frets), `${root}${q}`).toBe(frets);
    }

    // Chords with no barre form (diminished) fall back to the easiest accurate shape.
    const cdim = beginnerChoice(chord("C#", "dim"), "C♯dim");
    expect(cdim.primary!.kind).not.toBe("barre");
    expect(cdim.note).toMatch(/easiest accurate shape/);
  });

  it("never presents a shortcut as the chord when a barre exists low on the neck", () => {
    for (let pc = 0; pc < 12; pc++) {
      for (const q of ["maj", "m", "7", "m7"] as QualityId[]) {
        const c = { root: commonName(pc), quality: q };
        const pick = beginnerChoice(c, chordName(c));
        if (pick.hasOpenShape) continue;
        const lowBarre = voicingsFor(c).some((v) => v.kind === "barre" && v.inversion === "root" && v.baseFret <= 7);
        if (lowBarre) expect(pick.primary!.kind, chordName(c)).toBe("barre");
      }
    }
  });
});

describe("all-positions mode", () => {
  it("gives Bm the standard barre at fret 2, the E-shape at 7, and labeled triads", () => {
    const list = voicingsFor(chord("B", "m"));
    const shapes = list.map((v) => formatFrets(v.frets));
    expect(shapes).toContain("x24432");
    expect(shapes).toContain("799777");
    expect(list.some((v) => v.kind === "triad" && v.inversion === "first")).toBe(true);
    expect(list.some((v) => v.kind === "triad" && v.inversion === "second")).toBe(true);
    expect(list.some((v) => v.kind === "triad" && v.inversion === "root")).toBe(true);
  });

  it("suggested triad fingering is always physically valid", () => {
    for (let pc = 0; pc < 12; pc++) {
      for (const q of ["maj", "m", "dim", "aug", "sus2", "sus4"] as QualityId[]) {
        for (const v of voicingsFor({ root: commonName(pc), quality: q }).filter((x) => x.kind === "triad")) {
          expect(checkFingering(v.frets, suggestFingers(v.frets))).toEqual([]);
        }
      }
    }
  });
});

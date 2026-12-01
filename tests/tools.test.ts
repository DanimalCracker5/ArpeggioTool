import { describe, expect, it } from "vitest";
import { capoShape, recommendCapo } from "../src/theory/capo";
import { allKeys, diatonicChords, keyName, scaleFor } from "../src/theory/keys";
import { mod12, parseNote, pcOf } from "../src/theory/notes";
import { powerChordKeys, powerPositions, powerRootAt } from "../src/theory/power";
import { progressionsFor } from "../src/theory/progressions";
import { PATTERN_COUNT, pentatonicSteps, placePattern, placePatternOnNeck } from "../src/theory/scalePatterns";
import { TUNING } from "../src/voicings/guitar";

describe("scale patterns", () => {
  for (const mode of ["major", "minor"] as const) {
    for (const key of allKeys(mode)) {
      it(`${keyName(key)}: every box note is in the scale`, () => {
        const scale = scaleFor(key).map(pcOf);
        const tonic = pcOf(key.tonic);
        for (let i = 0; i < PATTERN_COUNT; i++) {
          const notes = placePattern(i, tonic, mode === "minor", false);
          expect(notes.length).toBeGreaterThan(10);
          for (const n of notes) {
            expect(n.fret).toBeGreaterThanOrEqual(0);
            expect(mod12(TUNING[n.string].midi + n.fret)).toBe(n.pc);
            expect(scale).toContain(n.pc);
          }
          // All seven scale notes appear in each box.
          expect(new Set(notes.map((n) => n.pc)).size).toBe(7);
          const penta = placePattern(i, tonic, mode === "minor", true);
          for (const n of penta) expect(pentatonicSteps(mode === "minor")).toContain(mod12(n.pc - tonic));
        }
      });
    }
  }
});

describe("scale patterns across the neck", () => {
  for (const mode of ["major", "minor"] as const) {
    for (const key of allKeys(mode)) {
      it(`${keyName(key)}: all five boxes fill every scale note from the nut to fret 15`, () => {
        const tonic = pcOf(key.tonic);
        const minor = mode === "minor";
        for (const penta of [false, true]) {
          const steps = penta ? pentatonicSteps(minor) : scaleFor(key).map((n) => mod12(pcOf(n) - tonic));
          const shown = new Set<string>();
          for (let i = 0; i < PATTERN_COUNT; i++) {
            for (const n of placePatternOnNeck(i, tonic, minor, penta)) shown.add(`${n.string}-${n.fret}`);
          }
          TUNING.forEach((t, s) => {
            for (let f = 0; f <= 15; f++) {
              if (steps.includes(mod12(t.midi + f - tonic))) expect(shown, `string ${s} fret ${f}`).toContain(`${s}-${f}`);
            }
          });
        }
      });
    }
  }
});

describe("capo helper", () => {
  it("maps sounding chords to open shapes under a capo", () => {
    // With capo 2, an open G shape sounds as A.
    expect(capoShape(9, "maj", 2)).toBe("G");
    expect(capoShape(11, "m", 2)).toBe("Am");
    expect(capoShape(1, "maj", 0)).toBeNull();
  });

  it("recommends a capo whose shapes really transpose to the key's chords", () => {
    for (const mode of ["major", "minor"] as const) {
      for (const key of allKeys(mode)) {
        const chords = diatonicChords(key);
        const best = recommendCapo(chords, mode);
        if (!best) continue;
        for (const s of best.shapes) {
          const chord = chords[s.degree].chord;
          const shapeRoot = parseNote(s.shape.replace(/m$/, ""))!;
          expect(mod12(pcOf(shapeRoot) + best.capo)).toBe(pcOf(chord.root));
          expect(s.shape.endsWith("m")).toBe(chord.quality === "m");
        }
        expect(best.shapes.some((s) => s.degree === 0)).toBe(true);
      }
    }
    // Keys with open home chords need no capo.
    expect(recommendCapo(diatonicChords({ tonic: parseNote("G")!, mode: "major" }), "major")!.capo).toBe(0);
  });
});

describe("power chords", () => {
  it("places roots on the low E or A string", () => {
    for (let pc = 0; pc < 12; pc++) {
      const { primary, alternates } = powerPositions(pc);
      expect(powerRootAt(primary.string, primary.fret)).toBe(pc);
      for (const a of alternates) expect(powerRootAt(a.string, a.fret)).toBe(pc);
    }
    expect(powerPositions(4).alternates.some((a) => a.openRoot)).toBe(true);
    expect(powerChordKeys(7)).toEqual({ home: 7, asIV: 2, asV: 0 });
  });
});

describe("progressions", () => {
  it("only use degrees that exist and never mix minor systems", () => {
    for (const mode of ["major", "minor"] as const) {
      for (const system of ["natural", "harmonic"] as const) {
        for (const p of progressionsFor(mode, system)) {
          for (const d of p.degrees) expect(d).toBeGreaterThanOrEqual(0);
          for (const d of p.degrees) expect(d).toBeLessThan(7);
        }
      }
    }
    // The brief's example: B minor i–VI–III–VII = Bm G D A.
    const bm = diatonicChords({ tonic: parseNote("B")!, mode: "minor" });
    const epic = progressionsFor("minor", "natural").find((p) => p.name === "Epic minor")!;
    expect(epic.degrees.map((d) => bm[d].chord.root.letter + (bm[d].chord.quality === "m" ? "m" : ""))).toEqual(["Bm", "G", "D", "A"]);
    // Harmonic-minor progressions resolve to a major V.
    const harmonic = diatonicChords({ tonic: parseNote("A")!, mode: "minor" }, { system: "harmonic" });
    expect(harmonic[4].chord.quality).toBe("maj");
  });
});

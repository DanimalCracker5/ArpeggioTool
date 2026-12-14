import { describe, expect, it } from "vitest";
import { barreShapeFrets, barreSpots, voicingForSpot } from "../src/theory/barre";
import { chordName, chordTones } from "../src/theory/chords";
import { cagedForms, layerCells, linkFormToPatterns } from "../src/theory/caged";
import { allKeys, diatonicChords, type KeyRef, scaleFor } from "../src/theory/keys";
import {
  B_STRING,
  coverScale,
  fretInSomePattern,
  inSpanGaps,
  keyScaleOnNeck,
  pentatonicKind,
  SCALE_KIND_STEPS,
  scaleNotesOnNeck,
} from "../src/theory/neck";
import { commonName, mod12, noteName, parseNote, pcOf } from "../src/theory/notes";
import { learnSteps, minimalPath, switchDrills, toneFocus } from "../src/theory/practice";
import { progressionsFor } from "../src/theory/progressions";
import { PATTERN_COUNT, placePattern } from "../src/theory/scalePatterns";
import { formatFrets, pcAt, STRING_COUNT, TUNING } from "../src/voicings/guitar";

const key = (tonic: string, mode: KeyRef["mode"]): KeyRef => ({ tonic: parseNote(tonic)!, mode });
const fretsOf = (spots: ReturnType<typeof barreSpots>, family: "E" | "A", quality: "maj" | "m") =>
  spots
    .filter((s) => s.family === family && s.quality === quality)
    .map((s) => s.fret)
    .sort((a, b) => a - b);

describe("tuning math", () => {
  it("puts C on the first fret of the B string and repeats every 12 frets", () => {
    expect(B_STRING).toBe(4);
    expect(TUNING[B_STRING].midi).toBe(59);
    expect(pcAt(B_STRING, 0)).toBe(11);
    expect(pcAt(B_STRING, 1)).toBe(0);
    for (let string = 0; string < STRING_COUNT; string++) {
      for (let fret = 0; fret <= 3; fret++) expect(pcAt(string, fret)).toBe(pcAt(string, fret + 12));
      // Fret 0 is the open string, not a missing fret.
      expect(pcAt(string, 0)).toBe(mod12(TUNING[string].midi));
    }
  });
});

describe("full scales on the neck", () => {
  for (const mode of ["major", "minor"] as const) {
    for (const k of allKeys(mode)) {
      it(`${noteName(k.tonic)} ${mode}: every scale note, open strings included, repeating at fret 12`, () => {
        const kind = mode === "major" ? "major" : "natural";
        const steps = SCALE_KIND_STEPS[kind];
        const notes = scaleNotesOnNeck(k.tonic, kind, 12, scaleFor(k));
        const tonicPc = pcOf(k.tonic);
        expect(new Set(notes.map((n) => n.interval))).toEqual(new Set(steps));
        for (const n of notes) {
          expect(pcAt(n.string, n.fret)).toBe(n.pc);
          expect(steps).toContain(n.interval);
          expect(n.note.letter).toBeTruthy();
        }
        for (let string = 0; string < STRING_COUNT; string++) {
          const openInterval = mod12(pcAt(string, 0) - tonicPc);
          const open = notes.filter((n) => n.string === string && n.fret === 0);
          const octave = notes.filter((n) => n.string === string && n.fret === 12);
          if (steps.includes(openInterval)) {
            expect(open).toHaveLength(1);
            expect(octave.map((n) => n.pc)).toEqual(open.map((n) => n.pc));
          } else {
            expect(open).toHaveLength(0);
          }
          // One octave of the string contains every scale tone.
          const heard = new Set(notes.filter((n) => n.string === string && n.fret < 12).map((n) => n.interval));
          expect(heard).toEqual(new Set(steps));
        }
      });
    }
  }

  it("names the B-string C as the root of C major and keeps F♯ in G major", () => {
    const c = scaleNotesOnNeck(parseNote("C")!, "major", 12, scaleFor(key("C", "major")));
    const root = c.find((n) => n.string === B_STRING && n.fret === 1);
    expect(root && noteName(root.note)).toBe("C");
    expect(root?.degree).toBe("1");
    const g = keyScaleOnNeck(key("G", "major"), "natural", 12);
    expect(g.some((n) => noteName(n.note) === "F♯")).toBe(true);
    expect(g.some((n) => noteName(n.note) === "G♭")).toBe(false);
  });

  it("builds major and minor pentatonic scales as their own five-note sets", () => {
    const names = (kind: "major-pentatonic" | "minor-pentatonic") =>
      [...new Set(scaleNotesOnNeck(parseNote("C")!, kind, 12).map((n) => noteName(n.note)))].sort();
    expect(names("major-pentatonic")).toEqual(["A", "C", "D", "E", "G"]);
    expect(names("minor-pentatonic")).toEqual(["B♭", "C", "E♭", "F", "G"]);
    for (const kind of ["major-pentatonic", "minor-pentatonic"] as const) {
      const notes = scaleNotesOnNeck(parseNote("C")!, kind, 12);
      expect(notes.some((n) => n.fret === 0)).toBe(true);
      expect(notes.some((n) => n.fret === 12 && notes.some((open) => open.fret === 0 && open.string === n.string && open.pc === n.pc))).toBe(true);
    }
    expect(pentatonicKind("major")).toBe("major-pentatonic");
    expect(pentatonicKind("major", true)).toBe("minor-pentatonic");
    expect(pentatonicKind("minor")).toBe("minor-pentatonic");
  });

  it("raises the 7th for harmonic minor and does not keep the natural 7th", () => {
    const notes = scaleNotesOnNeck(parseNote("A")!, "harmonic", 12, scaleFor(key("A", "minor"), "harmonic"));
    expect(new Set(notes.map((n) => n.interval))).toEqual(new Set([0, 2, 3, 5, 7, 8, 11]));
    expect(notes.some((n) => n.interval === 10)).toBe(false);
    // Open G is G, not G♯. Every raised 7th on the neck is spelled G♯.
    expect(notes.filter((n) => n.degree === "7").length).toBeGreaterThan(0);
    expect(notes.filter((n) => n.degree === "7").every((n) => noteName(n.note) === "G♯")).toBe(true);
  });
});

describe("pattern coverage versus the full neck", () => {
  for (const mode of ["major", "minor"] as const) {
    for (const k of allKeys(mode)) {
      it(`${noteName(k.tonic)} ${mode}: patterns are a filter, and the full scale has no holes`, () => {
        const kind = mode === "major" ? "major" : "natural";
        const steps = SCALE_KIND_STEPS[kind];
        const tonicPc = pcOf(k.tonic);
        const cover = coverScale(k.tonic, kind, mode === "minor", 15);
        expect(cover.patternOutsideScale).toEqual([]);
        const all = scaleNotesOnNeck(k.tonic, kind, 15, scaleFor(k));
        expect(cover.inPattern.length + cover.outsidePattern.length).toBe(all.length);
        for (const n of cover.inPattern) expect(fretInSomePattern(tonicPc, mode === "minor", n.string, n.fret)).toBe(true);
        for (const n of cover.outsidePattern) expect(fretInSomePattern(tonicPc, mode === "minor", n.string, n.fret)).toBe(false);
        // A scale note inside a box's fret span is played in some box, not dropped.
        for (const gap of inSpanGaps(tonicPc, [...steps], mode === "minor")) {
          expect(fretInSomePattern(tonicPc, mode === "minor", gap.string, gap.fret)).toBe(true);
        }
      });
    }
  }

  it("leaves open E and the B-string C out of the C major boxes on purpose", () => {
    const tonic = parseNote("C")!;
    const cover = coverScale(tonic, "major", false, 12);
    const outside = cover.outsidePattern.map((n) => `${n.string}:${n.fret}`);
    expect(outside).toContain("0:0");
    expect(outside).toContain(`${B_STRING}:1`);
    expect(cover.inPattern.some((n) => n.string === B_STRING && n.fret === 1)).toBe(false);
    const full = scaleNotesOnNeck(tonic, "major", 12);
    expect(full.some((n) => n.string === 0 && n.fret === 0)).toBe(true);
    expect(full.some((n) => n.string === B_STRING && n.fret === 1)).toBe(true);
  });

  it("treats pentatonic omissions as scale choices, not missing frets", () => {
    const tonic = parseNote("A")!;
    const cover = coverScale(tonic, "minor-pentatonic", true, 12);
    const dropped = new Set(cover.patternOutsideScale.map((n) => n.interval));
    expect(dropped.size).toBeGreaterThan(0);
    for (const interval of dropped) {
      expect(SCALE_KIND_STEPS.natural).toContain(interval);
      expect(SCALE_KIND_STEPS["minor-pentatonic"]).not.toContain(interval);
    }
    for (const n of [...cover.inPattern, ...cover.outsidePattern]) {
      expect(SCALE_KIND_STEPS["minor-pentatonic"]).toContain(n.interval);
    }
  });
});

describe("barre chords in a key", () => {
  it("matches the C major E-shape and A-shape map, including open chords at fret 0", () => {
    const spots = barreSpots(key("C", "major"));
    expect(fretsOf(spots, "E", "maj")).toEqual([1, 3, 8]);
    // Open Em is fret 0; the same shape returns at fret 12.
    expect(fretsOf(spots, "E", "m")).toEqual([0, 5, 10, 12]);
    expect(fretsOf(spots, "A", "maj")).toEqual([3, 8, 10]);
    expect(fretsOf(spots, "A", "m")).toEqual([0, 5, 7, 12]);
    const names = (family: "E" | "A", quality: "maj" | "m") =>
      spots.filter((s) => s.family === family && s.quality === quality).sort((a, b) => a.fret - b.fret).map((s) => chordName(s.chord));
    expect(names("E", "maj")).toEqual(["F", "G", "C"]);
    expect(names("E", "m")).toEqual(["Em", "Am", "Dm", "Em"]);
    expect(names("A", "maj")).toEqual(["C", "F", "G"]);
    expect(names("A", "m")).toEqual(["Am", "Dm", "Em", "Am"]);
  });

  for (const mode of ["major", "minor"] as const) {
    for (const k of allKeys(mode)) {
      for (const system of mode === "minor" ? (["natural", "harmonic"] as const) : (["natural"] as const)) {
        it(`${noteName(k.tonic)} ${mode} ${system}: every barre spot is the diatonic chord at that fret`, () => {
          const chords = diatonicChords(k, { system, size: "triads" });
          const spots = barreSpots(k, system);
          expect(spots.length).toBeGreaterThan(0);
          for (const spot of spots) {
            const degree = chords[spot.degree];
            expect(chordName(spot.chord)).toBe(chordName(degree.chord));
            expect(spot.quality === "maj" || spot.quality === "m").toBe(true);
            const openPc = spot.family === "E" ? 4 : 9;
            const base = mod12(pcOf(spot.chord.root) - openPc);
            expect(spot.fret === base || (base === 0 && spot.fret === 12)).toBe(true);
            expect(pcAt(spot.rootString, spot.fret)).toBe(pcOf(spot.chord.root));
            const voicing = voicingForSpot(spot);
            expect(voicing, chordName(spot.chord)).not.toBeNull();
            expect(voicing!.frets).toEqual(barreShapeFrets(spot.family, spot.quality, spot.fret));
          }
          // Harmonic minor's V is major, so it must not keep the natural minor v shape.
          if (system === "harmonic") {
            const fifth = spots.filter((s) => s.degree === 4);
            expect(new Set(fifth.map((s) => s.quality))).toEqual(new Set(["maj"]));
          }
        });
      }
    }
  }

  it("teaches the open chord at fret 0 and the barre above it", () => {
    const f = barreSpots(key("C", "major")).find((s) => s.family === "E" && s.fret === 1)!;
    expect(learnSteps(f).join(" ")).toMatch(/fret 1/);
    expect(learnSteps(f).join(" ")).toMatch(/index finger/);
    const em = barreSpots(key("C", "major")).find((s) => s.family === "E" && s.fret === 0)!;
    expect(chordName(em.chord)).toBe("Em");
    expect(learnSteps(em).join(" ")).toMatch(/open E shape/);
  });
});

describe("CAGED forms", () => {
  for (const quality of ["maj", "m"] as const) {
    for (let pc = 0; pc < 12; pc++) {
      it(`root ${pc} ${quality}: five forms, valid notes, octave is +12`, () => {
        const forms = cagedForms({ root: commonName(pc), quality });
        const ids = new Set(forms.filter((f) => !f.octave).map((f) => f.id));
        expect([...ids].sort()).toEqual(["A", "C", "D", "E", "G"]);
        for (const form of forms) {
          expect(form.high).toBeLessThanOrEqual(15);
          expect(form.low).toBeGreaterThanOrEqual(0);
          const root = form.voicing.notes.find((n) => n.string === form.rootString);
          expect(root?.pc).toBe(pc);
          expect(root?.tone.degree).toBe("1");
          const allowed = new Set(chordTones(form.voicing.chord).map((tone) => tone.pc));
          for (const n of form.voicing.notes) expect(allowed.has(n.pc)).toBe(true);
        }
        for (const higher of forms.filter((f) => f.octave)) {
          const lower = forms.find((f) => !f.octave && f.id === higher.id)!;
          expect(higher.voicing.frets).toEqual(lower.voicing.frets.map((fret) => (fret === null ? null : fret + 12)));
        }
      });
    }
  }

  it("places C major's five forms in C-A-G-E-D order and counts pattern links from the frets", () => {
    const forms = cagedForms({ root: parseNote("C")!, quality: "maj" }).filter((f) => !f.octave);
    expect(forms.map((f) => f.id)).toEqual(["C", "A", "G", "E", "D"]);
    expect(forms.map((f) => formatFrets(f.voicing.frets))).toEqual(["x32010", "x35553", "875558", "8-10-10-9-8-8", "x-x-10-12-13-12"]);
    // Pattern boxes slide up an octave when they would cross the nut, so the
    // open shape in E major does not share the same pattern numbers as the
    // transposed C major shape. Links have to be counted, not looked up.
    const bestE = new Set<number>();
    for (const k of allKeys("major")) {
      for (const form of cagedForms({ root: k.tonic, quality: "maj" })) {
        const links = linkFormToPatterns(form, pcOf(k.tonic), false);
        for (const link of links) {
          const pattern = placePattern(link.pattern - 1, pcOf(k.tonic), false, false);
          const shared = form.voicing.notes.filter((n) => pattern.some((p) => p.string === n.string && p.fret === n.fret && p.pc === n.pc));
          expect(shared).toHaveLength(link.sharedFrets);
        }
        if (form.id === "E" && !form.octave) bestE.add(links[0]?.pattern ?? 0);
      }
    }
    expect(bestE.size).toBeGreaterThan(1);
  });

  it("draws grip notes over scale notes when both layers are on", () => {
    const chord = { root: parseNote("C")!, quality: "maj" as const };
    const form = cagedForms(chord).find((f) => f.id === "E" && !f.octave)!;
    const keyRef = key("C", "major");
    const cells = layerCells(form, chord, keyRef, "natural", new Set(["fingering", "diatonic", "pentatonic", "arpeggio", "roots"]), [form.low, form.high]);
    const grip = cells.filter((c) => c.role === "grip");
    expect(grip.length).toBe(form.voicing.notes.length);
    expect(grip.some((c) => c.finger === 1)).toBe(true);
    // A diatonic note that is not part of the grip can still appear beside it.
    expect(cells.some((c) => c.role !== "grip")).toBe(true);
  });
});

describe("practice plans", () => {
  it("keeps an E-shape to A-shape switch inside C major, including a same-fret change", () => {
    const drills = switchDrills(key("C", "major"));
    expect(drills.length).toBeGreaterThan(0);
    expect(drills.every((d) => d.from.family === "E" && d.to.family === "A")).toBe(true);
    expect(drills.some((d) => d.sameChord && d.from.degree === 0)).toBe(true);
    expect(drills.some((d) => d.jump === 0 && !d.sameChord)).toBe(true);
    const parked = drills.find((d) => d.jump === 0 && chordName(d.from.chord) === "G" && chordName(d.to.chord) === "C");
    expect(parked?.from.fret).toBe(3);
    expect(parked?.to.fret).toBe(3);
  });

  it("walks I–V–vi–IV with small fret jumps", () => {
    const pop = progressionsFor("major", "natural").find((p) => p.name === "Pop anthem")!;
    const steps = minimalPath(key("C", "major"), "natural", pop);
    expect(steps.map((s) => chordName(s.grip.chord))).toEqual(["C", "G", "Am", "F"]);
    const jumps: number[] = [];
    for (let i = 1; i < steps.length; i++) jumps.push(Math.abs(steps[i].grip.fret - steps[i - 1].grip.fret));
    expect(Math.max(...jumps)).toBeLessThanOrEqual(5);
    expect(steps[1].movement).toMatch(/Stay|fret/);
  });

  it("adds the harmonic-minor leading tone when it sits inside a pattern's fret span", () => {
    const k = key("A", "minor");
    const fifth = diatonicChords(k, { system: "harmonic" })[4];
    expect(chordName(fifth.chord)).toBe("E");
    const found = Array.from({ length: PATTERN_COUNT }, (_, i) => toneFocus(k, i, fifth, "harmonic")).some((focus) =>
      focus.targets.some((n) => n.pc === pcOf(parseNote("G#")!)),
    );
    expect(found).toBe(true);
  });

  it("highlights every chord tone inside a scale pattern and nothing else", () => {
    for (const k of allKeys("major")) {
      const chords = diatonicChords(k);
      for (let pattern = 0; pattern < PATTERN_COUNT; pattern++) {
        for (const chord of chords) {
          if (chord.chord.quality !== "maj" && chord.chord.quality !== "m") continue;
          const focus = toneFocus(k, pattern, chord);
          const tonePcs = new Set(chordTones(chord.chord).map((t) => t.pc));
          expect(new Set(focus.targets.map((t) => t.pc))).toEqual(tonePcs);
          for (const note of focus.rest) expect(tonePcs.has(note.pc)).toBe(false);
          for (const note of focus.targets) expect(pcAt(note.string, note.fret)).toBe(note.pc);
        }
      }
    }
  });
});

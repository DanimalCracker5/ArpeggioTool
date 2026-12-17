import { describe, expect, it } from "vitest";
import { arpeggioNotes, arpeggioOrder, commonTones, toneRole } from "../src/theory/arpeggio";
import { barrePositions, barreVoicing, chordsWithoutBarre, planProgression } from "../src/theory/barre";
import { CAGED_ORDER, cagedFormSet, cagedForms, cagedRegions, patternForForm } from "../src/theory/caged";
import { type Chord, chordName, chordTones } from "../src/theory/chords";
import { allPositions, degreeLabel, fretsFor, positionAt, positionsOf, spellerFor } from "../src/theory/fretboard";
import { CIRCLE, defaultKeys, diatonicChords, keyName, type KeyRef } from "../src/theory/keys";
import { mod12, noteName, parseNote, pcOf } from "../src/theory/notes";
import { parseNumeral, PROGRESSION_PRESETS, resolveNumeral, resolvePreset } from "../src/theory/numerals";
import { fullScaleOnNeck, hasPatterns, openPositionPattern, PATTERN_COUNT, practiceOrder, scalePattern, scalePatternOnNeck } from "../src/theory/scalePatterns";
import { homeScale, SCALE_ORDER, scaleAtDepth, scaleName, scalePcs, scalesForKey, spellScale } from "../src/theory/scales";
import { analyzeVoicing } from "../src/voicings/validate";
import { beginnerChoice } from "../src/voicings/generate";
import { TUNING } from "../src/voicings/guitar";

const key = (tonic: string, mode: "major" | "minor"): KeyRef => ({ tonic: parseNote(tonic)!, mode });
const names = (cs: { chord: Chord }[]) => cs.map((c) => chordName(c.chord));

describe("fretboard math", () => {
  it("includes fret 0 on all six strings", () => {
    const open = allPositions(0, 0);
    expect(open.map((p) => noteName(spellerFor(null)(p.pc)))).toEqual(["E", "A", "D", "G", "B", "E"]);
  });

  it("puts C on the 1st fret of the B string", () => {
    expect(positionAt(4, 1).pc).toBe(0);
    expect(noteName(spellerFor(key("C", "major"))(positionAt(4, 1).pc))).toBe("C");
  });

  it("repeats every 12 frets", () => {
    for (let s = 0; s < 6; s++) for (let f = 0; f <= 10; f++) expect(positionAt(s, f + 12).pc).toBe(positionAt(s, f).pc);
    expect(fretsFor(0, 4, 22)).toEqual([1, 13]);
    expect(fretsFor(4, 0, 22)).toEqual([0, 12]);
  });

  it("shows every C in a full C major view, open strings included", () => {
    const cMajor = scalePcs({ root: parseNote("C")!, type: "major" });
    const cs = positionsOf([0], 0, 15).map((p) => `${p.string}-${p.fret}`);
    expect(cs).toEqual(["0-8", "1-3", "1-15", "2-10", "3-5", "4-1", "4-13", "5-8"]);
    const shown = positionsOf(cMajor, 0, 15).map((p) => `${p.string}-${p.fret}`);
    for (const c of cs) expect(shown).toContain(c);
    // Every open string is in C major.
    for (let s = 0; s < 6; s++) expect(shown).toContain(`${s}-0`);
    const pent = fullScaleOnNeck({ root: parseNote("C")!, type: "majorPentatonic" }, 0, 15);
    for (const c of cs) expect(pent.map((p) => `${p.string}-${p.fret}`)).toContain(c);
  });

  it("spells notes the way the key writes them", () => {
    expect(noteName(spellerFor(key("F", "major"))(10))).toBe("B♭");
    expect(noteName(spellerFor(key("E", "major"))(8))).toBe("G♯");
    expect(noteName(spellerFor(key("F♯", "major"))(5))).toBe("E♯");
    expect(noteName(spellerFor(key("E♭", "minor"))(11))).toBe("C♭");
    // Outside the key, flat keys use flats.
    expect(noteName(spellerFor(key("F", "major"))(1))).toBe("D♭");
    expect(degreeLabel(3, 0)).toBe("♭3");
  });
});

describe("scale types", () => {
  it("spells scales from the root", () => {
    const spell = (root: string, type: (typeof SCALE_ORDER)[number]) => spellScale({ root: parseNote(root)!, type }).map((n) => noteName(n.note)).join(" ");
    expect(spell("A", "blues")).toBe("A C D E♭ E G");
    expect(spell("C", "majorPentatonic")).toBe("C D E G A");
    expect(spell("E", "minorPentatonic")).toBe("E G A B D");
    expect(spell("D", "dorian")).toBe("D E F G A B C");
    expect(spell("G", "mixolydian")).toBe("G A B C D E F");
    expect(spell("C", "majorBlues")).toBe("C D E♭ E G A");
    expect(spell("A", "harmonicMinor")).toBe("A B C D E F G♯");
    expect(scaleName({ root: parseNote("A")!, type: "minorPentatonic" })).toBe("A minor pentatonic");
  });

  it("suggests scales that fit every key", () => {
    for (const k of defaultKeys()) {
      const list = scalesForKey(k);
      expect(list.length).toBeGreaterThan(3);
      // The first suggestion is the key's own scale.
      expect(scalePcs(list[0].scale).sort()).toEqual([...new Set(diatonicChords(k).map((d) => pcOf(d.chord.root)))].sort());
    }
    expect(scalesForKey(key("C", "major")).map((s) => scaleName(s.scale))).toContain("A minor pentatonic");
  });
});

describe("scale patterns for every scale type and root", () => {
  const roots = CIRCLE.map((c) => c.major);
  for (const type of SCALE_ORDER) {
    it(`${type}: patterns are playable, in the scale, and cover the neck`, () => {
      for (const root of roots) {
        const scale = { root, type };
        const pcs = new Set(scalePcs(scale));
        if (!hasPatterns(scale)) {
          expect(scalePattern(scale, 0)).toBeNull();
          continue;
        }
        const covered = new Set<string>();
        for (let i = 0; i < PATTERN_COUNT; i++) {
          const shape = scalePattern(scale, i)!;
          expect(shape).not.toBeNull();
          expect(shape.from).toBeGreaterThanOrEqual(0);
          // The lowest complete copy: moving it down an octave would cross the nut.
          expect(shape.from).toBeLessThan(12);
          expect(shape.to - shape.from).toBeLessThanOrEqual(5);
          for (const n of shape.notes) {
            expect(pcs.has(n.pc)).toBe(true);
            expect(mod12(TUNING[n.string].midi + n.fret)).toBe(n.pc);
            expect(n.finger).toBeGreaterThanOrEqual(n.fret === 0 ? 0 : 1);
            expect(n.finger).toBeLessThanOrEqual(4);
          }
          // Every string has at least one note in each box.
          expect(new Set(shape.notes.map((n) => n.string)).size).toBe(6);
          for (const n of scalePatternOnNeck(scale, i, 0, 15)) covered.add(`${n.string}-${n.fret}`);
        }
        // Non-blue notes: the five boxes together cover every scale note from the nut to fret 15.
        const bluePcs = new Set(spellScale(scale).filter((n) => n.label === "♭5" || (type === "majorBlues" && n.label === "♭3")).map((n) => n.pc));
        for (const p of positionsOf(pcs, 0, 15)) {
          if (bluePcs.has(p.pc)) continue;
          expect(covered, `${noteName(root)} ${type} string ${p.string} fret ${p.fret}`).toContain(`${p.string}-${p.fret}`);
        }
      }
    });
  }

  it("starts a key on minor pentatonic and can fill that box out to the full scale", () => {
    expect(scaleName(homeScale(scalesForKey(key("C", "major"))))).toBe("A minor pentatonic");
    expect(scaleName(homeScale(scalesForKey(key("A", "minor"))))).toBe("A minor pentatonic");
    expect(scaleName(homeScale(scalesForKey(key("B", "minor"))))).toBe("B minor pentatonic");
    const pent = { root: parseNote("A")!, type: "minorPentatonic" as const };
    const full = scaleAtDepth(pent, "full");
    expect(scaleName(full)).toBe("A natural minor");
    const box = scalePattern(full, 0)!;
    expect(box.from).toBe(4);
    expect(box.to).toBe(8);
    expect(scaleAtDepth(full, "pentatonic").type).toBe("minorPentatonic");
    expect(scaleAtDepth({ root: pent.root, type: "blues" }, "pentatonic").type).toBe("blues");
    expect(scaleAtDepth({ root: pent.root, type: "harmonicMinor" }, "full").type).toBe("harmonicMinor");
    const first = scalePattern(pent, 0)!;
    const second = scalePattern(pent, 1)!;
    const fifth = scalePattern(pent, 4)!;
    expect(second.from).toBeLessThanOrEqual(first.to + 1);
    expect(fifth.to).toBeLessThanOrEqual(first.from);
  });

  it("A minor pentatonic pattern 1 is the classic box at fret 5", () => {
    const shape = scalePattern({ root: parseNote("A")!, type: "minorPentatonic" }, 0)!;
    expect(shape.notes.map((n) => `${n.string}:${n.fret}`)).toEqual(["0:5", "0:8", "1:5", "1:7", "2:5", "2:7", "3:5", "3:7", "4:5", "4:8", "5:5", "5:8"]);
    expect(shape.position).toBe(5);
    expect(shape.notes.filter((n) => n.isRoot).map((n) => `${n.string}:${n.fret}`)).toEqual(["0:5", "2:7", "5:5"]);
    // Index on fret 5, ring on 7, little finger on 8.
    expect(shape.notes.map((n) => n.finger)).toEqual([1, 4, 1, 3, 1, 3, 1, 3, 1, 4, 1, 4]);
  });

  it("E minor pentatonic pattern 1 is an open-position shape", () => {
    const shape = scalePattern({ root: parseNote("E")!, type: "minorPentatonic" }, 0)!;
    expect(shape.from).toBe(0);
    expect(shape.notes.filter((n) => n.fret === 0)).toHaveLength(6);
  });

  it("adds the blue note inside the box", () => {
    const blues = scalePattern({ root: parseNote("A")!, type: "blues" }, 0)!;
    expect(blues.notes.filter((n) => n.blue).map((n) => `${n.string}:${n.fret}`)).toEqual(["1:6", "3:8"]);
  });

  it("open position uses open strings and stays below fret 5", () => {
    const g = openPositionPattern({ root: parseNote("G")!, type: "major" });
    expect(g.notes.every((n) => n.fret <= 4)).toBe(true);
    expect(g.notes.filter((n) => n.fret === 0)).toHaveLength(6);
    const order = practiceOrder(g.notes, "up");
    for (let i = 1; i < order.length; i++) expect(order[i].midi).toBeGreaterThan(order[i - 1].midi);
  });
});

describe("barre chord explorer", () => {
  const spots = (k: KeyRef, shape: "E" | "A", quality: "maj" | "m") =>
    barrePositions(k)
      .filter((p) => p.shape === shape && p.quality === quality)
      .map((p) => `${p.fret}:${chordName(p.chord)}`);

  for (const k of [key("C", "major"), key("A", "minor")]) {
    it(`${keyName(k)} matches the worked example`, () => {
      expect(spots(k, "E", "maj")).toEqual(["1:F", "3:G", "8:C"]);
      expect(spots(k, "E", "m")).toEqual(["0:Em", "5:Am", "10:Dm", "12:Em"]);
      expect(spots(k, "A", "maj")).toEqual(["3:C", "8:F", "10:G"]);
      expect(spots(k, "A", "m")).toEqual(["0:Am", "5:Dm", "7:Em", "12:Am"]);
    });
  }

  it("F at fret 1 is 133211 and lifting the middle finger makes Fm 133111", () => {
    const f = barreVoicing({ root: parseNote("F")!, quality: "maj" }, "E", 1)!;
    expect(f.frets).toEqual([1, 3, 3, 2, 1, 1]);
    expect(f.fingers).toEqual([1, 3, 4, 2, 1, 1]);
    const fm = barreVoicing({ root: parseNote("F")!, quality: "m" }, "E", 1)!;
    expect(fm.frets).toEqual([1, 3, 3, 1, 1, 1]);
  });

  for (const k of defaultKeys()) {
    it(`${keyName(k)}: every position is a verified chord with its root on the right string`, () => {
      const list = barrePositions(k, 15);
      expect(list.length).toBeGreaterThanOrEqual(12);
      for (const p of list) {
        expect(analyzeVoicing(p.voicing.frets, p.voicing.fingers, p.chord).ok).toBe(true);
        const rootString = p.shape === "E" ? 0 : 1;
        expect(mod12(TUNING[rootString].midi + p.fret)).toBe(pcOf(p.chord.root));
        expect(p.voicing.inversion).toBe("root");
        // Octave repeat: a low position has a copy 12 frets up when it fits on the neck.
        if (p.fret + 12 + 2 <= 15) expect(list.some((q) => q.shape === p.shape && q.fret === p.fret + 12 && q.degree === p.degree)).toBe(true);
      }
      // Six of the seven chords have shapes; the diminished one is reported instead.
      expect(new Set(list.map((p) => p.degree)).size).toBe(6);
      expect(chordsWithoutBarre(k)).toHaveLength(1);
    });
  }

  it("plans I–IV–V with little hand movement by mixing shapes", () => {
    const k = key("C", "major");
    const chords = ["C", "F", "G"].map((r) => ({ root: parseNote(r)!, quality: "maj" as const }));
    const mixed = planProgression(chords, k, { allowOpen: false })!;
    const eOnly = planProgression(chords, k, { only: "E", allowOpen: false })!;
    expect(mixed.movement).toBeLessThanOrEqual(eOnly.movement);
    expect(mixed.movement).toBeLessThanOrEqual(4);
    expect(mixed.steps.map((s) => chordName(s.chord))).toEqual(["C", "F", "G"]);
  });
});

describe("CAGED", () => {
  for (const root of CIRCLE.map((c) => c.major)) {
    it(`${noteName(root)} major: five verified forms in C-A-G-E-D order`, () => {
      const chord: Chord = { root, quality: "maj" };
      const set = cagedFormSet(chord);
      expect(set.map((f) => f.letter).sort()).toEqual([...CAGED_ORDER].sort());
      for (const f of set) {
        expect(f.voicing, `${f.letter} form`).not.toBeNull();
        expect(f.voicing!.inversion).toBe("root");
        expect(mod12(TUNING[f.rootString].midi + f.rootFret)).toBe(pcOf(root));
      }
      // Going up the neck the letters follow the cycle C→A→G→E→D→C.
      const letters = cagedForms(chord).map((f) => f.letter);
      for (let i = 1; i < letters.length; i++) {
        const prev = CAGED_ORDER.indexOf(letters[i - 1]);
        expect(letters[i]).toBe(CAGED_ORDER[(prev + 1) % 5]);
      }
    });

    it(`${noteName(root)} minor: practical forms are verified, the G form is an outline`, () => {
      const set = cagedFormSet({ root, quality: "m" });
      for (const f of set) {
        if (f.practicality === "outline") {
          expect(f.voicing).toBeNull();
          // The outline is still made only of chord tones.
          const pcs = chordTones({ root, quality: "m" }).map((t) => t.pc);
          for (const [s, fr] of f.frets.entries()) if (fr !== null) expect(pcs).toContain(mod12(TUNING[s].midi + fr));
        } else expect(f.voicing, `${f.letter} minor form`).not.toBeNull();
      }
      expect(set.find((f) => f.letter === "G")!.practicality).toBe("outline");
      expect(set.find((f) => f.letter === "E")!.practicality).toBe("full");
    });
  }

  it("open C, A, G, E and D chords are the forms at the nut", () => {
    const at = (r: string, letter: string) => cagedFormSet({ root: parseNote(r)!, quality: "maj" }).find((f) => f.letter === letter)!.frets;
    expect(at("C", "C")).toEqual([null, 3, 2, 0, 1, 0]);
    expect(at("A", "A")).toEqual([null, 0, 2, 2, 2, 0]);
    expect(at("G", "G")).toEqual([3, 2, 0, 0, 0, 3]);
    expect(at("E", "E")).toEqual([0, 2, 2, 1, 0, 0]);
    expect(at("D", "D")).toEqual([null, null, 0, 2, 3, 2]);
  });

  it("an E-shaped Am at fret 5 sits fully inside A minor pentatonic pattern 1", () => {
    const am: Chord = { root: parseNote("A")!, quality: "m" };
    const e = cagedFormSet(am).find((f) => f.letter === "E")!;
    expect(e.rootFret).toBe(5);
    const match = patternForForm(e, am)!;
    expect(match.pattern).toBe(0);
    expect(match.inside).toBe(match.total);
  });

  it("measures pattern overlap instead of assuming it", () => {
    for (const root of CIRCLE.map((c) => c.major)) {
      for (const quality of ["maj", "m"] as const) {
        const chord: Chord = { root, quality };
        for (const f of cagedFormSet(chord)) {
          const m = patternForForm(f, chord)!;
          expect(m.inside).toBeLessThanOrEqual(m.total);
          expect(m.inside).toBeGreaterThan(0);
        }
      }
    }
  });

  it("regions cover five windows that include each form's root", () => {
    const regions = cagedRegions({ root: parseNote("C")!, quality: "maj7" });
    expect(regions).toHaveLength(5);
    for (const r of regions) expect(r.rootFret).toBeGreaterThanOrEqual(r.from);
  });
});

describe("arpeggios", () => {
  it("lays out only chord tones, colored by role", () => {
    const chord: Chord = { root: parseNote("C")!, quality: "maj7" };
    const notes = arpeggioNotes(chord, 0, 15);
    const pcs = chordTones(chord).map((t) => t.pc);
    for (const n of notes) expect(pcs).toContain(n.pc);
    expect(new Set(notes.map((n) => n.role))).toEqual(new Set(["root", "third", "fifth", "seventh"]));
    expect(toneRole("9")).toBe("ext");
    const order = arpeggioOrder(notes.filter((n) => n.fret >= 7 && n.fret <= 10), "updown");
    expect(order[0].midi).toBe(order[order.length - 1].midi);
  });

  it("finds tones shared between chords", () => {
    expect(commonTones({ root: parseNote("C")!, quality: "maj" }, { root: parseNote("A")!, quality: "m" }).sort()).toEqual([0, 4]);
  });
});

describe("Roman numeral progressions", () => {
  it("parses numerals", () => {
    expect(parseNumeral("V7")!.quality).toBe("7");
    expect(parseNumeral("ii7")!.quality).toBe("m7");
    expect(parseNumeral("vii°")!.quality).toBe("dim");
    expect(parseNumeral("♭VII")).toMatchObject({ degree: 6, shift: -1, quality: "maj" });
    expect(parseNumeral("X")).toBeNull();
  });

  it("transposes into any key", () => {
    const pop = PROGRESSION_PRESETS.find((p) => p.id === "I-V-vi-IV")!;
    expect(names(resolvePreset(pop, key("G", "major"))!)).toEqual(["G", "D", "Em", "C"]);
    expect(names(resolvePreset(pop, key("E♭", "major"))!)).toEqual(["E♭", "B♭", "Cm", "A♭"]);
    expect(chordName(resolveNumeral("♭VII", key("C", "major"))!)).toBe("B♭");
    const blues = PROGRESSION_PRESETS.find((p) => p.id === "12-bar-blues")!;
    expect(names(resolvePreset(blues, key("A", "major"))!)).toEqual(["A7", "A7", "A7", "A7", "D7", "D7", "A7", "A7", "E7", "D7", "A7", "E7"]);
    const epic = PROGRESSION_PRESETS.find((p) => p.id === "i-VI-III-VII")!;
    expect(names(resolvePreset(epic, key("A", "minor"))!)).toEqual(["Am", "F", "C", "G"]);
    expect(names(resolvePreset(PROGRESSION_PRESETS.find((p) => p.id === "i-iv-V")!, key("A", "minor"))!)).toEqual(["Am", "Dm", "E", "Am"]);
  });

  it("every preset resolves to playable chords in every key of its mode", () => {
    for (const k of defaultKeys()) {
      for (const preset of PROGRESSION_PRESETS.filter((p) => p.mode === k.mode)) {
        const steps = resolvePreset(preset, k)!;
        expect(steps).not.toBeNull();
        for (const st of steps) expect(beginnerChoice(st.chord, chordName(st.chord)).primary, `${preset.name} in ${keyName(k)}: ${chordName(st.chord)}`).not.toBeNull();
      }
    }
  });

  it("diatonic presets match the key's own chords", () => {
    for (const k of defaultKeys()) {
      const diatonic = diatonicChords(k).map((d) => chordName(d.chord));
      const plain = k.mode === "major" ? ["I", "ii", "iii", "IV", "V", "vi", "vii°"] : ["i", "ii°", "III", "iv", "v", "VI", "VII"];
      expect(plain.map((n) => chordName(resolveNumeral(n, k)!))).toEqual(diatonic);
    }
  });
});

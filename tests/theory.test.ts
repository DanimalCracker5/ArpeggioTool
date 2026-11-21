import { describe, expect, it } from "vitest";
import { chordName, chordTones, parseChordQuery, QUALITIES } from "../src/theory/chords";
import { noteName, parseNote, pcOf } from "../src/theory/notes";
import {
  allKeys,
  CIRCLE,
  circleIndex,
  defaultKeys,
  diatonicChords,
  enharmonicKey,
  keyName,
  keySignature,
  type KeyRef,
  relativeKey,
  rotationFor,
  scaleFor,
} from "../src/theory/keys";

const key = (tonic: string, mode: "major" | "minor"): KeyRef => ({ tonic: parseNote(tonic)!, mode });
const names = (k: KeyRef, opts?: Parameters<typeof diatonicChords>[1]) =>
  diatonicChords(k, opts).map((d) => chordName(d.chord));
const numerals = (k: KeyRef, opts?: Parameters<typeof diatonicChords>[1]) =>
  diatonicChords(k, opts).map((d) => d.numeral);

describe("notes", () => {
  it("parses and prints spelled notes", () => {
    expect(noteName(parseNote("F#")!)).toBe("F♯");
    expect(noteName(parseNote("Bb")!)).toBe("B♭");
    expect(noteName(parseNote("C##")!)).toBe("C𝄪");
    expect(pcOf(parseNote("E#")!)).toBe(5);
    expect(pcOf(parseNote("Cb")!)).toBe(11);
    expect(parseNote("H")).toBeNull();
  });
});

describe("keys", () => {
  it("has 12 major and 12 minor default keys", () => {
    const keys = defaultKeys();
    expect(keys).toHaveLength(24);
    expect(new Set(keys.filter((k) => k.mode === "major").map((k) => pcOf(k.tonic))).size).toBe(12);
    expect(new Set(keys.filter((k) => k.mode === "minor").map((k) => pcOf(k.tonic))).size).toBe(12);
  });

  it("orders the circle by fifths", () => {
    CIRCLE.forEach((slot, i) => {
      const next = CIRCLE[(i + 1) % 12];
      expect((pcOf(next.major) - pcOf(slot.major) + 12) % 12).toBe(7);
      expect((pcOf(slot.major) - pcOf(slot.minor) + 12) % 12).toBe(3);
    });
  });

  for (const mode of ["major", "minor"] as const) {
    for (const k of allKeys(mode)) {
      it(`${keyName(k)}: one letter per degree and correct steps`, () => {
        const scale = scaleFor(k);
        expect(new Set(scale.map((n) => n.letter)).size).toBe(7);
        const steps = scale.map((n) => (pcOf(n) - pcOf(k.tonic) + 12) % 12);
        expect(steps).toEqual(mode === "major" ? [0, 2, 4, 5, 7, 9, 11] : [0, 2, 3, 5, 7, 8, 10]);
        // No double accidentals in a real key signature.
        expect(scale.every((n) => Math.abs(n.acc) <= 1)).toBe(true);
      });

      it(`${keyName(k)}: diatonic triads follow the ${mode} pattern`, () => {
        const chords = diatonicChords(k);
        const qualities = chords.map((d) => d.chord.quality);
        expect(qualities).toEqual(
          mode === "major" ? ["maj", "m", "m", "maj", "maj", "m", "dim"] : ["m", "dim", "maj", "m", "m", "maj", "maj"],
        );
        expect(numerals(k)).toEqual(
          mode === "major" ? ["I", "ii", "iii", "IV", "V", "vi", "vii°"] : ["i", "ii°", "III", "iv", "v", "VI", "VII"],
        );
        // Every chord tone, as spelled, is a note of the scale.
        const scale = scaleFor(k).map(noteName);
        for (const d of chords) {
          for (const t of chordTones(d.chord)) expect(scale).toContain(noteName(t.note));
          expect(d.notes.map(noteName)).toEqual(chordTones(d.chord).map((t) => noteName(t.note)));
        }
      });

      it(`${keyName(k)}: key signature matches its circle position`, () => {
        const sig = keySignature(k);
        const i = circleIndex(k);
        const expected = i <= 6 ? i : 12 - i;
        const count = sig.sharps + sig.flats;
        // F♯/G♭ (6) and the alternate spellings sit either side of the circle.
        if (count !== expected) {
          expect(sig.flats + sig.sharps).toBe(12 - expected);
        } else {
          expect(count).toBe(expected);
        }
        expect(sig.sharps === 0 || sig.flats === 0).toBe(true);
      });
    }
  }

  it("spells B natural minor exactly as the brief", () => {
    const rows = diatonicChords(key("B", "minor")).map((d) => [d.numeral, chordName(d.chord), d.notes.map(noteName).join(", ")]);
    expect(rows).toEqual([
      ["i", "Bm", "B, D, F♯"],
      ["ii°", "C♯dim", "C♯, E, G"],
      ["III", "D", "D, F♯, A"],
      ["iv", "Em", "E, G, B"],
      ["v", "F♯m", "F♯, A, C♯"],
      ["VI", "G", "G, B, D"],
      ["VII", "A", "A, C♯, E"],
    ]);
  });

  it("uses correct enharmonic spelling in sharp and flat keys", () => {
    expect(names(key("C", "major"))).toEqual(["C", "Dm", "Em", "F", "G", "Am", "Bdim"]);
    expect(names(key("F#", "major"))).toEqual(["F♯", "G♯m", "A♯m", "B", "C♯", "D♯m", "E♯dim"]);
    expect(names(key("Gb", "major"))).toEqual(["G♭", "A♭m", "B♭m", "C♭", "D♭", "E♭m", "Fdim"]);
    expect(names(key("D#", "minor"))).toEqual(["D♯m", "E♯dim", "F♯", "G♯m", "A♯m", "B", "C♯"]);
    expect(names(key("Eb", "minor"))).toEqual(["E♭m", "Fdim", "G♭", "A♭m", "B♭m", "C♭", "D♭"]);
    expect(names(key("Bb", "minor"))).toEqual(["B♭m", "Cdim", "D♭", "E♭m", "Fm", "G♭", "A♭"]);
    expect(names(key("Db", "major"))).toEqual(["D♭", "E♭m", "Fm", "G♭", "A♭", "B♭m", "Cdim"]);
    expect(scaleFor(key("C#", "major")).map(noteName).join(" ")).toBe("C♯ D♯ E♯ F♯ G♯ A♯ B♯");
  });

  it("builds harmonic minor as a separate, labeled system", () => {
    const k = key("A", "minor");
    expect(scaleFor(k, "harmonic").map(noteName)).toEqual(["A", "B", "C", "D", "E", "F", "G♯"]);
    expect(names(k, { system: "harmonic" })).toEqual(["Am", "Bdim", "Caug", "Dm", "E", "F", "G♯dim"]);
    expect(numerals(k, { system: "harmonic" })).toEqual(["i", "ii°", "III+", "iv", "V", "VI", "vii°"]);
    // Natural minor stays untouched unless asked for.
    expect(names(k)).toEqual(["Am", "Bdim", "C", "Dm", "Em", "F", "G"]);
    // Double sharps are spelled correctly where harmonic minor needs them.
    expect(scaleFor(key("D#", "minor"), "harmonic").map(noteName)[6]).toBe("C𝄪");
  });

  it("builds diatonic seventh chords", () => {
    expect(names(key("C", "major"), { size: "sevenths" })).toEqual(["Cmaj7", "Dm7", "Em7", "Fmaj7", "G7", "Am7", "Bm7♭5"]);
    expect(numerals(key("C", "major"), { size: "sevenths" })).toEqual(["Imaj7", "ii7", "iii7", "IVmaj7", "V7", "vi7", "viiø7"]);
    expect(names(key("A", "minor"), { size: "sevenths", system: "harmonic" })).toEqual([
      "Am(maj7)", "Bm7♭5", "Cmaj7♯5", "Dm7", "E7", "Fmaj7", "G♯dim7",
    ]);
  });

  it("relative and enharmonic keys stay on the same circle slot", () => {
    expect(keyName(relativeKey(key("D", "major")))).toBe("B minor");
    expect(keyName(relativeKey(key("Gb", "major")))).toBe("E♭ minor");
    expect(keyName(relativeKey(key("F#", "major")))).toBe("D♯ minor");
    expect(keyName(enharmonicKey(key("F#", "major"))!)).toBe("G♭ major");
    expect(enharmonicKey(key("G", "major"))).toBeNull();
  });
});

describe("circle rotation", () => {
  it("always brings the selected slot to 12 o'clock", () => {
    let angle = 0;
    const visits = [2, 3, 11, 0, 6, 7, 5, 1, 10, 4, 8, 9, 2];
    for (const index of visits) {
      const next = rotationFor(index, angle);
      // Slot i is drawn at i*30°, so after rotating it must sit at 0° (mod 360).
      expect((((index * 30 + next) % 360) + 360) % 360).toBe(0);
      expect(Math.abs(next - angle)).toBeLessThanOrEqual(180);
      angle = next;
    }
  });

  it("selecting a minor key rotates to its own slot", () => {
    const bm = key("B", "minor");
    expect(circleIndex(bm)).toBe(2);
    expect(circleIndex(key("D", "major"))).toBe(2);
  });
});

describe("chord search parsing", () => {
  it("reads roots and qualities", () => {
    expect(parseChordQuery("Bm")).toMatchObject({ qualities: ["m", "m7", "m7b5", "m6", "mMaj7"] });
    expect(noteName(parseChordQuery("f# min7")!.root!)).toBe("F♯");
    expect(parseChordQuery("f# min7")!.qualities[0]).toBe("m7");
    expect(parseChordQuery("CM7")!.qualities).toEqual(["maj7"]);
    expect(parseChordQuery("Cm7")!.qualities[0]).toBe("m7");
    expect(parseChordQuery("dim")).toEqual({ root: null, qualities: ["dim", "dim7"] });
    expect(parseChordQuery("sus")!.qualities).toContain("sus4");
    expect(noteName(parseChordQuery("Bb")!.root!)).toBe("B♭");
    expect(parseChordQuery("Bb")!.qualities).toHaveLength(Object.keys(QUALITIES).length);
    expect(parseChordQuery("Ebmaj7")!.qualities[0]).toBe("maj7");
    expect(parseChordQuery("Bm")!.qualities).not.toContain("maj7");
    expect(parseChordQuery("zzz")).toBeNull();
  });
});

import { beforeEach, describe, expect, it } from "vitest";
import {
  defaultData,
  exportBackup,
  importBackup,
  LEGACY_STORAGE_KEY,
  loadData,
  migrateLegacy,
  sanitize,
  STORAGE_KEY,
} from "../src/state/persist";
import { matchesProgress } from "../src/state/progress";
import { actions, store } from "../src/state/store";
import { parseNote } from "../src/theory/notes";

beforeEach(() => {
  localStorage.clear();
  store.reset(defaultData());
});

describe("saved data", () => {
  it("round-trips through export and import", () => {
    const data = defaultData();
    data.progress = { "11:m": 3, "7:maj": 5 };
    data.shapeProgress = { "11:m@x24432": 2 };
    data.favorites = ["11:m"];
    data.key = "G-major";
    const restored = importBackup(exportBackup(data));
    expect(restored).toEqual(data);
  });

  it("rejects files that are not backups and drops bad fields", () => {
    expect(importBackup("not json")).toBeNull();
    expect(importBackup(JSON.stringify({ hello: 1 }))).toBeNull();
    const cleaned = sanitize({
      key: "H-major",
      progress: { "11:m": 9, "4:maj": 4, "99:m": 2, "3:nope": 1 },
      favorites: ["11:m", "bad", 4],
      settings: { theme: "neon", positions: "all" },
    });
    expect(cleaned.key).toBe("B-minor");
    expect(cleaned.progress).toEqual({ "4:maj": 4 });
    expect(cleaned.favorites).toEqual(["11:m"]);
    expect(cleaned.settings.theme).toBe("dark");
    expect(cleaned.settings.positions).toBe("all");
  });

  it("carries the key and solo settings over from the original app", () => {
    localStorage.setItem(
      LEGACY_STORAGE_KEY,
      JSON.stringify({ pc: 6, minor: false, capo: 2, names: false, pentatonic: true, patterns: [false, true, true, false, false] }),
    );
    const data = loadData();
    expect(data.key).toBe("Fs-major");
    expect(data.capo).toBe(2);
    expect(data.solo).toEqual({ names: false, pentatonic: true, patterns: [false, true, true, false, false] });
    expect(migrateLegacy({ pc: 11, minor: true })!.key).toBe("B-minor");
  });

  it("persists ratings and favorites per chord, not per key", () => {
    actions.setKey({ tonic: parseNote("B")!, mode: "minor" });
    actions.rate("11:m", 3);
    actions.toggleFavorite("11:m");
    actions.setKey({ tonic: parseNote("G")!, mode: "major" });
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY)!);
    expect(saved.progress["11:m"]).toBe(3);
    expect(saved.favorites).toEqual(["11:m"]);
    expect(saved.key).toBe("G-major");
    actions.rate("11:m", null);
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!).progress).toEqual({});
  });

  it("tracks recent chords, newest first, without duplicates", () => {
    const chord = (n: string) => ({ root: parseNote(n)!, quality: "maj" as const });
    actions.selectChord(chord("C"));
    actions.selectChord(chord("G"));
    actions.selectChord(chord("C"));
    expect(store.get().data.recent).toEqual(["0:maj", "7:maj"]);
  });
});

describe("progress filters", () => {
  it("buckets ratings", () => {
    expect(matchesProgress("new", undefined, false, false)).toBe(true);
    expect(matchesProgress("new", 1, false, false)).toBe(true);
    expect(matchesProgress("learning", 2, false, false)).toBe(true);
    expect(matchesProgress("learning", 3, false, false)).toBe(true);
    expect(matchesProgress("comfortable", 4, false, false)).toBe(true);
    expect(matchesProgress("mastered", 5, false, false)).toBe(true);
    expect(matchesProgress("mastered", 4, false, false)).toBe(false);
    expect(matchesProgress("favorites", undefined, true, false)).toBe(true);
    expect(matchesProgress("recent", undefined, false, true)).toBe(true);
  });
});

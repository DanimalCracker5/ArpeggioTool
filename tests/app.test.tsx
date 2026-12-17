import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { App } from "../src/App";
import { defaultData, STORAGE_KEY } from "../src/state/persist";
import { store } from "../src/state/store";

function cardNames(): string[] {
  const grid = document.querySelector(".chords .chord-grid")!;
  return [...grid.querySelectorAll(".cc-name")].map((n) => n.textContent ?? "");
}

beforeEach(() => {
  localStorage.clear();
  window.history.replaceState(null, "", "#/");
  act(() => store.reset(defaultData()));
});
afterEach(() => cleanup());

describe("key selection", () => {
  it("starts in B minor with its seven natural-minor triads", () => {
    render(<App />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("B minor");
    expect(cardNames()).toEqual(["Bm", "C♯dim", "D", "Em", "F♯m", "G", "A"]);
    // The degree row spells out major/minor/dim for every chord.
    const row = screen.getByRole("list", { name: /The 7 chords of B minor/ });
    expect(within(row).getAllByRole("button").map((b) => b.getAttribute("aria-label"))).toEqual([
      "i: Bm, minor",
      "ii°: C♯dim, dim",
      "III: D, major",
      "iv: Em, minor",
      "v: F♯m, minor",
      "VI: G, major",
      "VII: A, major",
    ]);
  });

  it("keeps the circle and the strip in sync", () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "G major" }));
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("G major");
    expect(cardNames()).toEqual(["G", "Am", "Bm", "C", "D", "Em", "F♯dim"]);

    fireEvent.click(screen.getByTitle("Key strip"));
    const strip = screen.getByRole("listbox", { name: /Keys, major/ });
    expect(within(strip).getByRole("option", { selected: true }).getAttribute("aria-label")).toBe("G major, 1♯");

    fireEvent.click(within(strip).getByRole("option", { name: "E♭ major, 3♭" }));
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("E♭ major");

    fireEvent.click(screen.getByRole("button", { name: "Minor" }));
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("E♭ minor");

    fireEvent.click(screen.getByTitle("Circle of fifths"));
    const selected = document.querySelector(".wedge.is-selected")!;
    expect(selected.getAttribute("aria-label")).toMatch(/^E♭ minor/);
    // The wheel is rotated so E♭m's slot (6) is at 12 o'clock.
    const angle = Number((document.querySelector(".circle-wheel") as SVGGElement).dataset.angle);
    expect(((((6 * 30 + angle) % 360) + 360) % 360)).toBe(0);
  });

  it("switches to harmonic minor only when asked, and labels it", () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Harmonic" }));
    expect(cardNames()).toEqual(["Bm", "C♯dim", "Daug", "Em", "F♯", "G", "A♯dim"]);
    expect(screen.getByText(/Harmonic minor \(advanced\)/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Natural minor" }));
    expect(cardNames()).toEqual(["Bm", "C♯dim", "D", "Em", "F♯m", "G", "A"]);
  });

  it("shows seventh chords on request", () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "7ths" }));
    expect(cardNames()).toEqual(["Bm7", "C♯m7♭5", "Dmaj7", "Em7", "F♯m7", "Gmaj7", "A7"]);
  });
});

describe("chord details", () => {
  it("opens a chord, rates it, saves it, and keeps it after switching keys", () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /^i, Bm, minor/ }));
    const sheet = screen.getByRole("dialog", { name: "Bm chord" });
    expect(within(sheet).getByRole("heading", { level: 2 }).textContent).toContain("Bm");
    // Beginner mode explains there is no open Bm and teaches the barre at fret 2.
    expect(within(sheet).getByText(/no open-position Bm/)).toBeTruthy();
    expect(within(sheet).getAllByRole("img", { name: /Am-shape barre\. E: muted, A: fret 2, D: fret 4, G: fret 4, B: fret 3, e: fret 2/ }).length).toBeGreaterThan(0);
    expect(within(sheet).getByText("Easier version")).toBeTruthy();

    // The arpeggio view colors every chord tone on the neck.
    fireEvent.click(within(sheet).getByRole("button", { name: "Arpeggio" }));
    expect(within(sheet).getByRole("img", { name: /Bm arpeggio: every B, D, F♯ up to fret 15/ })).toBeTruthy();
    fireEvent.click(within(sheet).getByRole("button", { name: "This shape" }));

    fireEvent.change(within(sheet).getByRole("slider", { name: "Bm proficiency" }), { target: { value: "4" } });
    expect(within(sheet).getByText("4/5 · Comfortable")).toBeTruthy();
    fireEvent.click(within(sheet).getByRole("button", { name: /Save/ }));
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY)!);
    expect(saved.progress["11:m"]).toBe(4);
    expect(saved.favorites).toContain("11:m");

    // All positions: the standard barre at fret 2 comes first.
    fireEvent.click(within(sheet).getByRole("button", { name: "All positions" }));
    expect(within(sheet).getAllByRole("img", { name: /Am-shape barre\. E: muted, A: fret 2, D: fret 4, G: fret 4, B: fret 3, e: fret 2/ }).length).toBeGreaterThan(0);
    fireEvent.click(within(sheet).getByRole("button", { name: /Triads/ }));
    expect(within(sheet).getAllByText(/Triad on/).length).toBeGreaterThan(0);

    fireEvent.click(within(sheet).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    // The pinned dock keeps the chord on screen.
    expect(screen.getByRole("complementary", { name: "Pinned chord: Bm" })).toBeTruthy();

    // Bm is iii in G major; its rating comes along.
    fireEvent.click(screen.getByRole("button", { name: "G major" }));
    expect(screen.getByRole("button", { name: /^iii, Bm, minor.*Progress 4 of 5\. Favorite\./ })).toBeTruthy();
  });
});

describe("library", () => {
  it("searches, filters to the key, and filters by progress", () => {
    render(<App />);
    // The section nav appears twice (top bar and phone bottom bar).
    fireEvent.click(screen.getAllByRole("link", { name: "Library" })[0]);
    const search = screen.getByRole("searchbox");
    fireEvent.change(search, { target: { value: "C#m7" } });
    const names = () => [...document.querySelectorAll(".library .cc-name")].map((n) => n.textContent);
    expect(names()[0]).toBe("C♯m7");
    fireEvent.change(search, { target: { value: "Db" } });
    expect(names()).toContain("D♭maj7");

    fireEvent.change(search, { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "In B minor" }));
    expect(names().slice(0, 7)).toEqual(["Bm", "C♯dim", "D", "Em", "F♯m", "G", "A"]);

    fireEvent.click(screen.getByRole("button", { name: /^Favorites/ }));
    expect(names()).toEqual([]);
    expect(screen.getByText(/No favorites yet/)).toBeTruthy();
  });
});

describe("sections", () => {
  const go = (hash: string) => {
    window.history.replaceState(null, "", hash);
    act(() => store.reset(defaultData()));
  };

  it("has four sections in the navigation, top and bottom", () => {
    render(<App />);
    for (const name of ["Library", "Explore", "Practice", "My Progress"]) expect(screen.getAllByRole("link", { name })).toHaveLength(2);
  });

  it("renders every Explore and Practice page without crashing", () => {
    const pages = ["#/explore/barre", "#/explore/scales", "#/explore/caged", "#/explore/arpeggios", "#/explore/capo", "#/explore/power", "#/practice", "#/practice/session", "#/practice/jam", "#/practice/metronome", "#/practice/tuner", "#/practice/audio"];
    for (const hash of pages) {
      go(hash);
      const { unmount } = render(<App />);
      expect(document.querySelector("main")!.textContent!.length).toBeGreaterThan(50);
      unmount();
    }
  });

  it("shows an honest empty dashboard and the data page", async () => {
    go("#/progress");
    render(<App />);
    expect(await screen.findByText("Nothing logged yet")).toBeTruthy();
    cleanup();
    go("#/progress/data");
    render(<App />);
    expect(screen.getByText(/Not set up in this copy of the app/)).toBeTruthy();
  });

  it("opens a practice exercise from a recommendation and logs the time", () => {
    go("#/practice");
    render(<App />);
    fireEvent.click(screen.getAllByRole("button", { name: "Start" })[0]);
    expect(store.get().route).toEqual({ section: "practice", sub: "session" });
    expect(screen.getByRole("button", { name: "Finish session" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Finish session" }));
    expect(screen.getByRole("button", { name: "Save session" })).toBeTruthy();
  });

  it("shows the C major barre positions from the worked example", () => {
    act(() => store.reset({ ...defaultData(), key: "C-major" }));
    window.history.replaceState(null, "", "#/explore/barre");
    act(() => store.reset({ ...defaultData(), key: "C-major" }));
    render(<App />);
    const text = document.querySelector(".barre-list")!.textContent!;
    expect(text).toMatch(/F/);
    expect(text).toMatch(/G/);
  });
});

describe("glanceable Explore references", () => {
  function openExplore(sub: string, key = "A-minor") {
    window.history.replaceState(null, "", "#/explore/" + sub);
    act(() => store.reset({ ...defaultData(), key }));
    render(<App />);
  }

  it("starts with chords visible and the optional tools collapsed", () => {
    openExplore("key");
    expect(cardNames()).toEqual(["Am", "Bdim", "C", "Dm", "Em", "F", "G"]);
    expect(document.querySelectorAll(".key-view details[open]")).toHaveLength(0);
    expect(document.querySelectorAll(".chords .chord-diagram")).toHaveLength(7);
  });

  it("shows playable named E and A shapes without selecting a dot", () => {
    openExplore("barre");
    const am = screen.getByRole("button", { name: "Am, E-shaped minor, fret 5" });
    expect(within(am).getByRole("img", { name: /E: fret 5, A: fret 7, D: fret 7, G: fret 5/ })).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "A shapes" }));
    const dm = screen.getByRole("button", { name: "Dm, A-shaped minor, fret 5" });
    expect(within(dm).getByRole("img", { name: /E: muted, A: fret 5, D: fret 7, G: fret 7, B: fret 6/ })).toBeTruthy();
    fireEvent.click(dm);
    expect(screen.getByRole("dialog", { name: "Dm barre shape" })).toBeTruthy();
  });

  it("overlays actual chord fingering onto the current pattern and keeps scale dots intact", () => {
    openExplore("scales");
    fireEvent.click(screen.getByRole("button", { name: "Simple" }));
    fireEvent.click(screen.getByRole("button", { name: "Pentatonic" }));
    const roots = screen.getByRole("button", { name: "Roots only" });
    if (roots.getAttribute("aria-pressed") === "true") fireEvent.click(roots);
    fireEvent.click(screen.getByRole("button", { name: "Pattern 1" }));
    const select = screen.getByRole("combobox", { name: "Choose a scale" });
    fireEvent.change(select, { target: { value: "1" } }); // A minor pentatonic
    const before = document.querySelectorAll(".pattern-neck .neck-mark").length;
    fireEvent.click(screen.getByRole("checkbox", { name: "Show barre chords in this position" }));
    const am = within(document.querySelector(".scale-overlay")! as HTMLElement).getByRole("button", { name: /Am E-shape/ });
    fireEvent.click(am);
    const ringed = [...document.querySelectorAll(".pattern-neck .neck-chord-ring, .pattern-neck .neck-mark.is-chord-extra")].map((el) => {
      const group = el.closest(".neck-mark")!;
      return group.getAttribute("data-string") + ":" + group.getAttribute("data-fret");
    });
    expect(ringed.sort()).toEqual(["0:5", "1:7", "2:7", "3:5", "4:5", "5:5"]);
    expect(document.querySelectorAll(".pattern-neck .neck-mark").length).toBeGreaterThanOrEqual(before);
    fireEvent.click(screen.getByRole("button", { name: "Dm A-shape, fret 5" }));
    const extra = document.querySelector(".pattern-neck .neck-mark.is-chord-extra[data-string='4'][data-fret='6']");
    expect(extra?.textContent).toContain("F");
    fireEvent.click(screen.getByRole("checkbox", { name: "Show barre chords in this position" }));
    expect(document.querySelectorAll(".neck-chord-ring, .neck-mark.is-chord-extra")).toHaveLength(0);
    expect(document.querySelectorAll(".pattern-neck .neck-mark")).toHaveLength(before);
  });

  it("opens on minor pentatonic pattern 1 and layers the full scale, roots, one note, and neighboring patterns", () => {
    openExplore("scales");
    fireEvent.click(screen.getByRole("button", { name: "Simple" }));
    fireEvent.click(screen.getByRole("button", { name: "Pentatonic" }));
    const roots = screen.getByRole("button", { name: "Roots only" });
    if (roots.getAttribute("aria-pressed") === "true") fireEvent.click(roots);
    fireEvent.click(screen.getByRole("button", { name: "Pattern 1" }));
    const select = screen.getByRole("combobox", { name: "Choose a scale" });
    fireEvent.change(select, { target: { value: "1" } });
    expect(screen.getByRole("combobox", { name: "Choose a scale" })).toHaveProperty("value", "1");
    expect(document.querySelector(".neck-caption")!.textContent).toMatch(/A minor pentatonic/);
    expect(document.querySelector(".neck-caption")!.textContent).toMatch(/frets 5–8/);
    expect(document.querySelector(".pattern-neck")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Full scale" }));
    expect(document.querySelector(".neck-caption")!.textContent).toMatch(/A natural minor/);
    expect(document.querySelector(".neck-caption")!.textContent).toMatch(/frets 4–8/);
    expect(document.body.textContent).toMatch(/Same notes as C major/);

    fireEvent.click(screen.getByRole("button", { name: "Pentatonic" }));
    fireEvent.click(screen.getByRole("button", { name: "Roots only" }));
    expect([...document.querySelectorAll(".pattern-neck .neck-mark")].map((el) => `${el.getAttribute("data-string")}:${el.getAttribute("data-fret")}`).sort()).toEqual(["0:5", "2:7", "5:5"]);
    fireEvent.click(screen.getByRole("button", { name: "Roots only" }));

    fireEvent.click(screen.getByRole("button", { name: "Advanced" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Show barre chords in this position" }));
    fireEvent.click(screen.getByRole("button", { name: "One note" }));
    fireEvent.click(screen.getByRole("button", { name: "Note E" }));
    const spots = (root: ParentNode) => [...root.querySelectorAll(".neck-mark")].map((el) => `${el.getAttribute("data-string")}:${el.getAttribute("data-fret")}`).sort();
    expect(spots(document.querySelector(".pattern-neck")!)).toEqual(["1:7", "4:5"]);
    fireEvent.click(screen.getByRole("checkbox", { name: "Show barre chords in this position" }));

    fireEvent.click(screen.getByRole("button", { name: "One degree" }));
    fireEvent.click(screen.getByRole("button", { name: "Degree ♭7" }));
    expect(spots(document.querySelector(".pattern-neck")!)).toEqual(["2:5", "4:8"]);

    fireEvent.click(screen.getByRole("button", { name: "All notes" }));
    fireEvent.click(screen.getByRole("button", { name: "Several" }));
    const several = document.querySelector(".neck-caption")!.textContent!;
    expect(several).toMatch(/Pattern 1 and Pattern 2/);
    expect(several).toMatch(/frets 5–/);
    const end = Number(several.match(/frets 5–(\d+)/)![1]);
    expect(end).toBeGreaterThan(8);

    fireEvent.click(screen.getByRole("button", { name: "Pattern 5" }));
    expect(document.querySelector(".neck-caption")!.textContent).toMatch(/Pattern 5/);
    fireEvent.click(screen.getByRole("button", { name: "Simple" }));
    expect(document.querySelector(".neck-caption")!.textContent).toMatch(/Pattern 1/);
    expect(screen.queryByRole("button", { name: "Several" })).toBeNull();
  });
});

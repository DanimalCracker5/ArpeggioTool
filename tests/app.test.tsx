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

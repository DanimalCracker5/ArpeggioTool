import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { App } from "../src/App";
import { defaultData } from "../src/state/persist";
import { store } from "../src/state/store";

beforeEach(() => {
  localStorage.clear();
  store.reset(defaultData());
});
afterEach(() => cleanup());

function openKey(name: string) {
  fireEvent.click(screen.getByRole("button", { name }));
}

describe("neck explorers", () => {
  it("keeps barre chords, scales, CAGED, and practice on the same key", () => {
    render(<App />);
    openKey("C major");

    fireEvent.click(screen.getByRole("tab", { name: "Barre" }));
    const fret1 = screen.getByRole("button", { name: "F, IV, E shape, fret 1" });
    fireEvent.click(fret1);
    expect(screen.getByText(/Lay your index finger across/)).toBeTruthy();
    // Open Em is fret 0, and the same shape returns at fret 12.
    expect(screen.getByRole("button", { name: "Em, iii, E shape, open chord" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Em, iii, E shape, fret 12" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Am, vi, A shape, open chord" })).toBeTruthy();

    fireEvent.click(screen.getByRole("tab", { name: "Scales" }));
    expect(screen.getByText(/Pattern 1 of 5/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Next pattern" }));
    expect(screen.getByText(/Pattern 2 of 5/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Previous pattern" }));
    expect(screen.getByText(/Pattern 1 of 5/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Full neck" }));
    expect(screen.getByRole("img", { name: /every note from the open strings through fret 12/ })).toBeTruthy();

    fireEvent.click(screen.getByRole("tab", { name: "CAGED" }));
    const forms = screen.getByRole("group", { name: "Five CAGED forms" });
    expect(within(forms).getAllByRole("button", { name: /C shape/ }).length).toBeGreaterThan(0);
    expect(within(forms).getAllByRole("button").length).toBeGreaterThanOrEqual(5);

    fireEvent.click(screen.getByRole("tab", { name: "Practice" }));
    expect(screen.getByRole("button", { name: /Learn one barre shape/ })).toBeTruthy();
    expect(screen.getByText(/Change the key above and these drills move with it/)).toBeTruthy();

    openKey("G major");
    fireEvent.click(screen.getByRole("tab", { name: "Barre" }));
    expect(screen.getByRole("button", { name: "G, I, E shape, fret 3" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "F, IV, E shape, fret 1" })).toBeNull();
  });

  it("shows the whole scale from the tuning when Full neck is on in Arpeggios", () => {
    render(<App />);
    openKey("C major");
    fireEvent.click(screen.getByRole("tab", { name: "Arpeggios" }));
    fireEvent.click(screen.getByRole("button", { name: "Full neck" }));
    expect(screen.getByRole("img", { name: /full scale, including open strings/ })).toBeTruthy();
  });
});
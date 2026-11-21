/**
 * Power-chord positions and the "what key is this power chord?" lookup
 * (carried over from the original app).
 */

import { mod12 } from "./notes";

export interface PowerSpot {
  string: "E" | "A";
  fret: number;
  openRoot: boolean;
}

/** Where to put the root of a power chord: the lowest non-open spot first. */
export function powerPositions(pc: number): { primary: PowerSpot; alternates: PowerSpot[] } {
  const spots: PowerSpot[] = [
    { string: "E", fret: mod12(pc - 4), openRoot: false },
    { string: "A", fret: mod12(pc - 9), openRoot: false },
  ].map((s) => ({ ...s, openRoot: s.fret === 0 }) as PowerSpot);
  const normal = spots.filter((s) => !s.openRoot).sort((a, b) => a.fret - b.fret);
  const alternates: PowerSpot[] = [];
  if (normal[1] && normal[1].fret <= 7) alternates.push(normal[1]);
  const open = spots.find((s) => s.openRoot);
  if (open) alternates.push(open);
  return { primary: normal[0], alternates };
}

/** The pitch class under a fret on the low E or A string. */
export function powerRootAt(string: "E" | "A", fret: number): number {
  return mod12((string === "E" ? 4 : 9) + fret);
}

/** Keys where a power chord on this root is the I, the IV, and the V. */
export function powerChordKeys(pc: number): { home: number; asIV: number; asV: number } {
  return { home: pc, asIV: mod12(pc - 5), asV: mod12(pc - 7) };
}

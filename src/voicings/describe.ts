/**
 * Plain-language finger placement for a verified voicing.
 */

import { TUNING } from "./guitar";
import type { Voicing } from "./generate";

const FINGER = ["", "index", "middle", "ring", "little"];

function sentence(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Short steps a player can follow: barre, then the other fingers, then open and muted strings. */
export function describeFingering(v: Voicing): string[] {
  const lines: string[] = [];
  const covered = new Set<number>();
  for (const b of v.barres) {
    for (let s = b.from; s <= b.to; s++) {
      if (v.fingers[s] === b.finger && v.frets[s] === b.fret) covered.add(s);
    }
    const count = b.to - b.from + 1;
    lines.push(sentence(`lay your ${FINGER[b.finger]} finger across ${count} strings at fret ${b.fret}.`));
  }

  const extras: string[] = [];
  v.frets.forEach((fret, s) => {
    const finger = v.fingers[s];
    if (fret === null || fret === 0 || finger === null || finger === 0 || covered.has(s)) return;
    extras.push(`${FINGER[finger]} finger on the ${TUNING[s].label} string, fret ${fret}`);
  });
  if (extras.length) lines.push(sentence(`${extras.join("; ")}.`));

  const opens = v.frets.flatMap((f, s) => (f === 0 ? [TUNING[s].label] : []));
  if (opens.length) lines.push(`Leave ${opens.join(", ")} open.`);
  const muted = v.frets.flatMap((f, s) => (f === null ? [TUNING[s].label] : []));
  if (muted.length) lines.push(`Mute ${muted.join(" and ")}.`);
  if (!lines.length) lines.push("Strum the open strings.");
  return lines;
}

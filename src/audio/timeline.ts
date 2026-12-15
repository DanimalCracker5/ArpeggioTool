/**
 * Musical time, as pure arithmetic. The transport asks these functions what
 * happens on each 16th-note tick; tests check them without any audio.
 */

export const TICKS_PER_BEAT = 4;

export interface StepLength {
  beats: number;
}

export function totalBeats(steps: readonly StepLength[]): number {
  return steps.reduce((a, s) => a + Math.max(1, Math.round(s.beats)), 0);
}

/** Which chord step a beat falls in, and how far into it. Beats past the end wrap. */
export function stepAtBeat(steps: readonly StepLength[], beat: number): { index: number; beatInStep: number; stepBeats: number } {
  const total = totalBeats(steps);
  if (!total) return { index: -1, beatInStep: 0, stepBeats: 0 };
  let b = ((beat % total) + total) % total;
  for (let i = 0; i < steps.length; i++) {
    const len = Math.max(1, Math.round(steps[i].beats));
    if (b < len) return { index: i, beatInStep: b, stepBeats: len };
    b -= len;
  }
  return { index: steps.length - 1, beatInStep: 0, stepBeats: 1 };
}

/** First beat of each step. */
export function stepStarts(steps: readonly StepLength[]): number[] {
  const out: number[] = [];
  let b = 0;
  for (const s of steps) {
    out.push(b);
    b += Math.max(1, Math.round(s.beats));
  }
  return out;
}

export function secondsPerBeat(bpm: number): number {
  return 60 / bpm;
}

/** Swing: the off-beat 8th lands at 2/3 of the beat instead of 1/2. */
export function tickOffset(tick: number, bpm: number, swing: boolean): number {
  if (!swing) return 0;
  const inBeat = ((tick % TICKS_PER_BEAT) + TICKS_PER_BEAT) % TICKS_PER_BEAT;
  return inBeat === 2 ? secondsPerBeat(bpm) / 6 : 0;
}

export interface RampConfig {
  enabled: boolean;
  /** BPM added each time. */
  step: number;
  /** Every how many loops. */
  every: number;
  max: number;
}

/** Tempo for a given completed-loop count under a gradual ramp. */
export function rampedTempo(start: number, loopsDone: number, ramp: RampConfig | null | undefined): number {
  if (!ramp?.enabled || ramp.every < 1 || ramp.step <= 0) return start;
  const raises = Math.floor(loopsDone / ramp.every);
  return Math.min(Math.max(start, ramp.max), start + raises * ramp.step);
}

export type DrumStyle = "off" | "rock" | "pop" | "shuffle" | "four";
export type StrumStyle = "off" | "whole" | "beats" | "folk" | "arpeggio";

export interface DrumHit {
  kick: boolean;
  snare: boolean;
  hat: boolean;
}

/** Drum hits for one 16th tick of a bar. */
export function drumHits(style: DrumStyle, tickInBar: number, beatsPerBar: number): DrumHit {
  const none = { kick: false, snare: false, hat: false };
  if (style === "off") return none;
  const beat = Math.floor(tickInBar / TICKS_PER_BEAT);
  const sub = tickInBar % TICKS_PER_BEAT;
  const onBeat = sub === 0;
  const eighth = sub === 0 || sub === 2;
  const backbeat = beatsPerBar % 2 === 0 ? beat % 2 === 1 : beat > 0;
  switch (style) {
    case "rock":
      return { kick: onBeat && beat % 2 === 0, snare: onBeat && backbeat, hat: eighth };
    case "pop":
      return { kick: (onBeat && beat % 2 === 0) || (beat === 1 && sub === 2 && beatsPerBar >= 4), snare: onBeat && backbeat, hat: eighth };
    case "shuffle":
      return { kick: onBeat && beat % 2 === 0, snare: onBeat && backbeat, hat: eighth };
    case "four":
      return { kick: onBeat, snare: onBeat && backbeat, hat: sub === 2 };
  }
}

export type StrumHit = { dir: "down" | "up" } | { arp: number } | null;

/** Strum events for a tick, given where it sits inside the current chord. */
export function strumHit(style: StrumStyle, tickInStep: number, tickInBar: number, beatsPerBar: number): StrumHit {
  const sub = tickInBar % TICKS_PER_BEAT;
  switch (style) {
    case "off":
      return null;
    case "whole":
      return tickInStep === 0 ? { dir: "down" } : null;
    case "beats":
      return sub === 0 ? { dir: "down" } : null;
    case "folk": {
      // D . D U . U D U in 4/4; down on beats and up on the "and" otherwise.
      if (beatsPerBar === 4) {
        const pattern: Record<number, "down" | "up"> = { 0: "down", 4: "down", 6: "up", 10: "up", 12: "down", 14: "up" };
        const dir = pattern[tickInBar];
        return dir ? { dir } : null;
      }
      if (sub === 0) return { dir: "down" };
      if (sub === 2) return { dir: "up" };
      return null;
    }
    case "arpeggio":
      return sub % 2 === 0 ? { arp: Math.floor(tickInStep / 2) } : null;
  }
}

export interface MelodyNote {
  /** 8th-note index from the start of the loop. */
  step: number;
  midi: number;
  /** Length in 8th notes. */
  length: number;
}

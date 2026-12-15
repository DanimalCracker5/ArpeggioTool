/**
 * The musical transport: a look-ahead scheduler on the audio clock.
 *
 * A short JavaScript timer (25 ms) wakes up and schedules every 16th-note
 * tick that falls within the next 120 ms, at exact AudioContext times. Sound
 * is therefore sample-accurate even if the page is busy; the UI only reads a
 * queue of ticks whose time has come. This is the standard "two clocks"
 * pattern for Web Audio.
 */

import { bassNote, click, hat, kick, leadNote, snare, strumChord } from "./instruments";
import {
  drumHits,
  type DrumStyle,
  type MelodyNote,
  type RampConfig,
  rampedTempo,
  secondsPerBeat,
  stepAtBeat,
  stepStarts,
  strumHit,
  type StrumStyle,
  TICKS_PER_BEAT,
  tickOffset,
  totalBeats,
} from "./timeline";

export interface SongChord {
  /** MIDI notes of the chosen voicing, low to high. */
  midis: number[];
  bassMidi: number;
  beats: number;
}

export interface Arrangement {
  bpm: number;
  beatsPerBar: number;
  chords: SongChord[];
  loop: boolean;
  countInBars: number;
  metronome: boolean;
  drums: DrumStyle;
  strum: StrumStyle;
  bass: boolean;
  melody: MelodyNote[];
  ramp: RampConfig | null;
}

export interface Channels {
  metronome: AudioNode;
  drums: AudioNode;
  chords: AudioNode;
  bass: AudioNode;
  melody: AudioNode;
}

export interface TickInfo {
  time: number;
  /** Tick within the loop (negative during the count-in). */
  tick: number;
  countIn: boolean;
  beat: number;
  bar: number;
  beatInBar: number;
  stepIndex: number;
  beatInStep: number;
  loop: number;
  bpm: number;
}

/** Schedule every sound for one tick. Shared by live playback and offline export. */
export function scheduleTick(ctx: BaseAudioContext, ch: Channels, arr: Arrangement, info: TickInfo): void {
  const { time, tick, bpm } = info;
  const spb = secondsPerBeat(bpm);
  const swing = arr.drums === "shuffle";
  const sub = ((tick % TICKS_PER_BEAT) + TICKS_PER_BEAT) % TICKS_PER_BEAT;
  const t = time + tickOffset(tick, bpm, swing);
  if (info.countIn) {
    if (sub === 0) click(ctx, ch.metronome, t, info.beatInBar === 0);
    return;
  }
  if (arr.metronome && sub === 0) click(ctx, ch.metronome, t, info.beatInBar === 0);
  const ticksPerBar = arr.beatsPerBar * TICKS_PER_BEAT;
  const tickInBar = ((tick % ticksPerBar) + ticksPerBar) % ticksPerBar;
  const hits = drumHits(arr.drums, tickInBar, arr.beatsPerBar);
  if (hits.kick) kick(ctx, ch.drums, t);
  if (hits.snare) snare(ctx, ch.drums, t);
  if (hits.hat) hat(ctx, ch.drums, t, sub === 0);
  if (!arr.chords.length) return;
  const step = stepAtBeat(arr.chords, info.beat);
  const chord = arr.chords[step.index];
  const tickInStep = step.beatInStep * TICKS_PER_BEAT + sub;
  const remaining = (step.stepBeats * TICKS_PER_BEAT - tickInStep) * (spb / TICKS_PER_BEAT);
  const hit = strumHit(arr.strum, tickInStep, tickInBar, arr.beatsPerBar);
  if (hit && chord.midis.length) {
    if ("arp" in hit) {
      const up = [...chord.midis].sort((a, b) => a - b);
      const cycle = [...up, ...up.slice(1, -1).reverse()];
      leadNote(ctx, ch.chords, cycle[hit.arp % cycle.length], t, spb * 0.9);
    } else {
      const length = arr.strum === "whole" ? remaining : Math.min(remaining, spb * (hit.dir === "up" ? 0.5 : 1));
      strumChord(ctx, ch.chords, chord.midis, t, hit.dir, Math.max(0.1, length));
    }
  }
  if (arr.bass && sub === 0) {
    const fifthBeat = step.stepBeats >= 4 && step.beatInStep === 2;
    if (step.beatInStep === 0 || fifthBeat) {
      const dur = Math.min(step.stepBeats - step.beatInStep, fifthBeat ? 2 : step.stepBeats >= 4 ? 2 : step.stepBeats) * spb * 0.95;
      bassNote(ctx, ch.bass, fifthBeat ? chord.bassMidi + 7 : chord.bassMidi, t, dur);
    }
  }
  if (sub % 2 === 0) {
    const eighth = Math.floor(tick / 2);
    for (const n of arr.melody) if (n.step === eighth) leadNote(ctx, ch.melody, n.midi, t, Math.max(0.12, n.length * (spb / 2) * 0.95));
  }
}

/** Describe tick `tick` of loop `loop` at a given time. */
export function tickInfo(arr: Arrangement, tick: number, time: number, loop: number, bpm: number): TickInfo {
  const countIn = tick < 0;
  const beat = Math.floor(tick / TICKS_PER_BEAT);
  const bpb = arr.beatsPerBar;
  const beatInBar = ((beat % bpb) + bpb) % bpb;
  const bar = Math.floor(beat / bpb);
  const step = countIn || !arr.chords.length ? { index: -1, beatInStep: 0 } : stepAtBeat(arr.chords, beat);
  return { time, tick, countIn, beat, bar, beatInBar, stepIndex: step.index, beatInStep: step.beatInStep, loop, bpm };
}

/** Length of one pass, in beats. With no chords, the metronome runs in single bars. */
export function loopBeats(arr: Arrangement): number {
  return arr.chords.length ? totalBeats(arr.chords) : arr.beatsPerBar;
}

export type TransportState = "stopped" | "playing" | "paused";

export class Transport {
  state: TransportState = "stopped";
  /** Audio time of tick 0 of the first pass (after any count-in). */
  zeroTime = 0;
  loop = 0;
  bpm = 0;
  private tick = 0;
  private nextTime = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private listeners = new Set<(info: TickInfo) => void>();
  private stateListeners = new Set<(state: TransportState) => void>();
  private startBpm = 0;

  constructor(
    private ctx: AudioContext,
    private arrangement: () => Arrangement,
    private channels: () => Channels,
  ) {}

  onTick(fn: (info: TickInfo) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  onState(fn: (state: TransportState) => void): () => void {
    this.stateListeners.add(fn);
    return () => this.stateListeners.delete(fn);
  }

  private setState(s: TransportState) {
    this.state = s;
    this.stateListeners.forEach((l) => l(s));
  }

  /** Start (or resume). Returns the audio time of the first scheduled tick. */
  start(options: { fromBeat?: number; countIn?: boolean } = {}): number {
    const arr = this.arrangement();
    if (this.state === "playing") return this.nextTime;
    if (this.ctx.state === "suspended") void this.ctx.resume();
    const begin = this.ctx.currentTime + 0.12;
    if (this.state === "stopped") {
      this.loop = 0;
      this.startBpm = arr.bpm;
      this.bpm = arr.bpm;
      const countIn = (options.countIn ?? true) ? arr.countInBars * arr.beatsPerBar * TICKS_PER_BEAT : 0;
      this.tick = (options.fromBeat ?? 0) * TICKS_PER_BEAT - countIn;
    } else {
      // Resume on the next beat so the groove restarts cleanly.
      this.tick = Math.ceil(this.tick / TICKS_PER_BEAT) * TICKS_PER_BEAT;
    }
    this.nextTime = begin;
    // Absolute position (completed passes + this pass) gives where beat 1 of pass 1 sits on the clock.
    const absolute = this.loop * loopBeats(arr) * TICKS_PER_BEAT + this.tick;
    this.zeroTime = begin - (absolute * secondsPerBeat(this.bpm)) / TICKS_PER_BEAT;
    this.setState("playing");
    this.schedule();
    this.timer = setInterval(() => this.schedule(), 25);
    return begin;
  }

  pause(): void {
    if (this.state !== "playing") return;
    this.clearTimer();
    this.setState("paused");
  }

  stop(): void {
    this.clearTimer();
    this.tick = 0;
    this.loop = 0;
    this.setState("stopped");
  }

  /** Live tempo change (takes effect from the next tick). */
  setBpm(bpm: number): void {
    this.bpm = bpm;
    this.startBpm = bpm;
  }

  private clearTimer() {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
  }

  private schedule() {
    const arr = this.arrangement();
    const ch = this.channels();
    const horizon = this.ctx.currentTime + 0.12;
    const loopTicks = loopBeats(arr) * TICKS_PER_BEAT;
    while (this.nextTime < horizon && this.state === "playing") {
      if (this.tick >= loopTicks) {
        if (!arr.loop && arr.chords.length) {
          const end = this.nextTime;
          this.clearTimer();
          // Let the last notes ring before reporting the stop.
          setTimeout(() => {
            if (this.state === "playing") this.stop();
          }, Math.max(0, (end - this.ctx.currentTime) * 1000));
          return;
        }
        this.tick -= loopTicks;
        this.loop++;
        this.bpm = rampedTempo(this.startBpm, this.loop, arr.ramp);
      }
      const info = tickInfo(arr, this.tick, this.nextTime, this.loop, this.bpm);
      scheduleTick(this.ctx, ch, arr, info);
      this.listeners.forEach((l) => l(info));
      this.nextTime += secondsPerBeat(this.bpm) / TICKS_PER_BEAT;
      this.tick++;
    }
  }
}

/**
 * Render a number of passes of an arrangement into an offline context's
 * channels (used for WAV export). Returns the length in seconds.
 */
export function renderArrangement(ctx: BaseAudioContext, ch: Channels, arr: Arrangement, passes: number, startAt = 0): number {
  const loopTicks = loopBeats(arr) * TICKS_PER_BEAT;
  let time = startAt;
  let bpm = arr.bpm;
  for (let loop = 0; loop < passes; loop++) {
    bpm = rampedTempo(arr.bpm, loop, arr.ramp);
    for (let tick = 0; tick < loopTicks; tick++) {
      scheduleTick(ctx, ch, arr, tickInfo(arr, tick, time, loop, bpm));
      time += secondsPerBeat(bpm) / TICKS_PER_BEAT;
    }
  }
  return time;
}

export { stepStarts, totalBeats };

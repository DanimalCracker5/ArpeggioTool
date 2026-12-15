/**
 * The stand-alone metronome: a Transport with no chords, so it shares the
 * look-ahead scheduler (and its accuracy) with Jam Studio.
 */

import { useSyncExternalStore } from "react";
import { getAudioContext, masterBus } from "../audio/engine";
import type { DrumStyle } from "../audio/timeline";
import { type Arrangement, type Channels, type TickInfo, Transport, type TransportState } from "../audio/transport";

export interface MetronomeConfig {
  bpm: number;
  beats: number;
  drums: DrumStyle;
  volume: number;
}

let config: MetronomeConfig = { bpm: 80, beats: 4, drums: "off", volume: 0.8 };
let transport: Transport | null = null;
let bus: GainNode | null = null;
let state: TransportState = "stopped";
const listeners = new Set<() => void>();

function arrangement(): Arrangement {
  return {
    bpm: config.bpm,
    beatsPerBar: config.beats,
    chords: [],
    loop: true,
    countInBars: 0,
    metronome: true,
    drums: config.drums,
    strum: "off",
    bass: false,
    melody: [],
    ramp: null,
  };
}

function get(): Transport | null {
  const ctx = getAudioContext();
  const out = masterBus();
  if (!ctx || !out) return null;
  if (!transport) {
    bus = ctx.createGain();
    bus.gain.value = config.volume;
    bus.connect(out);
    const ch: Channels = { metronome: bus, drums: bus, chords: bus, bass: bus, melody: bus };
    transport = new Transport(ctx, arrangement, () => ch);
    transport.onState((s) => {
      state = s;
      listeners.forEach((l) => l());
    });
  }
  return transport;
}

export const metronome = {
  configure(patch: Partial<MetronomeConfig>) {
    config = { ...config, ...patch };
    if (patch.bpm !== undefined) transport?.setBpm(config.bpm);
    if (patch.volume !== undefined && bus) bus.gain.value = config.volume;
  },
  start() {
    get()?.start({ countIn: false });
  },
  stop() {
    transport?.stop();
  },
  /** Audio time of beat 0, for timing measurements. */
  zeroTime(): number {
    return transport?.zeroTime ?? 0;
  },
  subscribeTicks(fn: (info: TickInfo) => void): () => void {
    const t = get();
    return t ? t.onTick(fn) : () => undefined;
  },
};

export function useMetronomeState(): TransportState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
    () => state,
  );
}

/** BPM from the gaps between taps (last few taps, outliers ignored). */
export function tapTempo(times: readonly number[]): number | null {
  if (times.length < 2) return null;
  const gaps: number[] = [];
  for (let i = Math.max(1, times.length - 6); i < times.length; i++) gaps.push(times[i] - times[i - 1]);
  const valid = gaps.filter((g) => g > 200 && g < 2000);
  if (!valid.length) return null;
  const avg = valid.reduce((a, b) => a + b, 0) / valid.length;
  return Math.max(30, Math.min(260, Math.round(60000 / avg)));
}

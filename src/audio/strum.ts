/**
 * Plucked-string sound with the Web Audio API — no samples, no network.
 * Each note is rendered once with the Karplus–Strong algorithm into an
 * AudioBuffer, then cached and replayed.
 */

import { midiToFrequency } from "../voicings/guitar";

type WindowWithWebkit = Window & { webkitAudioContext?: typeof AudioContext };

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
const cache = new Map<number, AudioBuffer>();

function context(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!ctx) {
    const AC = window.AudioContext ?? (window as WindowWithWebkit).webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -18;
    compressor.ratio.value = 4;
    master = ctx.createGain();
    master.gain.value = 0.9;
    master.connect(compressor).connect(ctx.destination);
  }
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

function pluck(audio: AudioContext, midi: number): AudioBuffer {
  const hit = cache.get(midi);
  if (hit) return hit;
  const rate = audio.sampleRate;
  const seconds = 2.4;
  const length = Math.floor(rate * seconds);
  const buffer = audio.createBuffer(1, length, rate);
  const out = buffer.getChannelData(0);
  const freq = midiToFrequency(midi);
  const period = Math.max(2, Math.round(rate / freq));
  const ring = new Float32Array(period);
  // Softened noise burst: a pick, not a hiss.
  let prev = 0;
  for (let i = 0; i < period; i++) {
    const noise = Math.random() * 2 - 1;
    prev = prev * 0.45 + noise * 0.55;
    ring[i] = prev;
  }
  // Higher notes ring a little shorter, like a real string.
  const decay = 0.9965 - Math.min(0.004, (freq - 80) / 250000);
  let index = 0;
  for (let n = 0; n < length; n++) {
    const next = (index + 1) % period;
    const value = ring[index];
    out[n] = value;
    ring[index] = decay * 0.5 * (value + ring[next]);
    index = next;
  }
  const fade = Math.floor(rate * 0.08);
  for (let n = 0; n < fade; n++) out[length - 1 - n] *= n / fade;
  cache.set(midi, buffer);
  return buffer;
}

function playAt(audio: AudioContext, midi: number, when: number, gain: number) {
  if (!master) return;
  const source = audio.createBufferSource();
  source.buffer = pluck(audio, midi);
  const amp = audio.createGain();
  amp.gain.value = gain;
  const tone = audio.createBiquadFilter();
  tone.type = "lowpass";
  tone.frequency.value = 3200;
  source.connect(tone).connect(amp).connect(master);
  source.start(when);
}

/** Strum low to high (or high to low) with a short gap between strings. */
export function strum(midis: readonly number[], options: { up?: boolean; gap?: number; delay?: number } = {}): void {
  const audio = context();
  if (!audio || !midis.length) return;
  const order = [...midis].sort((a, b) => (options.up ? b - a : a - b));
  const start = audio.currentTime + 0.02 + (options.delay ?? 0);
  const gap = options.gap ?? 0.032;
  const gain = 0.5 / Math.sqrt(order.length);
  order.forEach((midi, i) => playAt(audio, midi, start + i * gap, gain));
}

export function playNote(midi: number): void {
  const audio = context();
  if (!audio) return;
  playAt(audio, midi, audio.currentTime + 0.01, 0.4);
}

/** Strum several chords in a row, one per beat. */
export function playSequence(chords: readonly (readonly number[])[], beat = 0.9): void {
  chords.forEach((midis, i) => strum(midis, { delay: i * beat }));
}

/** Play the notes one at a time, low to high and back down: an arpeggio. */
export function arpeggiate(midis: readonly number[], gap = 0.2): void {
  const audio = context();
  if (!audio || !midis.length) return;
  const up = [...new Set(midis)].sort((a, b) => a - b);
  const sequence = [...up, ...up.slice(0, -1).reverse()];
  const start = audio.currentTime + 0.03;
  sequence.forEach((midi, i) => playAt(audio, midi, start + i * gap, 0.36));
}

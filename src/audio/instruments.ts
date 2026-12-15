/**
 * Original synthesized sounds: metronome click, a small drum kit, bass and
 * a lead voice. No samples, so there is nothing to license and nothing to
 * download. Every function takes any BaseAudioContext, so the same sounds
 * play live and render into exported mixes.
 */

import { midiToFrequency } from "../voicings/guitar";
import { pluckAt } from "./strum";

const noiseCache = new Map<number, AudioBuffer>();

function noise(ctx: BaseAudioContext): AudioBuffer {
  const hit = noiseCache.get(ctx.sampleRate);
  if (hit) return hit;
  const len = Math.floor(ctx.sampleRate * 0.5);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  noiseCache.set(ctx.sampleRate, buf);
  return buf;
}

function env(ctx: BaseAudioContext, dest: AudioNode, time: number, peak: number, attack: number, decay: number): GainNode {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, time);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), time + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, time + attack + decay);
  g.connect(dest);
  return g;
}

export function click(ctx: BaseAudioContext, dest: AudioNode, time: number, accent: boolean): void {
  const osc = ctx.createOscillator();
  osc.type = "square";
  osc.frequency.value = accent ? 1760 : 1175;
  const filter = ctx.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.value = accent ? 2000 : 1400;
  osc.connect(filter).connect(env(ctx, dest, time, accent ? 0.5 : 0.3, 0.001, 0.045));
  osc.start(time);
  osc.stop(time + 0.08);
}

export function kick(ctx: BaseAudioContext, dest: AudioNode, time: number): void {
  const osc = ctx.createOscillator();
  osc.type = "sine";
  osc.frequency.setValueAtTime(140, time);
  osc.frequency.exponentialRampToValueAtTime(42, time + 0.18);
  osc.connect(env(ctx, dest, time, 0.9, 0.002, 0.32));
  osc.start(time);
  osc.stop(time + 0.4);
}

export function snare(ctx: BaseAudioContext, dest: AudioNode, time: number): void {
  const src = ctx.createBufferSource();
  src.buffer = noise(ctx);
  const hp = ctx.createBiquadFilter();
  hp.type = "highpass";
  hp.frequency.value = 1400;
  src.connect(hp).connect(env(ctx, dest, time, 0.45, 0.001, 0.16));
  src.start(time);
  src.stop(time + 0.22);
  const body = ctx.createOscillator();
  body.type = "triangle";
  body.frequency.setValueAtTime(200, time);
  body.frequency.exponentialRampToValueAtTime(140, time + 0.08);
  body.connect(env(ctx, dest, time, 0.35, 0.001, 0.09));
  body.start(time);
  body.stop(time + 0.12);
}

export function hat(ctx: BaseAudioContext, dest: AudioNode, time: number, accent = false): void {
  const src = ctx.createBufferSource();
  src.buffer = noise(ctx);
  const hp = ctx.createBiquadFilter();
  hp.type = "highpass";
  hp.frequency.value = 7500;
  src.connect(hp).connect(env(ctx, dest, time, accent ? 0.22 : 0.14, 0.001, 0.045));
  src.start(time);
  src.stop(time + 0.07);
}

export function bassNote(ctx: BaseAudioContext, dest: AudioNode, midi: number, time: number, duration: number): void {
  const osc = ctx.createOscillator();
  osc.type = "sawtooth";
  osc.frequency.value = midiToFrequency(midi);
  const sub = ctx.createOscillator();
  sub.type = "sine";
  sub.frequency.value = midiToFrequency(midi);
  const lp = ctx.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.setValueAtTime(900, time);
  lp.frequency.exponentialRampToValueAtTime(260, time + Math.min(0.4, duration));
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, time);
  g.gain.exponentialRampToValueAtTime(0.42, time + 0.01);
  g.gain.setValueAtTime(0.42, time + Math.max(0.02, duration - 0.06));
  g.gain.exponentialRampToValueAtTime(0.0001, time + duration);
  osc.connect(lp);
  sub.connect(lp);
  lp.connect(g).connect(dest);
  osc.start(time);
  sub.start(time);
  osc.stop(time + duration + 0.02);
  sub.stop(time + duration + 0.02);
}

export function leadNote(ctx: BaseAudioContext, dest: AudioNode, midi: number, time: number, duration: number): void {
  pluckAt(ctx, dest, midi, time, 0.5, duration);
  // A soft sine layer gives sustain so melodies are easy to follow.
  const osc = ctx.createOscillator();
  osc.type = "triangle";
  osc.frequency.value = midiToFrequency(midi);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, time);
  g.gain.exponentialRampToValueAtTime(0.09, time + 0.02);
  g.gain.setValueAtTime(0.09, time + Math.max(0.03, duration - 0.05));
  g.gain.exponentialRampToValueAtTime(0.0001, time + duration + 0.05);
  osc.connect(g).connect(dest);
  osc.start(time);
  osc.stop(time + duration + 0.08);
}

/** Strum a chord's MIDI notes: down = low to high, up = high to low (and lighter). */
export function strumChord(ctx: BaseAudioContext, dest: AudioNode, midis: readonly number[], time: number, dir: "down" | "up", duration: number): void {
  if (!midis.length) return;
  const order = [...midis].sort((a, b) => (dir === "down" ? a - b : b - a));
  const notes = dir === "up" ? order.slice(0, Math.min(order.length, 4)) : order;
  const gain = (dir === "up" ? 0.32 : 0.48) / Math.sqrt(notes.length);
  notes.forEach((m, i) => pluckAt(ctx, dest, m, time + i * 0.012, gain, duration));
}

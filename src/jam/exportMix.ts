/**
 * Offline mixdown: renders the backing arrangement and every audible take
 * into a stereo WAV with an OfflineAudioContext. Nothing leaves the device.
 */

import { renderArrangement, type Channels } from "../audio/transport";
import { encodeWav } from "../audio/wav";
import { getTakeAudio, type Project, type TakeMeta } from "../storage/projects";
import { arrangementOf, trackAudible } from "./session";
import { loopBeats } from "../audio/transport";
import { secondsPerBeat } from "../audio/timeline";

export interface MixOptions {
  /** How many passes of the progression to render (at least enough to cover the takes). */
  passes?: number;
  includeBacking?: boolean;
  includeTakes?: boolean;
  sampleRate?: number;
}

const LEAD_IN = 0.05;

function passLength(p: Project): number {
  return loopBeats(arrangementOf(p)) * secondsPerBeat(p.bpm);
}

/** Passes needed so the longest active take finishes. */
export function passesFor(p: Project, takes: readonly TakeMeta[]): number {
  const len = passLength(p);
  let end = len;
  for (const t of p.tracks) {
    const take = takes.find((x) => x.id === t.activeTakeId);
    if (take) end = Math.max(end, take.startSec + t.offsetMs / 1000 + take.durationSec);
  }
  return Math.max(1, Math.min(64, Math.ceil(end / Math.max(0.5, len) - 0.01)));
}

export async function renderMix(p: Project, takes: readonly TakeMeta[], options: MixOptions = {}): Promise<Blob> {
  const OAC = typeof OfflineAudioContext !== "undefined" ? OfflineAudioContext : null;
  if (!OAC) throw new Error("This browser can't render audio offline.");
  const sampleRate = options.sampleRate ?? 44100;
  const includeBacking = options.includeBacking ?? true;
  const includeTakes = options.includeTakes ?? true;
  const passes = options.passes ?? passesFor(p, takes);
  const arr = { ...arrangementOf(p), loop: false, ramp: null };
  const seconds = LEAD_IN + passes * passLength(p) + 2.5;
  const ctx = new OAC(2, Math.ceil(seconds * sampleRate), sampleRate);

  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -3;
  limiter.knee.value = 0;
  limiter.ratio.value = 20;
  limiter.attack.value = 0.002;
  limiter.release.value = 0.1;
  limiter.connect(ctx.destination);
  const bus = (v: number) => {
    const g = ctx.createGain();
    g.gain.value = v;
    g.connect(limiter);
    return g;
  };

  if (includeBacking && arr.chords.length) {
    const ch: Channels = {
      metronome: bus(p.mix.metronome.on ? p.mix.metronome.volume : 0),
      drums: bus(p.mix.drums.volume),
      chords: bus(p.mix.chords.volume),
      bass: bus(p.mix.bass.volume),
      melody: bus(p.mix.melody.volume),
    };
    renderArrangement(ctx, ch, arr, passes, LEAD_IN);
  }

  if (includeTakes) {
    const tracksBus = bus(p.mix.tracks.volume);
    for (const track of p.tracks) {
      if (!trackAudible(p, track.id) || !track.activeTakeId) continue;
      const take = takes.find((t) => t.id === track.activeTakeId);
      const blob = take ? await getTakeAudio(take.id) : null;
      if (!take || !blob) continue;
      let buf: AudioBuffer;
      try {
        buf = await ctx.decodeAudioData(await blob.arrayBuffer());
      } catch {
        continue;
      }
      const g = ctx.createGain();
      g.gain.value = track.volume;
      g.connect(tracksBus);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(g);
      const when = LEAD_IN + take.startSec + track.offsetMs / 1000;
      if (when >= 0) src.start(when);
      else if (-when < buf.duration) src.start(0, -when);
    }
  }

  const out = await ctx.startRendering();
  return encodeWav([out.getChannelData(0), out.getChannelData(1)], sampleRate);
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export function safeFilename(name: string): string {
  return name.replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "-").slice(0, 60) || "project";
}

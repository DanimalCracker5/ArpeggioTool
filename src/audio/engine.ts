/**
 * One AudioContext for the whole app, created on the first user gesture.
 * Everything that makes sound (chord plucks, metronome, drums, recorded
 * takes) goes through the master bus, so volumes and the limiter are shared.
 */

type WindowWithWebkit = Window & { webkitAudioContext?: typeof AudioContext };

let ctx: AudioContext | null = null;
let master: GainNode | null = null;

export function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!ctx) {
    const AC = window.AudioContext ?? (window as WindowWithWebkit).webkitAudioContext;
    if (!AC) return null;
    try {
      ctx = new AC({ latencyHint: "interactive" });
    } catch {
      return null;
    }
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -10;
    limiter.knee.value = 6;
    limiter.ratio.value = 8;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.15;
    master = ctx.createGain();
    master.gain.value = 0.9;
    master.connect(limiter).connect(ctx.destination);
  }
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

/** The node every sound in the app connects to. */
export function masterBus(): GainNode | null {
  getAudioContext();
  return master;
}

/** Output latency the browser reports (seconds), used for latency estimates. */
export function outputLatency(): number {
  if (!ctx) return 0;
  const c = ctx as AudioContext & { outputLatency?: number };
  return (c.outputLatency || 0) + (c.baseLatency || 0);
}

export function isAudioSupported(): boolean {
  return typeof window !== "undefined" && Boolean(window.AudioContext ?? (window as WindowWithWebkit).webkitAudioContext);
}

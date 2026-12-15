/**
 * Latency calibration by loopback: the app plays clicks at known audio
 * times while recording, finds when each click arrives in the recording,
 * and reports the median delay. That delay (output + input latency) is what
 * every take is shifted by so it lines up with the backing track.
 */

/** Sample indexes where a sharp rise in energy starts (onsets). */
export function detectOnsets(samples: Float32Array, sampleRate: number, options: { window?: number; ratio?: number; minGap?: number; floor?: number } = {}): number[] {
  const win = options.window ?? Math.max(32, Math.round(sampleRate * 0.002));
  const ratio = options.ratio ?? 6;
  const minGap = Math.round((options.minGap ?? 0.15) * sampleRate);
  const floor = options.floor ?? 0.02;
  const out: number[] = [];
  let background = 1e-4;
  let last = -Infinity;
  for (let i = 0; i + win <= samples.length; i += win) {
    let e = 0;
    for (let j = i; j < i + win; j++) e += samples[j] * samples[j];
    e = Math.sqrt(e / win);
    if (e > floor && e > background * ratio && i - last > minGap) {
      // Refine to the first sample above half the window's peak.
      let peak = 0;
      for (let j = i; j < i + win; j++) peak = Math.max(peak, Math.abs(samples[j]));
      let k = Math.max(0, i - win);
      while (k < i + win && Math.abs(samples[k]) < peak * 0.5) k++;
      out.push(k);
      last = i;
    }
    background = background * 0.9 + e * 0.1;
  }
  return out;
}

/**
 * Match detected onsets to the expected click times (seconds from the start
 * of the recording) and return the median delay in ms, or null if too few
 * clicks were heard.
 */
export function measureLatency(onsetsSec: readonly number[], expectedSec: readonly number[], maxDelay = 0.6): { latencyMs: number; matched: number } | null {
  const delays: number[] = [];
  for (const exp of expectedSec) {
    const hit = onsetsSec.find((o) => o >= exp - 0.005 && o <= exp + maxDelay);
    if (hit !== undefined) delays.push(hit - exp);
  }
  if (delays.length < Math.max(2, Math.ceil(expectedSec.length / 2))) return null;
  delays.sort((a, b) => a - b);
  const mid = delays[Math.floor(delays.length / 2)];
  return { latencyMs: Math.round(mid * 1000), matched: delays.length };
}

/** Average absolute distance (ms) from each tap to the nearest beat. */
export function timingError(tapsSec: readonly number[], beatSec: number, offsetSec = 0): number | null {
  if (!tapsSec.length) return null;
  const errs = tapsSec.map((t) => {
    const rel = (t - offsetSec) / beatSec;
    return Math.abs(rel - Math.round(rel)) * beatSec;
  });
  return Math.round((errs.reduce((a, b) => a + b, 0) / errs.length) * 1000);
}

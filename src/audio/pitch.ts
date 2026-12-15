/**
 * Monophonic pitch detection (YIN, de Cheveigné & Kawahara 2002), run
 * locally on short frames of microphone audio. Reliable for one note at a
 * time, which is what the tuner and the scale "listen" mode need. It does
 * NOT recognise chords; the app never claims it does.
 */

export interface PitchResult {
  frequency: number;
  /** 0–1, how periodic the frame is (1 = perfectly periodic). */
  clarity: number;
}

export function detectPitch(frame: Float32Array, sampleRate: number, options: { threshold?: number; minFreq?: number; maxFreq?: number } = {}): PitchResult | null {
  const threshold = options.threshold ?? 0.12;
  const minFreq = options.minFreq ?? 60;
  const maxFreq = options.maxFreq ?? 1400;
  const n = frame.length;
  // Ignore silence.
  let rms = 0;
  for (let i = 0; i < n; i++) rms += frame[i] * frame[i];
  rms = Math.sqrt(rms / n);
  if (rms < 0.004) return null;
  const maxTau = Math.min(Math.floor(sampleRate / minFreq), Math.floor(n / 2));
  const minTau = Math.max(2, Math.floor(sampleRate / maxFreq));
  const diff = new Float32Array(maxTau + 1);
  for (let tau = 1; tau <= maxTau; tau++) {
    let sum = 0;
    for (let i = 0; i < n - maxTau; i++) {
      const d = frame[i] - frame[i + tau];
      sum += d * d;
    }
    diff[tau] = sum;
  }
  // Cumulative mean normalized difference.
  const cmnd = new Float32Array(maxTau + 1);
  cmnd[0] = 1;
  let running = 0;
  for (let tau = 1; tau <= maxTau; tau++) {
    running += diff[tau];
    cmnd[tau] = running ? (diff[tau] * tau) / running : 1;
  }
  let tau = -1;
  for (let t = minTau; t <= maxTau; t++) {
    if (cmnd[t] < threshold) {
      while (t + 1 <= maxTau && cmnd[t + 1] < cmnd[t]) t++;
      tau = t;
      break;
    }
  }
  if (tau < 0) return null;
  // Parabolic interpolation for sub-sample accuracy.
  const x0 = tau > 1 ? cmnd[tau - 1] : cmnd[tau];
  const x2 = tau < maxTau ? cmnd[tau + 1] : cmnd[tau];
  const denom = x0 + x2 - 2 * cmnd[tau];
  const better = denom ? tau + (x0 - x2) / (2 * denom) : tau;
  return { frequency: sampleRate / better, clarity: Math.max(0, Math.min(1, 1 - cmnd[tau])) };
}

export function frequencyToMidi(f: number): number {
  return 69 + 12 * Math.log2(f / 440);
}

/** Nearest MIDI note and how many cents off it is (−50…50). */
export function nearestNote(f: number): { midi: number; cents: number } {
  const exact = frequencyToMidi(f);
  const midi = Math.round(exact);
  return { midi, cents: Math.round((exact - midi) * 100) };
}

/** Standard-tuning open strings, for the tuner's string hints. */
export const OPEN_STRINGS = [
  { label: "E", number: 6, midi: 40 },
  { label: "A", number: 5, midi: 45 },
  { label: "D", number: 4, midi: 50 },
  { label: "G", number: 3, midi: 55 },
  { label: "B", number: 2, midi: 59 },
  { label: "e", number: 1, midi: 64 },
];

export function closestString(f: number): (typeof OPEN_STRINGS)[number] {
  const m = frequencyToMidi(f);
  return OPEN_STRINGS.reduce((a, b) => (Math.abs(b.midi - m) < Math.abs(a.midi - m) ? b : a));
}

/**
 * Debounces raw detections into stable notes: a note counts once it has been
 * heard for `hold` consecutive frames.
 */
export class NoteStabilizer {
  private last: number | null = null;
  private count = 0;
  private emitted: number | null = null;
  constructor(private hold = 3) {}
  push(midi: number | null): number | null {
    if (midi === null) {
      this.count = 0;
      this.last = null;
      this.emitted = null;
      return null;
    }
    if (midi === this.last) this.count++;
    else {
      this.last = midi;
      this.count = 1;
    }
    if (this.count >= this.hold && this.emitted !== midi) {
      this.emitted = midi;
      return midi;
    }
    return null;
  }
}

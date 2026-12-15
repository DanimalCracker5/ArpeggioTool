/**
 * WAV encoding/decoding and waveform peaks. 16-bit PCM WAV is what the
 * recorder stores (lossless and exactly aligned) and what exports produce.
 */

export function encodeWav(channels: readonly Float32Array[], sampleRate: number, bitDepth: 16 | 24 = 16): Blob {
  return new Blob([encodeWavBytes(channels, sampleRate, bitDepth)], { type: "audio/wav" });
}

export function encodeWavBytes(channels: readonly Float32Array[], sampleRate: number, bitDepth: 16 | 24 = 16): ArrayBuffer {
  const numCh = Math.max(1, channels.length);
  const length = channels[0]?.length ?? 0;
  const bytesPer = bitDepth / 8;
  const dataBytes = length * numCh * bytesPer;
  const buf = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buf);
  const writeStr = (o: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(o + i, s.charCodeAt(i));
  };
  writeStr(0, "RIFF");
  view.setUint32(4, 36 + dataBytes, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numCh, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numCh * bytesPer, true);
  view.setUint16(32, numCh * bytesPer, true);
  view.setUint16(34, bitDepth, true);
  writeStr(36, "data");
  view.setUint32(40, dataBytes, true);
  let o = 44;
  for (let i = 0; i < length; i++) {
    for (let c = 0; c < numCh; c++) {
      const s = Math.max(-1, Math.min(1, channels[c]?.[i] ?? 0));
      if (bitDepth === 16) {
        view.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      } else {
        const v = Math.round(s < 0 ? s * 0x800000 : s * 0x7fffff);
        view.setUint8(o, v & 0xff);
        view.setUint8(o + 1, (v >> 8) & 0xff);
        view.setUint8(o + 2, (v >> 16) & 0xff);
      }
      o += bytesPer;
    }
  }
  return buf;
}

export interface DecodedWav {
  sampleRate: number;
  channels: Float32Array[];
}

/** Decode a PCM WAV (16 or 24 bit). Used by tests and as a fallback when decodeAudioData is unavailable. */
export function decodeWav(buffer: ArrayBuffer): DecodedWav | null {
  const view = new DataView(buffer);
  const str = (o: number, n: number) => String.fromCharCode(...Array.from({ length: n }, (_, i) => view.getUint8(o + i)));
  if (buffer.byteLength < 44 || str(0, 4) !== "RIFF" || str(8, 4) !== "WAVE") return null;
  let o = 12;
  let numCh = 1;
  let rate = 44100;
  let bits = 16;
  while (o + 8 <= buffer.byteLength) {
    const id = str(o, 4);
    const size = view.getUint32(o + 4, true);
    if (id === "fmt ") {
      numCh = view.getUint16(o + 10, true);
      rate = view.getUint32(o + 12, true);
      bits = view.getUint16(o + 22, true);
    } else if (id === "data") {
      const bytesPer = bits / 8;
      const frames = Math.floor(Math.min(size, buffer.byteLength - o - 8) / (bytesPer * numCh));
      const channels = Array.from({ length: numCh }, () => new Float32Array(frames));
      let p = o + 8;
      for (let i = 0; i < frames; i++) {
        for (let c = 0; c < numCh; c++) {
          if (bits === 16) channels[c][i] = view.getInt16(p, true) / 0x8000;
          else {
            let v = view.getUint8(p) | (view.getUint8(p + 1) << 8) | (view.getUint8(p + 2) << 16);
            if (v & 0x800000) v -= 0x1000000;
            channels[c][i] = v / 0x800000;
          }
          p += bytesPer;
        }
      }
      return { sampleRate: rate, channels };
    }
    o += 8 + size + (size % 2);
  }
  return null;
}

/** Peak envelope for a waveform preview: `buckets` values in 0–1. */
export function computePeaks(samples: Float32Array, buckets = 160): number[] {
  if (!samples.length) return [];
  const size = Math.max(1, Math.floor(samples.length / buckets));
  const out: number[] = [];
  for (let b = 0; b < buckets; b++) {
    let peak = 0;
    const end = Math.min(samples.length, (b + 1) * size);
    for (let i = b * size; i < end; i++) {
      const v = Math.abs(samples[i]);
      if (v > peak) peak = v;
    }
    out.push(Math.round(Math.min(1, peak) * 1000) / 1000);
  }
  return out;
}

export function concatFloat32(chunks: readonly Float32Array[]): Float32Array {
  const len = chunks.reduce((a, c) => a + c.length, 0);
  const out = new Float32Array(len);
  let o = 0;
  for (const c of chunks) {
    out.set(c, o);
    o += c.length;
  }
  return out;
}

/**
 * Recording from the live input.
 *
 * Lossless mode: an AudioWorklet copies the input samples and stamps each
 * block with the audio-clock time it was captured at. Because the transport
 * schedules on the same clock, a take's position on the timeline is known to
 * the sample (latency compensation is then a single, calibratable number).
 *
 * Compressed mode: MediaRecorder (Opus/AAC, whatever the browser offers).
 * Smaller files; its start time is estimated, so takes may need a nudge.
 *
 * In both modes audio is written to IndexedDB every couple of seconds while
 * recording, so a crash, a closed tab or a dead battery loses at most a
 * moment, and the take can be recovered on the next visit.
 */

import { dbByIndex, dbDelete, dbAll, dbPut, newId } from "../storage/db";
import { concatFloat32 } from "./wav";

const WORKLET = `
class PcmRecorder extends AudioWorkletProcessor {
  constructor() {
    super();
    this.on = false;
    this.buf = new Float32Array(4096);
    this.n = 0;
    this.t0 = 0;
    this.port.onmessage = (e) => {
      if (e.data === "start") { this.on = true; this.n = 0; }
      if (e.data === "stop") { this.flush(); this.on = false; this.port.postMessage({ done: true }); }
    };
  }
  flush() {
    if (!this.n) return;
    const out = this.buf.slice(0, this.n);
    this.port.postMessage({ samples: out, time: this.t0 }, [out.buffer]);
    this.n = 0;
  }
  process(inputs) {
    if (!this.on) return true;
    const ch = inputs[0] && inputs[0][0];
    const len = ch ? ch.length : 128;
    if (this.n === 0) this.t0 = currentTime;
    for (let i = 0; i < len; i++) {
      this.buf[this.n++] = ch ? ch[i] : 0;
      if (this.n === this.buf.length) { this.flush(); this.t0 = currentTime + (i + 1) / sampleRate; }
    }
    return true;
  }
}
registerProcessor("pcm-recorder", PcmRecorder);
`;

const workletLoaded = new WeakMap<BaseAudioContext, Promise<boolean>>();

async function ensureWorklet(ctx: AudioContext): Promise<boolean> {
  if (!ctx.audioWorklet) return false;
  let p = workletLoaded.get(ctx);
  if (!p) {
    const url = URL.createObjectURL(new Blob([WORKLET], { type: "application/javascript" }));
    p = ctx.audioWorklet
      .addModule(url)
      .then(() => true)
      .catch(() => false)
      .finally(() => URL.revokeObjectURL(url));
    workletLoaded.set(ctx, p);
  }
  return p;
}

export interface PendingMeta {
  projectId: string;
  trackId: string;
  trackName: string;
  /** Timeline second at which the first sample belongs (before latency correction), if known. */
  startSec: number | null;
  bpm: number;
  startedAt: number;
}

interface PendingChunk {
  id: string;
  session: string;
  seq: number;
  sampleRate: number;
  mode: "wav" | "compressed";
  mimeType: string;
  data: Float32Array | Blob;
  /** Audio-clock time of the first sample (lossless mode, chunk 0). */
  time: number | null;
  meta: PendingMeta;
}

export interface RecordingResult {
  mode: "wav" | "compressed";
  samples: Float32Array | null;
  blob: Blob | null;
  mimeType: string;
  sampleRate: number;
  /** Audio-clock time of sample 0 (exact in lossless mode, estimated otherwise). */
  firstSampleTime: number;
  durationSec: number;
}

function pickMime(): string {
  const options = ["audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/mp4;codecs=mp4a.40.2", "audio/mp4", "audio/webm"];
  if (typeof MediaRecorder === "undefined") return "";
  return options.find((m) => MediaRecorder.isTypeSupported?.(m)) ?? "";
}

export function compressedSupported(): boolean {
  return typeof MediaRecorder !== "undefined" && pickMime() !== "";
}

export class Recorder {
  readonly session = newId("rec");
  private chunks: Float32Array[] = [];
  private blobs: Blob[] = [];
  private firstTime: number | null = null;
  private seq = 0;
  private unsaved: Float32Array[] = [];
  private lastFlush = 0;
  private node: AudioWorkletNode | ScriptProcessorNode | null = null;
  private media: MediaRecorder | null = null;
  private mime = "audio/wav";
  private sink: GainNode | null = null;
  private stopping: ((v: void) => void) | null = null;
  /** Called with recorded seconds so far. */
  onProgress: ((seconds: number) => void) | null = null;
  /** Called if saving a recovery chunk fails (e.g. storage full). */
  onStorageError: ((err: unknown) => void) | null = null;

  constructor(
    private ctx: AudioContext,
    private source: AudioNode,
    private mode: "wav" | "compressed",
    private meta: PendingMeta,
  ) {}

  /** Begin capturing. Resolves once audio is flowing. */
  async start(): Promise<void> {
    if (this.mode === "compressed" && compressedSupported()) return this.startCompressed();
    this.mode = "wav";
    // A muted sink keeps the capture node pulled by the audio graph.
    this.sink = this.ctx.createGain();
    this.sink.gain.value = 0;
    this.sink.connect(this.ctx.destination);
    if (await ensureWorklet(this.ctx)) {
      const node = new AudioWorkletNode(this.ctx, "pcm-recorder", { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 1, channelCountMode: "explicit" });
      node.port.onmessage = (e: MessageEvent<{ samples?: Float32Array; time?: number; done?: boolean }>) => {
        if (e.data.samples) this.push(e.data.samples, e.data.time ?? null);
        if (e.data.done && this.stopping) this.stopping();
      };
      this.source.connect(node);
      node.connect(this.sink);
      node.port.postMessage("start");
      this.node = node;
    } else {
      // Fallback for browsers without AudioWorklet.
      const sp = this.ctx.createScriptProcessor(4096, 1, 1);
      sp.onaudioprocess = (e) => {
        const time = e.playbackTime - e.inputBuffer.duration;
        this.push(new Float32Array(e.inputBuffer.getChannelData(0)), time);
      };
      this.source.connect(sp);
      sp.connect(this.sink);
      this.node = sp;
    }
  }

  private startCompressed(): Promise<void> {
    const dest = this.ctx.createMediaStreamDestination();
    this.source.connect(dest);
    this.mime = pickMime();
    const rec = new MediaRecorder(dest.stream, { mimeType: this.mime, audioBitsPerSecond: 192000 });
    this.media = rec;
    return new Promise((resolve) => {
      rec.onstart = () => {
        // MediaRecorder gives no audio-clock stamp; this estimate may be off by a few tens of ms.
        this.firstTime = this.ctx.currentTime - ((this.ctx as AudioContext & { outputLatency?: number }).baseLatency ?? 0);
        resolve();
      };
      rec.ondataavailable = (e) => {
        if (!e.data.size) return;
        this.blobs.push(e.data);
        this.onProgress?.(this.ctx.currentTime - (this.firstTime ?? this.ctx.currentTime));
        void this.persist(e.data, this.seq === 0 ? this.firstTime : null);
      };
      rec.start(2000);
    });
  }

  private push(samples: Float32Array, time: number | null) {
    if (this.firstTime === null && time !== null) this.firstTime = time;
    this.chunks.push(samples);
    this.unsaved.push(samples);
    const total = this.chunks.reduce((a, c) => a + c.length, 0);
    this.onProgress?.(total / this.ctx.sampleRate);
    if (total - this.lastFlush >= this.ctx.sampleRate * 2) {
      this.lastFlush = total;
      const block = concatFloat32(this.unsaved);
      this.unsaved = [];
      void this.persist(block, this.seq === 0 ? this.firstTime : null);
    }
  }

  private async persist(data: Float32Array | Blob, time: number | null) {
    const chunk: PendingChunk = {
      id: `${this.session}_${String(this.seq).padStart(6, "0")}`,
      session: this.session,
      seq: this.seq++,
      sampleRate: this.ctx.sampleRate,
      mode: this.mode,
      mimeType: this.mime,
      data,
      time,
      meta: this.meta,
    };
    try {
      await dbPut("pending", chunk);
    } catch (err) {
      this.onStorageError?.(err);
    }
  }

  async stop(): Promise<RecordingResult> {
    if (this.media) {
      const rec = this.media;
      await new Promise<void>((resolve) => {
        rec.onstop = () => resolve();
        rec.stop();
      });
      const blob = new Blob(this.blobs, { type: this.mime });
      return { mode: "compressed", samples: null, blob, mimeType: this.mime, sampleRate: this.ctx.sampleRate, firstSampleTime: this.firstTime ?? 0, durationSec: 0 };
    }
    if (this.node instanceof AudioWorkletNode) {
      const node = this.node;
      await new Promise<void>((resolve) => {
        this.stopping = resolve;
        node.port.postMessage("stop");
        setTimeout(resolve, 500);
      });
    }
    try {
      this.source.disconnect(this.node!);
    } catch {
      /* already disconnected */
    }
    this.node?.disconnect();
    this.sink?.disconnect();
    const samples = concatFloat32(this.chunks);
    return {
      mode: "wav",
      samples,
      blob: null,
      mimeType: "audio/wav",
      sampleRate: this.ctx.sampleRate,
      firstSampleTime: this.firstTime ?? 0,
      durationSec: samples.length / this.ctx.sampleRate,
    };
  }

  /** Drop the crash-recovery chunks once the take is safely saved (or discarded). */
  async discardPending(): Promise<void> {
    await discardPendingSession(this.session);
  }
}

export interface PendingSession {
  session: string;
  meta: PendingMeta;
  mode: "wav" | "compressed";
  chunks: number;
  seconds: number;
}

/** Recordings that were interrupted before they could be saved. */
export async function listPendingSessions(): Promise<PendingSession[]> {
  const all = await dbAll<PendingChunk>("pending");
  const map = new Map<string, PendingSession>();
  for (const c of all) {
    const s = map.get(c.session) ?? { session: c.session, meta: c.meta, mode: c.mode, chunks: 0, seconds: 0 };
    s.chunks++;
    if (c.data instanceof Float32Array) s.seconds += c.data.length / c.sampleRate;
    else s.seconds += 2;
    map.set(c.session, s);
  }
  return [...map.values()];
}

/** Reassemble an interrupted recording. */
export async function recoverPendingSession(session: string): Promise<{ meta: PendingMeta; samples: Float32Array | null; blob: Blob | null; sampleRate: number; mimeType: string } | null> {
  const chunks = (await dbByIndex<PendingChunk>("pending", "session", session)).sort((a, b) => a.seq - b.seq);
  if (!chunks.length) return null;
  const first = chunks[0];
  if (first.mode === "compressed") {
    return { meta: first.meta, samples: null, blob: new Blob(chunks.map((c) => c.data as Blob), { type: first.mimeType }), sampleRate: first.sampleRate, mimeType: first.mimeType };
  }
  return { meta: first.meta, samples: concatFloat32(chunks.map((c) => c.data as Float32Array)), blob: null, sampleRate: first.sampleRate, mimeType: "audio/wav" };
}

export async function discardPendingSession(session: string): Promise<void> {
  const chunks = await dbByIndex<PendingChunk>("pending", "session", session);
  for (const c of chunks) await dbDelete("pending", c.id);
}

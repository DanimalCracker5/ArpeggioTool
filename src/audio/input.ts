/**
 * Audio input: device list, permission, and one shared live input chain.
 *
 *   mic/interface ─► channel pick ─► gain ─┬─► analyser (meter, tuner)
 *                                          ├─► recorder tap
 *                                          └─► monitor (off by default)
 *
 * Voice processing (echo cancellation, noise suppression, auto gain) is
 * turned off because it ruins guitar tone. Browsers may ignore the request;
 * `settings()` reports what was actually applied.
 */

import type { AudioPrefs } from "../state/persist";
import { getAudioContext } from "./engine";

export type DeviceKind = "usb" | "virtual" | "monitor" | "builtin" | "bluetooth" | "other";

export interface InputDevice {
  deviceId: string;
  label: string;
  kind: DeviceKind;
  groupId: string;
}

export function inputSupported(): boolean {
  return typeof navigator !== "undefined" && Boolean(navigator.mediaDevices?.getUserMedia);
}

/** Best guess at what a device is, from its label. Only used for hints. */
export function classifyDevice(label: string): DeviceKind {
  const l = label.toLowerCase();
  if (/monitor of|\.monitor|loopback|stereo mix|what u hear/.test(l)) return "monitor";
  if (/null|virtual|remap|soundshed|pipewire|pulse|jack|blackhole|vb-audio|cable output|voicemeeter/.test(l)) return "virtual";
  if (/irig|usb|focusrite|scarlett|behringer|presonus|steinberg|line 6|boss|katana|zoom|interface|audient|motu|universal audio|ik multimedia/.test(l)) return "usb";
  if (/bluetooth|airpods|headset/.test(l)) return "bluetooth";
  if (/built-in|internal|default|microphone array|macbook|laptop/.test(l)) return "builtin";
  return "other";
}

export async function permissionState(): Promise<"granted" | "denied" | "prompt" | "unknown"> {
  try {
    const status = await navigator.permissions?.query({ name: "microphone" as PermissionName });
    return status ? (status.state as "granted" | "denied" | "prompt") : "unknown";
  } catch {
    return "unknown";
  }
}

/** Ask for microphone access once so device labels become visible. */
export async function requestPermission(): Promise<boolean> {
  try {
    const s = await navigator.mediaDevices.getUserMedia({ audio: true });
    s.getTracks().forEach((t) => t.stop());
    return true;
  } catch {
    return false;
  }
}

export async function listInputs(): Promise<InputDevice[]> {
  if (!navigator.mediaDevices?.enumerateDevices) return [];
  const all = await navigator.mediaDevices.enumerateDevices();
  return all
    .filter((d) => d.kind === "audioinput")
    .map((d, i) => ({ deviceId: d.deviceId, label: d.label || `Input ${i + 1} (allow microphone access to see its name)`, kind: classifyDevice(d.label), groupId: d.groupId }));
}

export function constraintsFor(prefs: Pick<AudioPrefs, "deviceId">): MediaStreamConstraints {
  const audio: MediaTrackConstraints & Record<string, unknown> = {
    echoCancellation: false,
    noiseSuppression: false,
    autoGainControl: false,
    channelCount: { ideal: 2 },
  };
  if (prefs.deviceId) audio.deviceId = { exact: prefs.deviceId };
  // Older Chrome builds also honour these legacy flags.
  audio.googEchoCancellation = false;
  audio.googAutoGainControl = false;
  audio.googNoiseSuppression = false;
  audio.googHighpassFilter = false;
  return { audio, video: false };
}

export interface LiveInput {
  stream: MediaStream;
  ctx: AudioContext;
  /** Post-gain mono signal: what gets recorded. */
  output: GainNode;
  analyser: AnalyserNode;
  analyserLeft: AnalyserNode;
  analyserRight: AnalyserNode;
  channels: number;
  label: string;
  deviceId: string | null;
  settings: MediaTrackSettings;
}

let live: LiveInput | null = null;
let monitorGain: GainNode | null = null;
let pickNodes: { left: GainNode; right: GainNode } | null = null;
const listeners = new Set<(input: LiveInput | null) => void>();

export function onInputChange(fn: (input: LiveInput | null) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function currentInput(): LiveInput | null {
  return live;
}

function applyChannel(channel: AudioPrefs["channel"], channels: number) {
  if (!pickNodes) return;
  if (channels < 2) {
    pickNodes.left.gain.value = 1;
    pickNodes.right.gain.value = 0;
    return;
  }
  pickNodes.left.gain.value = channel === "right" ? 0 : channel === "mix" ? 0.5 : 1;
  pickNodes.right.gain.value = channel === "left" ? 0 : channel === "mix" ? 0.5 : 1;
}

/** Open (or re-open) the input described by the preferences. */
export async function openInput(prefs: AudioPrefs): Promise<LiveInput> {
  const ctx = getAudioContext();
  if (!ctx) throw new Error("This browser can't process audio (Web Audio API missing).");
  if (!inputSupported()) throw new Error("This browser doesn't allow audio input here. Use a recent browser over https or localhost.");
  closeInput();
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia(constraintsFor(prefs));
  } catch (err) {
    const e = err as { name?: string };
    if (e.name === "OverconstrainedError" && prefs.deviceId) {
      // The saved device is gone (unplugged, or ids changed): fall back to the default input.
      stream = await navigator.mediaDevices.getUserMedia(constraintsFor({ deviceId: null }));
    } else if (e.name === "NotAllowedError") {
      throw new Error("Microphone access was blocked. Allow it in the browser's site settings, then try again.");
    } else if (e.name === "NotFoundError") {
      throw new Error("No audio input was found. Plug in your interface or microphone and press Refresh.");
    } else if (e.name === "NotReadableError") {
      throw new Error("The input is busy or unavailable. Close other apps using it (or check the system sound settings) and try again.");
    } else throw err;
  }
  const track = stream.getAudioTracks()[0];
  const settings = track?.getSettings() ?? {};
  const source = ctx.createMediaStreamSource(stream);
  const channels = Math.max(1, settings.channelCount ?? source.channelCount ?? 1);
  const splitter = ctx.createChannelSplitter(2);
  const left = ctx.createGain();
  const right = ctx.createGain();
  pickNodes = { left, right };
  const output = ctx.createGain();
  output.gain.value = prefs.gain;
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 4096;
  analyser.smoothingTimeConstant = 0;
  const analyserLeft = ctx.createAnalyser();
  const analyserRight = ctx.createAnalyser();
  analyserLeft.fftSize = analyserRight.fftSize = 1024;
  source.connect(splitter);
  splitter.connect(left, 0);
  splitter.connect(right, 1);
  splitter.connect(analyserLeft, 0);
  splitter.connect(analyserRight, 1);
  left.connect(output);
  right.connect(output);
  output.connect(analyser);
  monitorGain = ctx.createGain();
  monitorGain.gain.value = 0;
  output.connect(monitorGain).connect(ctx.destination);
  applyChannel(prefs.channel, channels);
  live = { stream, ctx, output, analyser, analyserLeft, analyserRight, channels, label: track?.label ?? "Input", deviceId: settings.deviceId ?? prefs.deviceId, settings };
  track?.addEventListener("ended", () => {
    if (live?.stream === stream) closeInput();
  });
  listeners.forEach((l) => l(live));
  return live;
}

export function setInputGain(gain: number): void {
  if (live) live.output.gain.setTargetAtTime(gain, live.ctx.currentTime, 0.01);
}

export function setInputChannel(channel: AudioPrefs["channel"]): void {
  if (live) applyChannel(channel, live.channels);
}

/** Hear the input through the speakers/headphones. Use headphones to avoid feedback. */
export function setMonitor(on: boolean): void {
  if (monitorGain && live) monitorGain.gain.setTargetAtTime(on ? 1 : 0, live.ctx.currentTime, 0.01);
}

export function closeInput(): void {
  if (!live) return;
  live.stream.getTracks().forEach((t) => t.stop());
  try {
    live.output.disconnect();
  } catch {
    /* already disconnected */
  }
  live = null;
  monitorGain = null;
  pickNodes = null;
  listeners.forEach((l) => l(null));
}

/** Peak (0–1) and RMS of the analyser's current frame. */
export function readLevel(analyser: AnalyserNode, buffer?: Float32Array<ArrayBuffer>): { peak: number; rms: number } {
  const data = buffer ?? new Float32Array(analyser.fftSize);
  analyser.getFloatTimeDomainData(data);
  let peak = 0;
  let sum = 0;
  for (let i = 0; i < data.length; i++) {
    const v = Math.abs(data[i]);
    if (v > peak) peak = v;
    sum += data[i] * data[i];
  }
  return { peak, rms: Math.sqrt(sum / data.length) };
}

/** Input latency the browser reports for the live track, in seconds (0 if unknown). */
export function inputLatency(): number {
  const s = live?.settings as (MediaTrackSettings & { latency?: number }) | undefined;
  return s?.latency ?? 0;
}

export function toDb(v: number): number {
  return v <= 0 ? -Infinity : 20 * Math.log10(v);
}

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { actions, store } from "../state/store";
import { closeInput, currentInput, type LiveInput, onInputChange, openInput, readLevel } from "./input";

/** The shared live input (or null when none is open). */
export function useLiveInput(): LiveInput | null {
  return useSyncExternalStore(onInputChange, currentInput, () => null);
}

/** Open the input from saved preferences; returns an error message or null. */
export async function openSavedInput(): Promise<string | null> {
  try {
    const input = await openInput(store.get().data.audio);
    const prefs = store.get().data.audio;
    if (input.deviceId && input.deviceId !== prefs.deviceId) actions.updateAudio({ deviceId: input.deviceId, deviceLabel: input.label });
    else if (!prefs.deviceLabel) actions.updateAudio({ deviceLabel: input.label });
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : "Couldn't open the audio input.";
  }
}

export { closeInput };

export interface Level {
  peak: number;
  rms: number;
  /** Peak hit ≥ 0.98 within the last 1.5 s. */
  clipping: boolean;
  left: number;
  right: number;
}

const SILENT: Level = { peak: 0, rms: 0, clipping: false, left: 0, right: 0 };

/** Live meter values, updated every animation frame while an input is open. */
export function useLevel(input: LiveInput | null, enabled = true): Level {
  const [level, setLevel] = useState<Level>(SILENT);
  const clipAt = useRef(0);
  useEffect(() => {
    if (!input || !enabled) {
      setLevel(SILENT);
      return;
    }
    let frame = 0;
    const buf = new Float32Array(input.analyser.fftSize);
    const small = new Float32Array(input.analyserLeft.fftSize);
    let last = 0;
    const loop = (t: number) => {
      frame = requestAnimationFrame(loop);
      if (t - last < 40) return;
      last = t;
      const main = readLevel(input.analyser, buf);
      const l = readLevel(input.analyserLeft, small).peak;
      const r = input.channels > 1 ? readLevel(input.analyserRight, small).peak : 0;
      if (main.peak >= 0.98) clipAt.current = t;
      setLevel({ peak: main.peak, rms: main.rms, clipping: t - clipAt.current < 1500 && clipAt.current > 0, left: l, right: r });
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [input, enabled]);
  return level;
}

/** Re-render on an interval (e.g. for a running clock). */
export function useNow(ms: number, on = true): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms, on]);
  return now;
}

/** Keep the screen awake while `on` (where the browser supports it). */
export function useWakeLock(on: boolean): boolean {
  const [held, setHeld] = useState(false);
  const lock = useRef<WakeLockSentinel | null>(null);
  const acquire = useCallback(async () => {
    try {
      const wl = (navigator as Navigator & { wakeLock?: { request(type: "screen"): Promise<WakeLockSentinel> } }).wakeLock;
      if (!wl) return;
      lock.current = await wl.request("screen");
      setHeld(true);
      lock.current.addEventListener("release", () => setHeld(false));
    } catch {
      setHeld(false);
    }
  }, []);
  useEffect(() => {
    if (!on) return;
    void acquire();
    const again = () => {
      if (document.visibilityState === "visible") void acquire();
    };
    document.addEventListener("visibilitychange", again);
    return () => {
      document.removeEventListener("visibilitychange", again);
      void lock.current?.release().catch(() => undefined);
      lock.current = null;
      setHeld(false);
    };
  }, [on, acquire]);
  return held;
}

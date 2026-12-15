import { useEffect, useRef, useState } from "react";
import { isAudioSupported } from "../../audio/engine";
import type { DrumStyle } from "../../audio/timeline";
import { stop as stopJam } from "../../jam/session";
import { usePlayhead } from "../../jam/usePlayhead";
import { logPractice } from "../../practice/log";
import { metronome, tapTempo, useMetronomeState } from "../../practice/metronome";
import { formatDuration } from "../../practice/stats";
import { actions, useApp } from "../../state/store";
import { Segmented } from "../Segmented";

export function BeatDots({ beats, current, countIn = false }: { beats: number; current: number | null; countIn?: boolean }) {
  return (
    <div className={`beat-dots${countIn ? " is-count" : ""}`} aria-hidden="true">
      {Array.from({ length: beats }, (_, i) => (
        <span key={i} className={`beat-dot${i === 0 ? " is-one" : ""}${current === i ? " is-on" : ""}`} />
      ))}
    </div>
  );
}

export function TempoControl({ bpm, onChange, min = 30, max = 260, label = "Tempo" }: { bpm: number; onChange: (bpm: number) => void; min?: number; max?: number; label?: string }) {
  const clamp = (v: number) => Math.max(min, Math.min(max, Math.round(v)));
  return (
    <div className="tempo">
      <button type="button" className="btn btn-sm" aria-label={`${label} down 5`} onClick={() => onChange(clamp(bpm - 5))}>
        −5
      </button>
      <button type="button" className="btn btn-sm" aria-label={`${label} down 1`} onClick={() => onChange(clamp(bpm - 1))}>
        −1
      </button>
      <label className="tempo-value">
        <input type="number" inputMode="numeric" min={min} max={max} value={bpm} aria-label={`${label} in beats per minute`} onChange={(e) => onChange(clamp(Number(e.target.value) || bpm))} />
        <span>bpm</span>
      </label>
      <button type="button" className="btn btn-sm" aria-label={`${label} up 1`} onClick={() => onChange(clamp(bpm + 1))}>
        +1
      </button>
      <button type="button" className="btn btn-sm" aria-label={`${label} up 5`} onClick={() => onChange(clamp(bpm + 5))}>
        +5
      </button>
      <input className="tempo-slider" type="range" min={min} max={max} value={bpm} aria-label={label} onChange={(e) => onChange(clamp(Number(e.target.value)))} />
    </div>
  );
}

export function Metronome() {
  const saved = useApp((s) => s.data.metronome);
  const state = useMetronomeState();
  const running = state === "playing";
  const [drums, setDrums] = useState<DrumStyle>("off");
  const [volume, setVolume] = useState(0.8);
  const [taps, setTaps] = useState<number[]>([]);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [lastRun, setLastRun] = useState<{ start: number; sec: number; bpm: number } | null>(null);
  const [logged, setLogged] = useState(false);
  const head = usePlayhead(metronome.subscribeTicks, running);
  const startRef = useRef<number | null>(null);

  useEffect(() => metronome.configure({ bpm: saved.bpm, beats: saved.beats, drums, volume }), [saved.bpm, saved.beats, drums, volume]);
  useEffect(() => () => metronome.stop(), []);

  const toggle = () => {
    if (running) {
      metronome.stop();
      if (startRef.current) {
        const sec = (Date.now() - startRef.current) / 1000;
        if (sec >= 20) {
          setLastRun({ start: startRef.current, sec, bpm: saved.bpm });
          setLogged(false);
        }
      }
      startRef.current = null;
      setStartedAt(null);
    } else {
      stopJam();
      metronome.start();
      startRef.current = Date.now();
      setStartedAt(Date.now());
    }
  };

  const tap = () => {
    const now = performance.now();
    const next = [...taps.filter((t) => now - t < 4000), now];
    setTaps(next);
    const bpm = tapTempo(next);
    if (bpm) actions.setMetronome({ bpm });
  };

  if (!isAudioSupported()) return <p className="notice">This browser can’t play audio (Web Audio isn’t available).</p>;

  return (
    <div className="explorer card metronome">
      <h1 className="explorer-title">Metronome</h1>
      <p className="explorer-lead">Sample-accurate clicks scheduled on the audio clock. Beat 1 is accented.</p>
      <div className="metro-display">
        <BeatDots beats={saved.beats} current={running && head ? head.beatInBar : null} />
        <p className="metro-bpm" aria-live="off">
          {saved.bpm} <span>bpm</span>
        </p>
      </div>
      <TempoControl bpm={saved.bpm} onChange={(bpm) => actions.setMetronome({ bpm })} />
      <div className="control-row">
        <button type="button" className={`btn btn-primary btn-lg${running ? " is-on" : ""}`} onClick={toggle}>
          {running ? "Stop" : "Start"}
        </button>
        <button type="button" className="btn btn-lg" onClick={tap}>
          Tap tempo
        </button>
        {startedAt && <MetroClock since={startedAt} />}
      </div>
      <div className="control-grid">
        <label className="field">
          <span>Beats per bar</span>
          <select value={saved.beats} onChange={(e) => actions.setMetronome({ beats: Number(e.target.value) })}>
            {[2, 3, 4, 5, 6, 7].map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Volume</span>
          <input type="range" min={0} max={1.5} step={0.05} value={volume} onChange={(e) => setVolume(Number(e.target.value))} />
        </label>
      </div>
      <div className="field">
        <span>Drum groove</span>
        <Segmented<DrumStyle>
          size="sm"
          label="Drum groove"
          value={drums}
          onChange={setDrums}
          options={[
            { value: "off", label: "Click only" },
            { value: "rock", label: "Rock" },
            { value: "pop", label: "Pop" },
            { value: "shuffle", label: "Shuffle" },
            { value: "four", label: "Four on the floor" },
          ]}
        />
      </div>
      {lastRun && !logged && (
        <div className="log-offer">
          <p>
            You played for {formatDuration(lastRun.sec)} at {lastRun.bpm} bpm.
          </p>
          <button
            type="button"
            className="btn"
            onClick={() => {
              void logPractice({ spec: { kind: "rhythm", bpm: lastRun.bpm }, start: lastRun.start, durationSec: lastRun.sec, bpm: lastRun.bpm });
              setLogged(true);
            }}
          >
            Log as rhythm practice
          </button>
          <button type="button" className="btn btn-quiet" onClick={() => setLastRun(null)}>
            Don’t log
          </button>
        </div>
      )}
      {logged && <p className="muted">Logged. It counts toward today’s practice time.</p>}
      <button type="button" className="btn btn-quiet" onClick={() => actions.startExercise({ kind: "rhythm", bpm: saved.bpm })}>
        Measure my timing (tap drill) →
      </button>
    </div>
  );
}

function MetroClock({ since }: { since: number }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  return <span className="metro-clock">{formatClock((now - since) / 1000)}</span>;
}

export function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

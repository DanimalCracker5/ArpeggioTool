import { useEffect, useState } from "react";
import { inputSupported } from "../../audio/input";
import { closestString, detectPitch, nearestNote } from "../../audio/pitch";
import { openSavedInput, useLiveInput } from "../../audio/useInput";
import { actions, useApp } from "../../state/store";
import { commonName, mod12, noteName } from "../../theory/notes";

interface Reading {
  frequency: number;
  midi: number;
  cents: number;
}

export function midiName(midi: number): string {
  return `${noteName(commonName(mod12(midi)))}${Math.floor(midi / 12) - 1}`;
}

/** Shared "no input yet" block with a button that opens the saved input. */
export function InputGate({ purpose }: { purpose: string }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const label = useApp((s) => s.data.audio.deviceLabel);
  if (!inputSupported()) return <p className="notice">This browser doesn’t allow audio input here. Use a recent browser over https (or localhost).</p>;
  return (
    <div className="input-gate">
      <p>
        {purpose} needs your guitar signal. {label ? `Last used: ${label}.` : "Choose an input in Audio setup, or use the default microphone."}
      </p>
      <div className="control-row">
        <button
          type="button"
          className="btn btn-primary"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setError(await openSavedInput());
            setBusy(false);
          }}
        >
          {busy ? "Opening…" : label ? `Use ${label}` : "Use default input"}
        </button>
        <button type="button" className="btn" onClick={() => actions.navigate({ section: "practice", sub: "audio" })}>
          Audio setup
        </button>
      </div>
      {error && (
        <p className="notice" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

export function Tuner() {
  const input = useLiveInput();
  const [reading, setReading] = useState<Reading | null>(null);

  useEffect(() => {
    if (!input) return;
    const buf = new Float32Array(input.analyser.fftSize);
    let smooth: Reading | null = null;
    let silentFrames = 0;
    const id = setInterval(() => {
      input.analyser.getFloatTimeDomainData(buf);
      const p = detectPitch(buf, input.ctx.sampleRate, { minFreq: 60, maxFreq: 1000 });
      if (!p || p.clarity < 0.85) {
        if (++silentFrames > 12) setReading((smooth = null));
        return;
      }
      silentFrames = 0;
      const n = nearestNote(p.frequency);
      if (smooth && smooth.midi === n.midi) smooth = { frequency: p.frequency, midi: n.midi, cents: smooth.cents * 0.6 + n.cents * 0.4 };
      else smooth = { frequency: p.frequency, midi: n.midi, cents: n.cents };
      setReading(smooth);
    }, 50);
    return () => clearInterval(id);
  }, [input]);

  const inTune = reading && Math.abs(reading.cents) <= 5;
  const string = reading ? closestString(reading.frequency) : null;

  return (
    <div className="explorer card tuner">
      <h1 className="explorer-title">Tuner</h1>
      <p className="explorer-lead">Standard tuning E A D G B E. Play one string at a time and let it ring; the tuner hears single notes, not chords.</p>
      {!input ? (
        <InputGate purpose="The tuner" />
      ) : (
        <>
          <div className={`tuner-face${inTune ? " is-in" : ""}`} role="status" aria-live="polite">
            <p className="tuner-note">{reading ? midiName(reading.midi) : "—"}</p>
            <div className="tuner-meter" aria-hidden="true">
              <span className="tuner-center" />
              {reading && <span className="tuner-needle" style={{ left: `${50 + Math.max(-50, Math.min(50, reading.cents))}%` }} />}
            </div>
            <p className="tuner-text">
              {!reading
                ? "Listening…"
                : inTune
                  ? "In tune"
                  : `${Math.abs(Math.round(reading.cents))} cents ${reading.cents < 0 ? "flat: tighten" : "sharp: loosen"}`}
            </p>
            {reading && (
              <p className="muted small">
                {reading.frequency.toFixed(1)} Hz{string ? ` · nearest string: ${string.number} (${string.label})` : ""}
              </p>
            )}
          </div>
          <p className="muted small">Input: {input.label}</p>
        </>
      )}
    </div>
  );
}

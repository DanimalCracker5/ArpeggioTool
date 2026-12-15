import { useCallback, useEffect, useRef, useState } from "react";
import { detectOnsets, measureLatency } from "../../audio/calibrate";
import { getAudioContext, isAudioSupported, masterBus, outputLatency } from "../../audio/engine";
import {
  type DeviceKind,
  type InputDevice,
  inputLatency,
  inputSupported,
  type LiveInput,
  listInputs,
  permissionState,
  requestPermission,
  setInputChannel,
  setInputGain,
  setMonitor,
  toDb,
} from "../../audio/input";
import { click } from "../../audio/instruments";
import { compressedSupported, Recorder } from "../../audio/recorder";
import { closeInput, openSavedInput, useLevel, useLiveInput } from "../../audio/useInput";
import { encodeWav } from "../../audio/wav";
import { actions, useApp } from "../../state/store";
import { Segmented } from "../Segmented";

const KIND_HINT: Record<DeviceKind, string> = {
  usb: "Audio interface",
  virtual: "Virtual / routed source",
  monitor: "Monitor of an output (records what the computer plays)",
  builtin: "Built-in microphone",
  bluetooth: "Bluetooth (adds delay; avoid for recording)",
  other: "",
};

function Meter({ value, label, clip }: { value: number; label: string; clip?: boolean }) {
  const db = toDb(value);
  const pct = Number.isFinite(db) ? Math.max(0, Math.min(100, ((db + 60) / 60) * 100)) : 0;
  return (
    <div className="meter" role="meter" aria-label={label} aria-valuemin={-60} aria-valuemax={0} aria-valuenow={Number.isFinite(db) ? Math.round(db) : -60}>
      <div className={`meter-fill${clip ? " is-clip" : pct > 85 ? " is-hot" : ""}`} style={{ width: `${pct}%` }} />
      <span className="meter-label">
        {label} {Number.isFinite(db) ? `${Math.round(db)} dB` : "−∞"}
      </span>
    </div>
  );
}

function processingWarnings(input: LiveInput): string[] {
  const s = input.settings as MediaTrackSettings & Record<string, unknown>;
  const out: string[] = [];
  if (s.echoCancellation) out.push("echo cancellation");
  if (s.noiseSuppression) out.push("noise suppression");
  if (s.autoGainControl) out.push("automatic gain");
  return out;
}

/** Plays clicks through the speakers while recording and measures how late they arrive. */
async function runCalibration(input: LiveInput, onStatus: (s: string) => void): Promise<number | null> {
  const ctx = getAudioContext();
  const out = masterBus();
  if (!ctx || !out) return null;
  const rec = new Recorder(input.ctx, input.output, "wav", { projectId: "calibration", trackId: "calibration", trackName: "Calibration", startSec: null, bpm: 120, startedAt: Date.now() });
  await rec.start();
  const t0 = ctx.currentTime + 0.6;
  const expected: number[] = [];
  for (let i = 0; i < 8; i++) {
    const t = t0 + i * 0.5;
    expected.push(t);
    click(ctx, out, t, true);
  }
  onStatus("Listening for 8 clicks…");
  await new Promise((r) => setTimeout(r, (t0 - ctx.currentTime + 4 + 0.8) * 1000));
  const result = await rec.stop();
  await rec.discardPending();
  if (!result.samples) return null;
  const onsets = detectOnsets(result.samples, result.sampleRate).map((i) => result.firstSampleTime + i / result.sampleRate);
  const m = measureLatency(onsets, expected);
  return m ? m.latencyMs : null;
}

export function AudioSettings() {
  const prefs = useApp((s) => s.data.audio);
  const input = useLiveInput();
  const level = useLevel(input);
  const [devices, setDevices] = useState<InputDevice[]>([]);
  const [permission, setPermission] = useState<string>("unknown");
  const [error, setError] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  const [monitor, setMonitorState] = useState(false);
  const [test, setTest] = useState<{ state: "idle" | "recording" | "ready"; url?: string }>({ state: "idle" });
  const [calib, setCalib] = useState<string | null>(null);
  const testRec = useRef<Recorder | null>(null);

  const refresh = useCallback(async () => {
    setPermission(await permissionState());
    setDevices(await listInputs());
  }, []);

  useEffect(() => {
    void refresh();
    const on = () => void refresh();
    navigator.mediaDevices?.addEventListener?.("devicechange", on);
    return () => navigator.mediaDevices?.removeEventListener?.("devicechange", on);
  }, [refresh]);

  useEffect(() => () => setMonitor(false), []);
  useEffect(() => () => {
    if (test.url) URL.revokeObjectURL(test.url);
  }, [test.url]);

  const open = async (patch: Partial<typeof prefs> = {}) => {
    if (Object.keys(patch).length) actions.updateAudio(patch);
    setOpening(true);
    setError(await openSavedInput());
    setOpening(false);
    setMonitorState(false);
    void refresh();
  };

  if (!isAudioSupported() || !inputSupported()) {
    return (
      <div className="explorer card">
        <h1 className="explorer-title">Audio setup</h1>
        <p className="notice">This browser can’t use audio input here. Use a recent Chrome, Edge, Firefox or Safari, over https or on localhost.</p>
      </div>
    );
  }

  const selected = devices.find((d) => d.deviceId === prefs.deviceId) ?? devices.find((d) => d.label === prefs.deviceLabel);
  const stereo = input ? input.channels > 1 : false;
  const silentSide = stereo && level.peak > 0.02 ? (level.left < 0.002 ? "left" : level.right < 0.002 ? "right" : null) : null;
  const warnings = input ? processingWarnings(input) : [];
  const estimate = Math.round((outputLatency() + inputLatency()) * 1000);

  return (
    <div className="audio-settings">
      <section className="explorer card">
        <h1 className="explorer-title">Audio setup</h1>
        <p className="explorer-lead">Choose the input your guitar comes in on. Everything stays on this device; nothing is uploaded.</p>

        {permission !== "granted" && (
          <div className="input-gate">
            <p>{permission === "denied" ? "Microphone access is blocked for this site. Allow it in the browser’s site settings (the icon left of the address), then press Refresh." : "The browser hides input names until you allow microphone access once."}</p>
            {permission !== "denied" && (
              <button
                type="button"
                className="btn btn-primary"
                onClick={async () => {
                  const ok = await requestPermission();
                  if (!ok) setError("Access wasn’t granted.");
                  void refresh();
                }}
              >
                Allow microphone access
              </button>
            )}
          </div>
        )}

        <div className="field">
          <span>Input device</span>
          <div className="control-row wrap">
            <select
              value={selected?.deviceId ?? ""}
              aria-label="Input device"
              onChange={(e) => {
                const d = devices.find((x) => x.deviceId === e.target.value);
                void open({ deviceId: d?.deviceId || null, deviceLabel: d?.label ?? null });
              }}
            >
              <option value="">System default input</option>
              {devices.map((d) => (
                <option key={d.deviceId} value={d.deviceId}>
                  {d.label}
                  {KIND_HINT[d.kind] ? ` — ${KIND_HINT[d.kind]}` : ""}
                </option>
              ))}
            </select>
            <button type="button" className="btn" onClick={() => void refresh()}>
              Refresh
            </button>
            {input ? (
              <button type="button" className="btn btn-quiet" onClick={() => closeInput()}>
                Close input
              </button>
            ) : (
              <button type="button" className="btn btn-primary" disabled={opening} onClick={() => void open()}>
                {opening ? "Opening…" : "Open input"}
              </button>
            )}
          </div>
          {prefs.deviceLabel && !selected && devices.length > 0 && <p className="muted small">Your saved input “{prefs.deviceLabel}” isn’t connected right now; the default input is used instead.</p>}
        </div>
        {error && (
          <p className="notice" role="alert">
            {error}
          </p>
        )}

        {input && (
          <>
            <p className="muted small">
              Open: <strong>{input.label}</strong> · {input.channels} channel{input.channels > 1 ? "s" : ""} · {Math.round(input.ctx.sampleRate / 100) / 10} kHz
            </p>
            <div className="meters">
              <Meter value={level.peak} label="Level" clip={level.clipping} />
              {stereo && <Meter value={level.left} label="Left" />}
              {stereo && <Meter value={level.right} label="Right" />}
            </div>
            {level.clipping && (
              <p className="notice" role="alert">
                Clipping: the signal is hitting the top. Lower the gain here or on your interface.
              </p>
            )}
            {!level.clipping && level.peak > 0 && level.peak < 0.03 && <p className="muted small">Very quiet. Play a few strums; aim for peaks around −12 dB.</p>}
            {silentSide && <p className="notice">The {silentSide} channel is silent. If your guitar is only on one side, choose the other channel below.</p>}
            {warnings.length > 0 && <p className="notice">The browser kept {warnings.join(", ")} on despite the request to turn it off. Guitar may sound squashed; try another browser if it bothers you.</p>}

            <div className="control-grid">
              <label className="field">
                <span>Gain {prefs.gain === 1 ? "0 dB" : `${toDb(prefs.gain) > 0 ? "+" : ""}${toDb(prefs.gain).toFixed(1)} dB`}</span>
                <input
                  type="range"
                  min={-12}
                  max={12}
                  step={0.5}
                  value={toDb(prefs.gain)}
                  onChange={(e) => {
                    const gain = 10 ** (Number(e.target.value) / 20);
                    actions.updateAudio({ gain });
                    setInputGain(gain);
                  }}
                />
              </label>
              <div className="field">
                <span>Channel</span>
                <Segmented
                  size="sm"
                  label="Input channel"
                  value={prefs.channel}
                  onChange={(channel) => {
                    actions.updateAudio({ channel });
                    setInputChannel(channel);
                  }}
                  options={[
                    { value: "mix", label: "Both (mix)" },
                    { value: "left", label: "Left / 1" },
                    { value: "right", label: "Right / 2" },
                  ]}
                />
              </div>
            </div>

            <label className="check">
              <input
                type="checkbox"
                checked={monitor}
                onChange={(e) => {
                  setMonitorState(e.target.checked);
                  setMonitor(e.target.checked);
                }}
              />
              <span>Hear the input through this device (monitoring)</span>
            </label>
            {monitor && <p className="notice">Use headphones: with speakers, monitoring can howl with feedback. If you already hear yourself through your interface or SoundShed, turn this off to avoid an echo.</p>}

            <div className="field">
              <span>Test recording</span>
              <div className="control-row wrap">
                {test.state !== "recording" ? (
                  <button
                    type="button"
                    className="btn"
                    onClick={async () => {
                      const rec = new Recorder(input.ctx, input.output, "wav", { projectId: "test", trackId: "test", trackName: "Test", startSec: null, bpm: 0, startedAt: Date.now() });
                      testRec.current = rec;
                      await rec.start();
                      setTest({ state: "recording" });
                      setTimeout(async () => {
                        if (testRec.current !== rec) return;
                        const r = await rec.stop();
                        await rec.discardPending();
                        testRec.current = null;
                        setTest({ state: "ready", url: r.samples ? URL.createObjectURL(encodeWav([r.samples], r.sampleRate)) : undefined });
                      }, 5000);
                    }}
                  >
                    Record 5 seconds
                  </button>
                ) : (
                  <span className="rec-dot">Recording…</span>
                )}
                {test.state === "ready" && test.url && <audio controls src={test.url} />}
              </div>
            </div>
          </>
        )}
      </section>

      <section className="card">
        <h2 className="card-title">Recording format</h2>
        <Segmented
          label="Recording format"
          value={prefs.format}
          onChange={(format) => actions.updateAudio({ format })}
          options={[
            { value: "wav", label: "Lossless (WAV)" },
            { value: "compressed", label: "Compressed", title: compressedSupported() ? undefined : "Not supported in this browser" },
          ]}
        />
        <p className="muted small">
          Lossless keeps full quality and lines up exactly with the backing track (about 10 MB per minute). Compressed is roughly 10× smaller; its start time is estimated, so check alignment.
          {!compressedSupported() && " This browser can’t record compressed audio, so lossless is used."}
        </p>
      </section>

      <section className="card">
        <h2 className="card-title">Latency</h2>
        <p>
          Recorded takes are shifted earlier by this amount so they line up with the click. Current: <strong>{prefs.latencyMs} ms</strong> {prefs.latencyCalibrated ? "(measured)" : prefs.latencyMs ? "(set by hand)" : `(using the browser’s estimate, about ${estimate} ms)`}.
        </p>
        <ol className="ex-steps">
          <li>Turn the speakers up a little, or route the computer’s output back into your input (a loopback cable, or SoundShed’s monitor).</li>
          <li>Keep the room quiet and press Measure. The app plays 8 clicks and listens for them.</li>
        </ol>
        <div className="control-row wrap">
          <button
            type="button"
            className="btn btn-primary"
            disabled={!input || calib === "Listening for 8 clicks…"}
            onClick={async () => {
              if (!input) return;
              setCalib("Starting…");
              const ms = await runCalibration(input, setCalib);
              if (ms === null) setCalib("Couldn’t hear the clicks clearly. Turn the speakers up (or check the loopback) and try again.");
              else {
                actions.updateAudio({ latencyMs: ms, latencyCalibrated: true });
                setCalib(`Measured ${ms} ms.`);
              }
            }}
          >
            Measure latency
          </button>
          <label className="field inline">
            <span>Adjust by hand</span>
            <input type="number" min={-200} max={1000} value={prefs.latencyMs} onChange={(e) => actions.updateAudio({ latencyMs: Math.max(-200, Math.min(1000, Number(e.target.value) || 0)), latencyCalibrated: false })} />
            <span>ms</span>
          </label>
          <button type="button" className="btn btn-quiet" onClick={() => actions.updateAudio({ latencyMs: 0, latencyCalibrated: false })}>
            Use browser estimate
          </button>
        </div>
        {!input && <p className="muted small">Open an input above to measure.</p>}
        {calib && <p role="status">{calib}</p>}
        <p className="muted small">You can also nudge a single track’s timing in Jam Studio. Bluetooth headphones add a large, variable delay: use wired headphones for recording.</p>
      </section>

      <section className="card">
        <h2 className="card-title">Setup guides</h2>
        <details className="explain">
          <summary>iRig (or any USB / Lightning guitar interface)</summary>
          <ol>
            <li>Plug the interface in, then press Refresh above. It usually appears with its brand name (“iRig HD”, “USB Audio CODEC”…).</li>
            <li>Choose it, press Open input, and strum: the meter should move. If it stays flat, try the Left / Right channel options; many interfaces put the guitar on input 1 only.</li>
            <li>Set the interface’s own gain knob so loud strums peak around −12 dB here, then fine-tune with the Gain slider.</li>
            <li>Listen through the interface’s headphone output (direct monitoring) and leave “Hear the input” off here to avoid echo.</li>
            <li>Analog iRig adapters (headphone-jack style) appear as the phone or computer microphone; levels and quality depend on that jack.</li>
          </ol>
        </details>
        <details className="explain">
          <summary>Linux: recording SoundShed (or another amp sim) through PipeWire / PulseAudio</summary>
          <p>Browsers can only record inputs (sources). SoundShed plays to an output (a sink), so route its output into a virtual source first:</p>
          <ol>
            <li>
              Create a virtual sink and a source that listens to it:
              <pre>
                <code>{`pactl load-module module-null-sink sink_name=amp_out sink_properties=device.description=AmpSim-Out
pactl load-module module-remap-source master=amp_out.monitor source_name=amp_in source_properties=device.description=AmpSim-In`}</code>
              </pre>
            </li>
            <li>In SoundShed (or with pavucontrol / Helvum / qpwgraph), send SoundShed’s output to “AmpSim-Out”. To still hear it, add a loopback to your headphones: <code>pactl load-module module-loopback source=amp_out.monitor</code></li>
            <li>Press Refresh here and choose “AmpSim-In”. It shows as a virtual source.</li>
            <li>Alternatively choose the “Monitor of …” source of the output SoundShed plays to; this records everything played on that output, including the backing track, so the virtual sink is the cleaner choice.</li>
            <li>The modules last until you log out. To make them permanent, add the two load-module lines to <code>~/.config/pipewire/pipewire-pulse.conf.d/</code> or <code>~/.config/pulse/default.pa</code>.</li>
            <li>Run Measure latency afterwards: amp-sim routing adds delay.</li>
          </ol>
        </details>
        <p className="muted small">These steps are documented from the PipeWire / PulseAudio tools and have not been tested with physical iRig hardware or SoundShed as part of building this app.</p>
      </section>
    </div>
  );
}

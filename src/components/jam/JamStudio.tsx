import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { isAudioSupported } from "../../audio/engine";
import { discardPendingSession, listPendingSessions, type PendingSession, recoverPendingSession } from "../../audio/recorder";
import {
  clearMessage,
  closeProject,
  createProject,
  makeChord,
  onTick,
  openProject,
  pause,
  play,
  presetChords,
  progressionActions,
  restart,
  saveRecoveredTake,
  setLiveBpm,
  stop,
  transportBpm,
  updateProject,
  useAutoFlush,
  useJam,
} from "../../jam/session";
import { usePlayhead } from "../../jam/usePlayhead";
import { logPractice } from "../../practice/log";
import { formatDuration } from "../../practice/stats";
import { type Project, useProjects } from "../../storage/projects";
import { actions, useApp } from "../../state/store";
import type { Chord } from "../../theory/chords";
import { defaultKeys, keyId, keyName, parseKeyId } from "../../theory/keys";
import { presetsFor } from "../../theory/numerals";
import { Segmented } from "../Segmented";
import { TempoControl } from "../practice/Metronome";
import { Builder } from "./Builder";
import { LiveView, livePosition } from "./LiveView";
import { MelodyGrid, Mixer } from "./Mixer";
import { Tracks } from "./Tracks";

type Tab = "play" | "progression" | "sound" | "melody" | "record";

/** A chord progression handed over from elsewhere ("Jam with this"). */
let pendingProgression: { name: string; key: string; chords: { chord: Chord; numeral: string | null; beats: number }[] } | null = null;

/** Open Jam Studio with a new project holding these chords. */
export function jamWith(name: string, key: string, chords: { chord: Chord; numeral: string | null; beats: number }[]): void {
  pendingProgression = { name, key, chords };
  actions.navigate({ section: "practice", sub: "jam" });
}

function KeySelect({ value, onChange, label }: { value: string; onChange: (k: string) => void; label: string }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} aria-label={label}>
      {(["major", "minor"] as const).map((mode) => (
        <optgroup key={mode} label={mode === "major" ? "Major keys" : "Minor keys"}>
          {defaultKeys()
            .filter((k) => k.mode === mode)
            .map((k) => (
              <option key={keyId(k)} value={keyId(k)}>
                {keyName(k)}
              </option>
            ))}
        </optgroup>
      ))}
    </select>
  );
}

function Recovery() {
  const { recording } = useJam();
  const [pending, setPending] = useState<PendingSession[]>([]);
  const [busy, setBusy] = useState(false);
  const reload = useCallback(async () => {
    const all = await listPendingSessions();
    const real: PendingSession[] = [];
    for (const p of all) {
      if (p.meta.projectId === "test" || p.meta.projectId === "calibration") await discardPendingSession(p.session);
      else real.push(p);
    }
    setPending(real);
  }, []);
  useEffect(() => {
    if (!recording) void reload().catch(() => undefined);
  }, [recording, reload]);
  if (!pending.length || recording) return null;
  return (
    <div className="notice recovery" role="alert">
      <p>
        <strong>Unsaved recording found.</strong> A recording was interrupted (the tab closed or crashed) before it was saved.
      </p>
      <ul>
        {pending.map((p) => (
          <li key={p.session}>
            “{p.meta.trackName}”, about {formatDuration(p.seconds)}, started {new Date(p.meta.startedAt).toLocaleString()}
            <div className="control-row">
              <button
                type="button"
                className="btn btn-sm btn-primary"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  const r = await recoverPendingSession(p.session);
                  if (r) await saveRecoveredTake(r.meta, r.samples, r.blob, r.sampleRate, r.mimeType);
                  await discardPendingSession(p.session);
                  setBusy(false);
                  void reload();
                }}
              >
                Recover as a take
              </button>
              <button
                type="button"
                className="btn btn-sm btn-quiet"
                disabled={busy}
                onClick={async () => {
                  if (!window.confirm("Throw this recording away? It can’t be recovered afterwards.")) return;
                  await discardPendingSession(p.session);
                  void reload();
                }}
              >
                Discard
              </button>
            </div>
          </li>
        ))}
      </ul>
      <p className="small">Recovered takes start at the beginning of the timeline; use the track’s Nudge to line them up.</p>
    </div>
  );
}

function StartPanel() {
  const globalKey = useApp((s) => s.data.key);
  const { projects, loaded } = useProjects();
  const [name, setName] = useState("");
  const [key, setKey] = useState(globalKey);
  const mode = parseKeyId(key)?.mode ?? "major";
  const [preset, setPreset] = useState<string>("");
  const presets = presetsFor(mode);
  return (
    <div className="jam-start">
      <section className="explorer card">
        <h1 className="explorer-title">Jam Studio</h1>
        <p className="explorer-lead">Build a chord progression, play along with a click, drums and bass, and record yourself over it. Projects save automatically on this device.</p>
        <form
          className="new-project"
          onSubmit={async (e) => {
            e.preventDefault();
            const p = presets.find((x) => x.id === preset);
            const k = parseKeyId(key)!;
            await createProject(name.trim() || (p ? `${p.name} in ${keyName(k)}` : `Jam in ${keyName(k)}`), key, p ? presetChords(p, key, 4) : []);
          }}
        >
          <label className="field">
            <span>Name</span>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="My progression" maxLength={60} />
          </label>
          <label className="field">
            <span>Key</span>
            <KeySelect value={key} onChange={setKey} label="Project key" />
          </label>
          <label className="field">
            <span>Start with</span>
            <select value={preset} onChange={(e) => setPreset(e.target.value)}>
              <option value="">An empty progression</option>
              {presets.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <button type="submit" className="btn btn-primary">
            Create project
          </button>
        </form>
      </section>
      <section className="card">
        <h2 className="card-title">Open a project</h2>
        {!loaded && <p className="muted">Loading…</p>}
        {loaded && !projects.length && <p className="muted">No projects yet.</p>}
        <ul className="ex-list">
          {projects.slice(0, 8).map((p) => (
            <li key={p.id}>
              <div>
                <p>{p.name}</p>
                <p className="muted small">
                  {keyName(parseKeyId(p.key)!)} · {p.chords.length} chords · {p.tracks.length} tracks · edited {new Date(p.updatedAt).toLocaleDateString()}
                </p>
              </div>
              <button type="button" className="btn btn-sm" onClick={() => void openProject(p.id)}>
                Open
              </button>
            </li>
          ))}
        </ul>
        {projects.length > 8 && (
          <button type="button" className="btn btn-quiet" onClick={() => actions.navigate({ section: "progress", sub: "projects" })}>
            All projects →
          </button>
        )}
      </section>
    </div>
  );
}

function TransportBar({ project, playing, paused, bpm }: { project: Project; playing: boolean; paused: boolean; bpm: number }) {
  const { recording } = useJam();
  return (
    <div className="transport" role="group" aria-label="Transport">
      <button type="button" className={`btn btn-primary transport-play${playing ? " is-on" : ""}`} onClick={() => (playing ? pause() : play())} disabled={!project.chords.length && !playing} aria-label={playing ? "Pause" : paused ? "Resume" : "Play"}>
        {playing ? "❚❚" : "▶"}
      </button>
      <button type="button" className="btn" onClick={() => stop()} disabled={!playing && !paused} aria-label="Stop">
        ■
      </button>
      <button type="button" className="btn" onClick={() => restart()} disabled={!project.chords.length || Boolean(recording)} aria-label="Restart from the top">
        ⏮
      </button>
      <TempoControl
        bpm={Math.round(bpm)}
        min={30}
        max={260}
        onChange={(v) => {
          updateProject((p) => ({ ...p, bpm: v }));
          setLiveBpm(v);
        }}
      />
      <label className="check">
        <input type="checkbox" checked={project.loop} onChange={(e) => updateProject((p) => ({ ...p, loop: e.target.checked }))} />
        <span>Loop</span>
      </label>
      {recording && <span className="rec-dot">REC</span>}
    </div>
  );
}

function ProjectHeader({ project }: { project: Project }) {
  const { saving, saveError } = useJam();
  const globalKey = useApp((s) => s.data.key);
  const [transpose, setTranspose] = useState(true);
  return (
    <div className="jam-head card">
      <div className="jam-head-row">
        <input className="project-name" value={project.name} aria-label="Project name" maxLength={60} onChange={(e) => updateProject((p) => ({ ...p, name: e.target.value }))} />
        <span className={`save-state${saveError ? " is-error" : ""}`} role="status">
          {saveError ? `Not saved: ${saveError}` : saving ? "Saving…" : "Saved"}
        </span>
      </div>
      <div className="control-row wrap">
        <label className="field inline">
          <span>Key</span>
          <KeySelect value={project.key} onChange={(k) => progressionActions.setKey(k, transpose)} label="Project key" />
        </label>
        <label className="check">
          <input type="checkbox" checked={transpose} onChange={(e) => setTranspose(e.target.checked)} />
          <span>Move chords with the key</span>
        </label>
        {globalKey !== project.key && (
          <button type="button" className="btn btn-sm btn-quiet" onClick={() => progressionActions.setKey(globalKey, transpose)}>
            Use {keyName(parseKeyId(globalKey)!)}
          </button>
        )}
        <button type="button" className="btn btn-sm btn-quiet" onClick={() => closeProject()}>
          Projects
        </button>
      </div>
    </div>
  );
}

function PlayLogger({ project, playing }: { project: Project; playing: boolean }) {
  const started = useRef<number | null>(null);
  const [offer, setOffer] = useState<{ start: number; sec: number } | null>(null);
  useEffect(() => {
    if (playing && started.current === null) started.current = Date.now();
    if (!playing && started.current !== null) {
      const sec = (Date.now() - started.current) / 1000;
      if (sec >= 30) setOffer({ start: started.current, sec });
      started.current = null;
    }
  }, [playing]);
  if (!offer) return null;
  return (
    <div className="log-offer">
      <p>You played along for {formatDuration(offer.sec)}.</p>
      <button
        type="button"
        className="btn btn-sm btn-primary"
        onClick={() => {
          void logPractice({ spec: { kind: "progression", name: project.name, key: project.key, preset: "custom" }, start: offer.start, durationSec: offer.sec, bpm: project.bpm });
          setOffer(null);
        }}
      >
        Log as practice
      </button>
      <button type="button" className="btn btn-sm btn-quiet" onClick={() => setOffer(null)}>
        Not now
      </button>
    </div>
  );
}

export function JamStudio({ wide }: { wide: boolean }) {
  const { project, transport, message } = useJam();
  const activeId = useApp((s) => s.data.activeProjectId);
  const [tab, setTab] = useState<Tab>("play");
  const [opening, setOpening] = useState(true);
  useAutoFlush();
  const playing = transport === "playing";
  const head = usePlayhead(onTick, playing);
  const bpm = playing && head ? head.bpm : transportBpm();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (pendingProgression) {
        const p = pendingProgression;
        pendingProgression = null;
        await createProject(p.name, p.key, p.chords.map((c) => makeChord(c.chord, c.beats, p.key, c.numeral)));
        setTab("play");
      } else if (!project && activeId) {
        await openProject(activeId);
      }
      if (!cancelled) setOpening(false);
    })();
    return () => {
      cancelled = true;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Leaving Jam Studio stops the band.
  useEffect(() => () => stop(), []);

  if (!isAudioSupported()) return <p className="notice">Jam Studio needs Web Audio, which this browser doesn’t provide.</p>;
  if (opening && !project) return <p className="muted">Opening your project…</p>;

  const content: ReactNode = !project ? (
    <StartPanel />
  ) : (
    <>
      <ProjectHeader project={project} />
      <Segmented<Tab>
        label="Jam Studio sections"
        value={tab}
        onChange={setTab}
        className="jam-tabs"
        options={[
          { value: "play", label: "Play" },
          { value: "progression", label: "Progression" },
          { value: "sound", label: "Band" },
          { value: "melody", label: "Melody" },
          { value: "record", label: "Record" },
        ]}
      />
      <div className={`jam-body${wide ? " is-wide" : ""}`}>
        {tab === "play" && (
          <section className="card">
            <LiveView project={project} head={head} playing={playing} bpm={bpm} controls={<TransportBar project={project} playing={playing} paused={transport === "paused"} bpm={bpm} />} />
            <PlayLogger project={project} playing={playing} />
          </section>
        )}
        {tab === "progression" && <Builder project={project} activeIndex={playing ? livePosition(project, head).index : -1} />}
        {tab === "sound" && <Mixer project={project} />}
        {tab === "melody" && <MelodyGrid project={project} playingStep={playing && head && !head.countIn ? head.beat * 2 : null} />}
        {tab === "record" && <Tracks project={project} />}
      </div>
      <div className="transport-dock">
        <TransportBar project={project} playing={playing} paused={transport === "paused"} bpm={bpm} />
      </div>
    </>
  );

  return (
    <div className="jam">
      <Recovery />
      {message && (
        <div className="notice jam-message" role="status">
          <span>{message}</span>
          <button type="button" className="icon-btn sm" aria-label="Dismiss" onClick={clearMessage}>
            ×
          </button>
        </div>
      )}
      {content}
    </div>
  );
}

import { useEffect, useRef, useState } from "react";
import { compressedSupported } from "../../audio/recorder";
import { useLevel, useLiveInput } from "../../audio/useInput";
import { downloadBlob, passesFor, renderMix, safeFilename } from "../../jam/exportMix";
import {
  applyMix,
  effectiveLatencySec,
  previewTake,
  removeTake,
  removeTrack,
  renameTake,
  startRecording,
  stopRecordingAndTransport,
  updateProject,
  useJam,
} from "../../jam/session";
import { formatBytes } from "../../storage/db";
import { getTakeAudio, newTrack, type Project, type TakeMeta, type Track } from "../../storage/projects";
import { actions, useApp } from "../../state/store";
import { formatClock } from "../practice/Metronome";
import { InputGate } from "../practice/Tuner";

export function Waveform({ peaks, className }: { peaks: number[]; className?: string }) {
  if (!peaks.length) return <div className={`wave is-empty ${className ?? ""}`}>No preview</div>;
  const w = peaks.length;
  const d = peaks.map((p, i) => `M${i + 0.5} ${20 - p * 19}V${20 + p * 19}`).join("");
  return (
    <svg className={`wave ${className ?? ""}`} viewBox={`0 0 ${w} 40`} preserveAspectRatio="none" aria-hidden="true">
      <path d={d} stroke="currentColor" strokeWidth="0.8" />
    </svg>
  );
}

function setTrack(id: string, patch: Partial<Track>) {
  updateProject((p) => ({ ...p, tracks: p.tracks.map((t) => (t.id === id ? { ...t, ...patch } : t)) }));
  applyMix();
}

function TakeRow({ take, active, trackId }: { take: TakeMeta; active: boolean; trackId: string }) {
  const [playing, setPlaying] = useState<AudioBufferSourceNode | null>(null);
  const [name, setName] = useState(take.name);
  useEffect(() => setName(take.name), [take.name]);
  useEffect(() => () => playing?.stop(), [playing]);
  return (
    <li className={`take${active ? " is-active" : ""}`}>
      <label className="take-pick">
        <input type="radio" name={`take-${trackId}`} checked={active} onChange={() => setTrack(trackId, { activeTakeId: take.id })} />
        <span className="sr-only">Use {take.name}</span>
      </label>
      <input className="take-name" value={name} aria-label="Take name" onChange={(e) => setName(e.target.value)} onBlur={() => name !== take.name && void renameTake(take.id, name)} />
      <Waveform peaks={take.peaks} />
      <span className="muted small">
        {take.durationSec ? formatClock(take.durationSec) : "?"} · {formatBytes(take.bytes)}
      </span>
      <div className="control-row">
        <button
          type="button"
          className="btn btn-sm"
          onClick={async () => {
            if (playing) {
              playing.stop();
              setPlaying(null);
              return;
            }
            const src = await previewTake(take.id);
            if (src) {
              src.onended = () => setPlaying(null);
              setPlaying(src);
            }
          }}
        >
          {playing ? "Stop" : "▶ Solo"}
        </button>
        <button
          type="button"
          className="btn btn-sm btn-quiet"
          onClick={async () => {
            const blob = await getTakeAudio(take.id);
            if (blob) downloadBlob(blob, `${safeFilename(take.name)}.${take.mimeType.includes("wav") ? "wav" : take.mimeType.includes("ogg") ? "ogg" : take.mimeType.includes("mp4") ? "m4a" : "webm"}`);
          }}
        >
          Download
        </button>
        <button
          type="button"
          className="btn btn-sm btn-quiet danger"
          aria-label={`Delete ${take.name}`}
          onClick={() => {
            if (window.confirm(`Delete ${take.name}? This can’t be undone.`)) void removeTake(take.id);
          }}
        >
          Delete
        </button>
      </div>
    </li>
  );
}

function TrackCard({ project, track, takes, recordingHere }: { project: Project; track: Track; takes: TakeMeta[]; recordingHere: boolean }) {
  const mine = takes.filter((t) => t.trackId === track.id);
  const active = mine.find((t) => t.id === track.activeTakeId);
  const tempoMismatch = active && Math.abs(active.bpm - project.bpm) > 0.5;
  return (
    <li className={`track${recordingHere ? " is-recording" : ""}`}>
      <div className="track-head">
        <input className="track-name" value={track.name} aria-label="Track name" maxLength={40} onChange={(e) => setTrack(track.id, { name: e.target.value })} />
        <button type="button" className={`btn btn-sm${track.muted ? " is-on" : ""}`} aria-pressed={track.muted} onClick={() => setTrack(track.id, { muted: !track.muted })}>
          Mute
        </button>
        <button type="button" className={`btn btn-sm${track.solo ? " is-on" : ""}`} aria-pressed={track.solo} onClick={() => setTrack(track.id, { solo: !track.solo })}>
          Solo
        </button>
        <label className="mix-vol">
          <span className="sr-only">{track.name} volume</span>
          <input type="range" min={0} max={1.5} step={0.05} value={track.volume} onChange={(e) => setTrack(track.id, { volume: Number(e.target.value) })} />
        </label>
      </div>
      {active && <Waveform peaks={active.peaks} className="track-wave" />}
      {tempoMismatch && <p className="notice small">This take was recorded at {active.bpm} bpm; the project is at {project.bpm} bpm, so it won’t line up until you set the tempo back.</p>}
      <div className="control-row wrap">
        <label className="field inline">
          <span>Nudge</span>
          <input type="number" min={-500} max={500} step={5} value={track.offsetMs} onChange={(e) => setTrack(track.id, { offsetMs: Math.max(-500, Math.min(500, Number(e.target.value) || 0)) })} />
          <span>ms</span>
        </label>
        <button
          type="button"
          className="btn btn-sm btn-quiet danger"
          onClick={() => {
            if (window.confirm(`Delete “${track.name}” and its ${mine.length} take${mine.length === 1 ? "" : "s"}? This can’t be undone.`)) void removeTrack(track.id);
          }}
        >
          Delete track
        </button>
      </div>
      {mine.length > 0 ? (
        <details className="takes" open={mine.length > 1}>
          <summary>
            {mine.length} take{mine.length === 1 ? "" : "s"}
          </summary>
          <ul>
            {mine.map((t) => (
              <TakeRow key={t.id} take={t} active={t.id === track.activeTakeId} trackId={track.id} />
            ))}
          </ul>
        </details>
      ) : (
        <p className="muted small">No takes yet.</p>
      )}
    </li>
  );
}

export function Tracks({ project }: { project: Project }) {
  const { takes, recording } = useJam();
  const input = useLiveInput();
  const level = useLevel(input);
  const prefs = useApp((s) => s.data.audio);
  const [target, setTarget] = useState<string>("new");
  const [withBacking, setWithBacking] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const targetValid = target === "new" || project.tracks.some((t) => t.id === target);
  const lastTrackCount = useRef(project.tracks.length);
  useEffect(() => {
    // After recording onto "new", keep recording onto that new track next time.
    if (project.tracks.length > lastTrackCount.current && recording) setTarget(project.tracks[project.tracks.length - 1].id);
    lastTrackCount.current = project.tracks.length;
  }, [project.tracks, recording]);

  return (
    <div className="tracks">
      <section className="card">
        <h2 className="card-title">Record</h2>
        {!input ? (
          <InputGate purpose="Recording" />
        ) : (
          <>
            <p className="muted small">
              Input: <strong>{input.label}</strong> · {prefs.format === "wav" || !compressedSupported() ? "lossless WAV" : "compressed"} · latency correction {Math.round(effectiveLatencySec() * 1000)} ms{" "}
              <button type="button" className="link-btn" onClick={() => actions.navigate({ section: "practice", sub: "audio" })}>
                change
              </button>
            </p>
            <div className="meter" aria-hidden="true">
              <div className={`meter-fill${level.clipping ? " is-clip" : ""}`} style={{ width: `${Math.min(100, level.peak * 100)}%` }} />
            </div>
            {level.clipping && <p className="notice">Clipping: lower the gain.</p>}
            <div className="control-grid">
              <label className="field">
                <span>Record onto</span>
                <select value={targetValid ? target : "new"} disabled={Boolean(recording)} onChange={(e) => setTarget(e.target.value)}>
                  <option value="new">A new track</option>
                  {project.tracks.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} (new take)
                    </option>
                  ))}
                </select>
              </label>
              <label className="check">
                <input type="checkbox" checked={withBacking} disabled={Boolean(recording)} onChange={(e) => setWithBacking(e.target.checked)} />
                <span>Play the backing and other tracks while recording</span>
              </label>
            </div>
            <p className="muted small">The browser doesn’t play your input back while recording (no echo). Listen through your interface or amp sim. Use headphones so the backing isn’t recorded too.</p>
            <div className="control-row">
              {!recording ? (
                <button
                  type="button"
                  className="btn btn-rec"
                  disabled={!project.chords.length && withBacking}
                  onClick={async () => {
                    setError(await startRecording(targetValid && target !== "new" ? target : null, { withBacking }));
                  }}
                >
                  ● Record
                </button>
              ) : (
                <button type="button" className="btn btn-rec is-on" onClick={() => void stopRecordingAndTransport()}>
                  ■ Stop · {formatClock(recording.seconds)}
                </button>
              )}
            </div>
            {!project.chords.length && withBacking && <p className="muted small">Add chords first, or untick “Play the backing” to record freely.</p>}
            {error && (
              <p className="notice" role="alert">
                {error}
              </p>
            )}
          </>
        )}
      </section>

      <section className="card">
        <div className="card-head">
          <h2 className="card-title">Tracks</h2>
          <button type="button" className="btn btn-sm" onClick={() => updateProject((p) => ({ ...p, tracks: [...p.tracks, newTrack(`Track ${p.tracks.length + 1}`)] }))}>
            Add empty track
          </button>
        </div>
        {project.tracks.length ? (
          <ul className="track-list">
            {project.tracks.map((t) => (
              <TrackCard key={t.id} project={project} track={t} takes={takes} recordingHere={recording?.trackId === t.id} />
            ))}
          </ul>
        ) : (
          <p className="muted">Recorded takes appear here. Each track keeps every take; pick which one plays.</p>
        )}
      </section>

      <section className="card">
        <h2 className="card-title">Export</h2>
        <p className="muted small">
          Mix the backing band and active takes into one WAV file ({passesFor(project, takes)} pass{passesFor(project, takes) === 1 ? "" : "es"} of the progression). MP3 export isn’t offered: browsers have no built-in MP3 encoder and this app doesn’t bundle one.
        </p>
        <div className="control-row wrap">
          <button
            type="button"
            className="btn btn-primary"
            disabled={exporting || (!project.chords.length && !project.tracks.length)}
            onClick={async () => {
              setExporting(true);
              setError(null);
              try {
                downloadBlob(await renderMix(project, takes), `${safeFilename(project.name)}.wav`);
              } catch (e) {
                setError(e instanceof Error ? e.message : "Export failed.");
              }
              setExporting(false);
            }}
          >
            {exporting ? "Rendering…" : "Export mix (WAV)"}
          </button>
          <button
            type="button"
            className="btn"
            disabled={exporting || !project.chords.length}
            onClick={async () => {
              setExporting(true);
              try {
                downloadBlob(await renderMix(project, takes, { includeTakes: false }), `${safeFilename(project.name)}-backing.wav`);
              } catch (e) {
                setError(e instanceof Error ? e.message : "Export failed.");
              }
              setExporting(false);
            }}
          >
            Backing only
          </button>
          <button type="button" className="btn btn-quiet" onClick={() => actions.navigate({ section: "progress", sub: "projects" })}>
            Project file & backups →
          </button>
        </div>
      </section>
    </div>
  );
}

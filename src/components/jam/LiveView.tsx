import { type ReactNode, useEffect, useState } from "react";
import type { TickInfo } from "../../audio/transport";
import { useWakeLock } from "../../audio/useInput";
import { chordOf, chordVoicing } from "../../jam/session";
import type { Project } from "../../storage/projects";
import { chordName } from "../../theory/chords";
import { qualityClass } from "../ChordCard";
import { ChordDiagram } from "../ChordDiagram";
import { BeatDots } from "../practice/Metronome";

export interface LivePosition {
  index: number;
  next: number | null;
  beatsLeft: number;
  countIn: boolean;
  countInBeatsLeft: number;
}

export function livePosition(project: Project, head: TickInfo | null): LivePosition {
  const n = project.chords.length;
  if (!head || !n) return { index: n ? 0 : -1, next: n > 1 ? 1 : null, beatsLeft: project.chords[0]?.beats ?? 0, countIn: false, countInBeatsLeft: 0 };
  if (head.countIn) return { index: 0, next: n > 1 ? 1 : null, beatsLeft: project.chords[0].beats, countIn: true, countInBeatsLeft: -head.beat };
  const index = Math.max(0, head.stepIndex);
  const last = index === n - 1;
  const next = last ? (project.loop ? 0 : null) : index + 1;
  return { index, next: n > 1 || project.loop ? next : null, beatsLeft: project.chords[index].beats - head.beatInStep, countIn: false, countInBeatsLeft: 0 };
}

function BigChord({ project, index, role }: { project: Project; index: number; role: "now" | "next" }) {
  const c = project.chords[index];
  const chord = c ? chordOf(c) : null;
  if (!c || !chord) return null;
  const v = chordVoicing(c);
  return (
    <div className={`live-chord is-${role} ${qualityClass(chord)}`}>
      <p className="live-label">{role === "now" ? "Now" : "Next"}</p>
      <p className="live-name">{chordName(chord)}</p>
      {c.numeral && <p className="live-numeral">{c.numeral}</p>}
      {v && <ChordDiagram voicing={v} size={role === "now" ? "full" : "card"} />}
    </div>
  );
}

export function LiveView({ project, head, playing, bpm, controls }: { project: Project; head: TickInfo | null; playing: boolean; bpm: number; controls?: ReactNode }) {
  const [focus, setFocus] = useState(false);
  const awake = useWakeLock(focus && playing);
  const pos = livePosition(project, playing ? head : null);
  const total = project.chords.reduce((a, c) => a + c.beats, 0);
  const bars = Math.ceil(total / project.beatsPerBar);
  const preview = pos.next !== null && project.previewBeats > 0 && playing && !pos.countIn && pos.beatsLeft <= project.previewBeats;

  useEffect(() => {
    if (!focus) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setFocus(false);
    window.addEventListener("keydown", esc);
    document.body.classList.add("no-scroll");
    return () => {
      window.removeEventListener("keydown", esc);
      document.body.classList.remove("no-scroll");
    };
  }, [focus]);

  if (!project.chords.length) return <p className="muted">Add chords in the Progression tab to play along.</p>;

  return (
    <div className={`live${focus ? " is-focus" : ""}`} role={focus ? "dialog" : undefined} aria-label={focus ? "Focus mode" : undefined}>
      <div className="live-status" aria-live="off">
        {pos.countIn ? (
          <p className="live-count">Count-in: {pos.countInBeatsLeft}</p>
        ) : (
          <p>
            Bar {playing && head ? (head.bar % Math.max(1, bars)) + 1 : 1} of {bars}
            {project.loop && playing && head ? ` · loop ${head.loop + 1}` : ""} · {Math.round(bpm)} bpm
          </p>
        )}
        <BeatDots beats={project.beatsPerBar} current={playing && head ? head.beatInBar : null} countIn={pos.countIn} />
      </div>
      <div className={`live-stage${preview ? " is-preview" : ""}`}>
        <BigChord project={project} index={pos.index} role="now" />
        {pos.next !== null && <BigChord project={project} index={pos.next} role="next" />}
      </div>
      {preview && (
        <p className="live-ready" role="status">
          Change in {pos.beatsLeft}…
        </p>
      )}
      <ol className="timeline" aria-label="Progression timeline">
        {project.chords.map((c, i) => {
          const chord = chordOf(c);
          return (
            <li key={c.id} className={`timeline-step${i === pos.index && playing ? " is-active" : ""}`} style={{ flexGrow: c.beats }}>
              <span>{chord ? chordName(chord) : "?"}</span>
              {i === pos.index && playing && !pos.countIn && <span className="timeline-progress" style={{ width: `${((c.beats - pos.beatsLeft + 1) / c.beats) * 100}%` }} />}
            </li>
          );
        })}
      </ol>
      {focus && controls}
      <div className="control-row">
        <button type="button" className="btn btn-sm" onClick={() => setFocus((f) => !f)}>
          {focus ? "Exit focus mode" : "Focus mode"}
        </button>
        {focus && playing && <span className="muted small">{awake ? "Screen kept awake" : "This browser can’t keep the screen awake"}</span>}
      </div>
    </div>
  );
}

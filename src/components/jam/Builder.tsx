import { useEffect, useMemo, useState } from "react";
import { strum } from "../../audio/strum";
import { chordOf, chordVoicing, makeChord, presetChords, progressionActions, updateProject } from "../../jam/session";
import { deleteProgression, listSavedProgressions, type Project, type ProjectChord, type SavedProgression, saveProgression } from "../../storage/projects";
import { newId } from "../../storage/db";
import { actions, useApp } from "../../state/store";
import { type Chord, chordName, CORE_QUALITIES, QUALITIES, type QualityId } from "../../theory/chords";
import { diatonicChords, keyName, parseKeyId } from "../../theory/keys";
import { noteName, parseNoteId } from "../../theory/notes";
import { NUMERAL_EXPLANATION, presetsFor, resolveNumeral } from "../../theory/numerals";
import { voicingsFor } from "../../voicings/generate";
import { qualityClass } from "../ChordCard";
import { ChordDiagram } from "../ChordDiagram";
import { voicingMidis } from "../ChordPanel";
import { Segmented } from "../Segmented";

const ROOT_IDS = ["C", "Cs", "Db", "D", "Ds", "Eb", "E", "F", "Fs", "Gb", "G", "Gs", "Ab", "A", "As", "Bb", "B"];

function ChordRow({ c, index, count, active }: { c: ProjectChord; index: number; count: number; active: boolean }) {
  const chord = chordOf(c);
  const [open, setOpen] = useState(false);
  const voicing = chordVoicing(c);
  const options = useMemo(() => (chord ? voicingsFor(chord) : []), [c.root, c.quality]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!chord) return null;
  const name = chordName(chord);
  return (
    <li className={`pb-row${active ? " is-active" : ""}`}>
      <div className="pb-main">
        <span className="pb-index">{index + 1}</span>
        <button type="button" className={`pb-chord ${qualityClass(chord)}`} onClick={() => voicing && strum(voicingMidis(voicing))} aria-label={`${name}, play`}>
          <strong>{name}</strong>
          {c.numeral && <span className="pb-numeral">{c.numeral}</span>}
        </button>
        <div className="pb-beats" role="group" aria-label={`Beats for ${name}`}>
          <button type="button" className="btn btn-sm" aria-label="Fewer beats" onClick={() => progressionActions.setBeats(c.id, c.beats - 1)} disabled={c.beats <= 1}>
            −
          </button>
          <span>
            {c.beats} beat{c.beats === 1 ? "" : "s"}
          </span>
          <button type="button" className="btn btn-sm" aria-label="More beats" onClick={() => progressionActions.setBeats(c.id, c.beats + 1)}>
            +
          </button>
        </div>
        <div className="pb-tools">
          <button type="button" className="icon-btn sm" aria-label={`Move ${name} earlier`} disabled={index === 0} onClick={() => progressionActions.move(c.id, -1)}>
            ↑
          </button>
          <button type="button" className="icon-btn sm" aria-label={`Move ${name} later`} disabled={index === count - 1} onClick={() => progressionActions.move(c.id, 1)}>
            ↓
          </button>
          <button type="button" className="icon-btn sm" aria-label={`Duplicate ${name}`} onClick={() => progressionActions.duplicate(c.id)}>
            ⧉
          </button>
          <button type="button" className="icon-btn sm" aria-label={`Fingering for ${name}`} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
            ✋
          </button>
          <button type="button" className="icon-btn sm danger" aria-label={`Remove ${name}`} onClick={() => progressionActions.remove(c.id)}>
            ×
          </button>
        </div>
      </div>
      {open && (
        <div className="pb-voicings">
          <p className="muted small">Fingering used for this chord in this project. “Default” follows your preferred fingering from the Library.</p>
          <div className="voicing-pick">
            <button type="button" className={`voicing-opt${c.voicingId === null ? " is-on" : ""}`} onClick={() => progressionActions.setVoicing(c.id, null)}>
              Default
            </button>
            {options.slice(0, 12).map((v) => (
              <button
                key={v.id}
                type="button"
                className={`voicing-opt${c.voicingId === v.id ? " is-on" : ""}`}
                onClick={() => {
                  progressionActions.setVoicing(c.id, v.id);
                  strum(voicingMidis(v));
                }}
                aria-label={v.label}
              >
                <ChordDiagram voicing={v} />
              </button>
            ))}
          </div>
        </div>
      )}
    </li>
  );
}

function SavedList({ project }: { project: Project }) {
  const [saved, setSaved] = useState<SavedProgression[]>([]);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const key = parseKeyId(project.key)!;
  const reload = () => void listSavedProgressions().then(setSaved);
  useEffect(reload, []);

  const resolve = (p: SavedProgression): ProjectChord[] =>
    p.steps.flatMap((s) => {
      const fromNumeral = s.numeral && p.mode === key.mode ? resolveNumeral(s.numeral, key) : null;
      const root = parseNoteId(s.root);
      const chord: Chord | null = fromNumeral ?? (root ? { root, quality: s.quality } : null);
      return chord ? [makeChord(chord, s.beats, project.key, fromNumeral ? s.numeral : null)] : [];
    });

  return (
    <div className="saved-progs">
      <form
        className="inline-form"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!project.chords.length) return;
          try {
            await saveProgression({
              id: newId("prog"),
              name: name.trim() || project.chords.map((c) => c.numeral ?? chordName(chordOf(c)!)).join("–"),
              mode: key.mode,
              steps: project.chords.map((c) => ({ numeral: c.numeral, root: c.root, quality: c.quality, beats: c.beats })),
              createdAt: Date.now(),
            });
            setName("");
            setError(null);
            reload();
          } catch (err) {
            setError(err instanceof Error ? err.message : "Couldn't save.");
          }
        }}
      >
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name (optional)" aria-label="Name for this progression" maxLength={60} />
        <button type="submit" className="btn" disabled={!project.chords.length}>
          Save progression
        </button>
      </form>
      {error && <p className="notice">{error}</p>}
      {saved.length > 0 && (
        <ul className="ex-list">
          {saved.map((p) => (
            <li key={p.id}>
              <div>
                <p>{p.name}</p>
                <p className="muted small">
                  {p.steps.map((s) => s.numeral ?? s.root.replace("s", "♯").replace(/^([A-G])b/, "$1♭")).join(" – ")} · saved in a {p.mode} key{p.mode !== key.mode ? " (chords load as written)" : ""}
                </p>
              </div>
              <div className="control-row">
                <button type="button" className="btn btn-sm" onClick={() => progressionActions.replace(resolve(p))}>
                  Load
                </button>
                <button type="button" className="btn btn-sm btn-quiet" onClick={() => progressionActions.append(resolve(p))}>
                  Append
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-quiet"
                  aria-label={`Delete saved progression ${p.name}`}
                  onClick={async () => {
                    await deleteProgression(p.id);
                    reload();
                  }}
                >
                  Delete
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function Builder({ project, activeIndex }: { project: Project; activeIndex: number }) {
  const system = useApp((s) => s.data.settings.minorSystem);
  const key = parseKeyId(project.key)!;
  const [size, setSize] = useState<"triads" | "sevenths">("triads");
  const [presetId, setPresetId] = useState("");
  const [otherRoot, setOtherRoot] = useState("C");
  const [otherQuality, setOtherQuality] = useState<QualityId>("maj");
  const diatonic = diatonicChords(key, { system, size });
  const presets = presetsFor(key.mode);
  const preset = presets.find((p) => p.id === presetId);
  const totalBeats = project.chords.reduce((a, c) => a + c.beats, 0);

  return (
    <div className="builder">
      <section className="card">
        <div className="card-head">
          <h2 className="card-title">Progression</h2>
          <p className="muted small">
            {project.chords.length} chord{project.chords.length === 1 ? "" : "s"} · {totalBeats} beats ({(totalBeats / project.beatsPerBar).toFixed(totalBeats % project.beatsPerBar ? 1 : 0)} bars)
          </p>
        </div>
        {project.chords.length ? (
          <ol className="pb-list">
            {project.chords.map((c, i) => (
              <ChordRow key={c.id} c={c} index={i} count={project.chords.length} active={i === activeIndex} />
            ))}
          </ol>
        ) : (
          <p className="muted">No chords yet. Tap the key’s chords below, or start from a preset.</p>
        )}
        {project.chords.length > 0 && (
          <button
            type="button"
            className="btn btn-quiet btn-sm"
            onClick={() => {
              if (window.confirm("Remove every chord from this progression?")) progressionActions.replace([]);
            }}
          >
            Clear all
          </button>
        )}
      </section>

      <section className="card">
        <div className="card-head">
          <h2 className="card-title">Add chords from {keyName(key)}</h2>
          <Segmented
            size="sm"
            label="Chord size"
            value={size}
            onChange={setSize}
            options={[
              { value: "triads", label: "Triads" },
              { value: "sevenths", label: "7ths" },
            ]}
          />
        </div>
        <div className="add-chords">
          {diatonic.map((d) => (
            <button key={d.numeral} type="button" className={`add-chord ${qualityClass(d.chord)}`} onClick={() => progressionActions.add(d.chord)} aria-label={`Add ${chordName(d.chord)} (${d.numeral})`}>
              <span className="add-numeral">{d.numeral}</span>
              <strong>{chordName(d.chord)}</strong>
            </button>
          ))}
        </div>
        <div className="inline-form">
          <label className="field inline">
            <span>Other chord</span>
            <select value={otherRoot} onChange={(e) => setOtherRoot(e.target.value)} aria-label="Root">
              {ROOT_IDS.map((r) => (
                <option key={r} value={r}>
                  {noteName(parseNoteId(r)!)}
                </option>
              ))}
            </select>
          </label>
          <select value={otherQuality} onChange={(e) => setOtherQuality(e.target.value as QualityId)} aria-label="Chord type">
            {CORE_QUALITIES.map((q) => (
              <option key={q} value={q}>
                {QUALITIES[q].name}
              </option>
            ))}
          </select>
          <button type="button" className="btn" onClick={() => progressionActions.add({ root: parseNoteId(otherRoot)!, quality: otherQuality })}>
            Add
          </button>
        </div>
      </section>

      <section className="card">
        <h2 className="card-title">Start from a common progression</h2>
        <div className="inline-form">
          <select value={presetId} onChange={(e) => setPresetId(e.target.value)} aria-label="Preset progression">
            <option value="">Choose a progression…</option>
            {presets.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <button type="button" className="btn btn-primary" disabled={!preset} onClick={() => preset && progressionActions.replace(presetChords(preset, project.key, project.beatsPerBar))}>
            Use it
          </button>
          <button type="button" className="btn" disabled={!preset} onClick={() => preset && progressionActions.append(presetChords(preset, project.key, project.beatsPerBar))}>
            Append
          </button>
        </div>
        {preset && (
          <p className="muted small">
            {preset.hint} In {keyName(key)}: {presetChords(preset, project.key, project.beatsPerBar).map((c) => `${chordName(chordOf(c)!)} (${c.numeral})`).join(" → ")}
          </p>
        )}
        <details className="explain">
          <summary>What do the Roman numerals mean?</summary>
          <p>{NUMERAL_EXPLANATION}</p>
        </details>
      </section>

      <section className="card">
        <h2 className="card-title">Saved progressions</h2>
        <p className="muted small">Saved by numeral, so a progression saved in one key loads into another.</p>
        <SavedList project={project} />
      </section>

      <section className="card">
        <h2 className="card-title">Timing</h2>
        <div className="control-grid">
          <label className="field">
            <span>Beats per bar</span>
            <select value={project.beatsPerBar} onChange={(e) => updateProject((p) => ({ ...p, beatsPerBar: Number(e.target.value) }))}>
              {[2, 3, 4, 5, 6, 7].map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Count-in</span>
            <select value={project.countInBars} onChange={(e) => updateProject((p) => ({ ...p, countInBars: Number(e.target.value) }))}>
              <option value={0}>None</option>
              <option value={1}>1 bar</option>
              <option value={2}>2 bars</option>
            </select>
          </label>
          <label className="field">
            <span>Show next chord</span>
            <select value={project.previewBeats} onChange={(e) => updateProject((p) => ({ ...p, previewBeats: Number(e.target.value) }))}>
              {[0, 1, 2, 3, 4].map((b) => (
                <option key={b} value={b}>
                  {b === 0 ? "Off" : `${b} beat${b > 1 ? "s" : ""} early`}
                </option>
              ))}
            </select>
          </label>
          <label className="check">
            <input type="checkbox" checked={project.loop} onChange={(e) => updateProject((p) => ({ ...p, loop: e.target.checked }))} />
            <span>Loop</span>
          </label>
        </div>
        <fieldset className="ramp">
          <legend>
            <label className="check">
              <input type="checkbox" checked={project.ramp.enabled} onChange={(e) => updateProject((p) => ({ ...p, ramp: { ...p.ramp, enabled: e.target.checked } }))} />
              <span>Speed up gradually (tempo ramp)</span>
            </label>
          </legend>
          {project.ramp.enabled && (
            <div className="control-grid">
              <label className="field">
                <span>Add bpm</span>
                <input type="number" min={1} max={20} value={project.ramp.step} onChange={(e) => updateProject((p) => ({ ...p, ramp: { ...p.ramp, step: Math.max(1, Math.min(20, Number(e.target.value) || 1)) } }))} />
              </label>
              <label className="field">
                <span>Every … loops</span>
                <input type="number" min={1} max={16} value={project.ramp.every} onChange={(e) => updateProject((p) => ({ ...p, ramp: { ...p.ramp, every: Math.max(1, Math.min(16, Number(e.target.value) || 1)) } }))} />
              </label>
              <label className="field">
                <span>Stop at bpm</span>
                <input type="number" min={40} max={260} value={project.ramp.max} onChange={(e) => updateProject((p) => ({ ...p, ramp: { ...p.ramp, max: Math.max(40, Math.min(260, Number(e.target.value) || 120)) } }))} />
              </label>
            </div>
          )}
          {project.ramp.enabled && project.tracks.some((t) => t.activeTakeId) && <p className="muted small">The ramp is paused while the project has recorded takes, so they stay in time.</p>}
        </fieldset>
      </section>
      <button type="button" className="btn btn-quiet" onClick={() => actions.navigate({ section: "explore", sub: "barre" })}>
        Plan barre positions for these chords in Explore → Barre chords
      </button>
    </div>
  );
}

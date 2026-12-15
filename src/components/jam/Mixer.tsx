import { playNote } from "../../audio/strum";
import type { DrumStyle, MelodyNote, StrumStyle } from "../../audio/timeline";
import { applyMix, chordOf, setMelody, updateProject } from "../../jam/session";
import type { Mix, Project } from "../../storage/projects";
import { chordName } from "../../theory/chords";
import { parseKeyId, scaleFor } from "../../theory/keys";
import { mod12, noteName, pcOf } from "../../theory/notes";

function Channel({ label, volume, onVolume, children, off }: { label: string; volume: number; onVolume: (v: number) => void; children?: React.ReactNode; off?: boolean }) {
  return (
    <div className={`mix-channel${off ? " is-off" : ""}`}>
      <p className="mix-label">{label}</p>
      {children}
      <label className="mix-vol">
        <span className="sr-only">{label} volume</span>
        <input type="range" min={0} max={1.5} step={0.05} value={volume} onChange={(e) => onVolume(Number(e.target.value))} />
        <span className="muted small">{Math.round(volume * 100)}%</span>
      </label>
    </div>
  );
}

function setMix(fn: (m: Mix) => Mix) {
  updateProject((p) => ({ ...p, mix: fn(p.mix) }));
  applyMix();
}

export function Mixer({ project }: { project: Project }) {
  const m = project.mix;
  return (
    <section className="card">
      <h2 className="card-title">Backing band</h2>
      <p className="muted small">All sounds are synthesized in the browser. Changes apply while playing.</p>
      <div className="mixer">
        <Channel label="Click" volume={m.metronome.volume} off={!m.metronome.on} onVolume={(v) => setMix((x) => ({ ...x, metronome: { ...x.metronome, volume: v } }))}>
          <label className="check">
            <input type="checkbox" checked={m.metronome.on} onChange={(e) => setMix((x) => ({ ...x, metronome: { ...x.metronome, on: e.target.checked } }))} />
            <span>On</span>
          </label>
        </Channel>
        <Channel label="Drums" volume={m.drums.volume} off={m.drums.style === "off"} onVolume={(v) => setMix((x) => ({ ...x, drums: { ...x.drums, volume: v } }))}>
          <select value={m.drums.style} aria-label="Drum groove" onChange={(e) => setMix((x) => ({ ...x, drums: { ...x.drums, style: e.target.value as DrumStyle } }))}>
            <option value="off">Off</option>
            <option value="rock">Rock</option>
            <option value="pop">Pop</option>
            <option value="shuffle">Shuffle (swing)</option>
            <option value="four">Four on the floor</option>
          </select>
        </Channel>
        <Channel label="Chords" volume={m.chords.volume} off={m.chords.style === "off"} onVolume={(v) => setMix((x) => ({ ...x, chords: { ...x.chords, volume: v } }))}>
          <select value={m.chords.style} aria-label="Chord pattern" onChange={(e) => setMix((x) => ({ ...x, chords: { ...x.chords, style: e.target.value as StrumStyle } }))}>
            <option value="off">Off</option>
            <option value="whole">One strum per chord</option>
            <option value="beats">Strum every beat</option>
            <option value="folk">Down-down-up-up-down-up</option>
            <option value="arpeggio">Arpeggio (picked)</option>
          </select>
        </Channel>
        <Channel label="Bass" volume={m.bass.volume} off={!m.bass.on} onVolume={(v) => setMix((x) => ({ ...x, bass: { ...x.bass, volume: v } }))}>
          <label className="check">
            <input type="checkbox" checked={m.bass.on} onChange={(e) => setMix((x) => ({ ...x, bass: { ...x.bass, on: e.target.checked } }))} />
            <span>Root & 5th</span>
          </label>
        </Channel>
        <Channel label="Melody" volume={m.melody.volume} off={!project.melody.length} onVolume={(v) => setMix((x) => ({ ...x, melody: { volume: v } }))}>
          <span className="muted small">{project.melody.length} notes</span>
        </Channel>
        <Channel label="Recorded tracks" volume={m.tracks.volume} off={!project.tracks.length} onVolume={(v) => setMix((x) => ({ ...x, tracks: { volume: v } }))}>
          <span className="muted small">{project.tracks.length} tracks</span>
        </Channel>
      </div>
    </section>
  );
}

const MAX_STEPS = 64;

/** A simple step grid: one note per 8th note, from the project's key. */
export function MelodyGrid({ project, playingStep }: { project: Project; playingStep: number | null }) {
  const key = parseKeyId(project.key)!;
  const scale = scaleFor(key);
  const tonicPc = pcOf(key.tonic);
  const base = 57 + mod12(tonicPc - 57);
  const rows = [...scale, scale[0]].map((n, i) => {
    const offset = mod12(pcOf(n) - tonicPc) + (i === 7 ? 12 : 0);
    return { note: n, midi: base + offset, degree: i === 7 ? 8 : i + 1 };
  });
  rows.reverse();
  const totalBeats = project.chords.reduce((a, c) => a + c.beats, 0);
  const steps = Math.min(MAX_STEPS, Math.max(8, totalBeats * 2));
  const starts: { step: number; label: string }[] = [];
  let acc = 0;
  for (const c of project.chords) {
    const chord = chordOf(c);
    starts.push({ step: acc * 2, label: chord ? chordName(chord) : "" });
    acc += c.beats;
  }
  const at = (step: number) => project.melody.find((n) => n.step === step);

  const toggle = (step: number, midi: number) => {
    const existing = at(step);
    let next: MelodyNote[] = project.melody.filter((n) => n.step !== step);
    if (!existing || existing.midi !== midi) {
      next = [...next, { step, midi, length: 1 }].sort((a, b) => a.step - b.step);
      playNote(midi);
    }
    setMelody(next);
  };

  return (
    <section className="card">
      <div className="card-head">
        <h2 className="card-title">Melody</h2>
        <button type="button" className="btn btn-sm btn-quiet" disabled={!project.melody.length} onClick={() => setMelody([])}>
          Clear
        </button>
      </div>
      <p className="muted small">
        Tap cells to write a line from the {noteName(key.tonic)} {key.mode} scale (one note per eighth). It plays with the band and moves with the key.
        {totalBeats * 2 > MAX_STEPS ? ` The grid covers the first ${MAX_STEPS / 2} beats.` : ""}
      </p>
      <div className="melody-scroll">
        <table className="melody-grid">
          <thead>
            <tr>
              <th scope="col">
                <span className="sr-only">Note</span>
              </th>
              {Array.from({ length: steps }, (_, s) => {
                const start = starts.find((x) => x.step === s);
                return (
                  <th key={s} scope="col" className={`${s % 2 === 0 ? "is-beat" : ""}${start ? " is-change" : ""}`}>
                    {start ? start.label : s % 2 === 0 ? (s / 2) % project.beatsPerBar === 0 ? "|" : "·" : ""}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.midi}>
                <th scope="row">
                  {noteName(r.note)}
                  <span className="muted">{r.degree}</span>
                </th>
                {Array.from({ length: steps }, (_, s) => {
                  const on = at(s)?.midi === r.midi;
                  return (
                    <td key={s} className={`${s % 2 === 0 ? "is-beat" : ""}${playingStep === s ? " is-now" : ""}`}>
                      <button type="button" className={`cell${on ? " is-on" : ""}`} aria-pressed={on} aria-label={`${noteName(r.note)} on eighth ${s + 1}`} onClick={() => toggle(s, r.midi)} />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

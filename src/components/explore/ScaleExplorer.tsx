import { useMemo, useState } from "react";
import { useNotePlayer } from "../../audio/useNotePlayer";
import { actions, currentKey, useApp } from "../../state/store";
import { spellerFor } from "../../theory/fretboard";
import { keyName } from "../../theory/keys";
import { commonName, enharmonicAlias, noteName, noteId, pcOf } from "../../theory/notes";
import {
  fullScaleOnNeck,
  hasPatterns,
  PATTERN_COUNT,
  PATTERN_NUMBERING_NOTE,
  type PatternId,
  practiceOrder,
  scalePattern,
  scalePatternOnNeck,
  type ScalePatternNote,
} from "../../theory/scalePatterns";
import { type Scale, SCALE_ORDER, SCALE_TYPES, scaleName, type ScaleTypeId, scalesForKey, spellScale, sameScale } from "../../theory/scales";
import { Fretboard, type NeckMark } from "../Fretboard";
import { Segmented } from "../Segmented";

type View = "neck" | "pattern" | "multi";
type Labels = "notes" | "degrees" | "fingers";

const remembered: { scale: Scale | null; view: View; pattern: PatternId; multi: boolean[]; labels: Labels } = {
  scale: null,
  view: "pattern",
  pattern: 0,
  multi: [true, true, false, false, false],
  labels: "notes",
};

export function patternLabel(id: PatternId): string {
  return id === "open" ? "Open position" : `Pattern ${id + 1}`;
}

export function ScaleExplorer() {
  const keyId = useApp((s) => s.data.key);
  const sound = useApp((s) => s.data.settings.sound);
  const key = useMemo(() => currentKey(), [keyId]); // eslint-disable-line react-hooks/exhaustive-deps
  const suggestions = useMemo(() => scalesForKey(key), [key]);
  const [scale, setScaleState] = useState<Scale>(() => {
    const r = remembered.scale;
    return r && suggestions.some((s) => sameScale(s.scale, r)) ? r : suggestions[0].scale;
  });
  // Follow the global key unless a custom scale was chosen for this key.
  const inKey = suggestions.some((s) => sameScale(s.scale, scale));
  const [lastKey, setLastKey] = useState(keyId);
  if (lastKey !== keyId) {
    setLastKey(keyId);
    if (inKey || !remembered.scale) setScaleState(suggestions[0].scale);
  }
  const setScale = (s: Scale) => {
    remembered.scale = s;
    setScaleState(s);
  };
  const [view, setViewState] = useState<View>(remembered.view);
  const [pattern, setPatternState] = useState<PatternId>(remembered.pattern);
  const [multi, setMultiState] = useState<boolean[]>(remembered.multi);
  const [labels, setLabelsState] = useState<Labels>(remembered.labels);
  const [surrounding, setSurrounding] = useState(false);
  const [octave, setOctave] = useState(0);
  const [bpm, setBpm] = useState(80);
  const [showMore, setShowMore] = useState(false);
  const player = useNotePlayer();

  const setView = (v: View) => ((remembered.view = v), setViewState(v));
  const setPattern = (p: PatternId) => ((remembered.pattern = p), setPatternState(p), setOctave(0), player.stop());
  const setMulti = (m: boolean[]) => ((remembered.multi = m), setMultiState(m));
  const setLabels = (l: Labels) => ((remembered.labels = l), setLabelsState(l));

  const patterns = hasPatterns(scale);
  const effectiveView: View = patterns ? view : view === "multi" ? "neck" : view;
  const activePattern: PatternId = patterns ? pattern : "open";
  const speller = spellerFor(key);
  const spelled = spellScale(scale);
  const nameOf = (pc: number) => noteName(spelled.find((n) => n.pc === pc)?.note ?? speller(pc));

  const shape = effectiveView === "pattern" ? scalePattern(scale, activePattern, octave) : null;
  const octaveUp = effectiveView === "pattern" && activePattern !== "open" ? scalePattern(scale, activePattern, octave + 1) : null;
  const order = shape ? practiceOrder(shape.notes, "updown") : [];
  const activeNote = player.active >= 0 ? order[player.active] : null;

  const label = (n: ScalePatternNote) => (labels === "degrees" ? n.label : labels === "fingers" && effectiveView === "pattern" ? (n.finger ? String(n.finger) : "0") : nameOf(n.pc));
  const kindOf = (n: ScalePatternNote): NeckMark["kind"] => (n.isRoot ? "root" : n.blue ? "blue" : "scale");

  let from = 0;
  let to = 15;
  const marks: NeckMark[] = [];
  if (effectiveView === "pattern" && shape) {
    from = shape.from <= 1 ? 0 : shape.from - 1;
    to = Math.max(from + 4, shape.to + 1);
    for (const n of shape.notes) {
      marks.push({
        string: n.string,
        fret: n.fret,
        label: label(n),
        kind: kindOf(n),
        title: `${nameOf(n.pc)} (${n.label}), finger ${n.finger || "open"}${n.stretch ? ", stretch" : ""}`,
        sub: labels !== "fingers" && n.stretch ? "↔" : undefined,
        active: activeNote ? activeNote.string === n.string && activeNote.fret === n.fret : false,
      });
    }
    if (surrounding) {
      for (const n of fullScaleOnNeck(scale, from, to)) {
        if (!marks.some((m) => m.string === n.string && m.fret === n.fret)) marks.push({ string: n.string, fret: n.fret, label: "", kind: "hidden", title: `${nameOf(n.pc)} (outside this pattern)` });
      }
    }
  } else if (effectiveView === "multi" && patterns) {
    const seen = new Set<string>();
    multi.forEach((on, i) => {
      if (!on) return;
      for (const n of scalePatternOnNeck(scale, i, 0, 15)) {
        const k = `${n.string}-${n.fret}`;
        if (seen.has(k)) continue;
        seen.add(k);
        marks.push({ string: n.string, fret: n.fret, label: label(n), kind: kindOf(n), title: `${nameOf(n.pc)} (${n.label}), pattern ${i + 1}` });
      }
    });
    // Scale notes in hidden patterns are drawn faint, so nothing looks missing by accident.
    for (const n of fullScaleOnNeck(scale, 0, 15)) {
      if (!seen.has(`${n.string}-${n.fret}`)) marks.push({ string: n.string, fret: n.fret, label: "", kind: "hidden", title: `${nameOf(n.pc)} (in a hidden pattern)` });
    }
  } else {
    for (const n of fullScaleOnNeck(scale, 0, 15)) marks.push({ string: n.string, fret: n.fret, label: label(n), kind: kindOf(n), title: `${nameOf(n.pc)} (${n.label})` });
  }

  const type = SCALE_TYPES[scale.type];
  const rootChoices = Array.from({ length: 12 }, (_, pc) => commonName(pc));
  const patternIds: PatternId[] = [...Array.from({ length: PATTERN_COUNT }, (_, i) => i), "open"];
  const step = (delta: number) => {
    if (!patterns) return;
    const i = patternIds.indexOf(pattern);
    setPattern(patternIds[(i + delta + patternIds.length) % patternIds.length]);
  };

  return (
    <div className="explorer scale-explorer">
      <header className="explorer-head">
        <h1 className="explorer-title">{scaleName(scale)}</h1>
        <p className="scale-spelling">
          <strong>{spelled.map((n) => noteName(n.note)).join(" ")}</strong>
          {inKey ? <span> · fits {keyName(key)}</span> : null}
        </p>
      </header>

      <section className="explorer-controls" aria-label="Choose a scale">
        <div className="chip-row" role="group" aria-label={`Scales for ${keyName(key)}`}>
          {suggestions.map((s) => (
            <button key={`${noteId(s.scale.root)}-${s.scale.type}`} type="button" className="chip" aria-pressed={sameScale(s.scale, scale)} title={s.why} onClick={() => setScale(s.scale)}>
              {scaleName(s.scale)}
            </button>
          ))}
          <button type="button" className="chip chip-quiet" aria-expanded={showMore} onClick={() => setShowMore(!showMore)}>
            {showMore ? "Hide other scales" : "Other scale…"}
          </button>
        </div>
        {showMore && (
          <div className="inline-form">
            <label className="select">
              <span>Root</span>
              <select
                value={pcOf(scale.root)}
                onChange={(e) => {
                  const pc = Number(e.target.value);
                  setScale({ root: commonName(pc), type: scale.type });
                }}
              >
                {rootChoices.map((n, pc) => (
                  <option key={pc} value={pc}>
                    {noteName(n)}
                    {enharmonicAlias(n) ? `/${noteName(enharmonicAlias(n)!)}` : ""}
                  </option>
                ))}
              </select>
            </label>
            <label className="select">
              <span>Scale</span>
              <select value={scale.type} onChange={(e) => setScale({ root: scale.root, type: e.target.value as ScaleTypeId })}>
                {SCALE_ORDER.map((id) => (
                  <option key={id} value={id}>
                    {SCALE_TYPES[id].name}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}
      </section>

      <div className="control-row scale-modes">
        <Segmented
          label="Display"
          value={effectiveView}
          onChange={setView}
          options={[
            { value: "neck", label: "Whole neck" },
            { value: "pattern", label: "One pattern" },
            { value: "multi", label: "Several" },
          ]}
        />
        <Segmented
          label="Dot labels"
          size="sm"
          value={labels}
          onChange={setLabels}
          options={[
            { value: "notes", label: "Notes" },
            { value: "degrees", label: "1 ♭3 5" },
            { value: "fingers", label: "Fingers" },
          ]}
        />
      </div>

      {!patterns && (
        <p className="notice">
          {type.name} isn’t built from the five box patterns, so it’s shown on the whole neck, or in open position under “One pattern”.
        </p>
      )}

      {effectiveView === "pattern" && (
        <div className="pattern-nav" role="group" aria-label="Pattern">
          <button type="button" className="icon-btn" aria-label="Previous pattern" onClick={() => step(-1)}>
            ‹
          </button>
          <div className="chip-row">
            {patternIds.map((id) => (
              <button
                key={String(id)}
                type="button"
                className={`chip${id === "open" ? "" : " chip-round"}`}
                aria-pressed={activePattern === id}
                aria-label={patternLabel(id)}
                disabled={!patterns && id !== "open"}
                onClick={() => setPattern(id)}
              >
                {id === "open" ? "Open" : id + 1}
              </button>
            ))}
          </div>
          <button type="button" className="icon-btn" aria-label="Next pattern" onClick={() => step(1)}>
            ›
          </button>
        </div>
      )}
      {effectiveView === "multi" && (
        <div className="chip-row" role="group" aria-label="Patterns to show">
          {multi.map((on, i) => (
            <button
              key={i}
              type="button"
              className="chip chip-round"
              aria-pressed={on}
              aria-label={`Pattern ${i + 1}`}
              onClick={() => {
                const next = [...multi];
                next[i] = !next[i];
                setMulti(next);
              }}
            >
              {i + 1}
            </button>
          ))}
          <button type="button" className="chip" onClick={() => setMulti(multi.every(Boolean) ? [true, false, false, false, false] : [true, true, true, true, true])}>
            {multi.every(Boolean) ? "Just 1" : "All five"}
          </button>
        </div>
      )}

      <div className="card neck-card">
        {effectiveView === "pattern" && shape && (
          <p className="neck-caption">
            <strong>{patternLabel(activePattern)}</strong> · frets {shape.from}–{shape.to} · index finger at fret {shape.position}
            {octave ? " (octave up)" : ""}
          </p>
        )}
        {effectiveView === "pattern" && !shape && <p className="notice">This pattern doesn’t fit on the neck in this octave.</p>}
        <Fretboard
          marks={marks}
          from={from}
          frets={to}
          fitWidth={effectiveView === "pattern"}
          minFretWidth={effectiveView === "pattern" ? 28 : 30}
          focusFret={effectiveView === "pattern" ? undefined : 1}
          ariaLabel={`${scaleName(scale)}${effectiveView === "pattern" ? `, ${patternLabel(activePattern)}` : ""}. ${marks.filter((m) => m.kind !== "hidden").length} notes shown${
            marks.some((m) => m.kind === "hidden") ? `; ${marks.filter((m) => m.kind === "hidden").length} other scale notes drawn faint` : ""
          }.`}
        />
        <p className="dots-legend">
          <span>
            <i className="is-root" /> root {noteName(scale.root)}
          </span>
          <span>
            <i className="is-scale" /> scale note
          </span>
          {type.blueNote !== null && (
            <span>
              <i className="is-blue" /> blue note
            </span>
          )}
          {marks.some((m) => m.kind === "hidden") && (
            <span>
              <i className="is-hidden" /> {effectiveView === "multi" ? "in a pattern you’ve hidden" : "outside this pattern"}
            </span>
          )}
          {effectiveView === "pattern" && labels !== "fingers" && shape?.notes.some((n) => n.stretch) && <span>↔ finger stretches one fret</span>}
        </p>
      </div>

      {effectiveView === "pattern" && shape && (
        <div className="practice-row">
          <label className="check">
            <input type="checkbox" checked={surrounding} onChange={(e) => setSurrounding(e.target.checked)} />
            Show surrounding scale notes
          </label>
          {activePattern !== "open" && (octaveUp || octave > 0) && (
            <button type="button" className="chip" onClick={() => setOctave(octave ? 0 : 1)}>
              {octave ? "Back down an octave" : "Same shape, octave up"}
            </button>
          )}
          {sound && (
            <div className="play-tempo">
              <button type="button" className="btn btn-primary" onClick={() => (player.playing ? player.stop() : player.play(order.map((n) => n.midi), bpm))}>
                {player.playing ? "■ Stop" : "▶ Up and down"}
              </button>
              <label className="tempo">
                <span>{bpm} bpm</span>
                <input type="range" min={40} max={200} step={5} value={bpm} onChange={(e) => setBpm(Number(e.target.value))} aria-label="Playback tempo" />
              </label>
            </div>
          )}
          <button
            type="button"
            className="btn"
            onClick={() => actions.startExercise({ kind: "scale-pattern", root: noteId(scale.root), scale: scale.type, pattern: String(activePattern), key: keyId })}
          >
            Practice this pattern
          </button>
        </div>
      )}
      {effectiveView === "neck" && (
        <div className="practice-row">
          <button type="button" className="btn" onClick={() => actions.startExercise({ kind: "scale", root: noteId(scale.root), scale: scale.type, key: keyId })}>
            Practice the whole scale
          </button>
        </div>
      )}

      <details className="explain">
        <summary>How the patterns are numbered</summary>
        <p>{type.blurb}</p>
        <p>{PATTERN_NUMBERING_NOTE}</p>
        <p>
          Fingers: one finger per fret, index finger on the fret shown. “↔” marks a note where a finger reaches one fret outside its spot.
          Open position uses open strings plus the first four frets.
        </p>
      </details>
    </div>
  );
}

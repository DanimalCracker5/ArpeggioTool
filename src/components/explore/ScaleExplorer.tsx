import { useMemo, useState } from "react";
import { useNotePlayer } from "../../audio/useNotePlayer";
import { actions, currentKey, useApp } from "../../state/store";
import { spellerFor } from "../../theory/fretboard";
import { commonName, enharmonicAlias, noteName, noteId, pcOf } from "../../theory/notes";
import {
  fullScaleOnNeck,
  hasPatterns,
  PATTERN_COUNT,
  PATTERN_NUMBERING_NOTE,
  type PatternId,
  practiceOrder,
  scalePattern,
  type ScalePatternNote,
  type ScalePatternShape,
} from "../../theory/scalePatterns";
import {
  homeScale,
  type Scale,
  SCALE_ORDER,
  type ScaleDepth,
  SCALE_TYPES,
  scaleAtDepth,
  scaleName,
  type ScaleTypeId,
  scalesForKey,
  spellScale,
  sameScale,
  relativeOf,
} from "../../theory/scales";
import { Fretboard, type NeckMark } from "../Fretboard";
import { type BarrePosition, barrePositions } from "../../theory/barre";
import { chordName } from "../../theory/chords";
import { ChordDiagram } from "../ChordDiagram";
import { Segmented } from "../Segmented";

type View = "neck" | "pattern" | "multi";
type Labels = "notes" | "degrees" | "fingers";
type Mode = "simple" | "advanced";
type Focus = "all" | "roots" | "degree" | "pitch";

const remembered: {
  keyId?: string;
  scale: Scale | null;
  view: View;
  pattern: PatternId;
  multi: boolean[];
  labels: Labels;
  mode: Mode;
  depth: ScaleDepth;
  focus: Focus;
  degree: string;
  pitch: number;
} = {
  scale: null,
  view: "pattern",
  pattern: 0,
  multi: [true, true, false, false, false],
  labels: "notes",
  mode: "simple",
  depth: "pentatonic",
  focus: "all",
  degree: "1",
  pitch: 4,
};

export function patternLabel(id: PatternId): string {
  return id === "open" ? "Open position" : `Pattern ${id + 1}`;
}

function depthFor(scale: Scale): ScaleDepth {
  return scale.type === "major" || scale.type === "naturalMinor" || scale.type === "dorian" || scale.type === "mixolydian" || scale.type === "harmonicMinor"
    ? "full"
    : "pentatonic";
}

/** E-shape and A-shape chords whose barre sits on the same fret. */
function barrePairs(positions: readonly BarrePosition[]): string[] {
  const frets = [...new Set(positions.filter((p) => !p.open).map((p) => p.fret))];
  const lines: string[] = [];
  for (const fret of frets) {
    const e = positions.find((p) => p.fret === fret && p.shape === "E");
    const a = positions.find((p) => p.fret === fret && p.shape === "A");
    if (e && a) lines.push(`At fret ${fret}, the E shape is ${chordName(e.chord)} and the A shape is ${chordName(a.chord)}.`);
  }
  return lines;
}

function listLabels(names: string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(", ")}, and ${names[names.length - 1]}`;
}

function rangesTouch(ranges: readonly { from: number; to: number }[]): boolean {
  const sorted = [...ranges].sort((a, b) => a.from - b.from);
  for (let i = 1; i < sorted.length; i++) if (sorted[i].from > sorted[i - 1].to + 1) return false;
  return true;
}

export function ScaleExplorer() {
  const keyId = useApp((s) => s.data.key);
  const sound = useApp((s) => s.data.settings.sound);
  const key = useMemo(() => currentKey(), [keyId]); // eslint-disable-line react-hooks/exhaustive-deps
  const suggestions = useMemo(() => scalesForKey(key), [key]);
  const player = useNotePlayer();
  const [scale, setScaleState] = useState<Scale>(() => {
    const r = remembered.scale;
    return r && remembered.keyId === keyId ? r : homeScale(suggestions);
  });
  const inKey = suggestions.some((s) => sameScale(s.scale, scale));
  const [view, setViewState] = useState<View>(remembered.view);
  const [pattern, setPatternState] = useState<PatternId>(remembered.pattern);
  const [multi, setMultiState] = useState<boolean[]>(remembered.multi);
  const [labels, setLabelsState] = useState<Labels>(remembered.labels);
  const [surrounding, setSurrounding] = useState(false);
  const [octave, setOctave] = useState(0);
  const [bpm, setBpm] = useState(80);
  const [showMore, setShowMore] = useState(false);
  const [overlay, setOverlay] = useState(false);
  const [overlayId, setOverlayId] = useState("");
  const [mode, setModeState] = useState<Mode>(remembered.mode);
  const [depth, setDepthState] = useState<ScaleDepth>(remembered.depth);
  const [focus, setFocusState] = useState<Focus>(remembered.focus);
  const [degree, setDegreeState] = useState(remembered.degree);
  const [pitch, setPitchState] = useState(remembered.pitch);
  const positions = useMemo(() => barrePositions(key, 15), [key]);

  const setView = (v: View) => ((remembered.view = v), setViewState(v));
  const setPattern = (p: PatternId) => ((remembered.pattern = p), setPatternState(p), setOctave(0), player.stop());
  const setMulti = (m: boolean[]) => ((remembered.multi = m), setMultiState(m));
  const setLabels = (l: Labels) => ((remembered.labels = l), setLabelsState(l));
  const setMode = (m: Mode) => ((remembered.mode = m), setModeState(m));
  const setDepth = (d: ScaleDepth) => ((remembered.depth = d), setDepthState(d), setOctave(0), player.stop());
  const setFocus = (f: Focus) => ((remembered.focus = f), setFocusState(f), player.stop());
  const setDegree = (d: string) => ((remembered.degree = d), setDegreeState(d));
  const setPitch = (pc: number) => ((remembered.pitch = pc), setPitchState(pc));
  const setScale = (s: Scale) => {
    remembered.scale = s;
    remembered.keyId = keyId;
    const nextDepth = depthFor(s);
    remembered.depth = nextDepth;
    setDepthState(nextDepth);
    setOctave(0);
    player.stop();
    setScaleState(s);
  };

  const shown = scaleAtDepth(scale, depth);
  const canLayer = !sameScale(scaleAtDepth(scale, "pentatonic"), scaleAtDepth(scale, "full"));
  const patterns = hasPatterns(shown);
  const effectiveView: View = !patterns ? (view === "multi" ? "neck" : view) : mode === "simple" ? "pattern" : view;
  const activePattern: PatternId = patterns ? pattern : "open";
  const activeFocus: Focus = mode === "simple" ? (focus === "roots" ? "roots" : "all") : focus;
  const speller = spellerFor(key);
  const spelled = spellScale(shown);
  const nameOf = (pc: number) => noteName(spelled.find((n) => n.pc === pc)?.note ?? speller(pc));
  const wanted = (n: ScalePatternNote) => {
    if (activeFocus === "roots") return n.isRoot;
    if (activeFocus === "degree") return n.label === degree;
    if (activeFocus === "pitch") return n.pc === pitch;
    return true;
  };

  const shape = effectiveView === "pattern" ? scalePattern(shown, activePattern, octave) : null;
  const octaveUp = effectiveView === "pattern" && activePattern !== "open" ? scalePattern(shown, activePattern, octave + 1) : null;
  const selectedShapes: ScalePatternShape[] = [];
  if (effectiveView === "multi" && patterns) {
    multi.forEach((on, i) => {
      if (!on) return;
      const box = scalePattern(shown, i, 0);
      if (box) selectedShapes.push(box);
    });
  }
  const order = shape ? practiceOrder(shape.notes.filter(wanted), "updown") : [];
  const activeNote = player.active >= 0 ? order[player.active] : null;

  const labelOf = (n: ScalePatternNote) => (labels === "degrees" ? n.label : labels === "fingers" && effectiveView === "pattern" ? (n.finger ? String(n.finger) : "0") : nameOf(n.pc));
  const kindOf = (n: ScalePatternNote): NeckMark["kind"] => (n.isRoot ? "root" : n.blue ? "blue" : "scale");
  const pushNote = (notes: NeckMark[], n: ScalePatternNote, title: string) => {
    if (!wanted(n)) return;
    notes.push({
      string: n.string,
      fret: n.fret,
      label: labelOf(n),
      kind: kindOf(n),
      title,
      sub: labels !== "fingers" && n.stretch && effectiveView === "pattern" ? "↔" : undefined,
      active: activeNote ? activeNote.string === n.string && activeNote.fret === n.fret : false,
    });
  };

  let from = 0;
  let to = 15;
  const marks: NeckMark[] = [];
  if (effectiveView === "pattern" && shape) {
    from = surrounding && mode === "advanced" ? Math.max(0, shape.from - 1) : shape.from;
    to = surrounding && mode === "advanced" ? shape.to + 1 : shape.to;
    for (const n of shape.notes) {
      pushNote(marks, n, `${nameOf(n.pc)} (${n.label}), finger ${n.finger || "open"}${n.stretch ? ", stretch" : ""}`);
    }
    if (surrounding && mode === "advanced" && activeFocus === "all") {
      for (const n of fullScaleOnNeck(shown, from, to)) {
        if (!marks.some((m) => m.string === n.string && m.fret === n.fret)) marks.push({ string: n.string, fret: n.fret, label: "", kind: "hidden", title: `${nameOf(n.pc)} (outside this pattern)` });
      }
    }
  } else if (effectiveView === "multi" && patterns && selectedShapes.length) {
    from = Math.min(...selectedShapes.map((s) => s.from));
    to = Math.max(...selectedShapes.map((s) => s.to));
    const seen = new Set<string>();
    selectedShapes.forEach((box) => {
      for (const n of box.notes) {
        const k = `${n.string}-${n.fret}`;
        if (seen.has(k)) continue;
        seen.add(k);
        pushNote(marks, n, `${nameOf(n.pc)} (${n.label}), pattern ${Number(box.id) + 1}`);
      }
    });
    if (activeFocus === "all") {
      for (const n of fullScaleOnNeck(shown, from, to)) {
        if (!seen.has(`${n.string}-${n.fret}`)) marks.push({ string: n.string, fret: n.fret, label: "", kind: "hidden", title: `${nameOf(n.pc)} (in a pattern you’ve hidden)` });
      }
    }
  } else if (effectiveView === "neck" || !patterns) {
    for (const n of fullScaleOnNeck(shown, 0, 15)) pushNote(marks, n, `${nameOf(n.pc)} (${n.label})`);
  }

  const nearby = shape ? positions.filter((p) => p.voicing.frets.every((f) => f === null || (f >= shape.from && f <= shape.to))) : [];
  const positionId = (p: (typeof positions)[number]) => `${p.shape}-${p.fret}-${p.quality}`;
  const overlaid = overlay ? nearby.find((p) => positionId(p) === overlayId) ?? nearby[0] : undefined;
  if (overlaid) {
    overlaid.voicing.frets.forEach((fret, string) => {
      if (fret === null) return;
      const existing = marks.find((m) => m.string === string && m.fret === fret);
      if (existing && existing.kind !== "hidden") {
        existing.chordOverlay = true;
      } else if (activeFocus === "all") {
        const n = overlaid.voicing.notes.find((note) => note.string === string);
        if (!n) return;
        const mark: NeckMark = { string, fret, label: noteName(n.tone.note), kind: "chord-extra", title: `${noteName(n.tone.note)} — chord note outside the displayed pattern` };
        if (existing) marks.splice(marks.indexOf(existing), 1, mark);
        else marks.push(mark);
      }
    });
  }

  const type = SCALE_TYPES[shown.type];
  const rootChoices = Array.from({ length: 12 }, (_, pc) => commonName(pc));
  const patternIds: PatternId[] = [...Array.from({ length: PATTERN_COUNT }, (_, i) => i), "open"];
  const shownName = scaleName(shown);
  const expanded = !sameScale(scale, shown);
  const relative = expanded && (shown.type === "naturalMinor" || shown.type === "major") ? relativeOf(shown) : null;
  const patternList = listLabels([...selectedShapes].sort((a, b) => a.from - b.from).map((s) => patternLabel(s.id)));
  const pairLines = barrePairs(nearby);
  const multiGap = effectiveView === "multi" && selectedShapes.length > 1 && !rangesTouch(selectedShapes);
  const tight = effectiveView !== "neck" && to - from <= 6;
  const visibleCount = marks.filter((m) => m.kind !== "hidden").length;


  return (
    <div className="explorer scale-explorer">
      <header className="explorer-head">
        <h1 className="explorer-title">Scales</h1>
        <p className="explorer-lead">
          {mode === "simple"
            ? "One pattern fills the neck. Add the full scale, the roots, or the barre chords that sit in these frets."
            : "Filter to one degree or one note, combine patterns, or open the whole neck. The fretboard grows to fit what you turn on."}
        </p>
        <Segmented
          label="Mode"
          size="sm"
          value={mode}
          onChange={setMode}
          options={[
            { value: "simple", label: "Simple" },
            { value: "advanced", label: "Advanced" },
          ]}
        />
        <label className="field scale-select">
          <span className="sr-only">Scale</span>
          <select
            aria-label="Choose a scale"
            value={inKey ? String(suggestions.findIndex((s) => sameScale(s.scale, scale))) : "custom"}
            onChange={(e) => {
              if (e.target.value === "custom") setShowMore(true);
              else {
                setScale(suggestions[Number(e.target.value)].scale);
                setShowMore(false);
              }
            }}
          >
            {suggestions.map((s, i) => (
              <option key={i} value={i}>
                {scaleName(s.scale)}
              </option>
            ))}
            <option value="custom">{inKey ? "Other scale…" : scaleName(scale) + " (custom)"}</option>
          </select>
        </label>
        {!inKey && !showMore && (
          <button type="button" className="btn btn-sm" onClick={() => setShowMore(true)}>
            Edit custom scale
          </button>
        )}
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
            <button className="btn btn-sm" type="button" onClick={() => setShowMore(false)}>
              Done
            </button>
          </div>
        )}
      </header>

      {!patterns && (
        <p className="notice">
          {type.name} isn’t built from the five box patterns, so it’s shown on the whole neck, or in open position under “One pattern”.
        </p>
      )}

      {mode === "advanced" && patterns && (
        <Segmented
          label="Display"
          size="sm"
          value={effectiveView}
          onChange={setView}
          options={[
            { value: "pattern", label: "One pattern" },
            { value: "multi", label: "Several" },
            { value: "neck", label: "Whole neck" },
          ]}
        />
      )}

      {effectiveView === "pattern" && (
        <div className="pattern-nav" role="group" aria-label="Pattern">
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

      <div className="scale-layers">
        {canLayer && (
          <Segmented
            label="Scale layer"
            size="sm"
            value={depth}
            onChange={setDepth}
            options={[
              { value: "pentatonic", label: "Pentatonic" },
              { value: "full", label: "Full scale" },
            ]}
          />
        )}
        {mode === "simple" && (
          <button type="button" className="chip" aria-pressed={focus === "roots"} onClick={() => setFocus(focus === "roots" ? "all" : "roots")}>
            Roots only
          </button>
        )}
      </div>

      {mode === "advanced" && (
        <div className="scale-focus">
          <Segmented
            label="Show"
            size="sm"
            value={focus}
            onChange={setFocus}
            options={[
              { value: "all", label: "All notes" },
              { value: "roots", label: "Roots" },
              { value: "degree", label: "One degree" },
              { value: "pitch", label: "One note" },
            ]}
          />
          {focus === "degree" && (
            <div className="chip-row" role="group" aria-label="Scale degree">
              {spelled.map((n) => (
                <button key={n.label} type="button" className="chip" aria-pressed={degree === n.label} aria-label={`Degree ${n.label}`} onClick={() => setDegree(n.label)}>
                  {n.label}
                </button>
              ))}
            </div>
          )}
          {focus === "pitch" && (
            <div className="chip-row" role="group" aria-label="Note">
              {spelled.map((n) => (
                <button key={n.pc} type="button" className="chip" aria-pressed={pitch === n.pc} aria-label={`Note ${noteName(n.note)}`} onClick={() => setPitch(n.pc)}>
                  {noteName(n.note)}
                </button>
              ))}
            </div>
          )}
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
      )}

      <div className="card neck-card">
        <p className="neck-caption">
          <strong>{shownName}</strong>
          {effectiveView === "pattern" && shape && (
            <>
              {" "}
              · {patternLabel(activePattern)} · frets {shape.from}–{shape.to}
              {activePattern !== "open" ? ` · index finger at fret ${shape.position}` : ""}
              {octave ? " (octave up)" : ""}
            </>
          )}
          {effectiveView === "multi" && selectedShapes.length > 0 && (
            <>
              {" "}
              · {patternList} · frets {from}–{to}
            </>
          )}
          {effectiveView === "neck" && " · whole neck"}
        </p>
        {expanded && (
          <p className="muted small">
            {depth === "full" ? "The rest of the scale, in this same box." : "The five-note scale, in this same box."}
            {relative ? ` Same notes as ${scaleName({ root: relative.root, type: relative.type })}.` : ""}
          </p>
        )}
        {multiGap && <p className="muted small">The patterns you picked have a gap. The frets between them stay on the neck.</p>}
        {effectiveView === "pattern" && !shape && <p className="notice">This pattern doesn’t fit on the neck in this octave.</p>}
        {effectiveView === "multi" && selectedShapes.length === 0 && <p className="notice">Turn on at least one pattern.</p>}
        {visibleCount === 0 && (effectiveView !== "pattern" || shape) && effectiveView !== "multi" && <p className="notice">None of those notes fall in this view.</p>}
        {visibleCount === 0 && effectiveView === "multi" && selectedShapes.length > 0 && <p className="notice">None of those notes fall in the patterns you turned on.</p>}
        {(effectiveView !== "multi" || selectedShapes.length > 0) && (effectiveView !== "pattern" || shape) && (
          <Fretboard
            marks={marks}
            from={from}
            frets={to}
            minFretWidth={30}
            className={tight ? "pattern-neck" : undefined}
            focusFret={effectiveView === "pattern" ? undefined : effectiveView === "neck" ? 1 : undefined}
            ariaLabel={`${shownName}${effectiveView === "pattern" ? `, ${patternLabel(activePattern)}` : ""}. ${visibleCount} notes shown${
              marks.some((m) => m.kind === "hidden") ? `; ${marks.filter((m) => m.kind === "hidden").length} other scale notes drawn faint` : ""
            }.`}
          />
        )}
        <p className="dots-legend">
          <span>
            <i className="is-root" /> root {noteName(shown.root)}
          </span>
          <span>
            <i className="is-scale" /> scale note
          </span>
          {type.blueNote !== null && (
            <span>
              <i className="is-blue" /> blue note
            </span>
          )}
          {overlaid && (
            <>
              <span>
                <i className="is-chord-ring" /> {chordName(overlaid.chord)} chord tone
              </span>
              {marks.some((m) => m.kind === "chord-extra") && (
                <span>
                  <i className="is-chord-extra" /> Outside pattern
                </span>
              )}
            </>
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
        <section className="card scale-overlay">
          <label className="check overlay-switch">
            <input type="checkbox" checked={overlay} onChange={(e) => setOverlay(e.target.checked)} />
            Show barre chords in this position
          </label>
          {overlay &&
            (nearby.length ? (
              <>
                <div className="reference-chord-grid">
                  {nearby.map((p) => (
                    <button
                      key={positionId(p)}
                      type="button"
                      className={`reference-chord ${p.quality === "m" ? "q-minor" : "q-major"}`}
                      aria-label={`${chordName(p.chord)} ${p.shape}-shape, ${p.open ? "open" : `fret ${p.fret}`}`}
                      aria-pressed={overlaid === p}
                      onClick={() => setOverlayId(positionId(p))}
                    >
                      <strong>{chordName(p.chord)}</strong>
                      <span className="reference-fret">
                        {p.shape}-shape · {p.open ? "open" : `fret ${p.fret}`}
                      </span>
                      <ChordDiagram voicing={p.voicing} />
                    </button>
                  ))}
                </div>
                <p className="muted small">
                  An E-shape chord is named by the note on the low E string. An A-shape chord is named by the note on the A string. {pairLines.join(" ")} The
                  outlined notes are the selected chord. A dashed dot is a chord note that isn’t in the scale pattern.
                </p>
              </>
            ) : (
              <p className="muted small">No full E- or A-shape chord fits these frets. Try another pattern.</p>
            ))}
        </section>
      )}

      {effectiveView === "pattern" && shape && (
        <div className="practice-row">
          {mode === "advanced" && (
            <label className="check">
              <input type="checkbox" checked={surrounding} onChange={(e) => setSurrounding(e.target.checked)} />
              Show surrounding scale notes
            </label>
          )}
          {activePattern !== "open" && (octaveUp || octave > 0) && (
            <button type="button" className="chip" onClick={() => setOctave(octave ? 0 : 1)}>
              {octave ? "Back down an octave" : "Same shape, octave up"}
            </button>
          )}
          {sound && (
            <>
              <button type="button" className="btn btn-primary" disabled={!order.length} onClick={() => (player.playing ? player.stop() : player.play(order.map((n) => n.midi), bpm))}>
                {player.playing ? "■ Stop" : "▶ Up and down"}
              </button>
              <label className="tempo">
                <span>{bpm} bpm</span>
                <input type="range" min={40} max={200} step={5} value={bpm} onChange={(e) => setBpm(Number(e.target.value))} aria-label="Playback tempo" />
              </label>
            </>
          )}
          <button
            type="button"
            className="btn"
            onClick={() => actions.startExercise({ kind: "scale-pattern", root: noteId(shown.root), scale: shown.type, pattern: String(activePattern), key: keyId })}
          >
            Practice this pattern
          </button>
        </div>
      )}
      {effectiveView === "neck" && (
        <div className="practice-row">
          <button type="button" className="btn" onClick={() => actions.startExercise({ kind: "scale", root: noteId(shown.root), scale: shown.type, key: keyId })}>
            Practice the whole scale
          </button>
        </div>
      )}

      {mode === "advanced" && (
        <details className="explain">
          <summary>How the patterns are numbered</summary>
          <p>{PATTERN_NUMBERING_NOTE}</p>
          <p>
            Fingers: one finger per fret, index finger on the fret shown. “↔” marks a note where a finger reaches one fret outside its spot. Open position uses
            open strings plus the first four frets.
          </p>
        </details>
      )}
      {mode === "simple" && !expanded && <p className="muted small">{type.blurb}</p>}
    </div>
  );
}

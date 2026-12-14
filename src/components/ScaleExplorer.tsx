import { useMemo, useState } from "react";
import { arpeggiate, playNote } from "../audio/strum";
import { useApp } from "../state/store";
import { type KeyRef, keyName, scaleFor } from "../theory/keys";
import { degreeFor, diatonicKind, pentatonicKind, SCALE_KIND_STEPS, type ScaleKind, scaleLabel, spellScaleTone } from "../theory/neck";
import { noteName, pcOf } from "../theory/notes";
import { PATTERN_COUNT, patternSpan } from "../theory/scalePatterns";
import { TUNING } from "../voicings/guitar";
import { Fretboard } from "./Fretboard";
import { buildScaleMarks } from "./scaleMarks";
import { Segmented } from "./Segmented";

type ViewMode = "full" | "one" | "several";
type ScaleChoice = "full" | "pentatonic" | "parallel";

export function ScaleExplorer({ keyRef }: { keyRef: KeyRef }) {
  const system = useApp((s) => s.data.settings.minorSystem);
  const sound = useApp((s) => s.data.settings.sound);
  const minorSystem = keyRef.mode === "minor" ? system : "natural";
  const [mode, setMode] = useState<ViewMode>("one");
  const [index, setIndex] = useState(0);
  const [several, setSeveral] = useState<boolean[]>([true, true, false, false, false]);
  const [choice, setChoice] = useState<ScaleChoice>("full");
  const [names, setNames] = useState(true);
  const [degrees, setDegrees] = useState(false);
  const [roots, setRoots] = useState(true);
  const [fingering, setFingering] = useState(true);
  const [background, setBackground] = useState(false);

  const kind: ScaleKind = choice === "full" ? diatonicKind(keyRef.mode, minorSystem) : pentatonicKind(keyRef.mode, choice === "parallel");
  const minorBoxes = keyRef.mode === "minor";
  const tonicPc = pcOf(keyRef.tonic);
  const keyScale = scaleFor(keyRef, minorSystem);
  const model = useMemo(() => {
    const patternIndexes = mode === "several" ? several.flatMap((on, i) => (on ? [i] : [])) : [index];
    return buildScaleMarks({
      tonic: keyRef.tonic,
      tonicPc,
      kind,
      keyScale,
      minorBoxes,
      mode,
      patternIndexes,
      focus: index,
      names,
      degrees,
      roots,
      fingering,
      background,
      maxFret: mode === "full" ? 12 : 22,
    });
  }, [keyRef, tonicPc, kind, keyScale, minorBoxes, mode, index, several, names, degrees, roots, fingering, background]);

  const span = patternSpan(index, tonicPc, minorBoxes);
  const tones = SCALE_KIND_STEPS[kind].map((interval) => ({
    interval,
    degree: degreeFor(kind, interval) ?? "",
    name: noteName(spellScaleTone(keyRef.tonic, kind, interval, choice === "full" ? keyScale : undefined)),
  }));

  const step = (delta: number) => {
    setMode("one");
    setIndex((i) => (i + delta + PATTERN_COUNT) % PATTERN_COUNT);
  };

  const hear = () => {
    const cells = mode === "full" ? model.marks.filter((m) => m.string === 0) : model.patternNotes;
    const midis = [...new Set(cells.map((n) => TUNING[n.string].midi + n.fret))].sort((a, b) => a - b);
    arpeggiate(midis);
  };

  return (
    <div className="scale-explorer">
      <p className="tool-lead">
        The {scaleLabel(kind)} of {keyName(keyRef)}, one position at a time. A single pattern zooms to the frets under your hand. Full neck shows every scale note,
        including open strings, and fret 12 is the same note as fret 0.
      </p>
      <Segmented
        label="What to show"
        size="sm"
        className="seg-wrap"
        value={mode}
        onChange={setMode}
        options={[
          { value: "one", label: "One pattern" },
          { value: "several", label: "Several" },
          { value: "full", label: "Full neck" },
        ]}
      />
      <Segmented
        label="Scale"
        size="sm"
        className="seg-wrap"
        value={choice}
        onChange={setChoice}
        options={[
          { value: "full", label: "Full scale" },
          { value: "pentatonic", label: keyRef.mode === "minor" ? "Minor pentatonic" : "Major pentatonic" },
          { value: "parallel", label: keyRef.mode === "minor" ? "Major pentatonic" : "Minor pentatonic" },
        ]}
      />

      {mode === "one" && (
        <div className="pattern-nav">
          <button type="button" className="btn" onClick={() => step(-1)}>
            Previous pattern
          </button>
          <p className="pattern-now">
            Pattern {index + 1} of {PATTERN_COUNT}
            <small>
              frets {span.min}–{span.max}
            </small>
          </p>
          <button type="button" className="btn" onClick={() => step(1)}>
            Next pattern
          </button>
        </div>
      )}
      {mode === "several" && (
        <div className="pattern-row" role="group" aria-label="Scale patterns">
          {Array.from({ length: PATTERN_COUNT }, (_, i) => (
            <button
              key={i}
              type="button"
              className="chip chip-round"
              aria-pressed={several[i]}
              aria-label={`Pattern ${i + 1}`}
              onClick={() => setSeveral((prev) => prev.map((on, n) => (n === i ? !on : on)))}
            >
              {i + 1}
            </button>
          ))}
        </div>
      )}

      <div className="toggle-row">
        <button type="button" className="chip" aria-pressed={names} onClick={() => setNames((v) => !v)}>
          Note names
        </button>
        <button type="button" className="chip" aria-pressed={degrees} onClick={() => setDegrees((v) => !v)}>
          Degrees
        </button>
        <button type="button" className="chip" aria-pressed={roots} onClick={() => setRoots((v) => !v)}>
          Roots
        </button>
        <button
          type="button"
          className="chip"
          aria-pressed={fingering}
          disabled={mode !== "one"}
          title={mode === "one" ? "Finger numbers for this pattern" : "Fingering is for one pattern at a time"}
          onClick={() => setFingering((v) => !v)}
        >
          Fingering
        </button>
        <button
          type="button"
          className="chip"
          aria-pressed={background}
          disabled={mode === "full"}
          title="Show scale notes this pattern leaves out"
          onClick={() => setBackground((v) => !v)}
        >
          Other scale notes
        </button>
        {sound && (
          <button type="button" className="btn" onClick={hear}>
            <span aria-hidden="true">▶</span> Hear it
          </button>
        )}
      </div>

      {mode === "one" && fingering && <p className="tool-note">Numbers in the dots are fingers: 1 index, 2 middle, 3 ring, 4 little. A note behind the index finger is still played with finger 1.</p>}
      {choice === "full" && minorSystem === "harmonic" && mode !== "full" && (
        <p className="notice">
          These five boxes are natural-minor shapes, so a pattern can leave out the raised 7th. Full neck shows every harmonic-minor note, including that leading tone.
        </p>
      )}
      {choice === "parallel" && (
        <p className="tool-note">
          {keyRef.mode === "major" ? "Minor" : "Major"} pentatonic starts on {noteName(keyRef.tonic)} too, but it is a different five-note scale from the one that matches this key.
        </p>
      )}
      {mode === "several" && several.every((on) => !on) && <p className="notice">Turn on at least one pattern.</p>}

      {(names || degrees) && (
        <p className="scale-strip" aria-label="Notes in this scale">
          {tones.map((tone) => (
            <span key={tone.interval} className={tone.interval === 0 ? "is-root" : ""}>
              {degrees ? tone.degree : tone.name}
              {names && degrees ? <small>{tone.name}</small> : null}
            </span>
          ))}
        </p>
      )}

      <Fretboard
        marks={model.marks}
        frets={12}
        window={mode === "full" ? undefined : model.window}
        fit={model.fit}
        minFretWidth={mode === "full" ? 16 : 22}
        ariaLabel={`${scaleLabel(kind)} of ${keyName(keyRef)} on the fretboard${mode === "one" ? `, pattern ${index + 1}` : mode === "full" ? ", every note from the open strings through fret 12" : ""}.`}
        onTap={
          sound
            ? (string, fret) => {
                const hit = model.marks.find((m) => m.string === string && m.fret === fret && m.kind !== "scale-ghost");
                if (!hit) return;
                playNote(TUNING[string].midi + fret);
              }
            : undefined
        }
      />
      <p className="dots-legend">
        {roots && (
          <span>
            <i className="is-root" /> root ({noteName(keyRef.tonic)})
          </span>
        )}
        <span>
          <i className="is-scale" /> {scaleLabel(kind)}
        </span>
        {background && mode !== "full" && (
          <span>
            <i className="is-scale-ghost" /> left out of {mode === "one" ? "this pattern" : "the selected patterns"} on purpose
          </span>
        )}
      </p>
      <p className="tool-note">
        {mode === "full"
          ? "Every dot is a scale note. Open strings are fret 0, and the same notes return at fret 12. Notes the five patterns skip are still here — those skips are the boxes, not missing pitches."
          : mode === "one"
            ? `Pattern ${index + 1} uses only the notes inside frets ${span.min}–${span.max}. Other scale notes are hidden until you turn on “Other scale notes”.`
            : "Selected patterns are drawn together. Notes that belong to the scale but not to these boxes stay hidden."}
      </p>
    </div>
  );
}

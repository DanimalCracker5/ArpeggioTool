import { useState } from "react";
import { arpeggiate, playSequence, strum } from "../audio/strum";
import { actions, useApp } from "../state/store";
import { barreSpots, type BarreFamily, type BarreSpot, voicingForSpot } from "../theory/barre";
import { chordName, chordTones } from "../theory/chords";
import { diatonicChords, type KeyRef, keyName, scaleFor } from "../theory/keys";
import { noteName } from "../theory/notes";
import { learnSteps, minimalPath, practiceKeyLine, switchDrills, toneFocus } from "../theory/practice";
import { progressionsFor } from "../theory/progressions";
import { PATTERN_COUNT, patternSpan } from "../theory/scalePatterns";
import { TUNING } from "../voicings/guitar";
import { ChordDiagram } from "./ChordDiagram";
import { qualityClass } from "./ChordCard";
import { voicingMidis } from "./ChordPanel";
import { Fretboard, type NeckMark, toneKind } from "./Fretboard";
import { Segmented } from "./Segmented";
import { buildScaleMarks } from "./scaleMarks";
import { diatonicKind } from "../theory/neck";
import { pcOf } from "../theory/notes";

type ExerciseId = "barre" | "all" | "switch" | "pattern" | "progression" | "tones";

const EXERCISES: { id: ExerciseId; title: string; blurb: string }[] = [
  { id: "barre", title: "Learn one barre shape", blurb: "One E-shape or A-shape chord, then the next one in the key." },
  { id: "all", title: "Every matching chord", blurb: "Play each major or minor chord in the key with the same shape." },
  { id: "switch", title: "Switch E shape and A shape", blurb: "Change shape without jumping around the neck." },
  { id: "pattern", title: "One scale pattern", blurb: "A single box, zoomed to the frets under your hand." },
  { id: "progression", title: "A progression, close together", blurb: "Each chord uses the grip nearest the one you just played." },
  { id: "tones", title: "Aim for the chord tones", blurb: "Improvise in one pattern and land on the colored notes." },
];

export function PracticeTool({ keyRef }: { keyRef: KeyRef }) {
  const system = useApp((s) => (s.data.settings.minorSystem));
  const minorSystem = keyRef.mode === "minor" ? system : "natural";
  const [open, setOpen] = useState<ExerciseId | null>("barre");

  return (
    <div className="practice-tool">
      <p className="tool-lead">{practiceKeyLine(keyRef, minorSystem)} Start with one drill. The others stay closed until you want them.</p>
      <div className="exercise-list">
        {EXERCISES.map((exercise) => {
          const expanded = open === exercise.id;
          return (
            <section key={exercise.id} className={`exercise${expanded ? " is-open" : ""}`}>
              <button
                type="button"
                className="exercise-head"
                aria-expanded={expanded}
                onClick={() => setOpen(expanded ? null : exercise.id)}
              >
                <span>
                  <span className="exercise-title">{exercise.title}</span>
                  <span className="exercise-blurb">{exercise.blurb}</span>
                </span>
                <span className="exercise-chevron" aria-hidden="true">
                  {expanded ? "–" : "+"}
                </span>
              </button>
              {expanded && (
                <div className="exercise-body">
                  {exercise.id === "barre" && <LearnBarre keyRef={keyRef} />}
                  {exercise.id === "all" && <AllChords keyRef={keyRef} />}
                  {exercise.id === "switch" && <SwitchShapes keyRef={keyRef} />}
                  {exercise.id === "pattern" && <OnePattern keyRef={keyRef} />}
                  {exercise.id === "progression" && <CloseProgression keyRef={keyRef} />}
                  {exercise.id === "tones" && <ChordTones keyRef={keyRef} />}
                </div>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}

function useKeySystem(keyRef: KeyRef) {
  const system = useApp((s) => s.data.settings.minorSystem);
  const sound = useApp((s) => s.data.settings.sound);
  return { system: keyRef.mode === "minor" ? system : ("natural" as const), sound };
}

function LearnBarre({ keyRef }: { keyRef: KeyRef }) {
  const { system, sound } = useKeySystem(keyRef);
  const [family, setFamily] = useState<BarreFamily>("E");
  const [quality, setQuality] = useState<"maj" | "m">(keyRef.mode === "minor" ? "m" : "maj");
  const [cursor, setCursor] = useState(0);
  const spots = barreSpots(keyRef, system).filter((s) => s.family === family && s.quality === quality);
  const spot = spots.length ? spots[cursor % spots.length] : null;
  const voicing = spot ? voicingForSpot(spot) : null;

  return (
    <div className="drill">
      <Segmented
        label="Shape to learn"
        size="sm"
        value={family}
        onChange={(value) => {
          setFamily(value);
          setCursor(0);
        }}
        options={[
          { value: "E", label: "E shape" },
          { value: "A", label: "A shape" },
        ]}
      />
      <Segmented
        label="Major or minor"
        size="sm"
        value={quality}
        onChange={(value) => {
          setQuality(value);
          setCursor(0);
        }}
        options={[
          { value: "maj", label: "Major" },
          { value: "m", label: "Minor" },
        ]}
      />
      {spot && voicing ? (
        <>
          <p className="tool-note">
            Chord {((cursor % spots.length) + 1)} of {spots.length} in {keyName(keyRef)}.
          </p>
          <ShapeCard spot={spot} />
          <ol className="finger-steps">
            {learnSteps(spot).map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
          <div className="pattern-nav">
            <button type="button" className="btn" onClick={() => setCursor((n) => (n + spots.length - 1) % spots.length)}>
              Previous chord
            </button>
            {sound && (
              <button type="button" className="btn" onClick={() => strum(voicingMidis(voicing))}>
                <span aria-hidden="true">▶</span> Hear it
              </button>
            )}
            <button type="button" className="btn" onClick={() => setCursor((n) => (n + 1) % spots.length)}>
              Next chord
            </button>
          </div>
        </>
      ) : (
        <p className="notice">No chords of that shape in this key.</p>
      )}
    </div>
  );
}

function ShapeCard({ spot }: { spot: BarreSpot }) {
  const voicing = voicingForSpot(spot);
  if (!voicing) return null;
  return (
    <div className={`shape-card ${qualityClass(spot.chord)}`}>
      <ChordDiagram voicing={voicing} />
      <div>
        <p className="barre-name">
          {chordName(spot.chord)} <small>{spot.numeral}</small>
        </p>
        <p className="tool-note">
          {spot.family} shape · {spot.fret === 0 ? "open" : `fret ${spot.fret}`}
        </p>
      </div>
    </div>
  );
}

function AllChords({ keyRef }: { keyRef: KeyRef }) {
  const { system, sound } = useKeySystem(keyRef);
  const [family, setFamily] = useState<BarreFamily | "both">("E");
  const spots = barreSpots(keyRef, system)
    .filter((s) => family === "both" || s.family === family)
    .slice()
    .sort((a, b) => a.fret - b.fret || a.rootString - b.rootString);

  return (
    <div className="drill">
      <p className="tool-note">Go up the neck. Fret 0 is an open chord, not a barre. Hear them in order, then try it without looking.</p>
      <Segmented
        label="Which shapes"
        size="sm"
        value={family}
        onChange={setFamily}
        options={[
          { value: "E", label: "E shape" },
          { value: "A", label: "A shape" },
          { value: "both", label: "Both" },
        ]}
      />
      {sound && (
        <button
          type="button"
          className="btn"
          onClick={() => playSequence(spots.flatMap((s) => { const v = voicingForSpot(s); return v ? [voicingMidis(v)] : []; }))}
        >
          <span aria-hidden="true">▶</span> Play all
        </button>
      )}
      <div className="drill-grid">
        {spots.map((spot) => {
          const voicing = voicingForSpot(spot);
          return (
            <button
              key={spot.id}
              type="button"
              className={`shape-card is-button ${qualityClass(spot.chord)}`}
              onClick={() => {
                actions.selectChord(spot.chord);
                if (sound && voicing) strum(voicingMidis(voicing));
              }}
            >
              {voicing && <ChordDiagram voicing={voicing} />}
              <span className="barre-name">
                {chordName(spot.chord)} <small>{spot.numeral}</small>
              </span>
              <span className="tool-note">
                {spot.family} · {spot.fret === 0 ? "open" : `fret ${spot.fret}`}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function SwitchShapes({ keyRef }: { keyRef: KeyRef }) {
  const { system, sound } = useKeySystem(keyRef);
  const drills = switchDrills(keyRef, system);
  return (
    <div className="drill">
      <p className="tool-note">Play the E shape, then the A shape. A jump of 0 frets means your index finger stays where it is.</p>
      <div className="switch-list">
        {drills.map((drill) => (
          <div key={`${drill.from.degree}-${drill.from.fret}-${drill.to.degree}-${drill.to.fret}`} className="switch-card">
            <div className="switch-shapes">
              {drill.from.voicing && <ChordDiagram voicing={drill.from.voicing} />}
              <span className="switch-arrow" aria-hidden="true">
                →
              </span>
              {drill.to.voicing && <ChordDiagram voicing={drill.to.voicing} />}
            </div>
            <p className="barre-name">
              {chordName(drill.from.chord)} to {chordName(drill.to.chord)}
              {drill.sameChord ? " · same chord" : ""}
            </p>
            <p className="tool-note">{drill.advice}</p>
            {sound && drill.from.voicing && drill.to.voicing && (
              <button type="button" className="btn" onClick={() => playSequence([voicingMidis(drill.from.voicing!), voicingMidis(drill.to.voicing!)])}>
                <span aria-hidden="true">▶</span> Hear both
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function OnePattern({ keyRef }: { keyRef: KeyRef }) {
  const { system, sound } = useKeySystem(keyRef);
  const [index, setIndex] = useState(0);
  const minorBoxes = keyRef.mode === "minor";
  const kind = diatonicKind(keyRef.mode, system);
  const model = buildScaleMarks({
    tonic: keyRef.tonic,
    tonicPc: pcOf(keyRef.tonic),
    kind,
    keyScale: scaleFor(keyRef, system),
    minorBoxes,
    mode: "one",
    patternIndexes: [index],
    focus: index,
    names: true,
    degrees: false,
    roots: true,
    fingering: true,
    background: false,
    maxFret: 22,
  });
  const span = patternSpan(index, pcOf(keyRef.tonic), minorBoxes);
  return (
    <div className="drill">
      <p className="tool-note">
        Pattern {index + 1} only, frets {span.min}–{span.max}. The numbers are suggested fingers. Learn this box before you open the next one.
      </p>
      <Fretboard marks={model.marks} window={model.window} fit={model.fit} ariaLabel={`Scale pattern ${index + 1} in ${keyName(keyRef)}`} />
      <div className="pattern-nav">
        <button type="button" className="btn" onClick={() => setIndex((n) => (n + PATTERN_COUNT - 1) % PATTERN_COUNT)}>
          Previous pattern
        </button>
        {sound && (
          <button
            type="button"
            className="btn"
            onClick={() => arpeggiate([...new Set(model.patternNotes.map((n) => TUNING[n.string].midi + n.fret))].sort((a, b) => a - b))}
          >
            <span aria-hidden="true">▶</span> Hear it
          </button>
        )}
        <button type="button" className="btn" onClick={() => setIndex((n) => (n + 1) % PATTERN_COUNT)}>
          Next pattern
        </button>
      </div>
    </div>
  );
}

function CloseProgression({ keyRef }: { keyRef: KeyRef }) {
  const { system, sound } = useKeySystem(keyRef);
  const list = progressionsFor(keyRef.mode, system);
  const [name, setName] = useState(list[0]?.name ?? "");
  const progression = list.find((p) => p.name === name) ?? list[0];
  if (!progression) return null;
  const steps = minimalPath(keyRef, system, progression);
  return (
    <div className="drill">
      <p className="tool-note">{progression.hint} Each chord below is the shape closest to the previous one, so the left hand stays in one area of the neck.</p>
      <div className="pattern-row" role="group" aria-label="Progression">
        {list.map((p) => (
          <button key={p.name} type="button" className="chip" aria-pressed={p.name === progression.name} onClick={() => setName(p.name)}>
            {p.name}
          </button>
        ))}
      </div>
      <ol className="path-list">
        {steps.map((step, i) => (
          <li key={`${step.grip.degree}-${i}`}>
            <div className="path-step">
              {step.grip.voicing && <ChordDiagram voicing={step.grip.voicing} />}
              <div>
                <p className="barre-name">
                  {step.grip.numeral} · {chordName(step.grip.chord)}
                </p>
                <p className="tool-note">
                  {step.grip.family === "other" ? "See the chord card" : `${step.grip.family} shape`} · {step.grip.open ? "open" : `fret ${step.grip.fret}`}
                </p>
                <p className="tool-note">{step.movement}</p>
              </div>
            </div>
          </li>
        ))}
      </ol>
      {sound && (
        <button
          type="button"
          className="btn"
          onClick={() => playSequence(steps.flatMap((s) => (s.grip.voicing ? [voicingMidis(s.grip.voicing)] : [])))}
        >
          <span aria-hidden="true">▶</span> Play the progression
        </button>
      )}
    </div>
  );
}

function ChordTones({ keyRef }: { keyRef: KeyRef }) {
  const { system, sound } = useKeySystem(keyRef);
  const chords = diatonicChords(keyRef, { system, size: "triads" });
  const list = progressionsFor(keyRef.mode, system);
  const [name, setName] = useState(list[0]?.name ?? "");
  const [step, setStep] = useState(0);
  const [pattern, setPattern] = useState(0);
  const progression = list.find((p) => p.name === name) ?? list[0];
  if (!progression) return null;
  const degree = progression.degrees[step % progression.degrees.length];
  const chord = chords[degree];
  const focus = toneFocus(keyRef, pattern, chord, system);
  const frets = [...focus.targets, ...focus.rest].map((n) => n.fret);
  const window: [number, number] = frets.length ? [Math.min(...frets), Math.max(...frets)] : [0, 4];
  const marks: NeckMark[] = [
    ...focus.rest.map((n) => ({ string: n.string, fret: n.fret, label: "", kind: "scale" as const, title: "Scale note" })),
    ...focus.targets.map((n) => ({
      string: n.string,
      fret: n.fret,
      label: n.degree,
      kind: toneKind(n.degree),
      title: `${n.degree} of ${chordName(chord.chord)}`,
    })),
  ];
  const tones = chordTones(chord.chord);
  const grip = minimalPath(keyRef, system, { ...progression, degrees: [chord.degree] })[0]?.grip.voicing ?? null;

  return (
    <div className="drill">
      <p className="tool-note">
        {progression.name}: you are on {chordName(chord.chord)} ({chord.numeral}). Colored notes are {tones.map((t) => noteName(t.note)).join(", ")}. The blue notes
        are the rest of the scale in pattern {pattern + 1}. Land on a colored note when the chord changes.
      </p>
      <div className="pattern-row" role="group" aria-label="Progression">
        {list.map((p) => (
          <button
            key={p.name}
            type="button"
            className="chip"
            aria-pressed={p.name === progression.name}
            onClick={() => {
              setName(p.name);
              setStep(0);
            }}
          >
            {p.name}
          </button>
        ))}
      </div>
      <Fretboard
        marks={marks}
        window={window}
        fit={window[1] - window[0] <= 7}
        ariaLabel={`Pattern ${pattern + 1} with ${chordName(chord.chord)} chord tones highlighted`}
      />
      <div className="pattern-nav">
        <button type="button" className="btn" onClick={() => setPattern((n) => (n + PATTERN_COUNT - 1) % PATTERN_COUNT)}>
          Previous pattern
        </button>
        <button type="button" className="btn" onClick={() => setStep((n) => (n + 1) % progression.degrees.length)}>
          Next chord
        </button>
        {sound && grip && (
          <button type="button" className="btn" onClick={() => strum(voicingMidis(grip))}>
            <span aria-hidden="true">▶</span> Hear {chordName(chord.chord)}
          </button>
        )}
      </div>
    </div>
  );
}

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { strum } from "../../audio/strum";
import { useNotePlayer } from "../../audio/useNotePlayer";
import { createProject, presetChords } from "../../jam/session";
import { type ExerciseSpec, exerciseItem, exerciseKeyLabel, exerciseTitle, isExerciseSpec, KIND_LABEL } from "../../practice/exercises";
import { logPractice, usePracticeLog } from "../../practice/log";
import { describeMeasured, familiarity, type Measured, recommendations, summarize } from "../../practice/stats";
import { newId } from "../../storage/db";
import { actions, chordFromRef, currentKey, useApp } from "../../state/store";
import { arpeggioNotes, arpeggioOrder, commonTones } from "../../theory/arpeggio";
import { barrePositions, shapeDef } from "../../theory/barre";
import { cagedFormSet, cagedRegions } from "../../theory/caged";
import { type Chord, chordName, chordTones, type QualityId } from "../../theory/chords";
import { spellerFor } from "../../theory/fretboard";
import { keyName, parseKeyId } from "../../theory/keys";
import { noteName, parseNoteId } from "../../theory/notes";
import { PROGRESSION_PRESETS, resolvePreset } from "../../theory/numerals";
import { fullScaleOnNeck, openPositionPattern, PATTERN_NUMBERING_NOTE, practiceOrder, scalePattern } from "../../theory/scalePatterns";
import { type Scale, SCALE_TYPES, type ScaleTypeId, scaleName } from "../../theory/scales";
import { chosenVoicing, voicingRelation } from "../../voicings/explain";
import { voicingsFor } from "../../voicings/generate";
import { ChordDiagram } from "../ChordDiagram";
import { voicingMidis } from "../ChordPanel";
import { Fretboard, type NeckMark, toneKind } from "../Fretboard";
import { Segmented } from "../Segmented";
import { ChangesCounter, FretboardQuiz, RhythmTap } from "./Drills";
import { formatClock } from "./Metronome";

const str = (v: unknown) => (typeof v === "string" ? v : String(v ?? ""));

function specScale(spec: ExerciseSpec): Scale | null {
  const root = parseNoteId(str(spec.root));
  const type = str(spec.scale) as ScaleTypeId;
  return root && type in SCALE_TYPES ? { root, type } : null;
}

function specChord(spec: ExerciseSpec): Chord | null {
  const root = parseNoteId(str(spec.root));
  return root ? { root, quality: (str(spec.quality) || "maj") as QualityId } : null;
}

function PlayControls({ player, midis, label, bpm, onBpm }: { player: ReturnType<typeof useNotePlayer>; midis: number[]; label: string; bpm: number; onBpm: (n: number) => void }) {
  return (
    <div className="control-row wrap">
      <button type="button" className="btn" onClick={() => (player.playing ? player.stop() : player.play(midis, bpm))}>
        {player.playing ? "Stop" : `▶ ${label}`}
      </button>
      <button type="button" className="btn btn-quiet" onClick={() => player.play(midis, bpm, { loop: true })} disabled={player.playing}>
        Loop
      </button>
      <label className="field inline">
        <span>Speed</span>
        <select value={bpm} onChange={(e) => onBpm(Number(e.target.value))}>
          {[50, 60, 70, 80, 90, 100, 120, 140].map((b) => (
            <option key={b} value={b}>
              {b} notes/min
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}

/* ------------------------------ per-kind views ------------------------------ */

function ChordContent({ spec }: { spec: ExerciseSpec }) {
  const preferred = useApp((s) => s.data.preferredVoicings);
  const chord = chordFromRef(str(spec.chord));
  if (!chord) return <p className="notice">This exercise refers to a chord the app doesn’t recognise.</p>;
  const v = (spec.voicing && voicingsFor(chord).find((x) => x.id === spec.voicing)) || chosenVoicing(chord, preferred);
  if (!v) return <p className="notice">No playable shape was found for {chordName(chord)}.</p>;
  return (
    <div className="ex-chord">
      <ChordDiagram voicing={v} size="full" />
      <div>
        <p className="ex-big">{chordName(chord)}</p>
        <p className="muted">{v.label}</p>
        <p>{voicingRelation(v)}</p>
        <ol className="ex-steps">
          <li>Place the fingers one at a time, then strum and listen to each string.</li>
          <li>Lift off, shake out your hand, place all fingers at once.</li>
          <li>Repeat until the shape lands cleanly without looking.</li>
        </ol>
        <button type="button" className="btn" onClick={() => strum(voicingMidis(v))}>
          ▶ Hear it
        </button>
      </div>
    </div>
  );
}

function TransitionContent({ spec, onMeasured }: { spec: ExerciseSpec; onMeasured: (m: Measured) => void }) {
  const preferred = useApp((s) => s.data.preferredVoicings);
  const a = chordFromRef(str(spec.a));
  const b = chordFromRef(str(spec.b));
  if (!a || !b) return <p className="notice">This exercise refers to chords the app doesn’t recognise.</p>;
  const va = chosenVoicing(a, preferred);
  const vb = chosenVoicing(b, preferred);
  const shared = commonTones(a, b);
  const speller = spellerFor(null);
  return (
    <div className="ex-transition">
      <div className="ex-pair">
        {[
          [a, va],
          [b, vb],
        ].map(([c, v], i) => (
          <button key={i} type="button" className="ex-diagram" onClick={() => v && strum(voicingMidis(v as NonNullable<typeof va>))}>
            {v ? <ChordDiagram voicing={v as NonNullable<typeof va>} /> : null}
            <span>{chordName(c as Chord)}</span>
          </button>
        ))}
      </div>
      <p className="muted">
        {shared.length ? `They share ${shared.map((pc) => noteName(speller(pc))).join(" and ")}. ` : ""}
        Look for fingers that can stay down or slide along a string between the shapes: those are your anchors.
      </p>
      <ChangesCounter onMeasured={onMeasured} />
    </div>
  );
}

function BarreContent({ spec }: { spec: ExerciseSpec }) {
  const keyId = useApp((s) => s.data.key);
  const key = useMemo(() => (typeof spec.key === "string" && parseKeyId(spec.key)) || currentKey(), [spec.key, keyId]); // eslint-disable-line react-hooks/exhaustive-deps
  const shape = spec.shape === "A" ? "A" : "E";
  const quality = spec.quality === "m" ? "m" : "maj";
  const def = shapeDef(shape, quality);
  const positions = barrePositions(key, 12).filter((p) => p.shape === shape && p.quality === quality && !p.open);
  return (
    <div>
      <p>{def.how}</p>
      <p className="muted">
        In {keyName(key)}, this shape gives {positions.length ? positions.map((p) => `${chordName(p.chord)} at fret ${p.fret}`).join(", ") : "no chords below fret 12"}. Play each one, moving the same grip up and down the neck.
      </p>
      <div className="ex-grid">
        {positions.map((p) => (
          <button key={p.fret} type="button" className="ex-diagram" onClick={() => strum(voicingMidis(p.voicing))}>
            <ChordDiagram voicing={p.voicing} />
            <span>
              {chordName(p.chord)} · {p.numeral} · fret {p.fret}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

function ScalePatternContent({ spec, whole }: { spec: ExerciseSpec; whole: boolean }) {
  const scale = specScale(spec);
  const [labels, setLabels] = useState<"notes" | "degrees" | "fingers">("fingers");
  const [bpm, setBpm] = useState(80);
  const player = useNotePlayer();
  if (!scale) return <p className="notice">This exercise refers to a scale the app doesn’t recognise.</p>;
  const id = spec.pattern === "open" ? "open" : Number(spec.pattern);
  const shape = whole ? null : id === "open" ? openPositionPattern(scale) : scalePattern(scale, id);
  const notes = whole ? fullScaleOnNeck(scale, 0, 15) : (shape?.notes ?? []);
  if (!notes.length) return <p className="notice">This scale has no box patterns; open the whole-neck view in Explore → Scales.</p>;
  const order = practiceOrder(notes);
  const speller = spellerFor(null);
  const activeNote = player.active >= 0 ? order[player.active] : null;
  const marks: NeckMark[] = notes.map((n) => ({
    string: n.string,
    fret: n.fret,
    label: labels === "notes" ? noteName(speller(n.pc)) : labels === "degrees" ? n.label : n.finger ? String(n.finger) : "0",
    kind: n.isRoot ? "root" : n.blue ? "blue" : "scale",
    active: activeNote ? activeNote.string === n.string && activeNote.fret === n.fret : false,
    title: `${noteName(speller(n.pc))} (${n.label})`,
  }));
  const from = shape ? Math.max(0, shape.from - 1) : 0;
  const to = shape ? Math.max(from + 4, shape.to + 1) : 15;
  return (
    <div>
      <Segmented
        size="sm"
        label="Labels"
        value={labels}
        onChange={setLabels}
        options={[
          { value: "fingers", label: "Fingers" },
          { value: "degrees", label: "Degrees" },
          { value: "notes", label: "Notes" },
        ]}
      />
      <Fretboard marks={marks} from={from} frets={to} minFretWidth={whole ? 30 : 44} ariaLabel={`${scaleName(scale)}${shape ? `, frets ${shape.from}–${shape.to}` : ", whole neck"}. ${notes.length} notes.`} />
      <PlayControls player={player} midis={order.map((n) => n.midi)} label={whole ? "Play up and down" : "Play the pattern"} bpm={bpm} onBpm={setBpm} />
      <ol className="ex-steps">
        <li>Play it slowly from the lowest root up to the highest note and back, one note per click.</li>
        <li>Say the degree names (1, ♭3, 4…) as you play the roots and thirds.</li>
        <li>When it’s even, raise the speed 5 bpm at a time.</li>
      </ol>
      {!whole && id !== "open" && <p className="muted small">{PATTERN_NUMBERING_NOTE}</p>}
    </div>
  );
}

function ToneMarks({ chord, from, to, activeAt }: { chord: Chord; from: number; to: number; activeAt: { string: number; fret: number } | null }) {
  const marks: NeckMark[] = arpeggioNotes(chord, from, to).map((n) => ({
    string: n.string,
    fret: n.fret,
    label: noteName(n.tone.note),
    kind: toneKind(n.tone.degree),
    title: `${noteName(n.tone.note)} (${n.tone.degree})`,
    active: activeAt ? activeAt.string === n.string && activeAt.fret === n.fret : false,
  }));
  return <Fretboard marks={marks} from={from} frets={Math.max(from + 4, to)} minFretWidth={44} ariaLabel={`${chordName(chord)} chord tones, frets ${from}–${to}.`} />;
}

function CagedContent({ spec }: { spec: ExerciseSpec }) {
  const chord = specChord(spec);
  const form = chord ? cagedFormSet(chord).find((f) => f.letter === spec.form) : null;
  if (!chord || !form) return <p className="notice">That CAGED form isn’t available for this chord.</p>;
  return (
    <div>
      <div className="ex-chord">
        {form.voicing ? <ChordDiagram voicing={form.voicing} size="full" /> : <p className="muted">This form is an outline: play the chord tones below rather than a full grip.</p>}
        <div>
          <p className="ex-big">
            {chordName(chord)} · {form.letter} form
          </p>
          <p>{form.note}</p>
          {form.voicing && (
            <button type="button" className="btn" onClick={() => strum(voicingMidis(form.voicing!))}>
              ▶ Hear it
            </button>
          )}
        </div>
      </div>
      <ToneMarks chord={chord} from={Math.max(0, form.from - 1)} to={form.to + 1} activeAt={null} />
      <p className="muted small">Find the roots first, then the 3rds and 5ths around them.</p>
    </div>
  );
}

function ArpeggioContent({ spec }: { spec: ExerciseSpec }) {
  const chord = specChord(spec);
  const [bpm, setBpm] = useState(80);
  const player = useNotePlayer();
  const region = chord ? cagedRegions(chord).find((r) => r.letter === spec.region) : null;
  if (!chord || !region) return <p className="notice">That arpeggio position isn’t available.</p>;
  const order = arpeggioOrder(arpeggioNotes(chord, region.from, region.to));
  const active = player.active >= 0 ? order[player.active] : null;
  return (
    <div>
      <p>
        {chordName(chord)} chord tones ({chordTones(chord).map((t) => `${noteName(t.note)} = ${t.degree}`).join(", ")}) in the {region.letter}-form position, frets {region.from}–{region.to}.
      </p>
      <ToneMarks chord={chord} from={region.from} to={region.to} activeAt={active} />
      <PlayControls player={player} midis={order.map((n) => n.midi)} label="Play the arpeggio" bpm={bpm} onBpm={setBpm} />
    </div>
  );
}

function ProgressionContent({ spec }: { spec: ExerciseSpec }) {
  const keyId = useApp((s) => s.data.key);
  const key = (typeof spec.key === "string" && parseKeyId(spec.key)) || currentKey();
  const preset = PROGRESSION_PRESETS.find((p) => p.id === spec.preset) ?? PROGRESSION_PRESETS.find((p) => p.mode === key.mode)!;
  const steps = resolvePreset(preset, key.mode === preset.mode ? key : { ...key, mode: preset.mode }) ?? [];
  return (
    <div>
      <p>
        {preset.name} in {keyName(key)}: {steps.map((s) => `${chordName(s.chord)} (${s.numeral})`).join(" → ")}
      </p>
      <p className="muted">{preset.hint}</p>
      <button
        type="button"
        className="btn btn-primary"
        onClick={async () => {
          const k = keyId;
          await createProject(`${preset.name} in ${keyName(key)}`, typeof spec.key === "string" ? spec.key : k, presetChords(preset, typeof spec.key === "string" ? spec.key : k, 4));
          actions.navigate({ section: "practice", sub: "jam" });
        }}
      >
        Play it in Jam Studio
      </button>
      <p className="muted small">Jam Studio plays the chords with a click, drums and bass so you can strum along. Come back here to log the session, or log it from Jam Studio.</p>
    </div>
  );
}

export function ExerciseContent({ spec, onMeasured }: { spec: ExerciseSpec; onMeasured: (m: Measured) => void }) {
  switch (spec.kind) {
    case "chord":
      return <ChordContent spec={spec} />;
    case "transition":
      return <TransitionContent spec={spec} onMeasured={onMeasured} />;
    case "barre":
      return <BarreContent spec={spec} />;
    case "scale-pattern":
      return <ScalePatternContent spec={spec} whole={false} />;
    case "scale":
      return <ScalePatternContent spec={spec} whole />;
    case "caged":
      return <CagedContent spec={spec} />;
    case "arpeggio":
      return <ArpeggioContent spec={spec} />;
    case "fretboard-notes":
      return <FretboardQuiz initialStrings={str(spec.strings) || "low"} onMeasured={onMeasured} />;
    case "progression":
      return <ProgressionContent spec={spec} />;
    case "rhythm":
      return <RhythmTap initialBpm={Number(spec.bpm) || 70} onMeasured={onMeasured} />;
  }
}

/* --------------------------------- runner --------------------------------- */

function Rating({ label, value, onChange, low, high }: { label: string; value: number | null; onChange: (v: number | null) => void; low: string; high: string }) {
  return (
    <fieldset className="self-rating">
      <legend>{label}</legend>
      <div className="self-rating-row">
        <span className="muted small">{low}</span>
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" aria-pressed={value === n} className="self-rating-btn" onClick={() => onChange(value === n ? null : n)}>
            {n}
          </button>
        ))}
        <span className="muted small">{high}</span>
      </div>
    </fieldset>
  );
}

/** Times a practice session, shows the exercise, then asks how it went and logs it. */
export function ExerciseRunner({ spec }: { spec: ExerciseSpec }) {
  const keyId = useApp((s) => s.data.key);
  const routines = useApp((s) => s.data.routines);
  const { events } = usePracticeLog();
  const [running, setRunning] = useState(true);
  const [elapsed, setElapsed] = useState(0);
  const [phase, setPhase] = useState<"practice" | "review" | "saved">("practice");
  const [confidence, setConfidence] = useState<number | null>(null);
  const [difficulty, setDifficulty] = useState<number | null>(null);
  const [measured, setMeasured] = useState<Measured | null>(null);
  const [error, setError] = useState<string | null>(null);
  const startedAt = useRef(Date.now());
  const lastTick = useRef(Date.now());
  const elapsedRef = useRef(0);
  const savedRef = useRef(false);
  const specKey = JSON.stringify(spec);

  // A new exercise starts a fresh session.
  useEffect(() => {
    startedAt.current = Date.now();
    lastTick.current = Date.now();
    elapsedRef.current = 0;
    savedRef.current = false;
    setElapsed(0);
    setRunning(true);
    setPhase("practice");
    setConfidence(null);
    setDifficulty(null);
    setMeasured(null);
  }, [spec]);

  useEffect(() => {
    if (!running || phase !== "practice") return;
    lastTick.current = Date.now();
    const id = setInterval(() => {
      const now = Date.now();
      elapsedRef.current += (now - lastTick.current) / 1000;
      lastTick.current = now;
      setElapsed(elapsedRef.current);
    }, 500);
    return () => clearInterval(id);
  }, [running, phase]);

  // Leaving mid-session keeps the time already spent (no rating attached).
  useEffect(
    () => () => {
      if (!savedRef.current && elapsedRef.current >= 30) void logPractice({ spec, start: startedAt.current, durationSec: elapsedRef.current });
    },
    [spec],
  );

  const onMeasured = useCallback((m: Measured) => setMeasured(m), []);
  const summary = summarize(events);
  const prior = summary.get(exerciseItem(spec));

  const save = async () => {
    try {
      await logPractice({
        spec,
        start: startedAt.current,
        durationSec: elapsedRef.current,
        confidence: confidence ?? undefined,
        difficulty: difficulty ?? undefined,
        measured: measured ?? undefined,
        bpm: typeof spec.bpm === "number" ? spec.bpm : undefined,
      });
      savedRef.current = true;
      setPhase("saved");
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save this session.");
    }
  };

  const inRoutine = routines.some((r) => JSON.stringify(r.spec) === specKey);
  const next = recommendations(events, Date.now(), keyId).find((r) => JSON.stringify(r.spec) !== specKey);
  const keyLabel = exerciseKeyLabel(spec);

  return (
    <div className="explorer card runner">
      <div className="runner-head">
        <div>
          <p className="eyebrow">
            {KIND_LABEL[spec.kind]}
            {keyLabel ? ` · ${keyLabel}` : ""}
          </p>
          <h1 className="explorer-title">{exerciseTitle(spec)}</h1>
          <p className="muted small">{prior ? familiarity(prior) : "First time with this exercise"}</p>
        </div>
        <div className="runner-clock">
          <span className="runner-time" aria-label={`Practice time ${formatClock(elapsed)}`}>
            {formatClock(elapsed)}
          </span>
          {phase === "practice" && (
            <button type="button" className="btn btn-sm" onClick={() => setRunning((r) => !r)}>
              {running ? "Pause" : "Resume"}
            </button>
          )}
        </div>
      </div>

      {phase === "practice" && (
        <>
          <ExerciseContent spec={spec} onMeasured={onMeasured} />
          {measured && <p className="quiz-feedback is-ok">Result: {describeMeasured(measured)}</p>}
          <div className="control-row wrap runner-actions">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setRunning(false);
                setPhase("review");
              }}
            >
              Finish session
            </button>
            <button
              type="button"
              className="btn"
              disabled={inRoutine}
              onClick={() => actions.saveRoutine({ id: newId("r"), spec, label: exerciseTitle(spec), createdAt: Date.now() })}
            >
              {inRoutine ? "In my routine ✓" : "Add to my routine"}
            </button>
          </div>
          <p className="muted small">The clock runs while this page is open. Leaving after 30 seconds or more still logs the time.</p>
        </>
      )}

      {phase === "review" && (
        <div className="review">
          <p>
            You practiced for <strong>{formatClock(elapsed)}</strong>.{measured ? ` Measured: ${describeMeasured(measured)}.` : ""}
          </p>
          <Rating label="How confident do you feel with it now?" value={confidence} onChange={setConfidence} low="shaky" high="solid" />
          <Rating label="How hard did it feel?" value={difficulty} onChange={setDifficulty} low="easy" high="very hard" />
          <p className="muted small">Ratings are optional. They are your own judgment and are shown as such; the app never treats “practiced often” as “mastered”.</p>
          {error && (
            <p className="notice" role="alert">
              {error}
            </p>
          )}
          <div className="control-row">
            <button type="button" className="btn btn-primary" onClick={save}>
              Save session
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => {
                setPhase("practice");
                setRunning(true);
              }}
            >
              Keep going
            </button>
            <button
              type="button"
              className="btn btn-quiet"
              onClick={() => {
                savedRef.current = true;
                actions.clearExercise();
                actions.navigate({ section: "practice", sub: "home" });
              }}
            >
              Discard
            </button>
          </div>
        </div>
      )}

      {phase === "saved" && (
        <div className="review">
          <p className="quiz-feedback is-ok">Saved. {formatClock(elapsed)} added to today.</p>
          <div className="control-row wrap">
            <button type="button" className="btn" onClick={() => actions.startExercise({ ...spec })}>
              Practice it again
            </button>
            {next && (
              <button type="button" className="btn btn-primary" onClick={() => actions.startExercise(next.spec)}>
                Next: {next.text}
              </button>
            )}
            <button type="button" className="btn btn-quiet" onClick={() => actions.navigate({ section: "practice", sub: "home" })}>
              Practice home
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/** The session page: the queued exercise, or a prompt to pick one. */
export function SessionPage() {
  const exercise = useApp((s) => s.exercise);
  if (!exercise || !isExerciseSpec(exercise)) {
    return (
      <div className="explorer card">
        <h1 className="explorer-title">Practice session</h1>
        <p>Pick something to practice from the practice home, or use a “Practice this” button in any Explore tool.</p>
        <button type="button" className="btn btn-primary" onClick={() => actions.navigate({ section: "practice", sub: "home" })}>
          Choose an exercise
        </button>
      </div>
    );
  }
  return <ExerciseRunner spec={exercise} />;
}


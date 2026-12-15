import { useEffect, useMemo, useRef, useState } from "react";
import { getAudioContext, outputLatency } from "../../audio/engine";
import { playNote } from "../../audio/strum";
import { timingError } from "../../audio/calibrate";
import { usePlayhead } from "../../jam/usePlayhead";
import { metronome, useMetronomeState } from "../../practice/metronome";
import type { Measured } from "../../practice/stats";
import { stop as stopJam } from "../../jam/session";
import { actions, currentKey, useApp } from "../../state/store";
import { positionAt, spellerFor } from "../../theory/fretboard";
import { noteName } from "../../theory/notes";
import { TUNING } from "../../voicings/guitar";
import { Fretboard, type NeckMark } from "../Fretboard";
import { Segmented } from "../Segmented";
import { BeatDots, formatClock, TempoControl } from "./Metronome";

/* ------------------------------ fretboard quiz ------------------------------ */

const QUIZ_LENGTH = 20;

interface Question {
  string: number;
  fret: number;
  pc: number;
}

function randomQuestion(strings: number[], maxFret: number, prev: Question | null): Question {
  for (;;) {
    const string = strings[Math.floor(Math.random() * strings.length)];
    const fret = Math.floor(Math.random() * (maxFret + 1));
    if (prev && prev.string === string && prev.fret === fret) continue;
    return { string, fret, pc: positionAt(string, fret).pc };
  }
}

/** Name the note at a spot, or find a named note: 20 questions, accuracy measured. */
export function FretboardQuiz({ initialStrings = "low", onMeasured }: { initialStrings?: string; onMeasured: (m: Measured) => void }) {
  const keyId = useApp((s) => s.data.key);
  const speller = useMemo(() => spellerFor(currentKey()), [keyId]); // eslint-disable-line react-hooks/exhaustive-deps
  const [scope, setScope] = useState<"low" | "all">(initialStrings === "all" ? "all" : "low");
  const [mode, setMode] = useState<"name" | "find">("name");
  const [maxFret, setMaxFret] = useState<"5" | "12">("12");
  const strings = scope === "low" ? [0, 1] : [0, 1, 2, 3, 4, 5];
  const [q, setQ] = useState<Question>(() => randomQuestion(strings, 12, null));
  const [asked, setAsked] = useState(0);
  const [right, setRight] = useState(0);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string; at?: { string: number; fret: number } } | null>(null);
  const done = asked >= QUIZ_LENGTH;

  const restart = (s = scope, f = maxFret) => {
    setAsked(0);
    setRight(0);
    setFeedback(null);
    setQ(randomQuestion(s === "low" ? [0, 1] : [0, 1, 2, 3, 4, 5], Number(f), null));
  };

  const answer = (pc: number, at?: { string: number; fret: number }) => {
    if (done || feedback) return;
    const ok = pc === q.pc;
    const nextRight = right + (ok ? 1 : 0);
    const nextAsked = asked + 1;
    setRight(nextRight);
    setAsked(nextAsked);
    playNote(at ? positionAt(at.string, at.fret).midi : positionAt(q.string, q.fret).midi);
    setFeedback({
      ok,
      text: ok ? "Correct" : mode === "name" ? `That was ${noteName(speller(q.pc))}` : `That's ${noteName(speller(pc))}; ${noteName(speller(q.pc))} is marked`,
      at,
    });
    if (nextAsked >= QUIZ_LENGTH) onMeasured({ metric: "accuracy", value: (nextRight / QUIZ_LENGTH) * 100, detail: `${nextRight}/${QUIZ_LENGTH}, ${scope === "low" ? "low E and A strings" : "all strings"}, frets 0–${maxFret}, ${mode === "name" ? "name the note" : "find the note"}` });
    setTimeout(
      () => {
        setFeedback(null);
        if (nextAsked < QUIZ_LENGTH) setQ((prev) => randomQuestion(strings, Number(maxFret), prev));
      },
      ok ? 500 : 1300,
    );
  };

  const marks: NeckMark[] = [];
  if (mode === "name" || feedback) marks.push({ string: q.string, fret: q.fret, label: feedback ? noteName(speller(q.pc)) : "?", kind: feedback && !feedback.ok ? "root" : "tone", selected: true });
  if (feedback?.at && !feedback.ok) marks.push({ string: feedback.at.string, fret: feedback.at.fret, label: noteName(speller(positionAt(feedback.at.string, feedback.at.fret).pc)), kind: "ghost" });
  const names = Array.from({ length: 12 }, (_, pc) => pc);

  return (
    <div className="quiz">
      <div className="control-row wrap">
        <Segmented
          size="sm"
          label="Quiz type"
          value={mode}
          onChange={(m) => {
            setMode(m);
            restart();
          }}
          options={[
            { value: "name", label: "Name the note" },
            { value: "find", label: "Find the note" },
          ]}
        />
        <Segmented
          size="sm"
          label="Strings"
          value={scope}
          onChange={(s) => {
            setScope(s);
            restart(s);
          }}
          options={[
            { value: "low", label: "E & A strings" },
            { value: "all", label: "All strings" },
          ]}
        />
        <Segmented
          size="sm"
          label="Frets"
          value={maxFret}
          onChange={(f) => {
            setMaxFret(f);
            restart(scope, f);
          }}
          options={[
            { value: "5", label: "Frets 0–5" },
            { value: "12", label: "Frets 0–12" },
          ]}
        />
      </div>
      <p className="quiz-prompt" aria-live="polite">
        {done
          ? `Done: ${right} of ${QUIZ_LENGTH} correct (${Math.round((right / QUIZ_LENGTH) * 100)}%).`
          : mode === "name"
            ? `Question ${asked + 1} of ${QUIZ_LENGTH}: which note is marked on the ${TUNING[q.string].label} string, fret ${q.fret}?`
            : `Question ${asked + 1} of ${QUIZ_LENGTH}: tap ${noteName(speller(q.pc))} on the ${TUNING[q.string].label} string.`}
      </p>
      <Fretboard
        marks={marks}
        frets={Number(maxFret)}
        ariaLabel={mode === "name" ? `Fretboard with a note marked on the ${TUNING[q.string].label} string at fret ${q.fret}.` : "Fretboard: tap a fret to answer."}
        onTap={mode === "find" && !done ? (string, fret) => (string === q.string ? answer(positionAt(string, fret).pc, { string, fret }) : undefined) : undefined}
        minFretWidth={36}
      />
      {feedback && <p className={`quiz-feedback ${feedback.ok ? "is-ok" : "is-bad"}`}>{feedback.text}</p>}
      {mode === "name" && !done && (
        <div className="note-buttons" role="group" aria-label="Answer">
          {names.map((pc) => (
            <button key={pc} type="button" className="btn" onClick={() => answer(pc)} disabled={Boolean(feedback)}>
              {noteName(speller(pc))}
            </button>
          ))}
        </div>
      )}
      {done && (
        <button type="button" className="btn" onClick={() => restart()}>
          Go again
        </button>
      )}
      <p className="muted small">
        Score {right}/{asked}. Sharps and flats are spelled for the current key; enharmonic names (F♯ = G♭) count as the same note.
      </p>
    </div>
  );
}

/* ---------------------------- one-minute changes ---------------------------- */

/** Count clean changes between two chords in 60 seconds. */
export function ChangesCounter({ onMeasured }: { onMeasured: (m: Measured) => void }) {
  const [phase, setPhase] = useState<"idle" | "running" | "done">("idle");
  const [count, setCount] = useState(0);
  const [left, setLeft] = useState(60);
  const endAt = useRef(0);
  const countRef = useRef(0);

  useEffect(() => {
    if (phase !== "running") return;
    const id = setInterval(() => {
      const remain = Math.max(0, Math.ceil((endAt.current - Date.now()) / 1000));
      setLeft(remain);
      if (remain <= 0) {
        setPhase("done");
        onMeasured({ metric: "changesPerMinute", value: countRef.current, detail: "one-minute changes, self-counted" });
      }
    }, 200);
    return () => clearInterval(id);
  }, [phase, onMeasured]);

  return (
    <div className="changes">
      <p className="muted">Switch back and forth for one minute. Tap the big button (or press Space) each time you land a clean change.</p>
      {phase === "idle" && (
        <button
          type="button"
          className="btn btn-primary btn-lg"
          onClick={() => {
            countRef.current = 0;
            setCount(0);
            endAt.current = Date.now() + 60000;
            setLeft(60);
            setPhase("running");
          }}
        >
          Start the minute
        </button>
      )}
      {phase !== "idle" && (
        <div className="changes-live">
          <p className="changes-time">{formatClock(left)}</p>
          <button
            type="button"
            className="btn btn-primary changes-tap"
            disabled={phase !== "running"}
            onKeyDown={(e) => e.key === " " && e.preventDefault()}
            onClick={() => {
              countRef.current += 1;
              setCount(countRef.current);
            }}
          >
            {count}
            <span>changes</span>
          </button>
          {phase === "done" && (
            <button type="button" className="btn" onClick={() => setPhase("idle")}>
              Try again
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/* ------------------------------- rhythm taps ------------------------------- */

/** Tap along with the click; reports the average distance from the beat. */
export function RhythmTap({ initialBpm, onMeasured }: { initialBpm: number; onMeasured: (m: Measured) => void }) {
  const [bpm, setBpm] = useState(initialBpm);
  const state = useMetronomeState();
  const running = state === "playing";
  const head = usePlayhead(metronome.subscribeTicks, running);
  const taps = useRef<number[]>([]);
  const [tapCount, setTapCount] = useState(0);
  const [result, setResult] = useState<number | null>(null);
  const GOAL = 24;

  useEffect(() => metronome.configure({ bpm, beats: 4, drums: "off" }), [bpm]);
  useEffect(() => () => metronome.stop(), []);

  const start = () => {
    stopJam();
    taps.current = [];
    setTapCount(0);
    setResult(null);
    metronome.start();
  };

  const finish = () => {
    metronome.stop();
    const ctxOffset = metronome.zeroTime() + outputLatency();
    // Ignore the first bar while the player locks in.
    const counted = taps.current.filter((t) => t - ctxOffset > (60 / bpm) * 4 - 0.1);
    const err = timingError(counted, 60 / bpm, ctxOffset);
    if (err !== null && counted.length >= 8) {
      setResult(err);
      onMeasured({ metric: "timingMs", value: err, detail: `${counted.length} taps at ${bpm} bpm` });
    }
  };

  const tap = () => {
    const ctx = getAudioContext();
    if (!running || !ctx) return;
    taps.current.push(ctx.currentTime);
    setTapCount(taps.current.length);
    if (taps.current.length >= GOAL + 4) finish();
  };

  return (
    <div className="rhythm">
      <p className="muted">Start the click, listen for a bar, then tap on every beat (button, Space or Enter). After {GOAL} counted taps you get your average distance from the beat.</p>
      <TempoControl bpm={bpm} onChange={setBpm} min={40} max={200} />
      <BeatDots beats={4} current={running && head ? head.beatInBar : null} />
      {!running ? (
        <button type="button" className="btn btn-primary btn-lg" onClick={start}>
          Start click
        </button>
      ) : (
        <div className="control-row">
          <button
            type="button"
            className="btn btn-primary rhythm-tap"
            onPointerDown={(e) => {
              e.preventDefault();
              tap();
            }}
            onKeyDown={(e) => {
              if (e.key === " " || e.key === "Enter") {
                e.preventDefault();
                if (!e.repeat) tap();
              }
            }}
          >
            Tap ({Math.max(0, tapCount - 4)}/{GOAL})
          </button>
          <button type="button" className="btn" onClick={finish}>
            Stop
          </button>
        </div>
      )}
      {result !== null && (
        <p className="quiz-feedback" role="status">
          Average distance from the beat: ±{result} ms. {result <= 25 ? "Very tight." : result <= 50 ? "Solid; keep going." : "Try a slower tempo and relax into the click."}
        </p>
      )}
      <p className="muted small">The measurement includes your device’s touch and audio delay, so compare results on the same device. It’s a guide, not a lab test.</p>
      <button type="button" className="btn btn-quiet" onClick={() => actions.navigate({ section: "practice", sub: "metronome" })}>
        Open the full metronome →
      </button>
    </div>
  );
}


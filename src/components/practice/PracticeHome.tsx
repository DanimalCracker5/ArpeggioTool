import { useMemo, useState } from "react";
import { type ExerciseSpec, exerciseItem, KIND_LABEL } from "../../practice/exercises";
import { usePracticeLog } from "../../practice/log";
import { beginnerPath, familiarity, formatDuration, recommendations, summarize, totals } from "../../practice/stats";
import { actions, chordRef, currentKey, useApp } from "../../state/store";
import { cagedFamily, CAGED_ORDER } from "../../theory/caged";
import { chordName } from "../../theory/chords";
import { diatonicChords, keyId as idOfKey, keyName } from "../../theory/keys";
import { noteId } from "../../theory/notes";
import { presetsFor } from "../../theory/numerals";
import { hasPatterns } from "../../theory/scalePatterns";
import { scaleName, scalesForKey } from "../../theory/scales";

const TOOLS = [
  { sub: "jam", title: "Jam Studio", text: "Build a progression, play along with drums and bass, record takes." },
  { sub: "metronome", title: "Metronome", text: "Accurate click, tap tempo and drum grooves." },
  { sub: "tuner", title: "Tuner", text: "Tune each string with your interface or microphone." },
  { sub: "audio", title: "Audio setup", text: "Pick your input (iRig, SoundShed…), check levels, measure latency." },
];

interface CatalogGroup {
  title: string;
  items: { label: string; spec: ExerciseSpec }[];
}

function Start({ spec, children, primary }: { spec: ExerciseSpec; children: React.ReactNode; primary?: boolean }) {
  return (
    <button type="button" className={`btn btn-sm${primary ? " btn-primary" : ""}`} onClick={() => actions.startExercise(spec)}>
      {children}
    </button>
  );
}

export function PracticeHome() {
  const keyIdValue = useApp((s) => s.data.key);
  const routines = useApp((s) => s.data.routines);
  const key = useMemo(() => currentKey(), [keyIdValue]); // eslint-disable-line react-hooks/exhaustive-deps
  const { events, loaded } = usePracticeLog();
  const [group, setGroup] = useState(0);
  const t = totals(events);
  const recs = recommendations(events, Date.now(), keyIdValue);
  const path = beginnerPath(events);
  const summary = summarize(events);
  const kid = idOfKey(key);

  const catalog: CatalogGroup[] = useMemo(() => {
    const triads = diatonicChords(key).filter((d) => d.chord.quality !== "dim");
    const scales = scalesForKey(key).filter((s) => hasPatterns(s.scale));
    const pairs: { label: string; spec: ExerciseSpec }[] = [];
    for (let i = 0; i < triads.length; i++) {
      for (const j of [3, 4]) {
        const b = triads.find((d) => d.degree === (triads[i].degree + j) % 7);
        if (b) pairs.push({ label: `${chordName(triads[i].chord)} ↔ ${chordName(b.chord)}`, spec: { kind: "transition", a: chordRef(triads[i].chord), b: chordRef(b.chord), key: kid } });
      }
    }
    const tonic = triads[0]?.chord;
    const family = tonic ? cagedFamily(tonic) : null;
    return [
      { title: "Chords", items: triads.map((d) => ({ label: `${chordName(d.chord)} (${d.numeral})`, spec: { kind: "chord", chord: chordRef(d.chord), key: kid } })) },
      { title: "Chord changes", items: pairs.slice(0, 10) },
      {
        title: "Barre shapes",
        items: (["E", "A"] as const).flatMap((shape) => (["maj", "m"] as const).map((q) => ({ label: `${shape}-shaped ${q === "m" ? "minor" : "major"}`, spec: { kind: "barre", shape, quality: q, key: kid } as ExerciseSpec }))),
      },
      {
        title: "Scale patterns",
        items: scales.slice(0, 3).flatMap((s) => [0, 1, 2, 3, 4].map((p) => ({ label: `${scaleName(s.scale)} · Pattern ${p + 1}`, spec: { kind: "scale-pattern", root: noteId(s.scale.root), scale: s.scale.type, pattern: String(p), key: kid } as ExerciseSpec }))),
      },
      {
        title: "CAGED & arpeggios",
        items: tonic && family
          ? [
              ...CAGED_ORDER.map((f) => ({ label: `${chordName(tonic)} · ${f} form`, spec: { kind: "caged", root: noteId(tonic.root), quality: tonic.quality, form: f, key: kid } as ExerciseSpec })),
              ...CAGED_ORDER.map((f) => ({ label: `${chordName(tonic)} arpeggio · ${f} position`, spec: { kind: "arpeggio", root: noteId(tonic.root), quality: tonic.quality, region: f, key: kid } as ExerciseSpec })),
            ]
          : [],
      },
      {
        title: "Fretboard & rhythm",
        items: [
          { label: "Notes on the E and A strings", spec: { kind: "fretboard-notes", strings: "low" } },
          { label: "Notes on all strings", spec: { kind: "fretboard-notes", strings: "all" } },
          { label: "Strum in time · 60 bpm", spec: { kind: "rhythm", bpm: 60 } },
          { label: "Strum in time · 80 bpm", spec: { kind: "rhythm", bpm: 80 } },
          { label: "Strum in time · 100 bpm", spec: { kind: "rhythm", bpm: 100 } },
        ],
      },
      { title: "Progressions", items: presetsFor(key.mode).map((p) => ({ label: p.name, spec: { kind: "progression", preset: p.id, name: p.name, key: kid } as ExerciseSpec })) },
    ];
  }, [key, kid]);

  const current = catalog[group] ?? catalog[0];

  return (
    <div className="practice-home">
      <section className="card prac-today">
        <div>
          <p className="eyebrow">Today</p>
          <p className="stat-big">{formatDuration(t.todaySec)}</p>
        </div>
        <div>
          <p className="eyebrow">This week</p>
          <p className="stat-big">{formatDuration(t.weekSec)}</p>
        </div>
        <div>
          <p className="eyebrow">Streak</p>
          <p className="stat-big">
            {t.streak} day{t.streak === 1 ? "" : "s"}
          </p>
        </div>
        <button type="button" className="btn btn-quiet" onClick={() => actions.navigate({ section: "progress", sub: "dashboard" })}>
          My Progress →
        </button>
      </section>

      <section className="card">
        <h2 className="card-title">{events.length ? "Suggested next" : "Good first steps"}</h2>
        {!loaded && <p className="muted">Loading your practice history…</p>}
        <ul className="rec-list">
          {recs.map((r) => (
            <li key={r.id} className="rec">
              <div>
                <p className="rec-text">{r.text}</p>
                <p className="muted small">{r.why}</p>
              </div>
              <Start spec={r.spec} primary>
                Start
              </Start>
            </li>
          ))}
        </ul>
        {!events.length && <p className="muted small">Suggestions come from your own practice log, kept only on this device. They get more specific as you log sessions.</p>}
      </section>

      <section className="card">
        <h2 className="card-title">Practice tools</h2>
        <div className="next-grid">
          {TOOLS.map((tool) => (
            <button key={tool.sub} type="button" className={`next-card${tool.sub === "jam" ? " is-accent" : ""}`} onClick={() => actions.navigate({ section: "practice", sub: tool.sub })}>
              <strong>{tool.title}</strong>
              <span>{tool.text}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="card">
        <h2 className="card-title">Exercises in {keyName(key)}</h2>
        <div className="chip-row" role="tablist" aria-label="Exercise groups">
          {catalog.map((g, i) => (
            <button key={g.title} type="button" role="tab" aria-selected={i === group} className="chip chip-sm" onClick={() => setGroup(i)}>
              {g.title}
            </button>
          ))}
        </div>
        <ul className="ex-list" role="tabpanel" aria-label={current.title}>
          {current.items.map((it) => {
            const s = summary.get(exerciseItem(it.spec));
            return (
              <li key={it.label}>
                <div>
                  <p>{it.label}</p>
                  <p className="muted small">{familiarity(s)}</p>
                </div>
                <Start spec={it.spec}>Practice</Start>
              </li>
            );
          })}
          {!current.items.length && <li className="muted">Nothing in this group for {keyName(key)}.</li>}
        </ul>
      </section>

      <section className="card">
        <h2 className="card-title">My routine</h2>
        {routines.length ? (
          <ul className="ex-list">
            {routines.map((r) => (
              <li key={r.id}>
                <div>
                  <p>{r.label}</p>
                  <p className="muted small">{KIND_LABEL[(r.spec.kind as keyof typeof KIND_LABEL) ?? "chord"] ?? ""}</p>
                </div>
                <div className="control-row">
                  <Start spec={r.spec as ExerciseSpec}>Start</Start>
                  <button type="button" className="btn btn-sm btn-quiet" aria-label={`Remove ${r.label} from routine`} onClick={() => actions.deleteRoutine(r.id)}>
                    Remove
                  </button>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted">Use “Add to my routine” during any exercise to build a list you can run through every day.</p>
        )}
      </section>

      <section className="card">
        <h2 className="card-title">Beginner path</h2>
        <p className="muted small">A suggested order, not a requirement. Steps tick off when you log practice for them.</p>
        <ol className="path">
          {path.map((step) => (
            <li key={step.id} className={step.done ? "is-done" : ""}>
              <span className="path-mark" aria-hidden="true">
                {step.done ? "✓" : ""}
              </span>
              <span className="path-title">
                {step.title}
                {step.done && <span className="sr-only"> (done)</span>}
              </span>
              <Start spec={step.spec}>{step.done ? "Again" : "Start"}</Start>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}


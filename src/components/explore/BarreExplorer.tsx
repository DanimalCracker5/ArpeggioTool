import { useMemo, useState } from "react";
import { strum } from "../../audio/strum";
import { actions, chordRef, currentKey, useApp } from "../../state/store";
import { BARRE_SHAPES, type BarrePosition, barrePositions, chordsWithoutBarre, planProgression, shapeDef } from "../../theory/barre";
import { chordId, chordName } from "../../theory/chords";
import { keyName } from "../../theory/keys";
import { noteName } from "../../theory/notes";
import { presetsFor, resolvePreset } from "../../theory/numerals";
import { TUNING } from "../../voicings/guitar";
import { qualityClass } from "../ChordCard";
import { ChordDiagram } from "../ChordDiagram";
import { voicingMidis } from "../ChordPanel";
import { Fretboard, type NeckMark } from "../Fretboard";
import { Sheet } from "../Sheet";
import { Segmented } from "../Segmented";

const FINGER = ["", "index", "middle", "ring", "little"];

function fingerText(p: BarrePosition): string[] {
  const v = p.voicing;
  if (p.open) return ["Open chord: the nut does the barre's job, so no barre is needed."];
  const lines: string[] = [];
  for (const b of v.barres) lines.push(`${FINGER[b.finger]} finger lies flat across strings ${TUNING[b.to].number}–${TUNING[b.from].number} at fret ${b.fret}`);
  v.frets.forEach((f, s) => {
    const finger = v.fingers[s];
    if (f === null || !finger || v.barres.some((b) => b.finger === finger)) return;
    lines.push(`${FINGER[finger]} finger on string ${TUNING[s].number} (${TUNING[s].label}), fret ${f}`);
  });
  const muted = v.frets.flatMap((f, s) => (f === null ? [TUNING[s].number] : []));
  if (muted.length) lines.push(`Don't play string ${muted.join(" or ")}`);
  return lines;
}

export function BarreExplorer() {
  const keyId = useApp((s) => s.data.key);
  const sound = useApp((s) => s.data.settings.sound);
  const preferred = useApp((s) => s.data.preferredVoicings);
  const key = useMemo(() => currentKey(), [keyId]); // eslint-disable-line react-hooks/exhaustive-deps
  const [shapes, setShapes] = useState<"both" | "E" | "A">("E");
  const [quality, setQuality] = useState<"both" | "maj" | "m">("both");
  const [maxFret, setMaxFret] = useState<"12" | "15">("12");
  const [pick, setPick] = useState<string | null>(null);
  const [planId, setPlanId] = useState<string>("");

  const all = useMemo(() => barrePositions(key, Number(maxFret)), [key, maxFret]);
  const shown = all.filter((p) => (shapes === "both" || p.shape === shapes) && (quality === "both" || p.quality === quality));
  const posId = (p: BarrePosition) => `${p.shape}-${p.quality}-${p.fret}`;
  const selected = all.find((p) => posId(p) === pick) ?? null;
  const noBarre = chordsWithoutBarre(key);

  const presets = presetsFor(key.mode).filter((pr) => {
    const steps = resolvePreset(pr, key);
    return steps && steps.every((s) => s.chord.quality === "maj" || s.chord.quality === "m");
  });
  const plan = useMemo(() => {
    const preset = presets.find((p) => p.id === planId);
    if (!preset) return null;
    const chords = resolvePreset(preset, key)!.map((s) => s.chord);
    return {
      preset,
      mixed: planProgression(chords, key, { allowOpen: false }),
      eOnly: planProgression(chords, key, { only: "E", allowOpen: false }),
    };
  }, [planId, key, presets]);
  const planIds = new Set(plan?.mixed?.steps.map(posId) ?? []);

  const marks: NeckMark[] = shown.map((p) => ({
    string: p.shape === "E" ? 0 : 1,
    fret: p.fret,
    label: chordName(p.chord),
    kind: p.quality === "maj" ? "major" : "minor",
    title: `${chordName(p.chord)} (${p.numeral}), ${shapeDef(p.shape, p.quality).name}${p.open ? ", open chord" : ` at fret ${p.fret}`}`,
    selected: (selected ? posId(selected) === posId(p) : false) || planIds.has(posId(p)),
  }));

  const choose = (p: BarrePosition) => {
    setPick(posId(p));
    if (sound) strum(voicingMidis(p.voicing));
  };

  const onTap = (string: number, fret: number) => {
    const hit = shown.find((p) => (p.shape === "E" ? 0 : 1) === string && p.fret === fret);
    if (hit) choose(hit);
  };

  return (
    <div className="explorer barre-explorer">
      <header className="explorer-head">
        <h1 className="explorer-title">Barre chords in {keyName(key)}</h1>
        <p className="tool-lead">
          {shapes === "E" ? "Root on the low E string (6th string)." : shapes === "A" ? "Root on the A string (5th string). Mute the low E." : "E shapes start on the 6th string; A shapes start on the 5th."}
        </p>

      </header>

      <div className="explorer-controls">
        <Segmented
          label="Shapes"
          size="sm"
          value={shapes}
          onChange={setShapes}
          options={[
            { value: "E", label: "E shapes" },
            { value: "A", label: "A shapes" },
            { value: "both", label: "Both" },
          ]}
        />
      </div>
      <div className="barre-list">
        {(["E", "A"] as const).filter((family) => shapes === "both" || family === shapes).map((family) => (
          <section key={family} className="barre-family">
            {shapes === "both" && <h2 className="section-title">{family} shapes</h2>}
            <div className="reference-chord-grid">
              {shown.filter((p) => p.shape === family).map((p) => (
                <button key={posId(p)} type="button" className={`reference-chord ${qualityClass(p.chord)}`} onClick={() => choose(p)}
                  aria-label={`${chordName(p.chord)}, ${shapeDef(p.shape, p.quality).name}, ${p.open ? "open" : "fret " + p.fret}`}>
                  <strong>{chordName(p.chord)}</strong>
                  <span className="reference-fret">{p.open ? "Open" : `Fret ${p.fret}`}</span>
                  <ChordDiagram voicing={p.voicing} />
                  <span className="reference-quality">{p.quality === "maj" ? "Major" : "Minor"}</span>
                </button>
              ))}
            </div>
          </section>
        ))}
        {noBarre.map((d) => <p key={d.degree} className="muted small">{chordName(d.chord)} is diminished. <button type="button" className="link" onClick={() => actions.selectChord(d.chord, { open: true })}>Other shapes</button></p>)}
      </div>
      <details className="reference-options">
        <summary>Filter chords / additional frets</summary>
        <div className="explorer-controls">
        <Segmented
          label="Chord quality"
          size="sm"
          value={quality}
          onChange={setQuality}
          options={[
            { value: "both", label: "Major + minor" },
            { value: "maj", label: "Major" },
            { value: "m", label: "Minor" },
          ]}
        />
        <Segmented
          label="Frets shown"
          size="sm"
          value={maxFret}
          onChange={setMaxFret}
          options={[
            { value: "12", label: "0–12" },
            { value: "15", label: "0–15" },
          ]}
        />
        </div>
      </details>

      <details className="reference-options"><summary>Neck position map</summary>
        <div className="barre-neck card">
          <Fretboard
            orientation="vertical"
            marks={marks}
            frets={Number(maxFret)}
            onTap={onTap}
            ariaLabel={`Barre chord roots in ${keyName(key)}: ${shown.map((p) => `${chordName(p.chord)} ${p.shape}-shape fret ${p.fret}`).join(", ")}.`}
          />
          <p className="dots-legend">
            <span>
              <i className="is-major" /> major
            </span>
            <span>
              <i className="is-minor" /> minor
            </span>
            <span>Left column: 6th string (E shapes) · next: 5th string (A shapes)</span>
          </p>
        </div>
      </details>

      <Sheet open={Boolean(selected)} onClose={() => setPick(null)} label={selected ? chordName(selected.chord) + " barre shape" : "Barre shape"}>
          {selected && (
            <article className={`card barre-card ${qualityClass(selected.chord)}`} aria-live="polite">
              <p className="cp-eyebrow">
                <span className="cp-numeral">{selected.numeral}</span> {shapeDef(selected.shape, selected.quality).name}
              </p>
              <h2 className="cp-name">{chordName(selected.chord)}</h2>
              <p className="muted">
                Root {noteName(selected.chord.root)} on the {selected.shape === "E" ? "6th (low E)" : "5th (A)"} string
                {selected.open ? ", open" : `, fret ${selected.fret}`}
              </p>
              <div className="cp-diagram">
                <ChordDiagram voicing={selected.voicing} size="full" />
              </div>
              <ul className="finger-list">
                {fingerText(selected).map((l) => (
                  <li key={l}>{l}</li>
                ))}
              </ul>
              <p className="cp-how muted">{shapeDef(selected.shape, selected.quality).how}</p>
              <div className="btn-row">
                {sound && (
                  <button type="button" className="btn btn-primary" onClick={() => strum(voicingMidis(selected.voicing))}>
                    <span aria-hidden="true">▶</span> Play
                  </button>
                )}
                <button
                  type="button"
                  className="btn"
                  onClick={() => actions.startExercise({ kind: "chord", chord: chordRef(selected.chord), voicing: selected.voicing.id, key: keyId })}
                >
                  Practice this chord
                </button>
                <button
                  type="button"
                  className={`btn${preferred[chordId(selected.chord)] === selected.voicing.id ? " is-on" : ""}`}
                  aria-pressed={preferred[chordId(selected.chord)] === selected.voicing.id}
                  onClick={() =>
                    actions.setPreferredVoicing(chordId(selected.chord), preferred[chordId(selected.chord)] === selected.voicing.id ? null : selected.voicing.id)
                  }
                  title="Use this fingering in practice and Jam Studio"
                >
                  {preferred[chordId(selected.chord)] === selected.voicing.id ? "✓ My fingering" : "Use as my fingering"}
                </button>
              </div>
            </article>
          )}
      </Sheet>

            <details className="reference-options plan-card"><summary>Play a progression in one area of the neck</summary>
        <p className="tool-lead">
          Mixing E and A shapes lets you change chords with tiny moves instead of sliding up and down the neck. Pick a progression:
        </p>
        <div className="chip-row">
          {presets.map((p) => (
            <button key={p.id} type="button" className="chip" aria-pressed={planId === p.id} onClick={() => setPlanId(planId === p.id ? "" : p.id)}>
              {p.name}
            </button>
          ))}
        </div>
        {plan?.mixed && (
          <div className="plan">
            <ol className="plan-steps">
              {plan.mixed.steps.map((st, i) => (
                <li key={i} className={qualityClass(st.chord)}>
                  <button type="button" className="plan-step" onClick={() => choose(st)}>
                    <strong>{chordName(st.chord)}</strong>
                    <span>
                      {st.shape}-shape, fret {st.fret}
                    </span>
                    <ChordDiagram voicing={st.voicing} />
                  </button>
                </li>
              ))}
            </ol>
            <p className="cp-how">
              Mixing shapes, your hand travels <strong>{plan.mixed.movement} frets</strong> in total
              {plan.eOnly ? (
                <>
                  ; using only E shapes it would travel <strong>{plan.eOnly.movement} frets</strong>.
                </>
              ) : (
                "."
              )}{" "}
              These positions are outlined on the neck above.
            </p>
          </div>
        )}
      </details>
        <details className="explain">
          <summary>How barre shapes work</summary>
          <p>
            The common beginner <strong>F chord</strong> (1-3-3-2-1-1) is an <strong>E-shaped major</strong> chord: it’s the open E chord with
            your index finger laid across fret 1 doing the job of the nut. Lift your middle finger off the G string and the barre frets that
            string instead, lowering the 3rd by a half step: now it’s <strong>F minor</strong>, an E-shaped minor chord.
          </p>
          <p>
            Slide either shape up the neck and the chord changes with the root under your index finger. The A shapes work the same way from
            the open A and Am chords, with the root on the 5th string. Fret 0 isn’t a barre at all: it’s the open chord the shape comes from.
          </p>
        </details>
      <p className="muted small">
        Shapes: {BARRE_SHAPES.map((s) => s.name).join(" · ")}. Every diagram is note-checked against the chord before it is shown.
      </p>
    </div>
  );
}

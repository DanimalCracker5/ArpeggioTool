import { useState } from "react";
import { playSequence, strum } from "../audio/strum";
import { actions, chordRef, useApp } from "../state/store";
import { capoOption, MAX_CAPO, recommendCapo } from "../theory/capo";
import { type Chord, chordName } from "../theory/chords";
import { type DiatonicChord, type KeyRef, keyId, keyName } from "../theory/keys";
import { jamWith } from "./jam/JamStudio";
import { commonName, noteName, parseNote, pcOf } from "../theory/notes";
import { powerChordKeys, powerPositions, powerRootAt } from "../theory/power";
import { progressionsFor } from "../theory/progressions";
import { beginnerChoice, voicingsFor } from "../voicings/generate";
import { ChordDiagram } from "./ChordDiagram";
import { voicingMidis } from "./ChordPanel";
import { Segmented } from "./Segmented";

interface Props {
  keyRef: KeyRef;
  chords: DiatonicChord[];
  wide: boolean;
}

function primary(chord: Chord) {
  return beginnerChoice(chord, chordName(chord)).primary;
}

export function Progressions({ keyRef, chords }: Omit<Props, "wide">) {
  const system = useApp((s) => s.data.settings.minorSystem);
  const sound = useApp((s) => s.data.settings.sound);
  const selected = useApp((s) => s.selected);
  const list = progressionsFor(keyRef.mode, system);
  const triads = chords; // degrees index into the current diatonic set
  return (
    <div className="progressions">
      <p className="tool-lead">
        Common progressions in {keyName(keyRef)}
        {keyRef.mode === "minor" ? (system === "harmonic" ? " (harmonic minor)" : " (natural minor)") : ""}. Tap a chord to pin its shape.
      </p>
      {list.map((p) => {
        const items = p.degrees.map((d) => triads[d]);
        return (
          <div key={p.name} className="prog">
            <div className="prog-head">
              <div>
                <p className="prog-name">{p.name}</p>
                <p className="prog-hint">{p.hint}</p>
              </div>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => jamWith(`${p.name} in ${keyName(keyRef)}`, keyId(keyRef), items.map((d) => ({ chord: d.chord, numeral: d.numeral, beats: 4 })))}
              >
                Jam with this
              </button>
              {sound && (
                <button
                  type="button"
                  className="icon-btn icon-btn-solid"
                  aria-label={`Play ${p.name}`}
                  onClick={() => playSequence(items.map((d) => (primary(d.chord) ? voicingMidis(primary(d.chord)!) : [])))}
                >
                  ▶
                </button>
              )}
            </div>
            <div className="prog-chords">
              {items.map((d, i) => {
                const v = primary(d.chord);
                const active = selected && chordRef(selected) === chordRef(d.chord);
                return (
                  <button
                    key={i}
                    type="button"
                    className={`prog-chord${active ? " is-active" : ""}`}
                    onClick={() => {
                      actions.selectChord(d.chord, { list: items.map((x) => x.chord), open: false });
                      if (sound && v) strum(voicingMidis(v));
                    }}
                    aria-label={`${d.numeral}, ${chordName(d.chord)}`}
                  >
                    <span className="prog-numeral">{d.numeral}</span>
                    {v && <ChordDiagram voicing={v} />}
                    <span className="prog-chord-name">{chordName(d.chord)}</span>
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function CapoTool({ keyRef, chords, wide }: Props) {
  const capo = useApp((s) => s.data.capo);
  const best = recommendCapo(chords, keyRef.mode);
  const option = capoOption(chords, keyRef.mode, capo);
  const byDegree = new Map(option.shapes.map((s) => [s.degree, s.shape]));

  return (
    <div className="capo-tool">
      <p className="tool-lead">
        A capo lets you play {keyName(keyRef)} with open shapes you already know. Fret numbers on these shapes count up from the capo.
      </p>
      <div className="capo-row" role="group" aria-label="Capo position">
        {Array.from({ length: MAX_CAPO + 1 }, (_, c) => (
          <button key={c} type="button" className="chip capo-chip" aria-pressed={capo === c} onClick={() => actions.setCapo(c)}>
            <b>{c === 0 ? "Off" : c}</b>
            <small>{best && best.capo === c ? "best" : " "}</small>
          </button>
        ))}
      </div>
      {best && best.capo !== capo && (
        <p className="notice">
          Easiest: capo {best.capo}, using {best.shapes.map((s) => s.shape).join(", ")} shapes.{" "}
          <button type="button" className="link" onClick={() => actions.setCapo(best.capo)}>
            Use capo {best.capo}
          </button>
        </p>
      )}
      {!best && <p className="notice">No capo position turns the home chord into a familiar open shape, so barre or power chords are the way to go in this key.</p>}
      <div className="capo-grid">
        {chords.map((d) => {
          const shape = byDegree.get(d.degree);
          const shapeRoot = shape ? parseNote(shape.replace(/m$/, "")) : null;
          const shapeChord: Chord | null = shape && shapeRoot ? { root: shapeRoot, quality: shape.endsWith("m") ? "m" : "maj" } : null;
          const v = shapeChord ? voicingsFor(shapeChord).find((x) => x.kind === "open") ?? null : null;
          return (
            <button
              key={d.degree}
              type="button"
              className={`capo-card${shape ? "" : " is-off"}`}
              onClick={() => actions.selectChord(d.chord, { open: !wide, list: chords.map((c) => c.chord) })}
            >
              <span className="cc-numeral">{d.numeral}</span>
              <span className="capo-sounds">{chordName(d.chord)}</span>
              {v ? <ChordDiagram voicing={v} /> : <span className="capo-none">No open shape</span>}
              <span className="capo-play">{shape ? (capo ? `play ${shape} shape` : "open chord") : "barre / power"}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function PowerTool({ keyRef, chords }: Omit<Props, "wide">) {
  const [string, setString] = useState<"E" | "A">("E");
  const [fret, setFret] = useState(3);
  const usable = chords.filter((d) => d.chord.quality !== "dim" && d.chord.quality !== "aug" && d.chord.quality !== "m7b5" && d.chord.quality !== "dim7" && d.chord.quality !== "maj7s5");
  const lookupPc = powerRootAt(string, fret);
  const keys = powerChordKeys(lookupPc);
  const label = (pc: number) => noteName(commonName(pc));
  return (
    <div className="power-tool">
      <p className="tool-lead">
        A power chord is just the root and 5th, so it fits both {noteName(keyRef.tonic)} major and {noteName(keyRef.tonic)} minor. Index finger on the root, ring
        (and pinky) two frets up on the next strings.
      </p>
      <div className="power-grid">
        {usable.map((d) => {
          const pc = pcOf(d.chord.root);
          const spots = powerPositions(pc);
          const powerChord: Chord = { root: d.chord.root, quality: "5" };
          const v =
            voicingsFor(powerChord).find((x) => x.frets[spots.primary.string === "E" ? 0 : 1] === spots.primary.fret && x.kind === "power") ??
            voicingsFor(powerChord)[0];
          return (
            <button
              key={d.degree}
              type="button"
              className="power-card"
              onClick={() => actions.selectChord(powerChord, { list: usable.map((x) => ({ root: x.chord.root, quality: "5" as const })) })}
            >
              <span className="cc-numeral">{d.numeral}</span>
              <strong>{noteName(d.chord.root)}5</strong>
              {v && <ChordDiagram voicing={v} />}
              <span className="power-where">
                fret {spots.primary.fret} · {spots.primary.string === "E" ? "low E" : "A string"}
              </span>
              {spots.alternates[0] && (
                <span className="power-alt">
                  or {spots.alternates[0].openRoot ? `open ${spots.alternates[0].string === "E" ? "low E" : "A"}` : `fret ${spots.alternates[0].fret} · ${spots.alternates[0].string === "E" ? "low E" : "A string"}`}
                </span>
              )}
            </button>
          );
        })}
      </div>
      <div className="lookup">
        <p className="prog-name">What key is this power chord?</p>
        <div className="lookup-controls">
          <Segmented
            label="Root string"
            size="sm"
            value={string}
            onChange={setString}
            options={[
              { value: "E", label: "Low E" },
              { value: "A", label: "A string" },
            ]}
          />
          <label className="select">
            <span className="sr-only">Fret</span>
            <select value={fret} onChange={(e) => setFret(Number(e.target.value))}>
              {Array.from({ length: 13 }, (_, f) => (
                <option key={f} value={f}>
                  {f === 0 ? "Open" : `Fret ${f}`}
                </option>
              ))}
            </select>
          </label>
        </div>
        <p className="tool-note">
          {fret === 0 ? `The open ${string === "E" ? "low E" : "A"} string` : `Fret ${fret} on the ${string === "E" ? "low E" : "A"} string`} is{" "}
          <strong>{label(lookupPc)}5</strong>. If a song settles on it, you’re in {label(keys.home)} (major or minor). It’s also the IV chord in{" "}
          {label(keys.asIV)} and the V chord in {label(keys.asV)}.
        </p>
      </div>
    </div>
  );
}

import { useCallback, useMemo } from "react";
import { actions, chordRef, currentKey, useApp } from "../state/store";
import { type Chord } from "../theory/chords";
import { diatonicChords, keyName, scaleFor } from "../theory/keys";
import { noteName } from "../theory/notes";
import { ChordCard } from "./ChordCard";
import { KeyHeader } from "./KeyHeader";
import { KeySelector } from "./KeySelector";
import { KeyTools } from "./KeyTools";
import { Segmented } from "./Segmented";

export function KeyView({ wide }: { wide: boolean }) {
  const keyId = useApp((s) => s.data.key);
  const system = useApp((s) => s.data.settings.minorSystem);
  const size = useApp((s) => s.data.settings.chordSize);
  const selected = useApp((s) => s.selected);
  const key = useMemo(() => currentKey(), [keyId]); // eslint-disable-line react-hooks/exhaustive-deps
  const chords = useMemo(() => diatonicChords(key, { system, size }), [key, system, size]);
  const list = useMemo(() => chords.map((d) => d.chord), [chords]);
  const selectedRef = selected ? chordRef(selected) : null;

  const open = useCallback((chord: Chord) => actions.selectChord(chord, { open: !wide, list }), [wide, list]);

  return (
    <div className="key-view">
      <div className="key-top">
        <KeySelector keyRef={key} chords={chords} />
        <KeyHeader keyRef={key} chords={chords} wide={wide} />
      </div>

      <section className="chords" aria-labelledby="chords-heading">
        <div className="section-row">
          <h2 id="chords-heading" className="section-title">
            Chords in {keyName(key)}
          </h2>
          <span className="legend" aria-hidden="true">
            <i className="q-major" /> major <i className="q-minor" /> minor <i className="q-dim" /> dim
          </span>
        </div>
        <div className="key-options">
          <Segmented
            label="Chord size"
            size="sm"
            value={size}
            onChange={(chordSize) => actions.updateSettings({ chordSize })}
            options={[
              { value: "triads", label: "Triads" },
              { value: "sevenths", label: "7ths" },
            ]}
          />
          {key.mode === "minor" && (
            <Segmented
              label="Minor scale system"
              size="sm"
              value={system}
              onChange={(minorSystem) => actions.updateSettings({ minorSystem })}
              options={[
                { value: "natural", label: "Natural minor" },
                { value: "harmonic", label: "Harmonic", title: "Advanced: raises the 7th note" },
              ]}
            />
          )}
        </div>
        {key.mode === "minor" && system === "harmonic" && (
          <p className="notice">
            <strong>Harmonic minor (advanced).</strong> The 7th note is raised from {noteName(scaleFor(key, "natural")[6])} to{" "}
            {noteName(scaleFor(key, "harmonic")[6])}, which makes the v chord major (V) and changes III and VII. These are not the plain
            natural-minor chords.
          </p>
        )}
        <div className="chord-grid">
          {chords.map((d) => (
            <ChordCard key={`${d.degree}-${chordRef(d.chord)}`} chord={d.chord} numeral={d.numeral} selected={selectedRef === chordRef(d.chord)} onOpen={open} />
          ))}
        </div>
      </section>

      <KeyTools keyRef={key} chords={chords} wide={wide} />
    </div>
  );
}

import { useMemo, useRef, useState } from "react";
import { strum } from "../audio/strum";
import { actions, useApp } from "../state/store";
import { barreSpots, chordsWithoutBarre, type BarreFamily, voicingForSpot } from "../theory/barre";
import { chordName } from "../theory/chords";
import { type KeyRef, keyName } from "../theory/keys";
import { noteName } from "../theory/notes";
import { describeFingering } from "../voicings/describe";
import { BarreNeck } from "./BarreNeck";
import { qualityClass } from "./ChordCard";
import { ChordDiagram } from "./ChordDiagram";
import { voicingMidis } from "./ChordPanel";
import { Segmented } from "./Segmented";

type ShapeFilter = BarreFamily | "both";
type QualityFilter = "maj" | "m" | "both";

export function BarreTool({ keyRef }: { keyRef: KeyRef }) {
  const system = useApp((s) => s.data.settings.minorSystem);
  const sound = useApp((s) => s.data.settings.sound);
  const minorSystem = keyRef.mode === "minor" ? system : "natural";
  const spots = useMemo(() => barreSpots(keyRef, minorSystem), [keyRef, minorSystem]);
  const skipped = useMemo(() => chordsWithoutBarre(keyRef, minorSystem), [keyRef, minorSystem]);
  const [shape, setShape] = useState<ShapeFilter>("both");
  const [quality, setQuality] = useState<QualityFilter>("both");
  const [picked, setPicked] = useState<string | null>(null);
  const detailRef = useRef<HTMLDivElement>(null);

  const visible = spots.filter((s) => (shape === "both" || s.family === shape) && (quality === "both" || s.quality === quality));
  const selected = visible.find((s) => s.id === picked) ?? visible[0] ?? null;
  const voicing = selected ? voicingForSpot(selected) : null;
  const steps = voicing ? describeFingering(voicing) : [];

  const choose = (id: string) => {
    setPicked(id);
    const spot = visible.find((s) => s.id === id);
    if (!spot) return;
    actions.selectChord(spot.chord, { list: visible.map((s) => s.chord) });
    const next = voicingForSpot(spot);
    if (sound && next) strum(voicingMidis(next));
    detailRef.current?.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
  };

  return (
    <div className="barre-tool">
      <p className="tool-lead">
        E-shape and A-shape chords in {keyName(keyRef)}. The number is the fret your index finger barres, and the dot sits on the root string.
        Fret 0 is the open chord that shape comes from. Blue is major, purple is minor.
        {minorSystem === "harmonic" ? " Harmonic minor is on, so the V chord is major." : ""}
      </p>
      <div className="tool-controls">
        <Segmented
          label="Barre shape"
          size="sm"
          value={shape}
          onChange={setShape}
          options={[
            { value: "E", label: "E shape" },
            { value: "A", label: "A shape" },
            { value: "both", label: "Both" },
          ]}
        />
        <Segmented
          label="Chord quality"
          size="sm"
          value={quality}
          onChange={setQuality}
          options={[
            { value: "maj", label: "Major" },
            { value: "m", label: "Minor" },
            { value: "both", label: "Both" },
          ]}
        />
      </div>

      {selected && voicing ? (
        <div className={`barre-detail ${qualityClass(selected.chord)}`} ref={detailRef}>
          <ChordDiagram voicing={voicing} size="full" />
          <div className="barre-copy">
            <p className="barre-name">
              {chordName(selected.chord)} <small>{selected.numeral}</small>
            </p>
            <p className="tool-note">
              {selected.family} shape · {selected.fret === 0 ? "open chord" : `barre at fret ${selected.fret}`} · root {noteName(selected.chord.root)} on the{" "}
              {selected.family === "E" ? "low E" : "A"} string
              {selected.fret === 12 ? " · same shape as fret 0, one octave higher" : ""}
            </p>
            <ol className="finger-steps">
              {steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
            {sound && (
              <button type="button" className="btn" onClick={() => strum(voicingMidis(voicing))}>
                <span aria-hidden="true">▶</span> Hear it
              </button>
            )}
          </div>
        </div>
      ) : (
        <p className="notice">No {shape === "both" ? "" : `${shape}-shape `}{quality === "maj" ? "major " : quality === "m" ? "minor " : ""}barre chords with these filters.</p>
      )}

      <p className="dots-legend">
        <span>
          <i className="is-maj" /> major
        </span>
        <span>
          <i className="is-min" /> minor
        </span>
        <span>Fret 0 plays the open chord. Fret 12 repeats it an octave higher.</span>
      </p>
      <BarreNeck spots={visible} selectedId={selected?.id ?? null} onSelect={choose} />
      {skipped.length > 0 && (
        <p className="tool-note">
          {skipped.map((c) => `${c.name} (${c.numeral})`).join(" and ")} {skipped.length === 1 ? "has" : "have"} no E-shape or A-shape barre. Open the chord card for the
          shape that fits.
        </p>
      )}
    </div>
  );
}

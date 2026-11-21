import { actions, chordRef, useApp } from "../state/store";
import { chordName } from "../theory/chords";
import { type DiatonicChord, enharmonicKey, type KeyRef, keyName, keySignature, relativeKey, scaleFor } from "../theory/keys";
import { qualityClass } from "./ChordCard";
import { noteName } from "../theory/notes";

const DEGREE_LABELS = ["1", "2", "3", "4", "5", "6", "7"];

export function KeyHeader({ keyRef, chords, wide }: { keyRef: KeyRef; chords: DiatonicChord[]; wide: boolean }) {
  const selected = useApp((s) => s.selected);
  const system = useApp((s) => s.data.settings.minorSystem);
  const harmonic = keyRef.mode === "minor" && system === "harmonic";
  const scale = scaleFor(keyRef, harmonic ? "harmonic" : "natural");
  const sig = keySignature(keyRef);
  const relative = relativeKey(keyRef);
  const alt = enharmonicKey(keyRef);
  const sigText = sig.notes.length ? `${sig.notes.length}${sig.sharps ? "♯" : "♭"} · ${sig.notes.map((n) => noteName(n)).join(" ")}` : "No sharps or flats";
  const minorDegrees = ["1", "2", "♭3", "4", "5", "♭6", harmonic ? "7" : "♭7"];

  return (
    <header className="key-header">
      <div className="key-title-row">
        <h1 className="key-title">{keyName(keyRef)}</h1>
        {alt && (
          <button type="button" className="chip chip-quiet" onClick={() => actions.setKey(alt)} title="Same sound, other spelling">
            or {noteName(alt.tonic)} {alt.mode}
          </button>
        )}
      </div>
      <p className="key-meta">
        <span>{sigText}</span>
        <span aria-hidden="true">·</span>
        <button type="button" className="link" onClick={() => actions.setKey(relative)}>
          Relative {relative.mode}: {keyName(relative)}
        </button>
      </p>
      <ol className="scale-notes" aria-label={`${keyName(keyRef)} scale notes`}>
        {scale.map((n, i) => {
          const raised = harmonic && i === 6;
          return (
            <li key={i} className={`${i === 0 ? "is-tonic" : ""}${raised ? " is-raised" : ""}`}>
              <span className="scale-note">{noteName(n)}</span>
              <span className="scale-degree">{keyRef.mode === "minor" ? minorDegrees[i] : DEGREE_LABELS[i]}</span>
            </li>
          );
        })}
      </ol>
      <div className="chord-chart" role="group" aria-label={`The ${chords.length} chords of ${keyName(keyRef)}`}>
        {chords.map((d) => (
          <button
            key={d.degree}
            type="button"
            className={`chart-cell ${qualityClass(d.chord)}${selected && chordRef(selected) === chordRef(d.chord) ? " is-selected" : ""}`}
            onClick={() => actions.selectChord(d.chord, { open: !wide, list: chords.map((c) => c.chord) })}
          >
            <span className="chart-numeral">{d.numeral}</span>
            <span className="chart-name">{chordName(d.chord)}</span>
          </button>
        ))}
      </div>
    </header>
  );
}

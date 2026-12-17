import { actions, chordRef, useApp } from "../state/store";
import { chordName, type QualityId } from "../theory/chords";
import { type DiatonicChord, enharmonicKey, type KeyRef, keyName, keySignature, relativeKey, scaleFor } from "../theory/keys";
import { noteName } from "../theory/notes";
import { qualityClass } from "./ChordCard";

/** One short word per chord type, small enough for a 7-across row on a phone. */
const SHORT_QUALITY: Partial<Record<QualityId, string>> = {
  maj: "major",
  m: "minor",
  dim: "dim",
  aug: "aug",
  "7": "dom 7",
  m7: "minor 7",
  maj7: "major 7",
  m7b5: "half-dim",
  dim7: "dim 7",
  mMaj7: "m(maj7)",
  maj7s5: "aug maj7",
};

export function KeyHeader({ keyRef, chords, wide, compact = false }: { keyRef: KeyRef; chords: DiatonicChord[]; wide: boolean; compact?: boolean }) {
  const selected = useApp((s) => s.selected);
  const system = useApp((s) => s.data.settings.minorSystem);
  const harmonic = keyRef.mode === "minor" && system === "harmonic";
  const scale = scaleFor(keyRef, harmonic ? "harmonic" : "natural");
  const sig = keySignature(keyRef);
  const relative = relativeKey(keyRef);
  const alt = enharmonicKey(keyRef);
  const sigText = sig.notes.length
    ? `${sig.notes.length} ${sig.sharps ? "sharp" : "flat"}${sig.notes.length === 1 ? "" : "s"} (${sig.notes.map((n) => noteName(n)).join(" ")})`
    : "No sharps or flats";
  const list = chords.map((c) => c.chord);

  return (
    <header className="key-header">
      <div className="key-title-row">
        {!compact && <h1 className="key-title">{keyName(keyRef)}</h1>}
        {alt && (
          <button type="button" className="chip chip-quiet" onClick={() => actions.setKey(alt)} title="Same sound, other spelling">
            or {noteName(alt.tonic)} {alt.mode}
          </button>
        )}
      </div>
      <p className="key-meta">
        <span>{sigText}</span>
        <button type="button" className="link" onClick={() => actions.setKey(relative)}>
          Relative {relative.mode}: {keyName(relative)}
        </button>
      </p>

      <ol className="degree-row" aria-label={`The ${chords.length} chords of ${keyName(keyRef)}, one per scale note`}>
        {chords.map((d) => {
          const name = chordName(d.chord);
          const active = selected && chordRef(selected) === chordRef(d.chord);
          const quality = SHORT_QUALITY[d.chord.quality] ?? d.chord.quality;
          return (
            <li key={d.degree}>
              <button
                type="button"
                className={`degree-cell ${qualityClass(d.chord)}${active ? " is-selected" : ""}${d.degree === 0 ? " is-home" : ""}`}
                aria-label={`${d.numeral}: ${name}, ${quality}`}
                onClick={() => actions.selectChord(d.chord, { open: !wide, list })}
              >
                <span className="degree-numeral">{d.numeral}</span>
                <span className={`degree-name${name.length > 4 ? " is-long" : ""}`}>{name}</span>
                <span className="degree-quality">{quality}</span>
              </button>
            </li>
          );
        })}
      </ol>
      <p className="key-notes">
        Notes in the key: <strong>{scale.map((n) => noteName(n)).join("  ")}</strong>
        {harmonic && <span className="key-raised"> (7th raised to {noteName(scale[6])})</span>}
      </p>
    </header>
  );
}

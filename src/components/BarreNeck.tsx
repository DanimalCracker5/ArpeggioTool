import { chordName } from "../theory/chords";
import type { BarreSpot } from "../theory/barre";
import { noteName } from "../theory/notes";
import { TUNING } from "../voicings/guitar";

interface Props {
  spots: BarreSpot[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}

const INLAYS = new Set([3, 5, 7, 9]);

/**
 * Vertical neck, nut at the top, low E on the left. Dots mark where an
 * E-shape or A-shape chord in the key can be played. Fret 0 is the open chord.
 */
export function BarreNeck({ spots, selectedId, onSelect }: Props) {
  const byCell = new Map<string, BarreSpot>();
  for (const spot of spots) byCell.set(`${spot.fret}:${spot.rootString}`, spot);

  return (
    <div className="barre-board" role="group" aria-label="Barre chord positions from the open strings through fret 12">
      <div className="barre-head" aria-hidden="true">
        <span />
        <span className="barre-string-names">
          {TUNING.map((t) => (
            <span key={t.number}>{t.label}</span>
          ))}
        </span>
      </div>
      {Array.from({ length: 13 }, (_, fret) => (
        <div key={fret} className={`barre-row${fret === 0 ? " is-open" : ""}${INLAYS.has(fret) ? " has-inlay" : ""}${fret === 12 ? " has-octave" : ""}`}>
          <span className="barre-num">{fret === 0 ? "0" : fret}</span>
          <div className="barre-strings">
            {fret === 12 ? (
              <>
                <i className="barre-inlay is-top" aria-hidden="true" />
                <i className="barre-inlay is-bottom" aria-hidden="true" />
              </>
            ) : INLAYS.has(fret) ? (
              <i className="barre-inlay" aria-hidden="true" />
            ) : null}
            {TUNING.map((_, string) => {
              const spot = byCell.get(`${fret}:${string}`);
              if (!spot) return <span key={string} className="barre-cell" />;
              const selected = spot.id === selectedId;
              return (
                <button
                  key={string}
                  type="button"
                  className={`barre-dot is-${spot.quality === "maj" ? "maj" : "min"}${selected ? " is-selected" : ""}`}
                  aria-pressed={selected}
                  aria-label={`${chordName(spot.chord)}, ${spot.numeral}, ${spot.family} shape, ${fret === 0 ? "open chord" : `fret ${fret}`}`}
                  onClick={() => onSelect(spot.id)}
                >
                  <span>{noteName(spot.chord.root)}</span>
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

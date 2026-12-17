import { useMemo } from "react";
import { actions, currentKey, useApp } from "../../state/store";
import { chordName } from "../../theory/chords";
import { diatonicChords, keyName, relativeKey } from "../../theory/keys";
import { pcOf } from "../../theory/notes";
import { qualityClass } from "../ChordCard";

/**
 * The global key, always visible: the selected key, its relative, and the
 * chord being explored, each labelled so they are never confused.
 */
export function KeyBar({ onPick, compact = false }: { onPick: () => void; compact?: boolean }) {
  const keyId = useApp((s) => s.data.key);
  const selected = useApp((s) => s.selected);
  const system = useApp((s) => s.data.settings.minorSystem);
  const key = useMemo(() => currentKey(), [keyId]); // eslint-disable-line react-hooks/exhaustive-deps
  const relative = relativeKey(key);
  const numeral = useMemo(() => {
    if (!selected) return null;
    for (const size of ["triads", "sevenths"] as const) {
      const hit = diatonicChords(key, { system, size }).find((d) => pcOf(d.chord.root) === pcOf(selected.root) && d.chord.quality === selected.quality);
      if (hit) return hit.numeral;
    }
    return null;
  }, [selected, key, system]);

  return (
    <div className="keybar" role="region" aria-label="Current key">
      <button type="button" className="keybar-key" onClick={onPick} aria-label={`Key: ${keyName(key)}. Change key`}>
        <span className="keybar-label">Key</span>
        <span className="keybar-value">{keyName(key)}</span>
        <svg viewBox="0 0 12 12" width="11" height="11" aria-hidden="true">
          <path d="M2.5 4.5L6 8l3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      </button>
      <button type="button" className="keybar-rel" onClick={() => actions.setKey(relative)} title={`Switch to ${keyName(relative)}`}>
        <span className="keybar-label">Relative {relative.mode}</span>
        <span className="keybar-value">{keyName(relative)}</span>
      </button>
      {selected && !compact && (
        <span className={`keybar-chord ${qualityClass(selected)}`}>
          <span className="keybar-label">Chord</span>
          <span className="keybar-value">
            {chordName(selected)}
            {numeral ? <small> {numeral}</small> : <small> not in key</small>}
          </span>
        </span>
      )}
    </div>
  );
}

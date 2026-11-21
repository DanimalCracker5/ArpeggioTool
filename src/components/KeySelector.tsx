import { actions, useApp } from "../state/store";
import { allKeys, type DiatonicChord, type KeyRef, type Mode } from "../theory/keys";
import { pcOf, sameNote } from "../theory/notes";
import { CircleOfFifths } from "./CircleOfFifths";
import { KeyStrip } from "./KeyStrip";
import { Segmented } from "./Segmented";

interface Props {
  keyRef: KeyRef;
  chords: DiatonicChord[];
}

/** Same tonic, other mode (B minor → B major), spelled the way that key is written. */
export function parallelKey(key: KeyRef, mode: Mode): KeyRef {
  if (key.mode === mode) return key;
  const options = allKeys(mode);
  const same = options.find((k) => sameNote(k.tonic, key.tonic));
  if (same) return same;
  return options.find((k) => pcOf(k.tonic) === pcOf(key.tonic))!;
}

const CircleIcon = () => (
  <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
    <circle cx="10" cy="10" r="7.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
    <circle cx="10" cy="10" r="3.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
    <path d="M10 1.5v3" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
  </svg>
);

const StripIcon = () => (
  <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
    <rect x="1.5" y="6" width="5" height="8" rx="1.6" fill="none" stroke="currentColor" strokeWidth="1.5" />
    <rect x="7.5" y="5" width="5" height="10" rx="1.6" fill="currentColor" />
    <rect x="13.5" y="6" width="5" height="8" rx="1.6" fill="none" stroke="currentColor" strokeWidth="1.5" />
  </svg>
);

export function KeySelector({ keyRef, chords }: Props) {
  const view = useApp((s) => s.data.settings.keyView);
  return (
    <section className="selector card" aria-label="Choose a key">
      <div className="selector-bar">
        <Segmented
          label="Major or minor"
          value={keyRef.mode}
          onChange={(mode) => actions.setKey(parallelKey(keyRef, mode))}
          options={[
            { value: "major", label: "Major" },
            { value: "minor", label: "Minor" },
          ]}
        />
        <Segmented
          label="Key selector style"
          size="sm"
          className="seg-icons"
          value={view}
          onChange={(keyView) => actions.updateSettings({ keyView })}
          options={[
            { value: "circle", label: <CircleIcon />, title: "Circle of fifths" },
            { value: "strip", label: <StripIcon />, title: "Key strip" },
          ]}
        />
      </div>
      {view === "circle" ? (
        <CircleOfFifths keyRef={keyRef} chords={chords} onSelect={actions.setKey} />
      ) : (
        <KeyStrip keyRef={keyRef} onSelect={actions.setKey} />
      )}
    </section>
  );
}

import { strum } from "../audio/strum";
import { actions, useApp } from "../state/store";
import { chordName, chordTones, QUALITIES } from "../theory/chords";
import { noteName } from "../theory/notes";
import { defaultVoicing, voicingsFor } from "../voicings/generate";
import { qualityClass } from "./ChordCard";
import { ChordDiagram } from "./ChordDiagram";
import { voicingMidis } from "./ChordPanel";

/**
 * Phone-only pinned reference: the current chord's diagram stays on screen
 * while you scroll progressions, the scale view, or the library.
 */
export function ChordDock() {
  const chord = useApp((s) => s.selected);
  const sheetOpen = useApp((s) => s.sheetOpen);
  const selectedVoicing = useApp((s) => s.selectedVoicing);
  const positions = useApp((s) => s.data.settings.positions);
  const sound = useApp((s) => s.data.settings.sound);
  if (!chord || sheetOpen) return null;
  const name = chordName(chord);
  const voicing = voicingsFor(chord).find((v) => v.id === selectedVoicing) ?? defaultVoicing(chord, positions);

  return (
    <aside className={`dock ${qualityClass(chord)}`} aria-label={`Pinned chord: ${name}`}>
      <button type="button" className="dock-main" onClick={() => actions.setSheet(true)} aria-label={`Open ${name} details`}>
        <span className="dock-diagram">{voicing && <ChordDiagram voicing={voicing} />}</span>
        <span className="dock-text">
          <span className="dock-name">
            {name}
            <small>{QUALITIES[chord.quality].name}</small>
          </span>
          <span className="dock-notes">{chordTones(chord).map((t) => noteName(t.note)).join(" · ")}</span>
          <span className="dock-shape">{voicing ? voicing.label : ""}</span>
        </span>
      </button>
      <div className="dock-actions">
        {sound && voicing && (
          <button type="button" className="icon-btn icon-btn-solid" aria-label={`Play ${name}`} onClick={() => strum(voicingMidis(voicing))}>
            ▶
          </button>
        )}
        <button type="button" className="icon-btn" aria-label="Unpin chord" onClick={() => actions.clearSelection()}>
          ✕
        </button>
      </div>
    </aside>
  );
}

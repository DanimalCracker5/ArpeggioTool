import { memo } from "react";
import { useApp } from "../state/store";
import { type Chord, chordId, chordName, chordTones, QUALITIES } from "../theory/chords";
import { noteName } from "../theory/notes";
import { beginnerChoice, voicingsFor } from "../voicings/generate";
import { difficultyWord } from "../voicings/explain";
import { ChordDiagram } from "./ChordDiagram";
import { ProgressDots } from "./ProgressDots";

interface Props {
  chord: Chord;
  numeral?: string;
  selected: boolean;
  onOpen: (chord: Chord) => void;
}

export function qualityClass(chord: Chord): string {
  const q = chord.quality;
  if (q === "maj" || q === "7" || q === "maj7" || q === "6" || q === "add9") return "q-major";
  if (q === "m" || q === "m7" || q === "m6" || q === "mMaj7") return "q-minor";
  if (q === "dim" || q === "dim7" || q === "m7b5") return "q-dim";
  return "q-other";
}

export const ChordCard = memo(function ChordCard({ chord, numeral, selected, onOpen }: Props) {
  const id = chordId(chord);
  const rating = useApp((s) => s.data.progress[id]);
  const favorite = useApp((s) => s.data.favorites.includes(id));
  const positions = useApp((s) => s.data.settings.positions);
  const name = chordName(chord);
  const choice = beginnerChoice(chord, name);
  const voicing = choice.primary;
  const count = voicingsFor(chord).length;
  const q = QUALITIES[chord.quality];

  return (
    <button
      type="button"
      className={`chord-card ${qualityClass(chord)}${selected ? " is-selected" : ""}`}
      onClick={() => onOpen(chord)}
      aria-label={`${numeral ? `${numeral}, ` : ""}${name}, ${q.name}. Notes ${chordTones(chord)
        .map((t) => noteName(t.note))
        .join(", ")}.${rating ? ` Progress ${rating} of 5.` : ""}${favorite ? " Favorite." : ""}`}
    >
      <span className="cc-top">
        {numeral ? <span className="cc-numeral">{numeral}</span> : <span />}
        {favorite && (
          <span className="cc-fav" aria-hidden="true">
            ★
          </span>
        )}
      </span>
      <span className="cc-name">{name}</span>
      <span className="cc-quality">{q.name}</span>
      <span className="cc-notes">{chordTones(chord).map((t) => noteName(t.note)).join(" · ")}</span>
      <span className="cc-diagram">{voicing ? <ChordDiagram voicing={voicing} /> : <span className="cc-missing">No verified shape</span>}</span>
      <span className="cc-foot">
        <ProgressDots rating={rating} />
        {voicing && <span className={`cc-diff diff-${difficultyWord(voicing.difficulty).toLowerCase()}`}>{difficultyWord(voicing.difficulty)}</span>}
        <span className="cc-hint">
          {positions === "all" ? `${count} shapes` : voicing && !choice.hasOpenShape ? (voicing.barres.length ? "barre" : `${voicing.stringCount} strings`) : "open"}
        </span>
      </span>
    </button>
  );
});

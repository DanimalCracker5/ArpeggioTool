import { memo } from "react";
import { noteName } from "../theory/notes";
import { TUNING } from "../voicings/guitar";
import type { Voicing } from "../voicings/generate";

interface Props {
  voicing: Voicing;
  /** "card" is compact; "full" adds note names and string labels. */
  size?: "card" | "full";
  /** Highlighted root pitch class (defaults to the chord's). */
  className?: string;
  onStringTap?: (stringIndex: number) => void;
}

const SX = 17; // string spacing
const FY = 21; // fret spacing
const LEFT = 22;
const RIGHT = 12;
const TOP = 20;

function describe(v: Voicing): string {
  const strings = v.frets
    .map((f, i) => `${TUNING[i].label}: ${f === null ? "muted" : f === 0 ? "open" : `fret ${f}`}`)
    .join(", ");
  return `${v.label}. ${strings}.`;
}

/**
 * A standard chord box: strings run top to bottom with the low E on the
 * left, the nut (or a fret number) at the top, × for muted and ○ for open.
 */
export const ChordDiagram = memo(function ChordDiagram({ voicing, size = "card", className, onStringTap }: Props) {
  const full = size === "full";
  const fretted = voicing.frets.filter((f): f is number => f !== null && f > 0);
  const maxFret = fretted.length ? Math.max(...fretted) : 0;
  const start = maxFret <= 4 ? 1 : voicing.baseFret;
  const rows = Math.max(4, maxFret - start + 1);
  const width = LEFT + SX * 5 + RIGHT;
  const gridBottom = TOP + rows * FY;
  const height = gridBottom + (full ? 34 : 8);
  const x = (s: number) => LEFT + s * SX;
  const y = (fret: number) => TOP + (fret - start + 0.5) * FY;
  const rootPc = voicing.notes.find((n) => n.tone.degree === "1")?.pc;

  return (
    <svg
      className={`chord-diagram ${className ?? ""}`}
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={describe(voicing)}
    >
      {start === 1 ? (
        <rect className="cd-nut" x={x(0) - 1} y={TOP - 4} width={SX * 5 + 2} height={4.5} rx={1.5} />
      ) : (
        <text className="cd-pos" x={LEFT - 7} y={TOP + FY * 0.5} textAnchor="end" dominantBaseline="central">
          {start}fr
        </text>
      )}
      {Array.from({ length: rows + 1 }, (_, i) => (
        <line key={`f${i}`} className="cd-fret" x1={x(0)} x2={x(5)} y1={TOP + i * FY} y2={TOP + i * FY} />
      ))}
      {TUNING.map((_, s) => (
        <line key={`s${s}`} className="cd-string" x1={x(s)} x2={x(s)} y1={TOP} y2={gridBottom} strokeWidth={1.5 - s * 0.12} />
      ))}
      {voicing.frets.map((fret, s) => {
        if (fret === null)
          return (
            <text key={`m${s}`} className="cd-mute" x={x(s)} y={TOP - 10} textAnchor="middle" dominantBaseline="central">
              ×
            </text>
          );
        if (fret === 0) {
          const isRoot = voicing.notes.find((n) => n.string === s)?.pc === rootPc;
          return <circle key={`o${s}`} className={`cd-open${isRoot ? " is-root" : ""}`} cx={x(s)} cy={TOP - 10} r={4.2} />;
        }
        return null;
      })}
      {voicing.barres.map((b) => (
        <rect
          key={`b${b.finger}`}
          className="cd-barre"
          x={x(b.from) - 7}
          y={y(b.fret) - 7}
          width={x(b.to) - x(b.from) + 14}
          height={14}
          rx={7}
        />
      ))}
      {voicing.frets.map((fret, s) => {
        if (fret === null || fret === 0) return null;
        const finger = voicing.fingers[s];
        const isRoot = voicing.notes.find((n) => n.string === s)?.pc === rootPc;
        return (
          <g key={`d${s}`} className={`cd-dot${isRoot ? " is-root" : ""}`}>
            <circle cx={x(s)} cy={y(fret)} r={7} />
            {finger ? (
              <text x={x(s)} y={y(fret)} textAnchor="middle" dominantBaseline="central">
                {finger}
              </text>
            ) : null}
          </g>
        );
      })}
      {full &&
        voicing.frets.map((fret, s) => {
          const n = voicing.notes.find((note) => note.string === s);
          return (
            <g
              key={`n${s}`}
              className={`cd-note${onStringTap && fret !== null ? " is-tappable" : ""}`}
              onClick={onStringTap && fret !== null ? () => onStringTap(s) : undefined}
            >
              <text className="cd-note-name" x={x(s)} y={gridBottom + 12} textAnchor="middle" dominantBaseline="central">
                {n ? noteName(n.tone.note) : ""}
              </text>
              <text className="cd-string-label" x={x(s)} y={gridBottom + 26} textAnchor="middle" dominantBaseline="central">
                {TUNING[s].label}
              </text>
            </g>
          );
        })}
    </svg>
  );
});

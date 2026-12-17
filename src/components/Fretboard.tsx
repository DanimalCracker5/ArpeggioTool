import { useEffect, useRef, useState } from "react";
import { toneRole } from "../theory/arpeggio";
import { TUNING } from "../voicings/guitar";

export type MarkKind =
  | "root"
  | "tone"
  | "third"
  | "fifth"
  | "seventh"
  | "ext"
  | "scale"
  | "blue"
  | "ghost"
  | "ghost-root"
  | "scale-ghost"
  | "hidden"
  | "major"
  | "minor"
  | "dim";

export interface NeckMark {
  string: number;
  fret: number;
  label: string;
  kind: MarkKind;
  title?: string;
  /** Small secondary label (a finger number) drawn beside the dot. */
  sub?: string;
  /** Currently sounding during playback. */
  active?: boolean;
  /** Drawn as a selected marker (ring). */
  selected?: boolean;
}

/** Color role of a chord tone: root, 3rd (or what replaces it), 5th, 7th, extensions. */
export function toneKind(degree: string): MarkKind {
  return toneRole(degree);
}

const SMALL = new Set<MarkKind>(["ghost", "ghost-root", "scale-ghost", "hidden"]);

interface Props {
  marks: NeckMark[];
  /** Last fret shown. */
  frets?: number;
  /** First fret shown; 0 includes the open strings and the nut. */
  from?: number;
  orientation?: "horizontal" | "vertical";
  /** Shade a fret range, e.g. the selected chord position. */
  range?: [number, number] | null;
  muted?: number[];
  onTap?: (string: number, fret: number) => void;
  ariaLabel: string;
  /** Minimum fret width (horizontal) before the neck scrolls sideways. */
  minFretWidth?: number;
  /** Fit every fret in the container. Used for a short pattern so the shape is not cut off. */
  fitWidth?: boolean;
  /** Scroll so this fret is in view. */
  focusFret?: number;
  /** How many frets past focusFret should also be visible. */
  focusSpan?: number;
  className?: string;
}

const INLAYS = [3, 5, 7, 9, 15, 17, 19, 21];

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    setWidth(el.clientWidth);
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

/**
 * The one neck used everywhere. Horizontal: high e on top, low E at the
 * bottom (the way tab reads), nut on the left. Vertical: low E on the left,
 * nut at the top, like a chord chart. Any fret window can be shown; when it
 * starts at 0 the open strings sit beside the nut.
 */
export function Fretboard(props: Props) {
  return props.orientation === "vertical" ? <VerticalNeck {...props} /> : <HorizontalNeck {...props} />;
}

function markRadius(kind: MarkKind, r: number): number {
  if (kind === "scale-ghost" || kind === "hidden") return r * 0.42;
  if (SMALL.has(kind)) return r * 0.72;
  return r;
}

function Mark({ m, x, y, r, fontSize }: { m: NeckMark; x: number; y: number; r: number; fontSize: number }) {
  const radius = markRadius(m.kind, r);
  return (
    <g className={`neck-mark is-${m.kind}${m.active ? " is-active" : ""}${m.selected ? " is-selected" : ""}`} data-string={m.string} data-fret={m.fret}>
      {m.title ? <title>{m.title}</title> : null}
      {m.active ? <circle className="neck-pulse" cx={x} cy={y} r={radius + 4} /> : null}
      <circle cx={x} cy={y} r={radius} />
      {m.label && !SMALL.has(m.kind) ? (
        <text x={x} y={y} textAnchor="middle" dominantBaseline="central" fontSize={m.label.length > 2 ? fontSize - 1.5 : fontSize}>
          {m.label}
        </text>
      ) : null}
      {m.sub ? (
        <text className="neck-sub" x={x + radius * 0.95} y={y - radius * 0.95} textAnchor="middle" dominantBaseline="central" fontSize={8}>
          {m.sub}
        </text>
      ) : null}
    </g>
  );
}

function HorizontalNeck({ marks, frets = 15, from = 0, range, muted = [], onTap, ariaLabel, minFretWidth = 30, fitWidth = false, focusFret, focusSpan = 3, className }: Props) {
  const [wrapRef, wrapWidth] = useWidth<HTMLDivElement>();
  const first = Math.max(1, from);
  const cells = Math.max(1, frets - first + 1);
  const labelW = 22;
  const openW = from === 0 ? 26 : 8;
  const available = Math.max(0, (wrapWidth || (fitWidth ? 300 : 340)) - labelW - openW - 8);
  // Cap pattern frets so a short shape stays readable on a wide screen instead of stretching edge to edge.
  const fretW = fitWidth ? Math.min(68, Math.max(22, available / cells)) : Math.max(minFretWidth, available / cells);
  // Short patterns get air between strings so a note on every string does not become one blob.
  const stringGap = cells <= 8 ? 28 : 26;
  const r = Math.min(12, fretW * 0.34, (stringGap - 8) / 2);
  const fontSize = r >= 11 ? 11 : 9.5;
  const neckTop = Math.ceil(r + 6);
  const neckBottom = neckTop + stringGap * 5;
  const width = Math.floor(labelW + openW + fretW * cells + 4);
  const height = neckBottom + 26;
  const yOf = (string: number) => neckTop + (5 - string) * stringGap;
  /** x of the wire on the high side of `fret`. */
  const wireX = (fret: number) => labelW + openW + (fret - first + 1) * fretW;
  const xOfNote = (fret: number) => (fret === 0 ? labelW + openW / 2 - 2 : wireX(fret) - fretW / 2);

  useEffect(() => {
    if (focusFret === undefined || !wrapRef.current) return;
    const el = wrapRef.current;
    if (el.scrollWidth <= el.clientWidth) return;
    const start = wireX(Math.max(first - 1, focusFret - 1));
    const end = wireX(Math.min(frets, focusFret + focusSpan));
    if (start >= el.scrollLeft && end <= el.scrollLeft + el.clientWidth) return;
    el.scrollTo({ left: Math.max(0, start - 40), behavior: "smooth" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusFret, focusSpan, fretW]);

  const handleClick = (event: React.MouseEvent<SVGSVGElement>) => {
    if (!onTap) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const px = ((event.clientX - rect.left) / rect.width) * width;
    const py = ((event.clientY - rect.top) / rect.height) * height;
    const string = Math.max(0, Math.min(5, 5 - Math.round((py - neckTop) / stringGap)));
    const fret = from === 0 && px < labelW + openW ? 0 : Math.max(first, Math.min(frets, first + Math.floor((px - labelW - openW) / fretW)));
    onTap(string, fret);
  };

  const visible = marks.filter((m) => m.fret <= frets && (m.fret >= first || (m.fret === 0 && from === 0)));
  const rangeX0 = range ? (range[0] === 0 && from === 0 ? labelW + 2 : wireX(Math.max(first, range[0]) - 1)) : 0;

  return (
    <div className={`neck-wrap${fitWidth ? " is-fit" : ""} ${className ?? ""}`} ref={wrapRef}>
      <svg className={`neck${onTap ? " is-tappable" : ""}`} width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={ariaLabel} onClick={handleClick}>
        <rect className="neck-wood" x={labelW + openW} y={neckTop - 6} width={fretW * cells} height={stringGap * 5 + 12} rx={4} />
        {range && range[1] >= first - (from === 0 ? 1 : 0) && (
          <rect className="neck-range" x={rangeX0} y={neckTop - 8} width={Math.max(8, wireX(Math.min(frets, range[1])) - rangeX0)} height={stringGap * 5 + 16} rx={6} />
        )}
        {INLAYS.filter((f) => f >= first && f <= frets).map((f) => (
          <circle key={`i${f}`} className="neck-inlay" cx={wireX(f) - fretW / 2} cy={(neckTop + neckBottom) / 2} r={3.2} />
        ))}
        {12 >= first && 12 <= frets && (
          <>
            <circle className="neck-inlay" cx={wireX(12) - fretW / 2} cy={yOf(4) + stringGap / 2} r={3.2} />
            <circle className="neck-inlay" cx={wireX(12) - fretW / 2} cy={yOf(1) - stringGap / 2} r={3.2} />
          </>
        )}
        {from === 0 ? (
          <rect className="neck-nut" x={labelW + openW - 3} y={neckTop - 6} width={4} height={stringGap * 5 + 12} rx={1} />
        ) : (
          <line className="neck-wire" x1={labelW + openW} x2={labelW + openW} y1={neckTop - 6} y2={neckBottom + 6} />
        )}
        {Array.from({ length: cells }, (_, i) => (
          <line key={`w${i}`} className="neck-wire" x1={wireX(first + i)} x2={wireX(first + i)} y1={neckTop - 6} y2={neckBottom + 6} />
        ))}
        {TUNING.map((t, s) => (
          <g key={`s${s}`}>
            <line className="neck-string" x1={labelW + 4} x2={width - 2} y1={yOf(s)} y2={yOf(s)} strokeWidth={0.8 + (5 - s) * 0.22} />
            <text className="neck-label" x={labelW / 2 - 2} y={yOf(s)} textAnchor="middle" dominantBaseline="central">
              {muted.includes(s) ? "×" : t.label}
            </text>
          </g>
        ))}
        {Array.from({ length: cells }, (_, i) => first + i)
          .filter((f) => [1, 3, 5, 7, 9, 12, 15, 17, 19, 21].includes(f) || fretW >= 34 || f === first)
          .map((f) => (
            <text key={`n${f}`} className="neck-fretnum" x={wireX(f) - fretW / 2} y={neckBottom + 18} textAnchor="middle">
              {f}
            </text>
          ))}
        {visible.map((m) => (
          <Mark key={`${m.string}-${m.fret}-${m.kind}`} m={m} x={xOfNote(m.fret)} y={yOf(m.string)} r={r} fontSize={fontSize} />
        ))}
      </svg>
    </div>
  );
}

function VerticalNeck({ marks, frets = 12, from = 0, range, muted = [], onTap, ariaLabel, className }: Props) {
  const first = Math.max(1, from);
  const cells = Math.max(1, frets - first + 1);
  const stringGap = 30;
  const fretH = 40;
  const left = 30;
  const top = from === 0 ? 46 : 26;
  const neckLeft = left;
  const neckRight = left + stringGap * 5;
  const width = neckRight + 30;
  const height = top + fretH * cells + 12;
  const r = 12;
  const xOf = (string: number) => neckLeft + string * stringGap;
  const wireY = (fret: number) => top + (fret - first + 1) * fretH;
  const yOfNote = (fret: number) => (fret === 0 ? top - 20 : wireY(fret) - fretH / 2);

  const handleClick = (event: React.MouseEvent<SVGSVGElement>) => {
    if (!onTap) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const px = ((event.clientX - rect.left) / rect.width) * width;
    const py = ((event.clientY - rect.top) / rect.height) * height;
    const string = Math.max(0, Math.min(5, Math.round((px - neckLeft) / stringGap)));
    const fret = from === 0 && py < top ? 0 : Math.max(first, Math.min(frets, first + Math.floor((py - top) / fretH)));
    onTap(string, fret);
  };

  const visible = marks.filter((m) => m.fret <= frets && (m.fret >= first || (m.fret === 0 && from === 0)));

  return (
    <div className={`neck-wrap is-vertical ${className ?? ""}`}>
      <svg className={`neck neck-vertical${onTap ? " is-tappable" : ""}`} width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={ariaLabel} onClick={handleClick}>
        <rect className="neck-wood" x={neckLeft - 8} y={top} width={stringGap * 5 + 16} height={fretH * cells} rx={4} />
        {range && (
          <rect
            className="neck-range"
            x={neckLeft - 12}
            y={range[0] === 0 && from === 0 ? top - 34 : wireY(Math.max(first, range[0]) - 1)}
            width={stringGap * 5 + 24}
            height={Math.max(10, wireY(Math.min(frets, range[1])) - (range[0] === 0 && from === 0 ? top - 34 : wireY(Math.max(first, range[0]) - 1)))}
            rx={6}
          />
        )}
        {INLAYS.filter((f) => f >= first && f <= frets).map((f) => (
          <circle key={`i${f}`} className="neck-inlay" cx={(neckLeft + neckRight) / 2} cy={wireY(f) - fretH / 2} r={3.6} />
        ))}
        {12 >= first && 12 <= frets && (
          <>
            <circle className="neck-inlay" cx={xOf(1) + stringGap / 2} cy={wireY(12) - fretH / 2} r={3.6} />
            <circle className="neck-inlay" cx={xOf(3) + stringGap / 2} cy={wireY(12) - fretH / 2} r={3.6} />
          </>
        )}
        {from === 0 ? (
          <rect className="neck-nut" x={neckLeft - 8} y={top - 3} width={stringGap * 5 + 16} height={5} rx={1} />
        ) : (
          <line className="neck-wire" x1={neckLeft - 8} x2={neckRight + 8} y1={top} y2={top} />
        )}
        {Array.from({ length: cells }, (_, i) => (
          <line key={`w${i}`} className="neck-wire" x1={neckLeft - 8} x2={neckRight + 8} y1={wireY(first + i)} y2={wireY(first + i)} />
        ))}
        {TUNING.map((t, s) => (
          <g key={`s${s}`}>
            <line className="neck-string" x1={xOf(s)} x2={xOf(s)} y1={from === 0 ? top - 4 : top} y2={height - 10} strokeWidth={0.8 + (5 - s) * 0.22} />
            <text className="neck-label" x={xOf(s)} y={from === 0 ? 10 : 12} textAnchor="middle" dominantBaseline="central">
              {muted.includes(s) ? "×" : t.label}
            </text>
          </g>
        ))}
        {Array.from({ length: cells }, (_, i) => first + i).map((f) => (
          <text key={`n${f}`} className="neck-fretnum" x={neckLeft - 18} y={wireY(f) - fretH / 2} textAnchor="middle" dominantBaseline="central">
            {f}
          </text>
        ))}
        {visible.map((m) => (
          <Mark key={`${m.string}-${m.fret}-${m.kind}`} m={m} x={xOf(m.string)} y={yOfNote(m.fret)} r={r} fontSize={10} />
        ))}
      </svg>
    </div>
  );
}

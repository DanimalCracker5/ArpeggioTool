import { useEffect, useRef, useState } from "react";
import { TUNING } from "../voicings/guitar";

export type MarkKind = "root" | "tone" | "third" | "fifth" | "seventh" | "scale" | "ghost" | "ghost-root" | "scale-ghost";

export interface NeckMark {
  string: number;
  fret: number;
  label: string;
  kind: MarkKind;
  title?: string;
}

/** Color role of a chord tone: root, 3rd (or what replaces it), 5th, 7th and beyond. */
export function toneKind(degree: string): MarkKind {
  if (degree === "1") return "root";
  if (degree === "3" || degree === "♭3" || degree === "2" || degree === "4") return "third";
  if (degree === "5" || degree === "♭5" || degree === "♯5") return "fifth";
  return "seventh";
}

const isGhost = (kind: MarkKind) => kind === "ghost" || kind === "ghost-root" || kind === "scale-ghost";

interface Props {
  marks: NeckMark[];
  frets?: number;
  /** Shade a fret range, e.g. the selected chord position. */
  range?: [number, number] | null;
  muted?: number[];
  onTap?: (string: number, fret: number) => void;
  ariaLabel: string;
  /** Minimum fret width before the neck scrolls sideways. */
  minFretWidth?: number;
  /** Scroll so this fret is in view. */
  focusFret?: number;
  /** How many frets past focusFret should also be visible. */
  focusSpan?: number;
  /**
   * Inclusive frets to draw. `[0, 12]` keeps the nut and the open strings.
   * `[5, 8]` hides the nut and zooms to that position. Omit to show `0..frets`.
   */
  window?: [number, number];
  /** Stretch a short window across the container instead of scrolling. */
  fit?: boolean;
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
 * A horizontal neck: high e on top, low E at the bottom (the way tab reads),
 * nut on the left. Open-string notes sit left of the nut.
 */
export function Fretboard({ marks, frets = 15, range, muted = [], onTap, ariaLabel, minFretWidth = 30, focusFret, focusSpan = 3, window, fit = false }: Props) {
  const [wrapRef, wrapWidth] = useWidth<HTMLDivElement>();
  const start = window ? Math.max(0, window[0]) : 0;
  const end = window ? Math.max(start, window[1]) : frets;
  const showOpen = start === 0;
  const fretCount = showOpen ? end : end - start + 1;
  const labelW = 20;
  const gutter = 26;
  const available = Math.max(0, (wrapWidth || 340) - labelW - gutter - 6);
  const natural = available / Math.max(1, fretCount);
  const fretW = fit ? natural : Math.max(minFretWidth, natural);
  const stringGap = 24;
  const top = 8;
  const width = Math.floor(labelW + gutter + fretW * fretCount + 4);
  const neckTop = top;
  const neckBottom = top + stringGap * 5;
  const height = neckBottom + 26;
  const r = Math.min(11, fretW * 0.4);
  const fontSize = r >= 10 ? 10 : 9;
  const yOf = (string: number) => neckTop + (5 - string) * stringGap;
  const origin = labelW + gutter;
  // Fret wire at the right edge of `fret`. Open strings sit in the gutter.
  const xOfFret = (fret: number) => (showOpen ? origin + fret * fretW : origin + (fret - start + 1) * fretW);
  const xOfNote = (fret: number) => (fret === 0 ? labelW + gutter / 2 - 2 : xOfFret(fret) - fretW / 2);
  const visibleMarks = marks.filter((m) => m.fret >= start && m.fret <= end);

  useEffect(() => {
    if (focusFret === undefined || !wrapRef.current) return;
    const el = wrapRef.current;
    if (el.scrollWidth <= el.clientWidth) return;
    const start = xOfFret(Math.max(0, focusFret - 1));
    const end = xOfFret(Math.min(frets, focusFret + focusSpan));
    // Only move when the shape is out of view, so the string names stay visible.
    if (start >= el.scrollLeft && end <= el.scrollLeft + el.clientWidth) return;
    el.scrollTo({ left: Math.max(0, start - 40), behavior: "smooth" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusFret, focusSpan, fretW]);

  const handleClick = (event: React.MouseEvent<SVGSVGElement>) => {
    if (!onTap) return;
    const svg = event.currentTarget;
    const rect = svg.getBoundingClientRect();
    const px = ((event.clientX - rect.left) / rect.width) * width;
    const py = ((event.clientY - rect.top) / rect.height) * height;
    const string = Math.max(0, Math.min(5, 5 - Math.round((py - neckTop) / stringGap)));
    let fret: number;
    if (showOpen) fret = px < origin ? 0 : Math.max(1, Math.min(end, Math.ceil((px - origin) / fretW)));
    else {
      const local = Math.max(1, Math.min(fretCount, Math.ceil((px - origin) / fretW)));
      fret = start + local - 1;
    }
    onTap(string, fret);
  };

  return (
    <div className="neck-wrap" ref={wrapRef}>
      <svg
        className={`neck${onTap ? " is-tappable" : ""}`}
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={ariaLabel}
        onClick={handleClick}
      >
        <rect className="neck-wood" x={origin} y={neckTop - 6} width={fretW * fretCount} height={stringGap * 5 + 12} rx={4} />
        {range && (
          <rect
            className="neck-range"
            x={range[0] === 0 ? labelW + 2 : xOfFret(range[0] - 1)}
            y={neckTop - 8}
            width={(range[0] === 0 ? xOfFret(range[1]) - labelW - 2 : xOfFret(range[1]) - xOfFret(range[0] - 1))}
            height={stringGap * 5 + 16}
            rx={6}
          />
        )}
        {!showOpen && (
          <text className="neck-pos" x={labelW + 2} y={neckTop + stringGap * 2.5} textAnchor="start" dominantBaseline="central">
            {start}fr
          </text>
        )}
        {INLAYS.filter((f) => f >= (showOpen ? 1 : start) && f <= end).map((f) => (
          <circle key={`i${f}`} className="neck-inlay" cx={xOfFret(f) - fretW / 2} cy={(neckTop + neckBottom) / 2} r={3.2} />
        ))}
        {end >= 12 && start <= 12 && (
          <>
            <circle className="neck-inlay" cx={xOfFret(12) - fretW / 2} cy={yOf(4) + stringGap / 2} r={3.2} />
            <circle className="neck-inlay" cx={xOfFret(12) - fretW / 2} cy={yOf(1) - stringGap / 2} r={3.2} />
          </>
        )}
        {showOpen && <rect className="neck-nut" x={origin - 3} y={neckTop - 6} width={4} height={stringGap * 5 + 12} rx={1} />}
        {Array.from({ length: fretCount }, (_, i) => showOpen ? i + 1 : start + i).map((fret) => (
          <line key={`w${fret}`} className="neck-wire" x1={xOfFret(fret)} x2={xOfFret(fret)} y1={neckTop - 6} y2={neckBottom + 6} />
        ))}
        {TUNING.map((t, s) => (
          <g key={`s${s}`}>
            <line className="neck-string" x1={labelW + 4} x2={width - 2} y1={yOf(s)} y2={yOf(s)} strokeWidth={0.8 + (5 - s) * 0.22} />
            <text className="neck-label" x={labelW / 2 - 2} y={yOf(s)} textAnchor="middle" dominantBaseline="central">
              {muted.includes(s) ? "×" : t.label}
            </text>
          </g>
        ))}
        {Array.from({ length: fretCount }, (_, i) => (showOpen ? i + 1 : start + i))
          .filter((f) => fretCount <= 6 || [1, 3, 5, 7, 9, 12, 15].includes(f) || fretW >= 34)
          .map((f) => (
            <text key={`n${f}`} className="neck-fretnum" x={xOfFret(f) - fretW / 2} y={neckBottom + 18} textAnchor="middle">
              {f}
            </text>
          ))}
        {visibleMarks.map((m) => (
          <g key={`${m.string}-${m.fret}-${m.kind}`} className={`neck-mark is-${m.kind}`}>
            {m.title ? <title>{m.title}</title> : null}
            <circle cx={xOfNote(m.fret)} cy={yOf(m.string)} r={m.kind === "scale-ghost" ? r * 0.42 : isGhost(m.kind) ? r * 0.72 : r} />
            {m.label && !isGhost(m.kind) ? (
              <text x={xOfNote(m.fret)} y={yOf(m.string)} textAnchor="middle" dominantBaseline="central" fontSize={m.label.length > 1 ? Math.min(fontSize, 8) : fontSize}>
                {m.label}
              </text>
            ) : null}
          </g>
        ))}
      </svg>
    </div>
  );
}

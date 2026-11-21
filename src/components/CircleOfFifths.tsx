import { useLayoutEffect, useMemo, useRef } from "react";
import {
  CIRCLE,
  circleIndex,
  type DiatonicChord,
  type KeyRef,
  keyAt,
  keyName,
  keySignature,
  type Mode,
  rotationFor,
  signatureLabel,
} from "../theory/keys";
import { noteName, pcOf } from "../theory/notes";

interface Props {
  keyRef: KeyRef;
  chords: DiatonicChord[];
  onSelect: (key: KeyRef) => void;
}

const SIZE = 320;
const C = SIZE / 2;
const R_OUT = 157;
const R_MID = 109;
const R_IN = 70;

function polar(radius: number, angleDeg: number) {
  const a = ((angleDeg - 90) * Math.PI) / 180;
  return { x: C + radius * Math.cos(a), y: C + radius * Math.sin(a) };
}

function sector(r1: number, r2: number, center: number) {
  const a0 = center - 15;
  const a1 = center + 15;
  const p0 = polar(r2, a0);
  const p1 = polar(r2, a1);
  const p2 = polar(r1, a1);
  const p3 = polar(r1, a0);
  return `M ${p0.x} ${p0.y} A ${r2} ${r2} 0 0 1 ${p1.x} ${p1.y} L ${p2.x} ${p2.y} A ${r1} ${r1} 0 0 0 ${p3.x} ${p3.y} Z`;
}

const reduceMotion = () =>
  typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/**
 * The wheel rotates so the selected key always sits at 12 o'clock. Labels
 * counter-rotate every frame so they stay upright through the animation.
 */
export function CircleOfFifths({ keyRef, chords, onSelect }: Props) {
  const index = circleIndex(keyRef);
  const wheelRef = useRef<SVGGElement | null>(null);
  const angleRef = useRef(rotationFor(index, 0));
  const frameRef = useRef(0);
  const drag = useRef<{ startAngle: number; base: number; moved: boolean; pointerId: number } | null>(null);
  const suppressClick = useRef(false);

  const apply = (angle: number) => {
    const wheel = wheelRef.current;
    if (!wheel) return;
    wheel.setAttribute("transform", `rotate(${angle} ${C} ${C})`);
    wheel.querySelectorAll<SVGGElement>("[data-upright]").forEach((g) => {
      const x = g.dataset.x;
      const y = g.dataset.y;
      g.setAttribute("transform", `rotate(${-angle} ${x} ${y})`);
    });
    wheel.dataset.angle = String(Math.round(angle * 100) / 100);
  };

  const animateTo = (target: number) => {
    cancelAnimationFrame(frameRef.current);
    const from = angleRef.current;
    if (reduceMotion() || Math.abs(target - from) < 0.01) {
      angleRef.current = target;
      apply(target);
      return;
    }
    const start = performance.now();
    const duration = 520;
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      const angle = from + (target - from) * eased;
      angleRef.current = angle;
      apply(angle);
      if (t < 1) frameRef.current = requestAnimationFrame(step);
    };
    frameRef.current = requestAnimationFrame(step);
  };

  useLayoutEffect(() => {
    animateTo(rotationFor(index, angleRef.current));
    return () => cancelAnimationFrame(frameRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index]);

  // Numerals for chords that sit on the wheel (major and minor triads).
  const numerals = useMemo(() => {
    const outer = new Map<number, string>();
    const inner = new Map<number, string>();
    for (const d of chords) {
      const pc = pcOf(d.chord.root);
      const q = d.chord.quality;
      if (q === "maj" || q === "maj7" || q === "7") {
        const slot = CIRCLE.findIndex((s) => pcOf(s.major) === pc);
        if (slot >= 0) outer.set(slot, d.numeral.replace(/maj7|7/, ""));
      } else if (q === "m" || q === "m7") {
        const slot = CIRCLE.findIndex((s) => pcOf(s.minor) === pc);
        if (slot >= 0) inner.set(slot, d.numeral.replace(/7/, ""));
      }
    }
    return { outer, inner };
  }, [chords]);

  const select = (slot: number, mode: Mode) => {
    if (suppressClick.current) return;
    onSelect(keyAt(slot, mode));
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    let next: KeyRef | null = null;
    if (event.key === "ArrowRight") next = keyAt(index + 1, keyRef.mode);
    if (event.key === "ArrowLeft") next = keyAt(index - 1, keyRef.mode);
    if (event.key === "ArrowUp") next = keyAt(index, "major");
    if (event.key === "ArrowDown") next = keyAt(index, "minor");
    if (next) {
      event.preventDefault();
      onSelect(next);
    }
  };

  const pointerAngle = (event: React.PointerEvent<SVGSVGElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - rect.left - rect.width / 2;
    const y = event.clientY - rect.top - rect.height / 2;
    return (Math.atan2(y, x) * 180) / Math.PI;
  };

  const onPointerDown = (event: React.PointerEvent<SVGSVGElement>) => {
    if (event.button !== 0) return;
    cancelAnimationFrame(frameRef.current);
    drag.current = { startAngle: pointerAngle(event), base: angleRef.current, moved: false, pointerId: event.pointerId };
    suppressClick.current = false;
  };

  const onPointerMove = (event: React.PointerEvent<SVGSVGElement>) => {
    const d = drag.current;
    if (!d || d.pointerId !== event.pointerId) return;
    let delta = pointerAngle(event) - d.startAngle;
    if (delta > 180) delta -= 360;
    if (delta < -180) delta += 360;
    if (!d.moved && Math.abs(delta) > 6) {
      d.moved = true;
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    if (d.moved) {
      angleRef.current = d.base + delta;
      apply(angleRef.current);
    }
  };

  const endDrag = (event: React.PointerEvent<SVGSVGElement>) => {
    const d = drag.current;
    drag.current = null;
    if (!d || !d.moved) return;
    suppressClick.current = true;
    window.setTimeout(() => (suppressClick.current = false), 0);
    const slot = ((Math.round(-angleRef.current / 30) % 12) + 12) % 12;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    if (slot === index) animateTo(rotationFor(index, angleRef.current));
    else onSelect(keyAt(slot, keyRef.mode));
  };

  const sig = keySignature(keyRef);
  const selectedName = keyName(keyRef);

  return (
    <div className="circle" onKeyDown={onKeyDown}>
      <svg
        viewBox={`0 0 ${SIZE} ${SIZE}`}
        className="circle-svg"
        role="group"
        aria-label={`Circle of fifths. Selected: ${selectedName}. Use arrow keys to move around the circle; up for major, down for minor.`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      >
        <g ref={wheelRef} className="circle-wheel">
          {CIRCLE.map((slot) => {
            const angle = slot.index * 30;
            const majorSelected = keyRef.mode === "major" && slot.index === index;
            const minorSelected = keyRef.mode === "minor" && slot.index === index;
            const outerNumeral = numerals.outer.get(slot.index);
            const innerNumeral = numerals.inner.get(slot.index);
            // Only F♯/G♭ shows both spellings on the wheel; the key header offers the others.
            // The selected slot shows the spelling actually chosen (E♭m rather than D♯m).
            const majorLabel = majorSelected
              ? noteName(keyRef.tonic)
              : slot.index === 6 && slot.majorAlt
                ? `${noteName(slot.major)}/${noteName(slot.majorAlt)}`
                : noteName(slot.major);
            const minorLabel = minorSelected ? `${noteName(keyRef.tonic)}m` : `${noteName(slot.minor)}m`;
            const hasOuterNum = numerals.outer.has(slot.index);
            const hasInnerNum = numerals.inner.has(slot.index);
            const pMajor = polar(hasOuterNum ? R_MID + 17 : (R_OUT + R_MID) / 2, angle);
            const pMajorNum = polar(R_OUT - 11, angle);
            const pMinor = polar(hasInnerNum ? R_IN + 14 : (R_MID + R_IN) / 2, angle);
            const pMinorNum = polar(R_MID - 10, angle);
            const majorKey = keyAt(slot.index, "major");
            const minorKey = keyAt(slot.index, "minor");
            const majorFocus = keyRef.mode === "major" && slot.index === index;
            const minorFocus = keyRef.mode === "minor" && slot.index === index;
            return (
              <g key={slot.index}>
                <g
                  className={`wedge is-major${majorSelected ? " is-selected" : ""}${outerNumeral ? " is-family" : ""}`}
                  role="button"
                  tabIndex={majorFocus ? 0 : -1}
                  aria-pressed={majorSelected}
                  aria-label={majorSelected ? keyName(keyRef) : `${keyName(majorKey)}${slot.majorAlt ? ` (or ${noteName(slot.majorAlt)} major)` : ""}`}
                  onClick={() => select(slot.index, "major")}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      select(slot.index, "major");
                    }
                  }}
                >
                  <path d={sector(R_MID, R_OUT, angle)} />
                  <g data-upright="" data-x={pMajor.x} data-y={pMajor.y}>
                    <text x={pMajor.x} y={pMajor.y} className={`wedge-label${slot.index === 6 && !majorSelected ? " is-long" : ""}`} textAnchor="middle" dominantBaseline="central">
                      {majorLabel}
                    </text>
                  </g>
                  {outerNumeral && (
                    <g data-upright="" data-x={pMajorNum.x} data-y={pMajorNum.y}>
                      <text x={pMajorNum.x} y={pMajorNum.y} className="wedge-numeral" textAnchor="middle" dominantBaseline="central">
                        {outerNumeral}
                      </text>
                    </g>
                  )}
                </g>
                <g
                  className={`wedge is-minor${minorSelected ? " is-selected" : ""}${innerNumeral ? " is-family" : ""}`}
                  role="button"
                  tabIndex={minorFocus ? 0 : -1}
                  aria-pressed={minorSelected}
                  aria-label={minorSelected ? keyName(keyRef) : `${keyName(minorKey)}${slot.minorAlt ? ` (or ${noteName(slot.minorAlt)} minor)` : ""}`}
                  onClick={() => select(slot.index, "minor")}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      select(slot.index, "minor");
                    }
                  }}
                >
                  <path d={sector(R_IN, R_MID, angle)} />
                  <g data-upright="" data-x={pMinor.x} data-y={pMinor.y}>
                    <text x={pMinor.x} y={pMinor.y} className="wedge-label is-minor-label" textAnchor="middle" dominantBaseline="central">
                      {minorLabel}
                    </text>
                  </g>
                  {innerNumeral && (
                    <g data-upright="" data-x={pMinorNum.x} data-y={pMinorNum.y}>
                      <text x={pMinorNum.x} y={pMinorNum.y} className="wedge-numeral" textAnchor="middle" dominantBaseline="central">
                        {innerNumeral}
                      </text>
                    </g>
                  )}
                </g>
              </g>
            );
          })}
        </g>
        <path className="circle-pointer" d={`M ${C - 7} 1 L ${C + 7} 1 L ${C} 9 Z`} />
        <circle className="circle-hub" cx={C} cy={C} r={R_IN - 4} />
        <text className="hub-key" x={C} y={C - 10} textAnchor="middle" dominantBaseline="central">
          {noteName(keyRef.tonic)}
          <tspan className="hub-mode">{keyRef.mode === "minor" ? "m" : ""}</tspan>
        </text>
        <text className="hub-sub" x={C} y={C + 18} textAnchor="middle" dominantBaseline="central">
          {keyRef.mode} · {signatureLabel(sig)}
        </text>
      </svg>
      <span className="sr-only" aria-live="polite">
        {selectedName}
      </span>
    </div>
  );
}

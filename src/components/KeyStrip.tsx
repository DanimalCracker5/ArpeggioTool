import { useEffect, useMemo, useRef } from "react";
import { CIRCLE, type KeyRef, keyName, keyShortName, keySignature, type Mode, signatureLabel } from "../theory/keys";
import { pcOf } from "../theory/notes";

interface Props {
  keyRef: KeyRef;
  onSelect: (key: KeyRef) => void;
}

/** Flats on the left, sharps on the right: G♭ … C … F♯ (13 stops). */
function stripKeys(mode: Mode): KeyRef[] {
  const order = [6, 7, 8, 9, 10, 11, 0, 1, 2, 3, 4, 5, 6];
  return order.map((slot, i) => {
    const s = CIRCLE[slot];
    if (i === 0) return { tonic: (mode === "major" ? s.majorAlt : s.minorAlt)!, mode };
    return { tonic: mode === "major" ? s.major : s.minor, mode };
  });
}

/**
 * The minimal key selector: a horizontally scrolling strip. Swipe and the key
 * that settles in the middle becomes the key; tap any key to jump to it.
 */
export function KeyStrip({ keyRef, onSelect }: Props) {
  const scroller = useRef<HTMLDivElement | null>(null);
  const programmatic = useRef(false);
  const settleTimer = useRef(0);
  const keys = useMemo(() => stripKeys(keyRef.mode), [keyRef.mode]);
  const activeIndex = useMemo(() => {
    const exact = keys.findIndex((k) => k.tonic.letter === keyRef.tonic.letter && k.tonic.acc === keyRef.tonic.acc);
    if (exact >= 0) return exact;
    return keys.findIndex((k) => pcOf(k.tonic) === pcOf(keyRef.tonic));
  }, [keys, keyRef]);

  const centerOn = (index: number, smooth: boolean) => {
    const el = scroller.current;
    const item = el?.children[index] as HTMLElement | undefined;
    if (!el || !item) return;
    const left = item.offsetLeft - el.clientWidth / 2 + item.offsetWidth / 2;
    if (Math.abs(el.scrollLeft - left) < 2) return;
    programmatic.current = true;
    el.scrollTo({ left, behavior: smooth ? "smooth" : "auto" });
    window.clearTimeout(settleTimer.current);
    settleTimer.current = window.setTimeout(() => (programmatic.current = false), smooth ? 600 : 50);
  };

  useEffect(() => {
    centerOn(activeIndex, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeIndex, keyRef.mode]);

  useEffect(() => {
    centerOn(activeIndex, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onScroll = () => {
    if (programmatic.current) return;
    window.clearTimeout(settleTimer.current);
    settleTimer.current = window.setTimeout(() => {
      const el = scroller.current;
      if (!el) return;
      const middle = el.scrollLeft + el.clientWidth / 2;
      let best = 0;
      let bestDist = Infinity;
      Array.from(el.children).forEach((child, i) => {
        const c = child as HTMLElement;
        const dist = Math.abs(c.offsetLeft + c.offsetWidth / 2 - middle);
        if (dist < bestDist) {
          bestDist = dist;
          best = i;
        }
      });
      if (best !== activeIndex) onSelect(keys[best]);
    }, 140);
  };

  const step = (delta: number) => {
    const next = Math.max(0, Math.min(keys.length - 1, activeIndex + delta));
    if (next !== activeIndex) onSelect(keys[next]);
  };

  return (
    <div className="strip">
      <button type="button" className="strip-arrow" aria-label="Previous key (one more flat)" onClick={() => step(-1)} disabled={activeIndex <= 0}>
        ‹
      </button>
      <div
        className="strip-scroller"
        ref={scroller}
        onScroll={onScroll}
        role="listbox"
        aria-label={`Keys, ${keyRef.mode}`}
        aria-activedescendant={`strip-${activeIndex}`}
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight") {
            e.preventDefault();
            step(1);
          }
          if (e.key === "ArrowLeft") {
            e.preventDefault();
            step(-1);
          }
        }}
      >
        {keys.map((k, i) => {
          const sig = keySignature(k);
          const active = i === activeIndex;
          return (
            <div
              key={`${keyShortName(k)}-${i}`}
              id={`strip-${i}`}
              role="option"
              aria-selected={active}
              aria-label={`${keyName(k)}, ${signatureLabel(sig)}`}
              className={`strip-item${active ? " is-active" : ""}`}
              onClick={() => (active ? centerOn(i, true) : onSelect(k))}
            >
              <span className="strip-name">{keyShortName(k)}</span>
              <span className="strip-sig">{signatureLabel(sig)}</span>
            </div>
          );
        })}
      </div>
      <button type="button" className="strip-arrow" aria-label="Next key (one more sharp)" onClick={() => step(1)} disabled={activeIndex >= keys.length - 1}>
        ›
      </button>
    </div>
  );
}

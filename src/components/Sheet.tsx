import { type ReactNode, useEffect, useRef } from "react";

interface Props {
  open: boolean;
  onClose: () => void;
  label: string;
  children: ReactNode;
  className?: string;
}

/**
 * A bottom sheet for phones: slides up over the page, closes on Escape, the
 * backdrop, the close button, or a downward swipe on the handle. Focus moves
 * into the sheet and returns to where it was on close.
 */
export function Sheet({ open, onClose, label, children, className }: Props) {
  const panel = useRef<HTMLDivElement | null>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const dragStart = useRef<number | null>(null);

  useEffect(() => {
    if (!open) return;
    returnFocus.current = document.activeElement as HTMLElement | null;
    // Lock page scroll behind the sheet (iOS needs it on <html> as well as <body>).
    const body = document.body;
    const root = document.documentElement;
    const prev = body.style.overflow;
    const prevRoot = root.style.overflow;
    body.style.overflow = "hidden";
    root.style.overflow = "hidden";
    const t = window.setTimeout(() => panel.current?.querySelector<HTMLElement>(".sheet-close")?.focus({ preventScroll: true }), 30);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(t);
      body.style.overflow = prev;
      root.style.overflow = prevRoot;
      window.removeEventListener("keydown", onKey);
      returnFocus.current?.focus?.({ preventScroll: true });
    };
  }, [open, onClose]);

  if (!open) return null;

  const onPointerDown = (e: React.PointerEvent) => {
    dragStart.current = e.clientY;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (dragStart.current === null || !panel.current) return;
    const dy = Math.max(0, e.clientY - dragStart.current);
    panel.current.style.transform = `translateY(${dy}px)`;
  };
  const onPointerUp = (e: React.PointerEvent) => {
    if (dragStart.current === null || !panel.current) return;
    const dy = e.clientY - dragStart.current;
    dragStart.current = null;
    panel.current.style.transform = "";
    if (dy > 90) onClose();
  };

  return (
    <div className={`sheet-root ${className ?? ""}`}>
      <div className="sheet-backdrop" onClick={onClose} aria-hidden="true" />
      <div className="sheet" role="dialog" aria-modal="true" aria-label={label} ref={panel}>
        <div
          className="sheet-grip"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        >
          <span className="sheet-handle" aria-hidden="true" />
          <button type="button" className="sheet-close icon-btn" aria-label="Close" onClick={onClose}>
            ✕
          </button>
        </div>
        <div className="sheet-body">{children}</div>
      </div>
    </div>
  );
}

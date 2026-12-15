import { useEffect, useState } from "react";
import { applyUpdate, onUpdateReady } from "../../pwa";
import { useApp } from "../../state/store";

export function UpdateBanner() {
  const [ready, setReady] = useState(false);
  const busy = useApp((s) => s.busy);
  useEffect(() => onUpdateReady(setReady), []);
  if (!ready) return null;
  return (
    <div className="notice update-banner" role="status">
      <span>A new version is ready. Your chords, practice history and projects are kept.</span>
      <button type="button" className="btn btn-primary" disabled={Boolean(busy)} onClick={applyUpdate} title={busy ? "Finish recording first" : undefined}>
        Reload
      </button>
    </div>
  );
}

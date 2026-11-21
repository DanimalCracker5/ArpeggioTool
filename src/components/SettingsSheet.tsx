import { useRef, useState } from "react";
import { exportBackup, importBackup } from "../state/persist";
import { actions, useApp } from "../state/store";
import { Segmented } from "./Segmented";
import { Sheet } from "./Sheet";

export function SettingsSheet() {
  const open = useApp((s) => s.settingsOpen);
  const data = useApp((s) => s.data);
  const [message, setMessage] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement | null>(null);
  const rated = Object.keys(data.progress).length;

  const download = () => {
    const blob = new Blob([exportBackup(data)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `chords-in-a-key-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setMessage("Backup saved.");
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    const text = await file.text();
    const imported = importBackup(text);
    if (!imported) {
      setMessage("That file isn’t a Chords in a Key backup.");
      return;
    }
    const count = Object.keys(imported.progress).length;
    if (!window.confirm(`Replace your current progress with this backup (${count} rated chords, ${imported.favorites.length} favorites)?`)) return;
    actions.replaceData(imported);
    setMessage(`Restored ${count} ratings and ${imported.favorites.length} favorites.`);
  };

  return (
    <Sheet open={open} onClose={() => actions.setSettingsOpen(false)} label="Settings" className="settings-sheet">
      <div className="settings">
        <h2 className="settings-title">Settings</h2>
        <div className="setting">
          <span className="setting-label">Theme</span>
          <Segmented
            label="Theme"
            value={data.settings.theme}
            onChange={(theme) => actions.updateSettings({ theme })}
            options={[
              { value: "dark", label: "Dark" },
              { value: "light", label: "Light" },
              { value: "system", label: "System" },
            ]}
          />
        </div>
        <div className="setting">
          <span className="setting-label">Chord shapes</span>
          <Segmented
            label="Chord shapes"
            value={data.settings.positions}
            onChange={(positions) => actions.updateSettings({ positions })}
            options={[
              { value: "beginner", label: "Beginner" },
              { value: "all", label: "All positions" },
            ]}
          />
        </div>
        <label className="check">
          <input type="checkbox" checked={data.settings.sound} onChange={(e) => actions.updateSettings({ sound: e.target.checked })} />
          Chord sounds (tap Play, or a note under the diagram)
        </label>
        <label className="check">
          <input type="checkbox" checked={data.settings.shapeRatings} onChange={(e) => actions.updateSettings({ shapeRatings: e.target.checked })} />
          Rate each shape separately (open vs. barre)
        </label>

        <h3 className="section-title">Your progress</h3>
        <p className="muted">
          {rated} rated chord{rated === 1 ? "" : "s"}, {data.favorites.length} favorite{data.favorites.length === 1 ? "" : "s"}. Saved in this browser
          only; no account needed.
        </p>
        <div className="settings-actions">
          <button type="button" className="btn" onClick={download}>
            Export backup
          </button>
          <button type="button" className="btn" onClick={() => fileInput.current?.click()}>
            Import backup
          </button>
          <input ref={fileInput} type="file" accept="application/json,.json" hidden onChange={(e) => void onFile(e.target.files?.[0])} />
          <button
            type="button"
            className="btn btn-danger"
            onClick={() => {
              if (window.confirm("Clear all ratings, favorites and recent chords? This can’t be undone unless you exported a backup.")) {
                actions.resetProgress();
                setMessage("Progress cleared.");
              }
            }}
          >
            Reset progress
          </button>
        </div>
        {message && (
          <p className="notice" role="status">
            {message}
          </p>
        )}

        <h3 className="section-title">About the chord data</h3>
        <p className="muted">
          Scales, chord tones and Roman numerals are calculated, not typed in. Every chord shape is checked by converting each string
          and fret to its sounding note in standard tuning (E A D G B E) and comparing it with the chord: wrong notes, missing notes and
          impossible fingerings are rejected. If a chord has no verified shape, the app says so instead of guessing.
        </p>
      </div>
    </Sheet>
  );
}

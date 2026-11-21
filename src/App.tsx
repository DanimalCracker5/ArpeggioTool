import { useEffect, useState } from "react";
import { actions, useApp } from "./state/store";
import { chordName } from "./theory/chords";
import { ChordDock } from "./components/ChordDock";
import { ChordPanel } from "./components/ChordPanel";
import { KeyView } from "./components/KeyView";
import { LibraryView } from "./components/LibraryView";
import { Segmented } from "./components/Segmented";
import { SettingsSheet } from "./components/SettingsSheet";
import { Sheet } from "./components/Sheet";

const WIDE_QUERY = "(min-width: 1024px)";

function useMediaQuery(query: string): boolean {
  const get = () => (typeof window !== "undefined" && window.matchMedia ? window.matchMedia(query).matches : false);
  const [matches, setMatches] = useState(get);
  useEffect(() => {
    if (!window.matchMedia) return;
    const mq = window.matchMedia(query);
    const on = () => setMatches(mq.matches);
    mq.addEventListener("change", on);
    on();
    return () => mq.removeEventListener("change", on);
  }, [query]);
  return matches;
}

function useTheme() {
  const theme = useApp((s) => s.data.settings.theme);
  const prefersLight = useMediaQuery("(prefers-color-scheme: light)");
  const resolved = theme === "system" ? (prefersLight ? "light" : "dark") : theme;
  useEffect(() => {
    document.documentElement.dataset.theme = resolved;
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", resolved === "light" ? "#f5f4f0" : "#0c0e13");
  }, [resolved]);
  return resolved;
}

const PICK_PATH =
  "M16 30.6C11 26.7 2.4 17.3 2.4 10.6 2.4 5 7.6 1.7 16 1.7s13.6 3.3 13.6 8.9c0 6.7-8.6 16.1-13.6 20Z";

/** A guitar pick; the ring and dot echo the key wheel with its selected key at the top. */
function Logo() {
  return (
    <svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true" className="logo">
      <defs>
        <linearGradient id="pick-fill" x1="0" y1="0" x2="0.35" y2="1">
          <stop offset="0" stopColor="#ffd98a" />
          <stop offset="1" stopColor="#e39a2d" />
        </linearGradient>
      </defs>
      <path d={PICK_PATH} fill="url(#pick-fill)" />
      <path d={PICK_PATH} fill="none" stroke="rgba(0,0,0,0.18)" strokeWidth="0.8" />
      <circle cx="16" cy="12.6" r="5.6" fill="none" stroke="#2a1a03" strokeWidth="2" />
      <circle cx="16" cy="7" r="2.3" fill="#2a1a03" />
    </svg>
  );
}

export function App() {
  const wide = useMediaQuery(WIDE_QUERY);
  const tab = useApp((s) => s.tab);
  const sheetOpen = useApp((s) => s.sheetOpen);
  const selected = useApp((s) => s.selected);
  const saveFailed = useApp((s) => s.saveFailed);
  useTheme();

  // A chord opened as a phone sheet becomes the side panel on wide screens.
  useEffect(() => {
    if (wide && sheetOpen) actions.setSheet(false);
  }, [wide, sheetOpen]);

  const dockVisible = !wide && Boolean(selected) && !sheetOpen;

  return (
    <div className={`app${dockVisible ? " has-dock" : ""}`}>
      <a className="skip" href="#main">
        Skip to content
      </a>
      <header className="topbar">
        <a className="brand" href="./" aria-label="Chords in a Key, home" onClick={(e) => { e.preventDefault(); actions.setTab("key"); window.scrollTo({ top: 0, behavior: "smooth" }); }}>
          <Logo />
          <span className="brand-text" aria-hidden="true">
            <span className="brand-name">Chords</span>
            <span className="brand-sub">in a Key</span>
          </span>
        </a>
        <Segmented
          label="Section"
          className="nav"
          size="sm"
          value={tab}
          onChange={actions.setTab}
          options={[
            { value: "key", label: "Key" },
            { value: "library", label: "Library" },
          ]}
        />
        <button type="button" className="icon-btn" aria-label="Settings and backup" onClick={() => actions.setSettingsOpen(true)}>
          <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true">
            <path
              d="M10 6.8a3.2 3.2 0 1 0 0 6.4 3.2 3.2 0 0 0 0-6.4Zm7 3.9v-1.4l-1.9-.5a5.6 5.6 0 0 0-.6-1.4l1-1.7-1-1-1.7 1a5.6 5.6 0 0 0-1.4-.6L10.7 3H9.3l-.5 1.9a5.6 5.6 0 0 0-1.4.6l-1.7-1-1 1 1 1.7a5.6 5.6 0 0 0-.6 1.4L3 9.3v1.4l1.9.5c.1.5.3 1 .6 1.4l-1 1.7 1 1 1.7-1c.4.3.9.5 1.4.6l.5 1.9h1.4l.5-1.9c.5-.1 1-.3 1.4-.6l1.7 1 1-1-1-1.7c.3-.4.5-.9.6-1.4l1.9-.5Z"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.4"
              strokeLinejoin="round"
            />
          </svg>
        </button>
      </header>

      {saveFailed && (
        <p className="notice save-warning" role="alert">
          This browser isn’t letting the app save (private mode?). Progress will be lost when you close the tab; use Export backup in settings.
        </p>
      )}

      <div className="layout">
        <main id="main" className="main" tabIndex={-1}>
          {tab === "key" ? <KeyView wide={wide} /> : <LibraryView wide={wide} />}
          <footer className="footer">
            <p>Standard tuning E A D G B E · Every shape note-checked · Works offline</p>
            <p>Created by Astral Studios LLC</p>
          </footer>
        </main>
        {wide && (
          <aside className="aside" aria-label="Chord details">
            <div className="aside-inner">
              <ChordPanel variant="aside" />
            </div>
          </aside>
        )}
      </div>

      {!wide && <ChordDock />}
      {!wide && (
        <Sheet open={sheetOpen && Boolean(selected)} onClose={() => actions.setSheet(false)} label={selected ? `${chordName(selected)} chord` : "Chord"}>
          <ChordPanel variant="sheet" />
        </Sheet>
      )}
      <SettingsSheet />
    </div>
  );
}

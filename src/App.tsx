import { useEffect, useMemo, useState } from "react";
import { actions, currentKey, useApp } from "./state/store";
import { chordName } from "./theory/chords";
import { diatonicChords } from "./theory/keys";
import { ChordDock } from "./components/ChordDock";
import { ChordPanel } from "./components/ChordPanel";
import { KeySelector } from "./components/KeySelector";
import { LibraryView } from "./components/LibraryView";
import { SettingsSheet } from "./components/SettingsSheet";
import { Sheet } from "./components/Sheet";
import { KeyBar } from "./components/shell/KeyBar";
import { SectionNav } from "./components/shell/Nav";
import { UpdateBanner } from "./components/shell/UpdateBanner";
import { ExploreView } from "./views/ExploreView";
import { PracticeView } from "./views/PracticeView";
import { ProgressView } from "./views/ProgressView";

const WIDE_QUERY = "(min-width: 1024px)";

export function useMediaQuery(query: string): boolean {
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

function KeyPickerSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const keyId = useApp((s) => s.data.key);
  const system = useApp((s) => s.data.settings.minorSystem);
  const key = useMemo(() => currentKey(), [keyId]); // eslint-disable-line react-hooks/exhaustive-deps
  const chords = useMemo(() => diatonicChords(key, { system }), [key, system]);
  return (
    <Sheet open={open} onClose={onClose} label="Choose a key" className="key-sheet">
      <div className="key-sheet-body">
        <h2 className="settings-title">Choose a key</h2>
        <p className="muted">Every tool follows this key: chords, barre positions, scales, CAGED, progressions and Jam Studio suggestions.</p>
        <KeySelector keyRef={key} chords={chords} />
        <button type="button" className="btn btn-primary" onClick={onClose}>
          Done
        </button>
      </div>
    </Sheet>
  );
}

export function App() {
  const wide = useMediaQuery(WIDE_QUERY);
  const route = useApp((s) => s.route);
  const sheetOpen = useApp((s) => s.sheetOpen);
  const selected = useApp((s) => s.selected);
  const saveFailed = useApp((s) => s.saveFailed);
  const busy = useApp((s) => s.busy);
  const [keyPicker, setKeyPicker] = useState(false);
  useTheme();

  // Keep the page in step with the address bar (Back/Forward, shared links).
  useEffect(() => {
    const on = () => actions.syncRoute(window.location.hash);
    window.addEventListener("hashchange", on);
    window.addEventListener("popstate", on);
    return () => {
      window.removeEventListener("hashchange", on);
      window.removeEventListener("popstate", on);
    };
  }, []);

  // Closing the tab mid-recording loses the take: ask first.
  useEffect(() => {
    if (!busy) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = busy;
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [busy]);

  // A chord opened as a phone sheet becomes the side panel on wide screens.
  useEffect(() => {
    if (wide && sheetOpen && (route.section === "library" || (route.section === "explore" && !["barre", "scales"].includes(route.sub)))) actions.setSheet(false);
  }, [wide, sheetOpen, route.section, route.sub]);

  const chordContext = route.section === "library" || (route.section === "explore" && !["barre", "scales"].includes(route.sub));
  const dockVisible = !wide && chordContext && Boolean(selected) && !sheetOpen;
  const showKeyBar = route.section !== "progress" && !(route.section === "explore" && route.sub === "key");

  return (
    <div className={`app${dockVisible ? " has-dock" : ""}`}>
      <a className="skip" href="#main">
        Skip to content
      </a>
      <header className="topbar">
        <a
          className="brand"
          href="#/explore"
          aria-label="Chords in a Key, home"
          onClick={(e) => {
            e.preventDefault();
            actions.navigate({ section: "explore", sub: "key" });
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
        >
          <Logo />
          <span className="brand-text" aria-hidden="true">
            <span className="brand-name">Chords</span>
            <span className="brand-sub">in a Key</span>
          </span>
        </a>
        <SectionNav variant="top" />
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
      <UpdateBanner />
      {showKeyBar && <KeyBar onPick={() => setKeyPicker(true)} compact={route.section === "explore"} />}

      <div className={`layout${wide && chordContext && selected ? "" : " is-single"}`}>
        <main id="main" className="main" tabIndex={-1}>
          {route.section === "library" && <LibraryView wide={wide} />}
          {route.section === "explore" && <ExploreView wide={wide} />}
          {route.section === "practice" && <PracticeView wide={wide} />}
          {route.section === "progress" && <ProgressView />}
          <footer className="footer">
            <p>Standard tuning E A D G B E · Every shape note-checked · Works offline · Your data stays on this device</p>
            <p>Created by Astral Studios LLC</p>
          </footer>
        </main>
        {wide && chordContext && selected && (
          <aside className="aside" aria-label="Chord details">
            <div className="aside-inner">
              <ChordPanel variant="aside" />
            </div>
          </aside>
        )}
      </div>

      {!wide && chordContext && <ChordDock />}
      <SectionNav variant="bottom" />
      {(!wide || !chordContext) && (
        <Sheet open={sheetOpen && Boolean(selected)} onClose={() => actions.setSheet(false)} label={selected ? `${chordName(selected)} chord` : "Chord"}>
          <ChordPanel variant="sheet" />
        </Sheet>
      )}
      <KeyPickerSheet open={keyPicker} onClose={() => setKeyPicker(false)} />
      <SettingsSheet />
    </div>
  );
}

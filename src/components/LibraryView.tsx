import { useCallback, useMemo, useState } from "react";
import { matchesProgress, PROGRESS_FILTERS, type ProgressFilter } from "../state/progress";
import { actions, chordRef, currentKey, useApp } from "../state/store";
import {
  type Chord,
  chordFromId,
  chordId,
  CORE_QUALITIES,
  MORE_QUALITIES,
  parseChordQuery,
  QUALITIES,
  QUALITY_ORDER,
  type QualityId,
} from "../theory/chords";
import { diatonicChords, keyName } from "../theory/keys";
import { commonName, enharmonicAlias, noteName, pcOf } from "../theory/notes";
import { beginnerChoice, voicingsFor } from "../voicings/generate";
import { difficultyWord } from "../voicings/explain";
import { ChordCard } from "./ChordCard";
import { Segmented } from "./Segmented";

function rootChip(pc: number): string {
  const n = commonName(pc);
  const alias = enharmonicAlias(n);
  return alias ? `${noteName(n)}/${noteName(alias)}` : noteName(n);
}

/**
 * The chord library: every root × type, searchable and filterable, with an
 * "in this key" scope. Opening a chord uses the same panel as the key view,
 * so you never leave the page.
 */
export function LibraryView({ wide }: { wide: boolean }) {
  const keyId = useApp((s) => s.data.key);
  const settings = useApp((s) => s.data.settings);
  const progress = useApp((s) => s.data.progress);
  const favorites = useApp((s) => s.data.favorites);
  const recent = useApp((s) => s.data.recent);
  const selected = useApp((s) => s.selected);
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState<"all" | "key">("all");
  const [root, setRoot] = useState<number | null>(null);
  const [types, setTypes] = useState<QualityId[]>([]);
  const [showMore, setShowMore] = useState(false);
  const [filter, setFilter] = useState<ProgressFilter>("all");
  const [shape, setShape] = useState<"any" | "open" | "movable">("any");
  const [level, setLevel] = useState<"any" | "Easy" | "Medium" | "Hard">("any");

  const key = useMemo(() => currentKey(), [keyId]); // eslint-disable-line react-hooks/exhaustive-deps
  const parsed = useMemo(() => parseChordQuery(query), [query]);
  const searching = query.trim().length > 0;

  const results: Chord[] = useMemo(() => {
    let base: Chord[];
    if (scope === "key") {
      // Both triads and sevenths of the key, spelled the key's way.
      const triads = diatonicChords(key, { system: settings.minorSystem, size: "triads" }).map((d) => d.chord);
      const sevenths = diatonicChords(key, { system: settings.minorSystem, size: "sevenths" }).map((d) => d.chord);
      base = [...triads, ...sevenths];
    } else {
      base = [];
      for (let pc = 0; pc < 12; pc++) for (const q of QUALITY_ORDER) base.push({ root: commonName(pc), quality: q });
    }
    const visibleTypes: QualityId[] = types.length ? types : showMore || searching ? [...QUALITY_ORDER] : [...CORE_QUALITIES];
    return base.filter((c) => {
      const id = chordId(c);
      if (searching) {
        if (!parsed) return false;
        if (parsed.root && pcOf(parsed.root) !== pcOf(c.root)) return false;
        if (!parsed.qualities.includes(c.quality)) return false;
      }
      if (root !== null && scope === "all" && pcOf(c.root) !== root) return false;
      if (!visibleTypes.includes(c.quality)) return false;
      if (shape !== "any" || level !== "any") {
        const choice = beginnerChoice(c, "");
        if (!choice.primary) return false;
        if (shape === "open" && !choice.hasOpenShape) return false;
        if (shape === "movable" && !voicingsFor(c).some((v) => v.kind !== "open" && !v.frets.includes(0) && v.stringCount >= 4)) return false;
        if (level !== "any" && difficultyWord(choice.primary.difficulty) !== level) return false;
      }
      return matchesProgress(filter, progress[id], favorites.includes(id), recent.includes(id));
    }).map((c) => {
      // Respell to what was typed ("Db") when the search names a root.
      if (searching && parsed?.root && scope === "all" && Math.abs(parsed.root.acc) <= 1) return { ...c, root: parsed.root };
      return c;
    }).sort((a, b) => {
      if (filter === "recent") return recent.indexOf(chordId(a)) - recent.indexOf(chordId(b));
      if (searching && parsed) return parsed.qualities.indexOf(a.quality) - parsed.qualities.indexOf(b.quality) || pcOf(a.root) - pcOf(b.root);
      return 0;
    });
  }, [scope, key, settings.minorSystem, types, showMore, searching, parsed, root, filter, progress, favorites, recent, shape, level]);

  const counts = useMemo(() => {
    const ids = [...new Set([...Object.keys(progress), ...favorites, ...recent])];
    const out: Partial<Record<ProgressFilter, number>> = {};
    for (const f of PROGRESS_FILTERS) {
      if (f.id === "all" || f.id === "new") continue;
      out[f.id] = ids.filter((id) => matchesProgress(f.id, progress[id], favorites.includes(id), recent.includes(id))).length;
    }
    return out;
  }, [progress, favorites, recent]);

  const open = useCallback((c: Chord) => actions.selectChord(c, { open: !wide, list: results }), [wide, results]);
  const selectedRef = selected ? chordRef(selected) : null;
  const recentChords = recent.map((id) => chordFromId(id)).filter((c): c is Chord => Boolean(c)).slice(0, 8);

  const toggleType = (q: QualityId) => setTypes((t) => (t.includes(q) ? t.filter((x) => x !== q) : [...t, q]));
  const grouped = scope === "all" && !searching && root === null && filter === "all";

  return (
    <div className="library">
      <div className="library-controls card">
        <label className="search">
          <span className="sr-only">Search chords</span>
          <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
            <circle cx="8.5" cy="8.5" r="5.5" fill="none" stroke="currentColor" strokeWidth="1.8" />
            <path d="M13 13l4.5 4.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
          <input
            type="search"
            placeholder="Search: Bm, F#7, Ebmaj7, sus4…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
          />
        </label>
        <Segmented
          label="Which chords"
          value={scope}
          onChange={setScope}
          options={[
            { value: "all", label: "All chords" },
            { value: "key", label: `In ${keyName(key)}` },
          ]}
        />
        {scope === "all" && (
          <div className="chip-row" role="group" aria-label="Root note">
            <button type="button" className="chip" aria-pressed={root === null} onClick={() => setRoot(null)}>
              All roots
            </button>
            {Array.from({ length: 12 }, (_, pc) => (
              <button key={pc} type="button" className="chip" aria-pressed={root === pc} onClick={() => setRoot(root === pc ? null : pc)}>
                {rootChip(pc)}
              </button>
            ))}
          </div>
        )}
        <div className="chip-row" role="group" aria-label="Chord type">
          {(showMore ? QUALITY_ORDER : CORE_QUALITIES).map((q) => (
            <button key={q} type="button" className="chip" aria-pressed={types.includes(q)} onClick={() => toggleType(q)}>
              {q === "maj" ? "Major" : q === "m" ? "Minor" : q === "dim" ? "Dim" : QUALITIES[q].symbol}
            </button>
          ))}
          <button
            type="button"
            className="chip chip-quiet"
            aria-expanded={showMore}
            onClick={() => {
              setShowMore(!showMore);
              if (showMore) setTypes((t) => t.filter((q) => !MORE_QUALITIES.includes(q)));
            }}
          >
            {showMore ? "Fewer types" : `More types +${MORE_QUALITIES.length}`}
          </button>
        </div>
        <div className="control-row wrap">
          <Segmented
            size="sm"
            label="Shape"
            value={shape}
            onChange={setShape}
            options={[
              { value: "any", label: "Any shape" },
              { value: "open", label: "Has an open shape" },
              { value: "movable", label: "Movable shapes", title: "Shapes with no open strings: they slide to any fret" },
            ]}
          />
          <Segmented
            size="sm"
            label="Difficulty of the easiest shape"
            value={level}
            onChange={setLevel}
            options={[
              { value: "any", label: "Any difficulty" },
              { value: "Easy", label: "Easy" },
              { value: "Medium", label: "Medium" },
              { value: "Hard", label: "Hard" },
            ]}
          />
        </div>
        <div className="chip-row" role="group" aria-label="Progress filter">
          {PROGRESS_FILTERS.map((f) => (
            <button key={f.id} type="button" className="chip" aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>
              {f.label}
              {counts[f.id] ? <span className="chip-count">{counts[f.id]}</span> : null}
            </button>
          ))}
        </div>
      </div>

      {recentChords.length > 0 && filter === "all" && !searching && (
        <div className="recent">
          <span className="section-title">Pick up where you left off</span>
          <div className="chip-row">
            {recentChords.map((c) => (
              <button key={chordId(c)} type="button" className="chip" onClick={() => open(c)}>
                {noteName(c.root)}
                {QUALITIES[c.quality].symbol}
              </button>
            ))}
          </div>
        </div>
      )}

      <p className="result-count" aria-live="polite">
        {results.length} chord{results.length === 1 ? "" : "s"}
        {scope === "key" ? ` in ${keyName(key)}` : ""}
        {searching && !parsed ? " — try a chord name like Am or G7" : ""}
      </p>

      {results.length === 0 ? (
        <p className="empty">
          {filter === "favorites"
            ? "No favorites yet. Tap Save on any chord."
            : filter === "all"
              ? "Nothing matches. Try a root plus a type, like “C#m7”."
              : "No chords here yet. Rate chords from their detail view."}
        </p>
      ) : grouped ? (
        Array.from({ length: 12 }, (_, pc) => {
          const group = results.filter((c) => pcOf(c.root) === pc);
          if (!group.length) return null;
          return (
            <section key={pc} className="lib-group" aria-label={`${rootChip(pc)} chords`}>
              <h2 className="section-title">{rootChip(pc)}</h2>
              <div className="chord-grid">
                {group.map((c) => (
                  <ChordCard key={chordRef(c)} chord={c} selected={selectedRef === chordRef(c)} onOpen={open} />
                ))}
              </div>
            </section>
          );
        })
      ) : (
        <div className="chord-grid">
          {results.map((c, i) => {
            const numeral = scope === "key" ? keyNumeral(c, key, settings.minorSystem) : undefined;
            return <ChordCard key={`${chordRef(c)}-${i}`} chord={c} numeral={numeral} selected={selectedRef === chordRef(c)} onOpen={open} />;
          })}
        </div>
      )}
    </div>
  );
}

function keyNumeral(c: Chord, key: ReturnType<typeof currentKey>, system: "natural" | "harmonic"): string | undefined {
  const sizes = ["triads", "sevenths"] as const;
  for (const size of sizes) {
    const hit = diatonicChords(key, { system, size }).find((d) => pcOf(d.chord.root) === pcOf(c.root) && d.chord.quality === c.quality);
    if (hit) return hit.numeral;
  }
  return undefined;
}

import { useMemo, useState } from "react";
import { arpeggiate, playNote, strum } from "../audio/strum";
import { LEVELS, levelLabel } from "../state/progress";
import { actions, chordRef, currentKey, useApp } from "../state/store";
import { type Chord, chordAlias, chordId, chordName, chordTones, QUALITIES } from "../theory/chords";
import { diatonicChords, keyName, scaleFor } from "../theory/keys";
import { mod12, noteName, pcOf } from "../theory/notes";
import { midiAt, TUNING } from "../voicings/guitar";
import { beginnerChoice, chordTonePositions, type Voicing, voicingsFor } from "../voicings/generate";
import { INVERSION_LABEL } from "../voicings/validate";
import { voicingRelation } from "../voicings/explain";
import { qualityClass } from "./ChordCard";
import { ChordDiagram } from "./ChordDiagram";
import { Fretboard, type NeckMark, toneKind } from "./Fretboard";
import { Segmented } from "./Segmented";

const INTERVAL_NAMES: Record<number, string> = { 2: "major 2nd", 3: "minor 3rd", 4: "major 3rd", 5: "4th" };
const FINGER_NAMES = ["", "index", "middle", "ring", "little"];

export function voicingMidis(v: Voicing): number[] {
  return v.frets.flatMap((f, s) => (f === null ? [] : [midiAt(s, f)]));
}

function stringsSummary(v: Voicing): string {
  const played = v.frets.map((f, s) => (f === null ? null : TUNING[s].number)).filter((n): n is number => n !== null);
  const muted = v.frets.map((f, s) => (f === null ? TUNING[s].number : null)).filter((n): n is number => n !== null);
  const range = played.length === 6 ? "all six strings" : `strings ${Math.max(...played)}–${Math.min(...played)}`;
  const contiguous = Math.max(...played) - Math.min(...played) + 1 === played.length;
  const playText = contiguous ? `Play ${range}` : `Play strings ${played.sort((a, b) => b - a).join(", ")}`;
  if (!muted.length) return `${playText}.`;
  return `${playText}; mute ${muted.length === 1 ? "string" : "strings"} ${muted.sort((a, b) => b - a).join(", ")}.`;
}

function barreSummary(v: Voicing): string | null {
  if (!v.barres.length) return null;
  return v.barres
    .map((b) => {
      const span = b.to - b.from + 1;
      const what = span >= 5 ? "barre" : "small barre";
      return `${FINGER_NAMES[b.finger]} finger ${what} across ${span} strings at fret ${b.fret}`;
    })
    .join("; ")
    .replace(/^./, (c) => c.toUpperCase());
}

/** Short caption for a shape thumbnail. */
function thumbCaption(v: Voicing): string {
  const where = v.frets.includes(0) && v.baseFret <= 3 ? "open" : `fret ${v.baseFret}`;
  switch (v.kind) {
    case "open":
      return "Open";
    case "barre":
      return `Barre · ${v.baseFret}`;
    case "partial":
      return `${v.stringCount} strings · ${v.baseFret}`;
    case "triad":
      return `${v.inversion === "root" ? "Root" : v.inversion === "first" ? "1st inv" : v.inversion === "second" ? "2nd inv" : "Triad"} · ${where}`;
    case "power":
      return v.frets.includes(0) ? "Open" : `Fret ${v.baseFret}`;
    default:
      return v.family === "D" || v.family === "C" || v.family === "G" ? `${v.family} shape · ${v.baseFret}` : `Fret ${v.baseFret}`;
  }
}

function difficultyWord(d: number): string {
  return d <= 2 ? "Easy" : d === 3 ? "Medium" : "Hard";
}

interface Props {
  variant: "aside" | "sheet";
}

export function ChordPanel({ variant }: Props) {
  const selected = useApp((s) => s.selected);
  if (!selected) {
    return (
      <div className="panel-empty">
        <p className="panel-empty-title">Pick a chord</p>
        <p>Tap any chord to see how to play it, hear it, and track how well you know it.</p>
      </div>
    );
  }
  return <ChordPanelBody chord={selected} variant={variant} />;
}

function ChordPanelBody({ chord, variant }: { chord: Chord; variant: Props["variant"] }) {
  const id = chordId(chord);
  const name = chordName(chord);
  const settings = useApp((s) => s.data.settings);
  const rating = useApp((s) => s.data.progress[id]);
  const favorite = useApp((s) => s.data.favorites.includes(id));
  const selectedVoicingId = useApp((s) => s.selectedVoicing);
  const browseList = useApp((s) => s.browseList);
  const keyId = useApp((s) => s.data.key);
  const preferredId = useApp((s) => s.data.preferredVoicings[chordId(chord)] ?? null);
  const [group, setGroup] = useState<"full" | "triads">("full");
  const [neckView, setNeckView] = useState<"shape" | "arpeggio">("shape");

  const key = currentKey();
  const inKey = useMemo(() => {
    const list = diatonicChords(key, { system: settings.minorSystem, size: settings.chordSize });
    return list.find((d) => pcOf(d.chord.root) === pcOf(chord.root) && d.chord.quality === chord.quality) ?? null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keyId, settings.minorSystem, settings.chordSize, chord]);

  const all = voicingsFor(chord);
  const choice = beginnerChoice(chord, name);
  const beginnerSet = choice.primary ? [choice.primary, ...choice.alternates] : [];
  const pool = settings.positions === "beginner" ? beginnerSet : all;
  const voicing = pool.find((v) => v.id === selectedVoicingId) ?? all.find((v) => v.id === selectedVoicingId) ?? pool[0] ?? null;
  const fullShapes = all.filter((v) => v.kind !== "triad");
  const triads = all.filter((v) => v.kind === "triad");
  const visibleGroup = voicing?.kind === "triad" ? "triads" : group;
  const strip = settings.positions === "all" ? (visibleGroup === "triads" ? triads : fullShapes) : beginnerSet;
  const shapeRating = useApp((s) => (voicing ? s.data.shapeProgress[voicing.id] : undefined));

  const tones = chordTones(chord);
  const q = QUALITIES[chord.quality];
  const alias = chordAlias(chord);
  const browseIndex = browseList.findIndex((c) => chordRef(c) === chordRef(chord));

  const step = (delta: number) => {
    if (browseIndex < 0 || !browseList.length) return;
    const next = browseList[(browseIndex + delta + browseList.length) % browseList.length];
    actions.selectChord(next);
  };

  const pickVoicing = (v: Voicing) => {
    actions.selectVoicing(v.id);
    if (v.kind === "triad") setGroup("triads");
    else setGroup("full");
  };

  const pagerList = settings.positions === "all" ? all : beginnerSet;
  const pagerIndex = voicing ? pagerList.findIndex((v) => v.id === voicing.id) : -1;
  const page = (delta: number) => {
    if (!pagerList.length) return;
    const next = pagerList[(pagerIndex + delta + pagerList.length) % pagerList.length];
    pickVoicing(next);
  };

  // Scale context for the arpeggio view, only when the chord belongs to the current key.
  const scalePcs = useMemo(
    () => (inKey ? scaleFor(key, key.mode === "minor" ? settings.minorSystem : "natural").map(pcOf) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [inKey, keyId, settings.minorSystem],
  );

  // Fretboard. Shape view: the chosen shape in full color, other chord tones as ghosts.
  // Arpeggio view: every chord tone up to fret 15, colored by its role, with the key's scale faint behind.
  const marks: NeckMark[] = useMemo(() => {
    const out: NeckMark[] = [];
    const used = new Set<string>();
    if (neckView === "arpeggio") {
      const tonePcs = new Set(chordTones(chord).map((t) => t.pc));
      for (const p of chordTonePositions(chord, 15)) {
        out.push({
          string: p.string,
          fret: p.fret,
          label: settings.neckLabels === "degrees" ? p.degree : noteName(p.note),
          kind: toneKind(p.degree),
          title: `${noteName(p.note)} (${p.degree})`,
        });
      }
      if (scalePcs) {
        for (let string = 0; string < 6; string++) {
          for (let fret = 0; fret <= 15; fret++) {
            const pc = mod12(TUNING[string].midi + fret);
            if (scalePcs.includes(pc) && !tonePcs.has(pc)) out.push({ string, fret, label: "", kind: "scale-ghost" });
          }
        }
      }
      return out;
    }
    if (voicing) {
      for (const n of voicing.notes) {
        used.add(`${n.string}-${n.fret}`);
        out.push({
          string: n.string,
          fret: n.fret,
          label: settings.neckLabels === "degrees" ? n.tone.degree : noteName(n.tone.note),
          kind: n.tone.degree === "1" ? "root" : "tone",
          title: `${noteName(n.tone.note)} (${n.tone.degree})`,
        });
      }
    }
    for (const p of chordTonePositions(chord, 15)) {
      if (used.has(`${p.string}-${p.fret}`)) continue;
      out.push({ string: p.string, fret: p.fret, label: "", kind: p.degree === "1" ? "ghost-root" : "ghost", title: `${noteName(p.note)} (${p.degree})` });
    }
    return out;
  }, [voicing, chord, settings.neckLabels, neckView, scalePcs]);

  const range: [number, number] | null = voicing
    ? (() => {
        const fretted = voicing.frets.filter((f): f is number => f !== null && f > 0);
        const hasOpen = voicing.frets.includes(0);
        const lo = hasOpen || !fretted.length ? 0 : Math.min(...fretted);
        const hi = fretted.length ? Math.max(...fretted) : 0;
        return [lo, Math.max(hi, lo)];
      })()
    : null;

  const tapNeck = (string: number, fret: number) => {
    const candidates = (settings.positions === "all" ? all : beginnerSet).filter((v) => v.frets[string] === fret);
    const near = candidates.length
      ? candidates
      : (settings.positions === "all" ? all : beginnerSet).filter((v) => {
          const fr = v.frets.filter((f): f is number => f !== null);
          return fret >= Math.min(...fr) - 1 && fret <= Math.max(...fr) + 1;
        });
    const best = near.sort((a, b) => (a.kind === "triad" ? 1 : 0) - (b.kind === "triad" ? 1 : 0) || a.difficulty - b.difficulty)[0];
    if (best) pickVoicing(best);
  };

  const play = () => {
    if (voicing) strum(voicingMidis(voicing));
  };

  return (
    <article className={`chord-panel is-${variant} ${qualityClass(chord)}`} aria-label={`${name} chord`}>
      <header className="cp-head">
        {browseList.length > 1 && browseIndex >= 0 && (
          <button type="button" className="icon-btn" aria-label="Previous chord" onClick={() => step(-1)}>
            ‹
          </button>
        )}
        <div className="cp-title">
          <div className="cp-eyebrow">
            {inKey ? (
              <>
                <span className="cp-numeral">{inKey.numeral}</span>
                <span>in {keyName(key)} · {inKey.function}</span>
              </>
            ) : (
              <span>Not in {keyName(key)}</span>
            )}
          </div>
          <h2 className="cp-name">
            {name}
            {alias && <span className="cp-alias"> = {chordName(alias)}</span>}
          </h2>
          <span className="quality-pill">{q.name}</span>
        </div>
        {browseList.length > 1 && browseIndex >= 0 && (
          <button type="button" className="icon-btn" aria-label="Next chord" onClick={() => step(1)}>
            ›
          </button>
        )}
      </header>

      <div className="cp-actions">
        {settings.sound && (
          <button type="button" className="btn btn-primary" onClick={play} disabled={!voicing}>
            <span aria-hidden="true">▶</span> Play
          </button>
        )}
        <button
          type="button"
          className={`btn${favorite ? " is-on" : ""}`}
          aria-pressed={favorite}
          onClick={() => actions.toggleFavorite(id)}
        >
          <span aria-hidden="true">{favorite ? "★" : "☆"}</span> {favorite ? "Saved" : "Save"}
        </button>
        <Segmented
          label="Which shapes to show"
          size="sm"
          className="cp-mode"
          value={settings.positions}
          onChange={(positions) => actions.updateSettings({ positions })}
          options={[
            { value: "beginner", label: "Beginner" },
            { value: "all", label: "All positions" },
          ]}
        />
      </div>

      <section className="cp-shape" aria-label="Chord shape">
        {voicing ? (
          <>
            <div className="cp-diagram-row">
              {pagerList.length > 1 && (
                <button type="button" className="icon-btn pager" aria-label="Previous shape" onClick={() => page(-1)}>
                  ‹
                </button>
              )}
              <div className="cp-diagram">
                <ChordDiagram
                  voicing={voicing}
                  size="full"
                  onStringTap={settings.sound ? (s) => playNote(midiAt(s, voicing.frets[s] ?? 0)) : undefined}
                />
              </div>
              {pagerList.length > 1 && (
                <button type="button" className="icon-btn pager" aria-label="Next shape" onClick={() => page(1)}>
                  ›
                </button>
              )}
            </div>
            <div className="cp-shape-info">
              <p className="cp-shape-label">
                {voicing.label}
                {pagerList.length > 1 && (
                  <span className="cp-count">
                    {" "}
                    · {pagerIndex + 1} of {pagerList.length}
                  </span>
                )}
              </p>
              <p className="cp-tags">
                <span className={`tag diff-${difficultyWord(voicing.difficulty).toLowerCase()}`}>{difficultyWord(voicing.difficulty)}</span>
                <span className="tag">
                  {voicing.inversion === "root"
                    ? INVERSION_LABEL.root
                    : `${INVERSION_LABEL[voicing.inversion]} · ${noteName(voicing.bass.note)} in bass`}
                </span>
                <span className="tag">{voicing.complete ? (voicing.kind === "triad" ? "Triad" : "Full chord") : `No ${voicing.omitted.join(", ")}`}</span>
                {voicing.baseFret > 1 && voicing.kind !== "open" && <span className="tag">Fret {voicing.baseFret}</span>}
              </p>
              <p className="cp-how">{stringsSummary(voicing)}</p>
              {barreSummary(voicing) && <p className="cp-how">{barreSummary(voicing)}.</p>}
              {voicing.inversion !== "root" && (
                <p className="cp-how muted">
                  Written {name}/{noteName(voicing.bass.note)}: same chord, with the {voicing.bass.degree === "5" ? "5th" : voicing.bass.degree === "♭3" || voicing.bass.degree === "3" ? "3rd" : voicing.bass.degree} as the lowest note.
                </p>
              )}
              <p className="cp-how muted">{voicingRelation(voicing)}</p>
              <div className="cp-fingering">
                {preferredId === voicing.id ? (
                  <>
                    <span className="tag is-pref">✓ My fingering for {name}</span>
                    <button type="button" className="link-btn" onClick={() => actions.setPreferredVoicing(id, null)}>
                      Reset
                    </button>
                  </>
                ) : (
                  <button type="button" className="btn btn-sm" onClick={() => actions.setPreferredVoicing(id, voicing.id)} title="Practice sessions and Jam Studio will use this shape">
                    Use as my fingering
                  </button>
                )}
                <button type="button" className="btn btn-sm" onClick={() => actions.startExercise({ kind: "chord", chord: chordRef(chord), voicing: voicing.id, key: keyId })}>
                  Practice this
                </button>
              </div>
            </div>
          </>
        ) : (
          <p className="notice">No verified shape for this chord yet. A missing diagram is better than a wrong one.</p>
        )}
        {settings.positions === "beginner" && choice.note && <p className="notice">{choice.note}</p>}
        {settings.positions === "beginner" && chord.quality === "dim" && (
          <p className="cp-how muted">Diminished chords show up less often than the other six. It's fine to learn this one later.</p>
        )}
      </section>

      {strip.length > 1 && (
        <section className="cp-strip-wrap" aria-label={settings.positions === "all" ? "All positions" : "Shapes to try"}>
          {settings.positions === "all" && (
            <Segmented
              label="Shape type"
              size="sm"
              value={visibleGroup}
              onChange={(g) => {
                setGroup(g);
                const first = (g === "triads" ? triads : fullShapes)[0];
                if (first) actions.selectVoicing(first.id);
              }}
              options={[
                { value: "full", label: `Chord shapes · ${fullShapes.length}` },
                { value: "triads", label: `Triads · ${triads.length}` },
              ]}
            />
          )}
          <div className="cp-strip">
            {strip.map((v) => (
              <button
                key={v.id}
                type="button"
                className={`thumb${voicing && v.id === voicing.id ? " is-active" : ""}`}
                aria-pressed={voicing ? v.id === voicing.id : false}
                aria-label={`${v.label}, ${v.baseFret > 1 || !v.frets.includes(0) ? `fret ${v.baseFret}` : "open position"}`}
                onClick={() => pickVoicing(v)}
              >
                <ChordDiagram voicing={v} />
                <span className="thumb-label">{settings.positions === "beginner" ? choice.roles[v.id] ?? "Also try" : thumbCaption(v)}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      <section className="cp-neck" aria-label="Where it sits on the neck">
        <div className="section-row">
          <Segmented
            label="What the neck shows"
            size="sm"
            value={neckView}
            onChange={setNeckView}
            options={[
              { value: "shape", label: "This shape" },
              { value: "arpeggio", label: "Arpeggio" },
            ]}
          />
          <Segmented
            label="Neck labels"
            size="sm"
            value={settings.neckLabels}
            onChange={(neckLabels) => actions.updateSettings({ neckLabels })}
            options={[
              { value: "notes", label: "Notes" },
              { value: "degrees", label: "1 3 5" },
            ]}
          />
        </div>
        <Fretboard
          marks={marks}
          range={range}
          muted={voicing ? voicing.frets.flatMap((f, s) => (f === null ? [s] : [])) : []}
          onTap={tapNeck}
          minFretWidth={19}
          focusFret={voicing?.baseFret}
          ariaLabel={
            neckView === "arpeggio"
              ? `${name} arpeggio: every ${tones.map((t) => noteName(t.note)).join(", ")} up to fret 15.`
              : `${name} on a 15-fret neck. Highlighted: ${voicing ? voicing.label : "none"}. Faint dots are the other places each chord tone appears.`
          }
        />
        {neckView === "arpeggio" ? (
          <>
            <p className="dots-legend">
              <span><i className="is-root" /> root {noteName(tones[0].note)}</span>
              {tones.slice(1).map((t) => (
                <span key={t.degree}>
                  <i className={`is-${toneKind(t.degree)}`} /> {t.degree} {noteName(t.note)}
                </span>
              ))}
              {scalePcs && (
                <span>
                  <i className="is-scale-ghost" /> rest of {keyName(key)}
                </span>
              )}
            </p>
            <div className="arp-help">
              <p className="cp-how muted">
                An arpeggio is the chord played one note at a time. Every colored dot is a {name} note; the shaded box is the shape you
                picked, so start there and the arpeggio is right under your fingers.
              </p>
              {settings.sound && voicing && (
                <button type="button" className="btn" onClick={() => arpeggiate(voicingMidis(voicing))}>
                  <span aria-hidden="true">▶</span> Hear it
                </button>
              )}
            </div>
          </>
        ) : (
          <p className="cp-how muted">Faint dots show every other {name} note up to fret 15. Tap the neck to jump to the shape there.</p>
        )}
      </section>

      <section className="cp-why" aria-label={`Why ${name} is ${q.name}`}>
        <h3 className="section-title">Why it’s {q.name}</h3>
        <ol className="tone-row">
          {tones.map((t) => (
            <li key={t.degree} className={t.degree === "1" ? "is-root" : ""}>
              <span className="tone-note">{noteName(t.note)}</span>
              <span className="tone-degree">{t.degree}</span>
            </li>
          ))}
        </ol>
        {inKey ? (
          <p className="cp-how">
            Start on {noteName(chord.root)} in the {keyName(key)} scale and stack every other note:{" "}
            {inKey.notes.map((n) => noteName(n)).join("–")}.{" "}
            {inKey.stack.slice(0, 2).map((s, i) => (
              <span key={i}>
                {i === 0 ? "" : ", then "}
                {noteName(inKey.notes[i])}→{noteName(inKey.notes[i + 1])} is a {INTERVAL_NAMES[s] ?? `${s} half steps`} ({s} half steps)
              </span>
            ))}
            .
          </p>
        ) : null}
        <p className="cp-how">{q.blurb}</p>
      </section>

      <section className="cp-progress" aria-label="Your progress">
        <div className="section-row">
          <h3 className="section-title">How well do you know {name}?</h3>
          {rating ? (
            <button type="button" className="link" onClick={() => actions.rate(id, null)}>
              Clear
            </button>
          ) : null}
        </div>
        <RatingSlider label={`${name} proficiency`} value={rating} onChange={(v) => actions.rate(id, v)} />
        {settings.shapeRatings && voicing && (
          <div className="shape-rating">
            <p className="cp-how">This shape only ({voicing.label}{voicing.baseFret > 1 ? `, fret ${voicing.baseFret}` : ""})</p>
            <RatingSlider label={`${voicing.label} proficiency`} value={shapeRating} onChange={(v) => actions.rateShape(voicing.id, v)} compact />
          </div>
        )}
        <label className="check">
          <input type="checkbox" checked={settings.shapeRatings} onChange={(e) => actions.updateSettings({ shapeRatings: e.target.checked })} />
          Rate each shape separately
        </label>
      </section>
    </article>
  );
}

function RatingSlider({
  label,
  value,
  onChange,
  compact,
}: {
  label: string;
  value: number | undefined;
  onChange: (value: number) => void;
  compact?: boolean;
}) {
  const shown = value ?? 1;
  return (
    <div className={`rating${value ? "" : " is-unrated"}${compact ? " is-compact" : ""}`}>
      <input
        type="range"
        min={1}
        max={5}
        step={1}
        value={shown}
        aria-label={label}
        aria-valuetext={value ? `${value} of 5, ${levelLabel(value)}` : "Not rated yet"}
        onChange={(e) => onChange(Number(e.target.value))}
        onClick={() => {
          if (!value) onChange(shown);
        }}
        style={{ ["--fill" as string]: `${((shown - 1) / 4) * 100}%` }}
      />
      <div className="rating-scale" aria-hidden="true">
        {LEVELS.map((l) => (
          <button key={l.value} type="button" tabIndex={-1} className={value === l.value ? "is-on" : ""} onClick={() => onChange(l.value)}>
            {l.label}
          </button>
        ))}
      </div>
      <p className="rating-now">{value ? `${value}/5 · ${levelLabel(value)}` : "Not rated yet. Slide or tap a level."}</p>
    </div>
  );
}

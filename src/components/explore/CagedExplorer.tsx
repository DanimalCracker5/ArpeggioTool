import { useMemo, useState } from "react";
import { strum } from "../../audio/strum";
import { actions, chordRef, currentKey, useApp } from "../../state/store";
import { arpeggioNotes } from "../../theory/arpeggio";
import { CAGED_ORDER, type CagedForm, cagedFormSet, type CagedLetter, patternForForm } from "../../theory/caged";
import { type Chord, chordName, chordTones } from "../../theory/chords";
import { spellerFor } from "../../theory/fretboard";
import { diatonicChords, keyName } from "../../theory/keys";
import { commonName, noteName, noteId, pcOf } from "../../theory/notes";
import { fullScaleOnNeck } from "../../theory/scalePatterns";
import { type Scale, scaleName } from "../../theory/scales";
import { qualityClass } from "../ChordCard";
import { ChordDiagram } from "../ChordDiagram";
import { voicingMidis } from "../ChordPanel";
import { Fretboard, type NeckMark, toneKind } from "../Fretboard";

type Overlay = "grip" | "roots" | "arpeggio" | "pentatonic" | "scale";

const OVERLAYS: { id: Overlay; label: string }[] = [
  { id: "grip", label: "Chord fingering" },
  { id: "roots", label: "Root notes" },
  { id: "arpeggio", label: "Arpeggio notes" },
  { id: "pentatonic", label: "Pentatonic" },
  { id: "scale", label: "Full scale" },
];

const OPEN_NAME: Record<CagedLetter, string> = { C: "C", A: "A", G: "G", E: "E", D: "D" };
const PRACTICALITY: Record<CagedForm["practicality"], string> = { full: "Practical grip", partial: "Partial grip", outline: "Outline only" };

export function CagedExplorer() {
  const keyId = useApp((s) => s.data.key);
  const sound = useApp((s) => s.data.settings.sound);
  const key = useMemo(() => currentKey(), [keyId]); // eslint-disable-line react-hooks/exhaustive-deps
  const keyChords = useMemo(() => diatonicChords(key).filter((d) => d.chord.quality === "maj" || d.chord.quality === "m"), [key]);
  const [chord, setChord] = useState<Chord>(keyChords[0].chord);
  const [lastKey, setLastKey] = useState(keyId);
  if (lastKey !== keyId) {
    setLastKey(keyId);
    setChord(keyChords[0].chord);
  }
  const [letter, setLetter] = useState<CagedLetter | "all">("E");
  const [overlays, setOverlays] = useState<Set<Overlay>>(new Set(["grip", "roots"]));
  const toggle = (o: Overlay) => {
    const next = new Set(overlays);
    if (next.has(o)) next.delete(o);
    else next.add(o);
    setOverlays(next);
  };

  const minor = chord.quality === "m";
  const forms = useMemo(() => cagedFormSet(chord), [chord]);
  const form = letter === "all" ? null : forms.find((f) => f.letter === letter) ?? null;
  const match = form ? patternForForm(form, chord) : null;
  const inKey = keyChords.find((d) => pcOf(d.chord.root) === pcOf(chord.root) && d.chord.quality === chord.quality);
  const pentatonic: Scale = { root: chord.root, type: minor ? "minorPentatonic" : "majorPentatonic" };
  const fullScale: Scale = inKey ? { root: key.tonic, type: key.mode === "major" ? "major" : "naturalMinor" } : { root: chord.root, type: minor ? "naturalMinor" : "major" };
  const speller = spellerFor(inKey ? key : null);
  const tones = chordTones(chord);

  const from = form ? Math.max(0, form.from - 1) : 0;
  const to = form ? Math.min(15, Math.max(form.to + 1, from + 4)) : 15;

  const marks = useMemo(() => {
    const cells = new Map<string, { m: NeckMark; rank: number }>();
    const put = (m: NeckMark, rank: number) => {
      const k = `${m.string}-${m.fret}`;
      const prev = cells.get(k);
      if (!prev || prev.rank < rank) cells.set(k, { m, rank });
    };
    const scope = form ? [form] : forms;
    const inRegion = (fret: number) => scope.some((f) => fret >= Math.max(0, f.from - 1) && fret <= f.to + 1);
    if (overlays.has("scale")) {
      for (const n of fullScaleOnNeck(fullScale, from, to)) if (inRegion(n.fret)) put({ string: n.string, fret: n.fret, label: "", kind: "scale-ghost", title: `${noteName(speller(n.pc))} (${scaleName(fullScale)})` }, 1);
    }
    if (overlays.has("pentatonic")) {
      for (const n of fullScaleOnNeck(pentatonic, from, to))
        if (inRegion(n.fret)) put({ string: n.string, fret: n.fret, label: noteName(speller(n.pc)), kind: n.isRoot ? "root" : "scale", title: `${noteName(speller(n.pc))} (${scaleName(pentatonic)})` }, 2);
    }
    if (overlays.has("arpeggio")) {
      for (const n of arpeggioNotes(chord, from, to))
        if (inRegion(n.fret)) put({ string: n.string, fret: n.fret, label: n.tone.degree === "1" ? "R" : n.tone.degree, kind: toneKind(n.tone.degree), title: `${noteName(n.tone.note)} (${n.tone.degree})` }, 3);
    }
    if (overlays.has("roots")) {
      for (const n of arpeggioNotes(chord, from, to)) if (n.role === "root" && inRegion(n.fret)) put({ string: n.string, fret: n.fret, label: noteName(chord.root), kind: "root", title: `Root ${noteName(chord.root)}` }, 4);
    }
    if (overlays.has("grip")) {
      for (const f of scope) {
        f.frets.forEach((fret, s) => {
          if (fret === null) return;
          const finger = f.voicing?.fingers[s];
          const tone = tones.find((t) => t.pc === (pcOfString(s) + fret) % 12);
          put(
            {
              string: s,
              fret,
              label: tone?.degree === "1" ? noteName(chord.root) : finger ? String(finger) : tone?.degree ?? "",
              kind: tone?.degree === "1" ? "root" : "tone",
              title: `${f.letter} form: ${tone ? noteName(tone.note) : ""}${finger ? `, finger ${finger}` : ""}`,
              sub: form ? undefined : f.letter,
              selected: true,
            },
            5,
          );
        });
      }
    }
    return [...cells.values()].map((c) => c.m);
  }, [form, forms, overlays, chord, from, to, fullScale, pentatonic, speller, tones]);

  return (
    <div className="explorer caged-explorer">
      <header className="explorer-head">
        <h1 className="explorer-title">CAGED: {chordName(chord)} up the neck</h1>
        <p className="tool-lead">
          Every major chord can be played with the shapes of the five open chords you may already know: C, A, G, E and D. Moving up the neck
          they always come in that order, and each one hands off to the next.
        </p>
        <details className="explain">
          <summary>New to CAGED? Start here</summary>
          <p>
            1. Learn the <strong>E</strong> and <strong>A</strong> forms first: they are the barre chords (root on the 6th and 5th strings).
          </p>
          <p>2. Add the <strong>D</strong> form on the top four strings, then <strong>C</strong> and <strong>G</strong>, which are mostly used in parts.</p>
          <p>
            3. Turn on “Arpeggio notes” and “Pentatonic” to see the notes around each shape. That’s where you can add a melody between strums.
          </p>
          <p>
            Minor chords: the Em, Am and Dm shapes move up as practical grips. The C-minor form is an awkward partial grip and the G-minor form
            isn’t a playable chord at all, only a map of where the chord’s notes are. This page labels each one honestly.
          </p>
        </details>
      </header>

      <div className="explorer-controls">
        <div className="chip-row" role="group" aria-label={`Chords in ${keyName(key)}`}>
          {keyChords.map((d) => (
            <button key={d.degree} type="button" className={`chip ${qualityClass(d.chord)}`} aria-pressed={chordRef(d.chord) === chordRef(chord)} onClick={() => setChord(d.chord)}>
              {chordName(d.chord)} <small>{d.numeral}</small>
            </button>
          ))}
          <label className="select">
            <span className="sr-only">Other chord</span>
            <select
              value=""
              onChange={(e) => {
                const [pc, q] = e.target.value.split(":");
                if (pc) setChord({ root: commonName(Number(pc)), quality: q as "maj" | "m" });
              }}
            >
              <option value="">Other chord…</option>
              {Array.from({ length: 12 }, (_, pc) =>
                (["maj", "m"] as const).map((q) => (
                  <option key={`${pc}${q}`} value={`${pc}:${q}`}>
                    {noteName(commonName(pc))}
                    {q === "m" ? "m" : ""}
                  </option>
                )),
              )}
            </select>
          </label>
        </div>
        <div className="chip-row" role="group" aria-label="CAGED form">
          {CAGED_ORDER.map((l) => {
            const f = forms.find((x) => x.letter === l);
            return (
              <button key={l} type="button" className="chip chip-round" aria-pressed={letter === l} aria-label={`${l} form`} onClick={() => setLetter(l)} title={f ? PRACTICALITY[f.practicality] : undefined}>
                {l}
                {f && f.practicality !== "full" ? <small>*</small> : null}
              </button>
            );
          })}
          <button type="button" className="chip" aria-pressed={letter === "all"} onClick={() => setLetter("all")}>
            All five
          </button>
        </div>
        <div className="chip-row" role="group" aria-label="Overlays">
          {OVERLAYS.map((o) => (
            <button key={o.id} type="button" className="chip" aria-pressed={overlays.has(o.id)} onClick={() => toggle(o.id)}>
              {o.label}
            </button>
          ))}
        </div>
      </div>

      <div className="card neck-card">
        <Fretboard
          marks={marks}
          from={from}
          frets={to}
          minFretWidth={form ? 44 : 30}
          ariaLabel={`${chordName(chord)} ${form ? `${form.letter} form at frets ${form.from}–${form.to}` : "all five CAGED forms"}.`}
        />
        <p className="dots-legend">
          <span>
            <i className="is-root" /> root
          </span>
          {overlays.has("grip") && (
            <span>
              <i className="is-tone" /> chord shape (finger numbers)
            </span>
          )}
          {overlays.has("arpeggio") && (
            <span>
              <i className="is-third" /> 3rd <i className="is-fifth" /> 5th
            </span>
          )}
          {overlays.has("pentatonic") && (
            <span>
              <i className="is-scale" /> {scaleName(pentatonic)}
            </span>
          )}
          {overlays.has("scale") && (
            <span>
              <i className="is-scale-ghost" /> {scaleName(fullScale)}
            </span>
          )}
        </p>
      </div>

      {form ? (
        <article className={`card caged-card ${qualityClass(chord)}`}>
          <div className="caged-card-head">
            <div>
              <p className="cp-eyebrow">
                {form.letter} form{minor ? " (minor)" : ""} · <span className={`tag prac-${form.practicality}`}>{PRACTICALITY[form.practicality]}</span>
              </p>
              <h2 className="cp-name">
                {chordName(chord)} <small>frets {form.from}–{form.to}</small>
              </h2>
            </div>
            {form.voicing && <ChordDiagram voicing={form.voicing} />}
          </div>
          <p className="cp-how">
            {form.rootFret === 0 || form.from === 0
              ? `At the nut this is just the open ${OPEN_NAME[form.letter]}${minor ? "m" : ""} chord shape.`
              : `The open ${OPEN_NAME[form.letter]}${minor ? "m" : ""} chord shape moved up so its root (${noteName(chord.root)}) lands on the ${
                  ["6th", "5th", "4th"][form.rootString]
                } string, fret ${form.rootFret}.`}{" "}
            {form.note}
          </p>
          {match && (
            <p className="cp-how">
              {match.inside === match.total ? (
                <>
                  All {match.total} notes of this shape sit inside <strong>{scaleName(pentatonic)} Pattern {match.pattern + 1}</strong> (frets{" "}
                  {match.from}–{match.to}). Turn on “Pentatonic” to see the notes you can add between strums.
                </>
              ) : (
                <>
                  Closest scale box: <strong>{scaleName(pentatonic)} Pattern {match.pattern + 1}</strong>, which contains {match.inside} of this
                  shape’s {match.total} notes. The rest are the chord’s 3rd{minor ? "" : " (not in the pentatonic box here)"} or sit just outside
                  the box.
                </>
              )}
            </p>
          )}
          <div className="btn-row">
            {sound && form.voicing && (
              <button type="button" className="btn btn-primary" onClick={() => strum(voicingMidis(form.voicing!))}>
                <span aria-hidden="true">▶</span> Play
              </button>
            )}
            <button type="button" className="btn" onClick={() => actions.startExercise({ kind: "caged", root: noteId(chord.root), quality: chord.quality, form: form.letter, key: keyId })}>
              Practice this form
            </button>
          </div>
        </article>
      ) : (
        <section className="card caged-all">
          <h2 className="section-title">The five forms of {chordName(chord)}</h2>
          <ol className="caged-row">
            {forms.map((f) => (
              <li key={f.letter}>
                <button type="button" className="thumb" onClick={() => setLetter(f.letter)} aria-label={`${f.letter} form, frets ${f.from} to ${f.to}`}>
                  {f.voicing ? <ChordDiagram voicing={f.voicing} /> : <span className="capo-none">Outline only</span>}
                  <span className="thumb-label">
                    {f.letter} · fret {f.from}
                  </span>
                </button>
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}

const OPEN_PC = [4, 9, 2, 7, 11, 4];
function pcOfString(s: number): number {
  return OPEN_PC[s];
}

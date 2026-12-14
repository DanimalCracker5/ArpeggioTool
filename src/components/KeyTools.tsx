import { useMemo, useState } from "react";
import { arpeggiate, playSequence, strum } from "../audio/strum";
import { actions, chordRef, useApp } from "../state/store";
import { capoOption, MAX_CAPO, recommendCapo } from "../theory/capo";
import { type Chord, chordName, chordTones } from "../theory/chords";
import { type DiatonicChord, type KeyRef, keyName, scaleFor } from "../theory/keys";
import { commonName, noteName, parseNote, pcOf } from "../theory/notes";
import { powerChordKeys, powerPositions, powerRootAt } from "../theory/power";
import { progressionsFor } from "../theory/progressions";
import { diatonicKind, pentatonicKind, scaleNotesOnNeck } from "../theory/neck";
import { PATTERN_COUNT, pentatonicSteps, placePattern } from "../theory/scalePatterns";
import { beginnerChoice, voicingsFor } from "../voicings/generate";
import { qualityClass } from "./ChordCard";
import { ChordDiagram } from "./ChordDiagram";
import { voicingMidis } from "./ChordPanel";
import { BarreTool } from "./BarreTool";
import { CagedTool } from "./CagedTool";
import { Fretboard, type NeckMark, toneKind } from "./Fretboard";
import { PracticeTool } from "./PracticeTool";
import { ScaleExplorer } from "./ScaleExplorer";
import { Segmented } from "./Segmented";

type ToolTab = "progressions" | "scale" | "capo" | "power" | "barre" | "scales" | "caged" | "practice";

interface Props {
  keyRef: KeyRef;
  chords: DiatonicChord[];
  wide: boolean;
}

export function KeyTools({ keyRef, chords, wide }: Props) {
  const [tab, setTab] = useState<ToolTab>("scale");
  return (
    <section className="tools card" aria-label="Practice tools">
      <div className="tools-tabs" role="tablist" aria-label="Practice tools">
        {(
          [
            ["scale", "Arpeggios"],
            ["barre", "Barre"],
            ["scales", "Scales"],
            ["caged", "CAGED"],
            ["practice", "Practice"],
            ["progressions", "Progressions"],
            ["capo", "Capo"],
            ["power", "Power"],
          ] as [ToolTab, string][]
        ).map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} id={`tool-${id}`} aria-controls={`toolpanel-${id}`} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`toolpanel-${tab}`} aria-labelledby={`tool-${tab}`} className="tools-body">
        {tab === "progressions" && <Progressions keyRef={keyRef} chords={chords} />}
        {tab === "scale" && <ScaleTool keyRef={keyRef} chords={chords} />}
        {tab === "barre" && <BarreTool keyRef={keyRef} />}
        {tab === "scales" && <ScaleExplorer keyRef={keyRef} />}
        {tab === "caged" && <CagedTool keyRef={keyRef} />}
        {tab === "practice" && <PracticeTool keyRef={keyRef} />}
        {tab === "capo" && <CapoTool keyRef={keyRef} chords={chords} wide={wide} />}
        {tab === "power" && <PowerTool keyRef={keyRef} chords={chords} />}
      </div>
    </section>
  );
}

function primary(chord: Chord) {
  return beginnerChoice(chord, chordName(chord)).primary;
}

function Progressions({ keyRef, chords }: Omit<Props, "wide">) {
  const system = useApp((s) => s.data.settings.minorSystem);
  const sound = useApp((s) => s.data.settings.sound);
  const selected = useApp((s) => s.selected);
  const list = progressionsFor(keyRef.mode, system);
  const triads = chords; // degrees index into the current diatonic set
  return (
    <div className="progressions">
      <p className="tool-lead">
        Common progressions in {keyName(keyRef)}
        {keyRef.mode === "minor" ? (system === "harmonic" ? " (harmonic minor)" : " (natural minor)") : ""}. Tap a chord to pin its shape.
      </p>
      {list.map((p) => {
        const items = p.degrees.map((d) => triads[d]);
        return (
          <div key={p.name} className="prog">
            <div className="prog-head">
              <div>
                <p className="prog-name">{p.name}</p>
                <p className="prog-hint">{p.hint}</p>
              </div>
              {sound && (
                <button
                  type="button"
                  className="icon-btn icon-btn-solid"
                  aria-label={`Play ${p.name}`}
                  onClick={() => playSequence(items.map((d) => (primary(d.chord) ? voicingMidis(primary(d.chord)!) : [])))}
                >
                  ▶
                </button>
              )}
            </div>
            <div className="prog-chords">
              {items.map((d, i) => {
                const v = primary(d.chord);
                const active = selected && chordRef(selected) === chordRef(d.chord);
                return (
                  <button
                    key={i}
                    type="button"
                    className={`prog-chord${active ? " is-active" : ""}`}
                    onClick={() => {
                      actions.selectChord(d.chord, { list: items.map((x) => x.chord), open: false });
                      if (sound && v) strum(voicingMidis(v));
                    }}
                    aria-label={`${d.numeral}, ${chordName(d.chord)}`}
                  >
                    <span className="prog-numeral">{d.numeral}</span>
                    {v && <ChordDiagram voicing={v} />}
                    <span className="prog-chord-name">{chordName(d.chord)}</span>
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function ScaleTool({ keyRef, chords }: Omit<Props, "wide">) {
  const solo = useApp((s) => s.data.solo);
  const sound = useApp((s) => s.data.settings.sound);
  const system = useApp((s) => s.data.settings.minorSystem);
  const selected = useApp((s) => s.selected);
  const [fullNeck, setFullNeck] = useState(false);
  const harmonic = keyRef.mode === "minor" && system === "harmonic";
  const minor = keyRef.mode === "minor";
  const tonicPc = pcOf(keyRef.tonic);

  // Arpeggio: the selected chord if it belongs to the key, else the home chord.
  const arp =
    chords.find((d) => selected && pcOf(d.chord.root) === pcOf(selected.root) && d.chord.quality === selected.quality) ?? chords[0];
  const arpTones = chordTones(arp.chord);
  const names = new Map<number, string>();
  chords.forEach((d) => names.set(pcOf(d.chord.root), noteName(d.chord.root)));
  arpTones.forEach((t) => names.set(t.pc, noteName(t.note)));

  const marks: NeckMark[] = useMemo(() => {
    const cells = new Map<string, NeckMark>();
    const rank = { scale: 1, seventh: 2, fifth: 2, third: 2, root: 3 } as Record<string, number>;
    const put = (string: number, fret: number, pc: number) => {
      const tone = arpTones.find((t) => t.pc === pc);
      const kind: NeckMark["kind"] = tone ? toneKind(tone.degree) : "scale";
      const k = `${string}-${fret}`;
      const prev = cells.get(k);
      if (prev && rank[prev.kind] >= rank[kind]) return;
      cells.set(k, { string, fret, kind, label: solo.names ? names.get(pc) ?? noteName(commonName(pc)) : "" });
    };
    if (harmonic || fullNeck) {
      const kind = harmonic ? "harmonic" : solo.pentatonic ? pentatonicKind(keyRef.mode) : diatonicKind(keyRef.mode, "natural");
      for (const n of scaleNotesOnNeck(keyRef.tonic, kind, 15, scaleFor(keyRef, harmonic ? "harmonic" : "natural"))) put(n.string, n.fret, n.pc);
    } else {
      solo.patterns.forEach((on, i) => {
        if (!on) return;
        for (const n of placePattern(i, tonicPc, minor, solo.pentatonic)) put(n.string, n.fret, n.pc);
      });
    }
    return [...cells.values()];
  }, [harmonic, fullNeck, solo, tonicPc, minor, arp, arpTones, names, keyRef]);

  const maxFret = Math.max(15, ...marks.map((m) => m.fret));
  const enabled = solo.patterns.flatMap((on, i) => (on ? [i] : []));
  const shownFrets = !harmonic ? enabled.flatMap((i) => placePattern(i, tonicPc, minor, solo.pentatonic).map((n) => n.fret)) : [];
  const firstFret = shownFrets.length ? Math.min(...shownFrets) : 0;
  const lastFret = shownFrets.length ? Math.max(...shownFrets) : 0;
  const pentaSteps = pentatonicSteps(minor);

  return (
    <div className={`scale-tool ${qualityClass(arp.chord)}`}>
      <p className="tool-lead">
        Solo over {keyName(keyRef)} by aiming for the chord tones. Pick a chord and its arpeggio lights up inside the{" "}
        {solo.pentatonic && !harmonic ? "pentatonic scale" : "scale"} patterns.
      </p>
      <div className="arp-row" role="group" aria-label="Arpeggio chord">
        {chords.map((d) => (
          <button
            key={d.degree}
            type="button"
            className={`chip arp-chip ${qualityClass(d.chord)}`}
            aria-pressed={d === arp}
            onClick={() => actions.selectChord(d.chord, { list: chords.map((c) => c.chord) })}
          >
            {chordName(d.chord)} <small>{d.numeral}</small>
          </button>
        ))}
      </div>
      <div className="arp-now">
        <p>
          <strong>{chordName(arp.chord)} arpeggio:</strong>{" "}
          {arpTones.map((t, i) => (
            <span key={t.degree} className={`arp-tone is-${toneKind(t.degree)}`}>
              {i > 0 ? " · " : ""}
              {noteName(t.note)} <small>{t.degree === "1" ? "root" : t.degree}</small>
            </span>
          ))}
        </p>
        {sound && primary(arp.chord) && (
          <button type="button" className="btn" onClick={() => arpeggiate(voicingMidis(primary(arp.chord)!))}>
            <span aria-hidden="true">▶</span> Hear it
          </button>
        )}
      </div>
      {harmonic ? (
        <p className="notice">The five boxes are natural-minor shapes, so harmonic minor shows every scale note up to fret 15 instead.</p>
      ) : (
        <div className="tool-controls">
          <div className="pattern-row" role="group" aria-label="Scale patterns">
            {Array.from({ length: PATTERN_COUNT }, (_, i) => (
              <button
                key={i}
                type="button"
                className="chip chip-round"
                aria-pressed={solo.patterns[i]}
                aria-label={`Pattern ${i + 1}`}
                onClick={() => {
                  const patterns = [...solo.patterns];
                  patterns[i] = !patterns[i];
                  actions.setSolo({ patterns });
                }}
              >
                {i + 1}
              </button>
            ))}
            <button type="button" className="chip" onClick={() => actions.setSolo({ patterns: solo.patterns.every(Boolean) ? [true, false, false, false, false] : [true, true, true, true, true] })}>
              {solo.patterns.every(Boolean) ? "Just 1" : "All"}
            </button>
          </div>
          <div className="toggle-row">
            <button type="button" className="chip" aria-pressed={fullNeck} onClick={() => setFullNeck((v) => !v)}>
              Full neck
            </button>
            <button type="button" className="chip" aria-pressed={solo.pentatonic} onClick={() => actions.setSolo({ pentatonic: !solo.pentatonic })}>
              Pentatonic
            </button>
            <button type="button" className="chip" aria-pressed={solo.names} onClick={() => actions.setSolo({ names: !solo.names })}>
              Note names
            </button>
          </div>
        </div>
      )}
      <Fretboard
        marks={marks}
        frets={Math.max(fullNeck || harmonic ? 12 : 15, maxFret)}
        minFretWidth={fullNeck || harmonic ? 26 : 30}
        focusFret={fullNeck || harmonic ? 0 : firstFret || 1}
        focusSpan={fullNeck || harmonic ? 12 : Math.max(3, lastFret - firstFret)}
        ariaLabel={`${keyName(keyRef)} ${fullNeck || harmonic ? "full scale, including open strings," : "scale patterns"} on the neck with ${chordName(arp.chord)} chord tones highlighted.`}
      />
      <p className="dots-legend">
        {arpTones.map((t) => (
          <span key={t.degree}>
            <i className={`is-${toneKind(t.degree)}`} /> {t.degree === "1" ? "root" : t.degree} ({noteName(t.note)})
          </span>
        ))}
        <span><i className="is-scale" /> {solo.pentatonic && !harmonic ? `${minor ? "minor" : "major"} pentatonic (${pentaSteps.length} notes)` : "rest of the scale"}</span>
      </p>
      {!harmonic && (
        <p className="tool-note">
          {fullNeck
            ? "Full neck is every scale note from the tuning: open strings are fret 0, and each note returns 12 frets higher. A pattern leaves some of those notes out on purpose."
            : enabled.length
              ? "The five patterns connect end to end; pattern 5 leads back into pattern 1, an octave up. Full neck shows the notes those boxes skip."
              : "Turn a pattern on to see it."}
        </p>
      )}
    </div>
  );
}

function CapoTool({ keyRef, chords, wide }: Props) {
  const capo = useApp((s) => s.data.capo);
  const best = recommendCapo(chords, keyRef.mode);
  const option = capoOption(chords, keyRef.mode, capo);
  const byDegree = new Map(option.shapes.map((s) => [s.degree, s.shape]));

  return (
    <div className="capo-tool">
      <p className="tool-lead">
        A capo lets you play {keyName(keyRef)} with open shapes you already know. Fret numbers on these shapes count up from the capo.
      </p>
      <div className="capo-row" role="group" aria-label="Capo position">
        {Array.from({ length: MAX_CAPO + 1 }, (_, c) => (
          <button key={c} type="button" className="chip capo-chip" aria-pressed={capo === c} onClick={() => actions.setCapo(c)}>
            <b>{c === 0 ? "Off" : c}</b>
            <small>{best && best.capo === c ? "best" : " "}</small>
          </button>
        ))}
      </div>
      {best && best.capo !== capo && (
        <p className="notice">
          Easiest: capo {best.capo}, using {best.shapes.map((s) => s.shape).join(", ")} shapes.{" "}
          <button type="button" className="link" onClick={() => actions.setCapo(best.capo)}>
            Use capo {best.capo}
          </button>
        </p>
      )}
      {!best && <p className="notice">No capo position turns the home chord into a familiar open shape, so barre or power chords are the way to go in this key.</p>}
      <div className="capo-grid">
        {chords.map((d) => {
          const shape = byDegree.get(d.degree);
          const shapeRoot = shape ? parseNote(shape.replace(/m$/, "")) : null;
          const shapeChord: Chord | null = shape && shapeRoot ? { root: shapeRoot, quality: shape.endsWith("m") ? "m" : "maj" } : null;
          const v = shapeChord ? voicingsFor(shapeChord).find((x) => x.kind === "open") ?? null : null;
          return (
            <button
              key={d.degree}
              type="button"
              className={`capo-card${shape ? "" : " is-off"}`}
              onClick={() => actions.selectChord(d.chord, { open: !wide, list: chords.map((c) => c.chord) })}
            >
              <span className="cc-numeral">{d.numeral}</span>
              <span className="capo-sounds">{chordName(d.chord)}</span>
              {v ? <ChordDiagram voicing={v} /> : <span className="capo-none">No open shape</span>}
              <span className="capo-play">{shape ? (capo ? `play ${shape} shape` : "open chord") : "barre / power"}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function PowerTool({ keyRef, chords }: Omit<Props, "wide">) {
  const [string, setString] = useState<"E" | "A">("E");
  const [fret, setFret] = useState(3);
  const usable = chords.filter((d) => d.chord.quality !== "dim" && d.chord.quality !== "aug" && d.chord.quality !== "m7b5" && d.chord.quality !== "dim7" && d.chord.quality !== "maj7s5");
  const lookupPc = powerRootAt(string, fret);
  const keys = powerChordKeys(lookupPc);
  const label = (pc: number) => noteName(commonName(pc));
  return (
    <div className="power-tool">
      <p className="tool-lead">
        A power chord is just the root and 5th, so it fits both {noteName(keyRef.tonic)} major and {noteName(keyRef.tonic)} minor. Index finger on the root, ring
        (and pinky) two frets up on the next strings.
      </p>
      <div className="power-grid">
        {usable.map((d) => {
          const pc = pcOf(d.chord.root);
          const spots = powerPositions(pc);
          const powerChord: Chord = { root: d.chord.root, quality: "5" };
          const v =
            voicingsFor(powerChord).find((x) => x.frets[spots.primary.string === "E" ? 0 : 1] === spots.primary.fret && x.kind === "power") ??
            voicingsFor(powerChord)[0];
          return (
            <button
              key={d.degree}
              type="button"
              className="power-card"
              onClick={() => actions.selectChord(powerChord, { list: usable.map((x) => ({ root: x.chord.root, quality: "5" as const })) })}
            >
              <span className="cc-numeral">{d.numeral}</span>
              <strong>{noteName(d.chord.root)}5</strong>
              {v && <ChordDiagram voicing={v} />}
              <span className="power-where">
                fret {spots.primary.fret} · {spots.primary.string === "E" ? "low E" : "A string"}
              </span>
              {spots.alternates[0] && (
                <span className="power-alt">
                  or {spots.alternates[0].openRoot ? `open ${spots.alternates[0].string === "E" ? "low E" : "A"}` : `fret ${spots.alternates[0].fret} · ${spots.alternates[0].string === "E" ? "low E" : "A string"}`}
                </span>
              )}
            </button>
          );
        })}
      </div>
      <div className="lookup">
        <p className="prog-name">What key is this power chord?</p>
        <div className="lookup-controls">
          <Segmented
            label="Root string"
            size="sm"
            value={string}
            onChange={setString}
            options={[
              { value: "E", label: "Low E" },
              { value: "A", label: "A string" },
            ]}
          />
          <label className="select">
            <span className="sr-only">Fret</span>
            <select value={fret} onChange={(e) => setFret(Number(e.target.value))}>
              {Array.from({ length: 13 }, (_, f) => (
                <option key={f} value={f}>
                  {f === 0 ? "Open" : `Fret ${f}`}
                </option>
              ))}
            </select>
          </label>
        </div>
        <p className="tool-note">
          {fret === 0 ? `The open ${string === "E" ? "low E" : "A"} string` : `Fret ${fret} on the ${string === "E" ? "low E" : "A"} string`} is{" "}
          <strong>{label(lookupPc)}5</strong>. If a song settles on it, you’re in {label(keys.home)} (major or minor). It’s also the IV chord in{" "}
          {label(keys.asIV)} and the V chord in {label(keys.asV)}.
        </p>
      </div>
    </div>
  );
}

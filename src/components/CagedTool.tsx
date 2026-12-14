import { useMemo, useState } from "react";
import { strum } from "../audio/strum";
import { actions, useApp } from "../state/store";
import { chordName } from "../theory/chords";
import { cagedForms, type CagedLayer, formWindow, layerCells, linkFormToPatterns, linkSentence } from "../theory/caged";
import { diatonicChords, type KeyRef, keyName } from "../theory/keys";
import { pcOf } from "../theory/notes";
import { ChordDiagram } from "./ChordDiagram";
import { qualityClass } from "./ChordCard";
import { voicingMidis } from "./ChordPanel";
import { Fretboard, type MarkKind, type NeckMark, toneKind } from "./Fretboard";

const LAYERS: { id: CagedLayer; label: string }[] = [
  { id: "fingering", label: "Fingering" },
  { id: "roots", label: "Roots" },
  { id: "arpeggio", label: "Arpeggio" },
  { id: "pentatonic", label: "Pentatonic" },
  { id: "diatonic", label: "Full scale" },
];

function markKind(role: string, degree: string, pentatonicOn: boolean): MarkKind {
  if (role === "pentatonic") return "scale";
  if (role === "scale") return pentatonicOn ? "scale-ghost" : "scale";
  if (degree === "1" || role === "root") return "root";
  if (role === "grip" || role === "arp") return toneKind(degree);
  return "scale";
}

export function CagedTool({ keyRef }: { keyRef: KeyRef }) {
  const system = useApp((s) => s.data.settings.minorSystem);
  const sound = useApp((s) => s.data.settings.sound);
  const selected = useApp((s) => s.selected);
  const minorSystem = keyRef.mode === "minor" ? system : "natural";
  const chords = useMemo(
    () => diatonicChords(keyRef, { system: minorSystem, size: "triads" }).filter((d) => d.chord.quality === "maj" || d.chord.quality === "m"),
    [keyRef, minorSystem],
  );
  const [degree, setDegree] = useState<number | null>(null);
  const fromApp = chords.find((d) => selected && pcOf(d.chord.root) === pcOf(selected.root) && d.chord.quality === selected.quality);
  const chord = chords.find((d) => d.degree === degree) ?? fromApp ?? chords[0];
  const forms = useMemo(() => (chord ? cagedForms(chord.chord) : []), [chord]);
  const [formKey, setFormKey] = useState<string | null>(null);
  const form = forms.find((f) => `${f.id}:${f.shift}` === formKey) ?? forms[0];
  const [layers, setLayers] = useState<Record<CagedLayer, boolean>>({
    fingering: true,
    roots: true,
    arpeggio: false,
    pentatonic: false,
    diatonic: false,
  });

  if (!chord || !form) return <p className="notice">This key has no major or minor chord to place in a CAGED shape.</p>;

  const active = new Set(LAYERS.filter((layer) => layers[layer.id]).map((layer) => layer.id));
  const pad = layers.roots || layers.arpeggio || layers.pentatonic || layers.diatonic;
  const window = formWindow(form, pad);
  const cells = layerCells(form, chord.chord, keyRef, minorSystem, active, window);
  const marks: NeckMark[] = cells.map((cell) => ({
    string: cell.string,
    fret: cell.fret,
    kind: markKind(cell.role, cell.degree, layers.pentatonic && cell.role === "scale"),
    label: cell.role === "grip" && cell.finger ? String(cell.finger) : "",
    title: `${cell.name} · ${cell.degree}${cell.finger ? ` · finger ${cell.finger}` : ""}`,
  }));
  const links = linkFormToPatterns(form, pcOf(keyRef.tonic), keyRef.mode === "minor");
  const other = forms.find((f) => f.id === form.id && f.octave !== form.octave);
  const otherLinks = other ? linkFormToPatterns(other, pcOf(keyRef.tonic), keyRef.mode === "minor") : [];

  const toggle = (id: CagedLayer) => setLayers((prev) => ({ ...prev, [id]: !prev[id] }));

  return (
    <div className={`caged-tool ${qualityClass(chord.chord)}`}>
      <p className="tool-lead">
        The five CAGED shapes for {chordName(chord.chord)} in {keyName(keyRef)}. Each one is an open chord slid up the neck. Turn on a layer to see how that
        shape sits among the other notes you can use in this key.
      </p>
      <div className="arp-row" role="group" aria-label="Chord for CAGED shapes">
        {chords.map((d) => (
          <button
            key={d.degree}
            type="button"
            className={`chip arp-chip ${qualityClass(d.chord)}`}
            aria-pressed={d.degree === chord.degree}
            onClick={() => {
              setDegree(d.degree);
              setFormKey(null);
              actions.selectChord(d.chord, { list: chords.map((c) => c.chord) });
            }}
          >
            {chordName(d.chord)} <small>{d.numeral}</small>
          </button>
        ))}
      </div>
      <div className="caged-row" role="group" aria-label="Five CAGED forms">
        {forms.map((item) => {
          const on = item === form;
          return (
            <button
              key={`${item.id}:${item.shift}`}
              type="button"
              className={`caged-card${on ? " is-active" : ""}`}
              aria-pressed={on}
              onClick={() => setFormKey(`${item.id}:${item.shift}`)}
            >
              <span className="caged-id">{item.id}</span>
              <ChordDiagram voicing={item.voicing} />
              <span className="caged-where">{item.low === 0 ? "Open" : `fret ${item.low}`}</span>
            </button>
          );
        })}
      </div>
      <div className="toggle-row" role="group" aria-label="Fretboard layers">
        {LAYERS.map((layer) => (
          <button key={layer.id} type="button" className="chip" aria-pressed={layers[layer.id]} onClick={() => toggle(layer.id)}>
            {layer.label}
          </button>
        ))}
        {sound && (
          <button type="button" className="btn" onClick={() => strum(voicingMidis(form.voicing))}>
            <span aria-hidden="true">▶</span> Hear it
          </button>
        )}
      </div>
      <Fretboard
        marks={marks}
        window={window}
        fit={window[1] - window[0] <= 7}
        ariaLabel={`${form.label} for ${chordName(chord.chord)}, frets ${window[0]} to ${window[1]}.`}
      />
      <p className="tool-note">
        {linkSentence(links)}
        {links.length === 0 && other && otherLinks.length > 0
          ? ` The same ${form.id} shape ${other.low === 0 ? "open" : `at fret ${other.low}`} is where those notes line up with a scale pattern.`
          : ""}
      </p>
      <p className="tool-note">Finger numbers are the chord grip. Roots, the arpeggio, the pentatonic, and the full scale are separate layers — turn on one at a time until the neck looks familiar.</p>
    </div>
  );
}

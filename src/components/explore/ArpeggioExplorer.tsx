import { useMemo, useState } from "react";
import { useNotePlayer } from "../../audio/useNotePlayer";
import { actions, chordRef, currentKey, useApp } from "../../state/store";
import { arpeggioNotes, arpeggioOrder, commonTones, toneRole } from "../../theory/arpeggio";
import { cagedRegions, type CagedLetter } from "../../theory/caged";
import { type Chord, chordName, chordTones, QUALITIES, QUALITY_ORDER, type QualityId } from "../../theory/chords";
import { diatonicChords, keyName } from "../../theory/keys";
import { commonName, noteName, noteId, pcOf } from "../../theory/notes";
import { presetsFor, resolvePreset } from "../../theory/numerals";
import { fullScaleOnNeck } from "../../theory/scalePatterns";
import { type Scale, scaleName } from "../../theory/scales";
import { qualityClass } from "../ChordCard";
import { Fretboard, type NeckMark, toneKind } from "../Fretboard";
import { Segmented } from "../Segmented";

type Overlay = "none" | "key" | "pentatonic";

const ROLE_WORD: Record<string, string> = { root: "root", third: "3rd", fifth: "5th", seventh: "7th", ext: "extension" };

export function ArpeggioExplorer() {
  const keyId = useApp((s) => s.data.key);
  const system = useApp((s) => s.data.settings.minorSystem);
  const sound = useApp((s) => s.data.settings.sound);
  const selected = useApp((s) => s.selected);
  const key = useMemo(() => currentKey(), [keyId]); // eslint-disable-line react-hooks/exhaustive-deps
  const [sevenths, setSevenths] = useState(false);
  const chords = useMemo(() => diatonicChords(key, { system, size: sevenths ? "sevenths" : "triads" }), [key, system, sevenths]);
  const [chord, setChordState] = useState<Chord>(() => selected ?? chords[0].chord);
  const [lastKey, setLastKey] = useState(keyId);
  if (lastKey !== keyId) {
    setLastKey(keyId);
    setChordState(chords[0].chord);
  }
  const [overlay, setOverlay] = useState<Overlay>("key");
  const [region, setRegion] = useState<CagedLetter | "all">("all");
  const [labels, setLabels] = useState<"notes" | "degrees">("degrees");
  const [bpm, setBpm] = useState(90);
  const [progId, setProgId] = useState("");
  const [windowStart, setWindowStart] = useState(5);
  const player = useNotePlayer();
  const progPlayer = useNotePlayer();

  const setChord = (c: Chord) => {
    player.stop();
    setChordState(c);
    setRegion("all");
  };

  const tones = chordTones(chord);
  const regions = cagedRegions(chord);
  const reg = region === "all" ? null : regions.find((r) => r.letter === region) ?? null;
  const from = reg ? reg.from : 0;
  const to = reg ? Math.max(reg.to, reg.from + 4) : 15;
  const notes = arpeggioNotes(chord, from, to);
  const order = arpeggioOrder(reg ? notes : arpeggioNotes(chord, regions[0]?.from ?? 0, regions[0]?.to ?? 4), "updown");
  const active = player.active >= 0 ? order[player.active] : null;
  const inKey = chords.some((d) => pcOf(d.chord.root) === pcOf(chord.root) && d.chord.quality === chord.quality);
  const minorish = tones.some((t) => t.degree === "♭3");
  const scale: Scale | null =
    overlay === "key"
      ? { root: key.tonic, type: key.mode === "major" ? "major" : system === "harmonic" ? "harmonicMinor" : "naturalMinor" }
      : overlay === "pentatonic"
        ? { root: chord.root, type: minorish ? "minorPentatonic" : "majorPentatonic" }
        : null;

  const marks: NeckMark[] = notes.map((n) => ({
    string: n.string,
    fret: n.fret,
    label: labels === "degrees" ? (n.tone.degree === "1" ? "R" : n.tone.degree) : noteName(n.tone.note),
    kind: toneKind(n.tone.degree),
    title: `${noteName(n.tone.note)} (${ROLE_WORD[n.role]})`,
    active: active ? active.string === n.string && active.fret === n.fret : false,
  }));
  if (scale) {
    const tonePcs = new Set(tones.map((t) => t.pc));
    for (const n of fullScaleOnNeck(scale, from, to)) {
      if (!tonePcs.has(n.pc)) marks.push({ string: n.string, fret: n.fret, label: "", kind: "scale-ghost", title: `${scaleName(scale)} note (not a chord tone)` });
    }
  }

  const presets = presetsFor(key.mode);
  const prog = presets.find((p) => p.id === progId);
  const progChords = prog ? resolvePreset(prog, key)!.map((s) => s.chord) : [];
  const winTo = windowStart + 4;
  const progOrder = progChords.flatMap((c) => arpeggioOrder(arpeggioNotes(c, windowStart, winTo), "up"));
  const progActive = progPlayer.active;
  let progCursor = progActive;
  const activeChordIndex = progActive < 0 ? -1 : progChords.findIndex((c) => {
    const len = arpeggioOrder(arpeggioNotes(c, windowStart, winTo), "up").length;
    if (progCursor < len) return true;
    progCursor -= len;
    return false;
  });

  return (
    <div className="explorer arpeggio-explorer">
      <header className="explorer-head">
        <h1 className="explorer-title">{chordName(chord)} arpeggio</h1>
        <p className="tool-lead">
          An arpeggio is a chord played one note at a time. Colored dots are {chordName(chord)}’s notes:{" "}
          {tones.map((t, i) => (
            <span key={t.degree} className={`arp-tone is-${toneRole(t.degree)}`}>
              {i ? " · " : ""}
              {noteName(t.note)} <small>{t.degree === "1" ? "root" : t.degree}</small>
            </span>
          ))}
          . Faint dots are scale notes that are not in the chord.
        </p>
      </header>

      <div className="explorer-controls">
        <div className="chip-row" role="group" aria-label={`Chords in ${keyName(key)}`}>
          {chords.map((d) => (
            <button key={d.degree} type="button" className={`chip ${qualityClass(d.chord)}`} aria-pressed={chordRef(d.chord) === chordRef(chord)} onClick={() => setChord(d.chord)}>
              {chordName(d.chord)} <small>{d.numeral}</small>
            </button>
          ))}
          <button type="button" className="chip chip-quiet" aria-pressed={sevenths} onClick={() => setSevenths(!sevenths)}>
            7ths
          </button>
        </div>
        <div className="inline-form">
          <label className="select">
            <span>Root</span>
            <select value={pcOf(chord.root)} onChange={(e) => setChord({ root: commonName(Number(e.target.value)), quality: chord.quality })}>
              {Array.from({ length: 12 }, (_, pc) => (
                <option key={pc} value={pc}>
                  {noteName(commonName(pc))}
                </option>
              ))}
            </select>
          </label>
          <label className="select">
            <span>Type</span>
            <select value={chord.quality} onChange={(e) => setChord({ root: chord.root, quality: e.target.value as QualityId })}>
              {QUALITY_ORDER.map((q) => (
                <option key={q} value={q}>
                  {QUALITIES[q].name}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="control-row">
          <Segmented
            label="Scale behind the arpeggio"
            size="sm"
            value={overlay}
            onChange={setOverlay}
            options={[
              { value: "none", label: "No scale" },
              { value: "key", label: `${keyName(key)} scale` },
              { value: "pentatonic", label: "Pentatonic" },
            ]}
          />
          <Segmented
            label="Labels"
            size="sm"
            value={labels}
            onChange={setLabels}
            options={[
              { value: "degrees", label: "R 3 5" },
              { value: "notes", label: "Notes" },
            ]}
          />
        </div>
        <div className="chip-row" role="group" aria-label="Position">
          <button type="button" className="chip" aria-pressed={region === "all"} onClick={() => setRegion("all")}>
            Whole neck
          </button>
          {regions.map((r) => (
            <button key={r.letter} type="button" className="chip" aria-pressed={region === r.letter} onClick={() => setRegion(r.letter)}>
              {r.letter} position · fret {r.from}
            </button>
          ))}
        </div>
      </div>

      {!inKey && overlay === "key" && <p className="notice">{chordName(chord)} isn’t one of {keyName(key)}’s chords, so some of its notes fall outside the scale.</p>}

      <div className="card neck-card">
        <Fretboard marks={marks} from={from} frets={to} minFretWidth={reg ? 44 : 30} ariaLabel={`${chordName(chord)} chord tones${reg ? ` in the ${reg.letter} position, frets ${from}–${to}` : " up to fret 15"}.`} />
        <p className="dots-legend">
          {tones.map((t) => (
            <span key={t.degree}>
              <i className={`is-${toneKind(t.degree)}`} /> {t.degree === "1" ? "root" : t.degree} ({noteName(t.note)})
            </span>
          ))}
          {scale && (
            <span>
              <i className="is-scale-ghost" /> {scaleName(scale)}
            </span>
          )}
        </p>
      </div>

      <div className="practice-row">
        {sound && (
          <>
            <button type="button" className="btn btn-primary" onClick={() => (player.playing ? player.stop() : player.play(order.map((n) => n.midi), bpm))}>
              {player.playing ? "■ Stop" : `▶ Up and down${reg ? "" : ` (${regions[0]?.letter ?? ""} position)`}`}
            </button>
            <label className="tempo">
              <span>{bpm} bpm</span>
              <input type="range" min={40} max={200} step={5} value={bpm} onChange={(e) => setBpm(Number(e.target.value))} aria-label="Arpeggio tempo" />
            </label>
          </>
        )}
        <button
          type="button"
          className="btn"
          onClick={() => actions.startExercise({ kind: "arpeggio", root: noteId(chord.root), quality: chord.quality, region: region === "all" ? (regions[0]?.letter ?? "E") : region, key: keyId })}
        >
          Practice this arpeggio
        </button>
      </div>

      <section className="card follow-card" aria-label="Follow chord tones through a progression">
        <h2 className="section-title">Follow the chord tones through a progression</h2>
        <p className="tool-lead">Stay in one spot on the neck and see how each chord’s notes move. Notes shared with the next chord are outlined: they can ring through the change.</p>
        <div className="chip-row">
          {presets.map((p) => (
            <button key={p.id} type="button" className="chip" aria-pressed={progId === p.id} onClick={() => setProgId(progId === p.id ? "" : p.id)}>
              {p.name}
            </button>
          ))}
        </div>
        {prog && (
          <>
            <label className="tempo">
              <span>Frets {windowStart}–{winTo}</span>
              <input type="range" min={0} max={11} value={windowStart} onChange={(e) => setWindowStart(Number(e.target.value))} aria-label="Neck position" />
            </label>
            <div className="follow-grid">
              {progChords.map((c, i) => {
                const next = progChords[(i + 1) % progChords.length];
                const shared = new Set(commonTones(c, next));
                const ns = arpeggioNotes(c, windowStart, winTo);
                return (
                  <div key={i} className={`follow-item ${qualityClass(c)}${activeChordIndex === i ? " is-active" : ""}`}>
                    <p className="follow-name">
                      <strong>{chordName(c)}</strong> <small>{prog.steps[i].numeral}</small>
                    </p>
                    <Fretboard
                      marks={ns.map((n) => ({
                        string: n.string,
                        fret: n.fret,
                        label: n.tone.degree === "1" ? "R" : n.tone.degree,
                        kind: toneKind(n.tone.degree),
                        selected: shared.has(n.pc),
                        title: `${noteName(n.tone.note)}${shared.has(n.pc) ? ", also in the next chord" : ""}`,
                      }))}
                      from={Math.max(0, windowStart)}
                      frets={winTo}
                      minFretWidth={34}
                      ariaLabel={`${chordName(c)} tones at frets ${windowStart}–${winTo}`}
                    />
                  </div>
                );
              })}
            </div>
            {sound && (
              <button type="button" className="btn" onClick={() => (progPlayer.playing ? progPlayer.stop() : progPlayer.play(progOrder.map((n) => n.midi), 140))}>
                {progPlayer.playing ? "■ Stop" : "▶ Play through"}
              </button>
            )}
          </>
        )}
      </section>
    </div>
  );
}


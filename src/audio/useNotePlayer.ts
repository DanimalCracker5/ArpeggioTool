import { useCallback, useEffect, useRef, useState } from "react";
import { getAudioContext, masterBus } from "./engine";
import { pluckAt } from "./strum";

/**
 * Plays a list of notes in time and reports which one is sounding, so a
 * fretboard can light it up. Timing comes from the audio clock; the
 * highlight just follows it each animation frame.
 */
export function useNotePlayer() {
  const [active, setActive] = useState(-1);
  const [playing, setPlaying] = useState(false);
  const sources = useRef<AudioBufferSourceNode[]>([]);
  const frame = useRef(0);

  const stop = useCallback(() => {
    cancelAnimationFrame(frame.current);
    for (const s of sources.current) {
      try {
        s.stop();
      } catch {
        /* already stopped */
      }
    }
    sources.current = [];
    setActive(-1);
    setPlaying(false);
  }, []);

  const play = useCallback(
    (midis: readonly number[], bpm = 90, options: { loop?: boolean } = {}) => {
      stop();
      const audio = getAudioContext();
      const out = masterBus();
      if (!audio || !out || !midis.length) return;
      const step = 60 / bpm;
      const start = audio.currentTime + 0.08;
      sources.current = midis.map((m, i) => pluckAt(audio, out, m, start + i * step, 0.4, step * 1.6));
      setPlaying(true);
      const tick = () => {
        const i = Math.floor((audio.currentTime - start) / step);
        if (i >= midis.length) {
          if (options.loop) {
            play(midis, bpm, options);
            return;
          }
          setActive(-1);
          setPlaying(false);
          return;
        }
        setActive(i < 0 ? -1 : i);
        frame.current = requestAnimationFrame(tick);
      };
      frame.current = requestAnimationFrame(tick);
    },
    [stop],
  );

  useEffect(() => stop, [stop]);
  return { play, stop, active, playing };
}

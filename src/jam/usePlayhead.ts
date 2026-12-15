import { useEffect, useState } from "react";
import { TICKS_PER_BEAT } from "../audio/timeline";
import type { TickInfo, Transport } from "../audio/transport";
import { getAudioContext } from "../audio/engine";

/**
 * The beat that is sounding right now. The scheduler announces ticks ~0.1 s
 * before they play; this queues the beat ticks and releases each one when
 * the audio clock reaches it, so the screen moves with the sound.
 */
export function usePlayhead(subscribe: (fn: (info: TickInfo) => void) => () => void, running: boolean): TickInfo | null {
  const [head, setHead] = useState<TickInfo | null>(null);
  useEffect(() => {
    if (!running) {
      setHead(null);
      return;
    }
    const ctx = getAudioContext();
    const queue: TickInfo[] = [];
    const off = subscribe((info) => {
      if (((info.tick % TICKS_PER_BEAT) + TICKS_PER_BEAT) % TICKS_PER_BEAT === 0) queue.push(info);
    });
    let frame = 0;
    const loop = () => {
      frame = requestAnimationFrame(loop);
      const now = ctx?.currentTime ?? 0;
      let latest: TickInfo | null = null;
      while (queue.length && queue[0].time <= now + 0.005) latest = queue.shift()!;
      if (latest) setHead(latest);
    };
    frame = requestAnimationFrame(loop);
    return () => {
      off();
      cancelAnimationFrame(frame);
    };
  }, [subscribe, running]);
  return head;
}

export function transportSubscriber(t: Transport) {
  return (fn: (info: TickInfo) => void) => t.onTick(fn);
}

/**
 * The practice log: every finished session, stored in IndexedDB and mirrored
 * in memory for the dashboard. React components subscribe with
 * `usePracticeLog()`.
 */

import { useEffect, useSyncExternalStore } from "react";
import { dbAll, dbClear, dbDelete, dbPut, newId } from "../storage/db";
import { type ExerciseSpec, exerciseItem, exerciseRootPc, exerciseTitle } from "./exercises";
import type { Measured, PracticeEvent } from "./stats";

let events: PracticeEvent[] = [];
let loaded = false;
let loading: Promise<void> | null = null;
let error: string | null = null;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((l) => l());
}

export function loadPracticeLog(): Promise<void> {
  if (loading) return loading;
  loading = dbAll<PracticeEvent>("practice")
    .then((all) => {
      events = all.sort((a, b) => a.start - b.start);
      loaded = true;
      emit();
    })
    .catch((e: unknown) => {
      error = e instanceof Error ? e.message : String(e);
      loaded = true;
      emit();
    });
  return loading;
}

export interface LogInput {
  spec: ExerciseSpec;
  start: number;
  durationSec: number;
  confidence?: number;
  difficulty?: number;
  measured?: Measured;
  bpm?: number;
}

export async function logPractice(input: LogInput): Promise<PracticeEvent> {
  const spec = input.spec;
  const event: PracticeEvent = {
    id: newId("p"),
    start: input.start,
    durationSec: Math.max(0, Math.round(input.durationSec)),
    kind: spec.kind,
    item: exerciseItem(spec),
    label: exerciseTitle(spec),
    key: typeof spec.key === "string" ? spec.key : null,
    root: exerciseRootPc(spec),
    spec,
    confidence: input.confidence,
    difficulty: input.difficulty,
    measured: input.measured,
    bpm: input.bpm,
  };
  events = [...events, event];
  emit();
  await dbPut("practice", event);
  return event;
}

export async function deletePracticeEvent(id: string): Promise<void> {
  events = events.filter((e) => e.id !== id);
  emit();
  await dbDelete("practice", id);
}

export async function clearPracticeLog(): Promise<void> {
  events = [];
  emit();
  await dbClear("practice");
}

/** Replace the whole log (import). */
export async function replacePracticeLog(next: PracticeEvent[]): Promise<void> {
  await dbClear("practice");
  for (const e of next) await dbPut("practice", e);
  events = [...next].sort((a, b) => a.start - b.start);
  emit();
}

export function practiceEvents(): PracticeEvent[] {
  return events;
}

/** Test helper. */
export function resetPracticeLog(): void {
  events = [];
  loaded = false;
  loading = null;
  error = null;
  emit();
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function usePracticeLog(): { events: PracticeEvent[]; loaded: boolean; error: string | null } {
  useEffect(() => {
    void loadPracticeLog();
  }, []);
  const snapshot = useSyncExternalStore(
    subscribe,
    () => events,
    () => events,
  );
  return { events: snapshot, loaded, error };
}

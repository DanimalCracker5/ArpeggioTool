/**
 * One small store for the whole app. The circle, the strip, the chord cards,
 * the library, and the chord panel all read and write the same state, so
 * every view stays in sync automatically.
 */

import { useSyncExternalStore } from "react";
import { type Chord, chordId, type QualityId, QUALITIES } from "../theory/chords";
import { type KeyRef, keyId, parseKeyId } from "../theory/keys";
import { noteId, parseNoteId } from "../theory/notes";
import { loadData, RECENT_LIMIT, type SavedData, saveData, type Settings, type SoloSettings } from "./persist";

export type Tab = "key" | "library";

export interface AppState {
  data: SavedData;
  tab: Tab;
  /** The chord shown in the chord panel, spelled as it was picked. */
  selected: Chord | null;
  /** The shape shown for the selected chord (null = the default for the mode). */
  selectedVoicing: string | null;
  /** Mobile: the full chord sheet is open. */
  sheetOpen: boolean;
  /** Chords the panel's previous/next arrows step through. */
  browseList: Chord[];
  settingsOpen: boolean;
  /** Bumped whenever saving to the browser fails, so the UI can warn once. */
  saveFailed: boolean;
}

type Listener = () => void;

export function chordRef(chord: Chord): string {
  return `${noteId(chord.root)}:${chord.quality}`;
}

export function chordFromRef(ref: string): Chord | null {
  const [rootId, quality] = ref.split(":");
  const root = parseNoteId(rootId ?? "");
  if (!root || !quality || !(quality in QUALITIES)) return null;
  return { root, quality: quality as QualityId };
}

function initialState(data: SavedData = loadData()): AppState {
  return {
    data,
    tab: "key",
    selected: data.lastChord ? chordFromRef(data.lastChord) : null,
    selectedVoicing: null,
    sheetOpen: false,
    browseList: [],
    settingsOpen: false,
    saveFailed: false,
  };
}

let state: AppState = initialState();
const listeners = new Set<Listener>();

function emit() {
  listeners.forEach((l) => l());
}

function set(next: Partial<AppState>) {
  const prevData = state.data;
  state = { ...state, ...next };
  if (state.data !== prevData) {
    const ok = saveData(state.data);
    if (!ok && !state.saveFailed) state = { ...state, saveFailed: true };
  }
  emit();
}

function setData(patch: Partial<SavedData>) {
  set({ data: { ...state.data, ...patch } });
}

export const store = {
  get: () => state,
  subscribe(listener: Listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  /** Test helper: start over from given (or freshly loaded) data. */
  reset(data?: SavedData) {
    state = initialState(data);
    emit();
  },
};

export function useApp<T>(selector: (s: AppState) => T): T {
  return useSyncExternalStore(store.subscribe, () => selector(state), () => selector(state));
}

export function currentKey(s: AppState = state): KeyRef {
  return parseKeyId(s.data.key) ?? { tonic: { letter: "B", acc: 0 }, mode: "minor" };
}

export const actions = {
  setKey(key: KeyRef) {
    if (keyId(key) === state.data.key) return;
    setData({ key: keyId(key) });
  },
  updateSettings(patch: Partial<Settings>) {
    setData({ settings: { ...state.data.settings, ...patch } });
    if (patch.positions) set({ selectedVoicing: null });
  },
  rate(id: string, value: number | null) {
    const progress = { ...state.data.progress };
    if (value === null) delete progress[id];
    else progress[id] = Math.max(1, Math.min(5, Math.round(value)));
    setData({ progress });
  },
  rateShape(id: string, value: number | null) {
    const shapeProgress = { ...state.data.shapeProgress };
    if (value === null) delete shapeProgress[id];
    else shapeProgress[id] = Math.max(1, Math.min(5, Math.round(value)));
    setData({ shapeProgress });
  },
  toggleFavorite(id: string) {
    const has = state.data.favorites.includes(id);
    setData({ favorites: has ? state.data.favorites.filter((f) => f !== id) : [id, ...state.data.favorites] });
  },
  /** Show a chord in the panel. On phones `open` also raises the full sheet. */
  selectChord(chord: Chord, options: { open?: boolean; list?: Chord[] } = {}) {
    const id = chordId(chord);
    const recent = [id, ...state.data.recent.filter((r) => r !== id)].slice(0, RECENT_LIMIT);
    const same = state.selected && chordRef(state.selected) === chordRef(chord);
    set({
      selected: chord,
      selectedVoicing: same ? state.selectedVoicing : null,
      sheetOpen: options.open ?? state.sheetOpen,
      browseList: options.list ?? state.browseList,
      data: { ...state.data, recent, lastChord: chordRef(chord) },
    });
  },
  selectVoicing(id: string | null) {
    set({ selectedVoicing: id });
  },
  setSheet(open: boolean) {
    set({ sheetOpen: open });
  },
  clearSelection() {
    set({ selected: null, sheetOpen: false, selectedVoicing: null, data: { ...state.data, lastChord: null } });
  },
  setTab(tab: Tab) {
    set({ tab });
  },
  setSettingsOpen(open: boolean) {
    set({ settingsOpen: open });
  },
  setCapo(capo: number) {
    setData({ capo });
  },
  setSolo(patch: Partial<SoloSettings>) {
    setData({ solo: { ...state.data.solo, ...patch } });
  },
  replaceData(data: SavedData) {
    set({ data, selected: data.lastChord ? chordFromRef(data.lastChord) : state.selected });
  },
  resetProgress() {
    setData({ progress: {}, shapeProgress: {}, favorites: [], recent: [] });
  },
};

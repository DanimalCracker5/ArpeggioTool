/**
 * Local database: IndexedDB for practice history, saved progressions,
 * projects, takes and audio. No server, no account.
 *
 * When IndexedDB can't be opened (some private-browsing modes, very old
 * browsers, and the test environment) everything falls back to an in-memory
 * store and `storageMode()` reports "memory" so the UI can warn that nothing
 * will survive a reload.
 */

export type StoreName = "practice" | "progressions" | "projects" | "takes" | "audio" | "pending" | "kv";

const STORES: readonly StoreName[] = ["practice", "progressions", "projects", "takes", "audio", "pending", "kv"];
const DB_NAME = "chords-in-a-key";
const DB_VERSION = 1;

export class StorageFullError extends Error {
  constructor() {
    super("Your browser's storage for this app is full. Export and delete old recordings or projects to make room.");
    this.name = "StorageFullError";
  }
}

let dbPromise: Promise<IDBDatabase | null> | null = null;
let mode: "indexeddb" | "memory" | "unknown" = "unknown";
const memory = new Map<StoreName, Map<string, unknown>>(STORES.map((s) => [s, new Map()]));

function open(): Promise<IDBDatabase | null> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    if (typeof indexedDB === "undefined") {
      mode = "memory";
      resolve(null);
      return;
    }
    let req: IDBOpenDBRequest;
    try {
      req = indexedDB.open(DB_NAME, DB_VERSION);
    } catch {
      mode = "memory";
      resolve(null);
      return;
    }
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const name of STORES) {
        if (db.objectStoreNames.contains(name)) continue;
        const store = db.createObjectStore(name, { keyPath: "id" });
        if (name === "practice") store.createIndex("start", "start");
        if (name === "takes") store.createIndex("projectId", "projectId");
        if (name === "pending") store.createIndex("session", "session");
      }
    };
    req.onsuccess = () => {
      mode = "indexeddb";
      const db = req.result;
      // Another tab upgraded the schema: close so it can proceed.
      db.onversionchange = () => db.close();
      resolve(db);
    };
    req.onerror = () => {
      mode = "memory";
      resolve(null);
    };
    req.onblocked = () => {
      /* wait for other tabs; onsuccess follows */
    };
  });
  return dbPromise;
}

export async function storageMode(): Promise<"indexeddb" | "memory"> {
  await open();
  return mode === "indexeddb" ? "indexeddb" : "memory";
}

function isQuota(err: unknown): boolean {
  const e = err as { name?: string; code?: number } | null;
  return Boolean(e && (e.name === "QuotaExceededError" || e.name === "NS_ERROR_DOM_QUOTA_REACHED" || e.code === 22));
}

function request<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(isQuota(r.error) ? new StorageFullError() : r.error);
  });
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(isQuota(tx.error) ? new StorageFullError() : tx.error);
    tx.onabort = () => reject(isQuota(tx.error) ? new StorageFullError() : tx.error ?? new Error("Transaction aborted"));
  });
}

export async function dbGet<T>(store: StoreName, id: string): Promise<T | undefined> {
  const db = await open();
  if (!db) return memory.get(store)!.get(id) as T | undefined;
  return request(db.transaction(store).objectStore(store).get(id)) as Promise<T | undefined>;
}

export async function dbAll<T>(store: StoreName): Promise<T[]> {
  const db = await open();
  if (!db) return [...memory.get(store)!.values()] as T[];
  return request(db.transaction(store).objectStore(store).getAll()) as Promise<T[]>;
}

/** All records whose indexed field equals `value`. */
export async function dbByIndex<T>(store: StoreName, index: string, value: string): Promise<T[]> {
  const db = await open();
  if (!db) return [...memory.get(store)!.values()].filter((v) => (v as Record<string, unknown>)[index] === value) as T[];
  return request(db.transaction(store).objectStore(store).index(index).getAll(value)) as Promise<T[]>;
}

export async function dbPut<T extends { id: string }>(store: StoreName, value: T): Promise<void> {
  const db = await open();
  if (!db) {
    memory.get(store)!.set(value.id, value);
    return;
  }
  try {
    const tx = db.transaction(store, "readwrite");
    tx.objectStore(store).put(value);
    await done(tx);
  } catch (err) {
    throw isQuota(err) ? new StorageFullError() : err;
  }
}

/** Write many records (each with a string `id`) in one transaction: all or nothing. */
export async function dbPutMany(entries: { store: StoreName; value: unknown }[]): Promise<void> {
  if (!entries.length) return;
  const db = await open();
  if (!db) {
    for (const e of entries) memory.get(e.store)!.set((e.value as { id: string }).id, e.value);
    return;
  }
  const names = [...new Set(entries.map((e) => e.store))];
  try {
    const tx = db.transaction(names, "readwrite");
    for (const e of entries) tx.objectStore(e.store).put(e.value);
    await done(tx);
  } catch (err) {
    throw isQuota(err) ? new StorageFullError() : err;
  }
}

export async function dbDelete(store: StoreName, id: string): Promise<void> {
  const db = await open();
  if (!db) {
    memory.get(store)!.delete(id);
    return;
  }
  const tx = db.transaction(store, "readwrite");
  tx.objectStore(store).delete(id);
  await done(tx);
}

export async function dbClear(store: StoreName): Promise<void> {
  const db = await open();
  if (!db) {
    memory.get(store)!.clear();
    return;
  }
  const tx = db.transaction(store, "readwrite");
  tx.objectStore(store).clear();
  await done(tx);
}

/** Test helper: forget everything in the in-memory fallback. */
export function resetMemoryStore(): void {
  for (const m of memory.values()) m.clear();
}

export function newId(prefix = ""): string {
  const rand = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return prefix ? `${prefix}_${rand}` : rand;
}

export interface StorageInfo {
  usage: number | null;
  quota: number | null;
  persisted: boolean | null;
  mode: "indexeddb" | "memory";
}

export async function storageInfo(): Promise<StorageInfo> {
  const m = await storageMode();
  const nav = typeof navigator !== "undefined" ? navigator : null;
  let usage: number | null = null;
  let quota: number | null = null;
  let persisted: boolean | null = null;
  try {
    const est = await nav?.storage?.estimate?.();
    usage = est?.usage ?? null;
    quota = est?.quota ?? null;
  } catch {
    /* not supported */
  }
  try {
    persisted = (await nav?.storage?.persisted?.()) ?? null;
  } catch {
    /* not supported */
  }
  return { usage, quota, persisted, mode: m };
}

/** Ask the browser not to evict our data under storage pressure. */
export async function requestPersistence(): Promise<boolean | null> {
  try {
    if (typeof navigator === "undefined" || !navigator.storage?.persist) return null;
    if (await navigator.storage.persisted?.()) return true;
    return await navigator.storage.persist();
  } catch {
    return null;
  }
}

export function formatBytes(n: number | null): string {
  if (n === null) return "unknown";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

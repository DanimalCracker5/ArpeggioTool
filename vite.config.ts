/// <reference types="vitest/config" />
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

/**
 * Emits sw.js with the exact list of built files so the app works offline
 * after the first visit. Kept tiny on purpose: precache the build, serve
 * cache-first (file names are content-hashed), network-first for the page
 * itself, and let the app decide when a waiting update takes over. Only this
 * version's cache is ever deleted; IndexedDB and localStorage are untouched.
 */
function serviceWorker(): Plugin {
  return {
    name: "precache-service-worker",
    apply: "build",
    generateBundle(_options, bundle) {
      const files = Object.keys(bundle).filter((f) => !f.endsWith(".map"));
      const assets = ["./", ...files.map((f) => `./${f}`), "./manifest.webmanifest", "./icon.svg", "./icon-192.png", "./icon-512.png", "./apple-touch-icon.png"];
      const version = Date.now().toString(36);
      const source = `// Generated at build time.
const CACHE = "chords-in-a-key-${version}";
const ASSETS = ${JSON.stringify([...new Set(assets)])};
self.addEventListener("install", (event) => {
  // A first install takes over at once; an update waits until the page says so,
  // so a new version never swaps in under an active recording.
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(ASSETS)).then(() => (self.registration.active ? undefined : self.skipWaiting())),
  );
});
self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") self.skipWaiting();
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});
self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET" || new URL(request.url).origin !== self.location.origin) return;
  if (request.mode === "navigate") {
    // Network first so updates are seen right away; the cached shell when offline.
    event.respondWith(fetch(request).catch(() => caches.match("./")));
    return;
  }
  event.respondWith(caches.match(request).then((hit) => hit || fetch(request)));
});
`;
      this.emitFile({ type: "asset", fileName: "sw.js", source });
    },
  };
}

export default defineConfig({
  base: "./",
  plugins: [react(), serviceWorker()],
  test: {
    environment: "jsdom",
    include: ["tests/**/*.test.{ts,tsx}"],
    setupFiles: ["tests/setup.ts"],
  },
});

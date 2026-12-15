/**
 * Service-worker registration with a safe update flow.
 *
 * A new version installs in the background and waits. The app shows an
 * "Update ready" banner; the new version only takes over when the person
 * taps Reload (never in the middle of a recording). Personal data lives in
 * localStorage and IndexedDB, which updates never touch.
 */

type Listener = (ready: boolean) => void;

let waiting: ServiceWorker | null = null;
const listeners = new Set<Listener>();

function emit() {
  listeners.forEach((l) => l(Boolean(waiting)));
}

export function onUpdateReady(listener: Listener): () => void {
  listeners.add(listener);
  listener(Boolean(waiting));
  return () => listeners.delete(listener);
}

export function applyUpdate(): void {
  if (!waiting) return;
  let reloaded = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (reloaded) return;
    reloaded = true;
    window.location.reload();
  });
  waiting.postMessage({ type: "SKIP_WAITING" });
}

export function registerServiceWorker(): void {
  if (!("serviceWorker" in navigator)) return;
  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register("./sw.js")
      .then((reg) => {
        const track = (worker: ServiceWorker | null) => {
          if (!worker) return;
          worker.addEventListener("statechange", () => {
            if (worker.state === "installed" && navigator.serviceWorker.controller) {
              waiting = worker;
              emit();
            }
          });
        };
        if (reg.waiting && navigator.serviceWorker.controller) {
          waiting = reg.waiting;
          emit();
        }
        reg.addEventListener("updatefound", () => track(reg.installing));
        // Check for a new version when the app comes back to the foreground.
        document.addEventListener("visibilitychange", () => {
          if (document.visibilityState === "visible") void reg.update().catch(() => {});
        });
      })
      .catch(() => {
        /* offline support is a bonus; the app works without it */
      });
  });
}

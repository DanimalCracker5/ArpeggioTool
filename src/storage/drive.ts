/**
 * Optional Google Drive backup.
 *
 * Uses Google Identity Services' token flow with the narrow `drive.file`
 * scope: the app can only see files it created itself, never the rest of
 * the user's Drive. The OAuth client ID is public configuration (not a
 * secret) and comes from VITE_GOOGLE_CLIENT_ID at build time; without it the
 * feature reports itself as not configured and stays hidden. Access tokens
 * live in memory only and expire after about an hour.
 *
 * See docs/GOOGLE_DRIVE.md for setup.
 */

const SCOPE = "https://www.googleapis.com/auth/drive.file";
const GIS_SRC = "https://accounts.google.com/gsi/client";
const NAME_PREFIX = "chords-in-a-key-backup";

interface TokenResponse {
  access_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
}

interface TokenClient {
  requestAccessToken(options?: { prompt?: string }): void;
}

interface GoogleOAuth {
  accounts: {
    oauth2: {
      initTokenClient(config: { client_id: string; scope: string; callback: (r: TokenResponse) => void; error_callback?: (e: { type: string; message?: string }) => void }): TokenClient;
      revoke(token: string, done?: () => void): void;
    };
  };
}

export function driveClientId(): string | null {
  const id = (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined)?.trim();
  return id && /\.apps\.googleusercontent\.com$/.test(id) ? id : null;
}

export function driveConfigured(): boolean {
  return driveClientId() !== null;
}

let token: { value: string; expires: number } | null = null;
let gisLoading: Promise<GoogleOAuth> | null = null;

export function driveConnected(): boolean {
  return Boolean(token && token.expires > Date.now() + 30000);
}

function loadGis(): Promise<GoogleOAuth> {
  const w = window as Window & { google?: GoogleOAuth };
  if (w.google?.accounts?.oauth2) return Promise.resolve(w.google);
  if (!gisLoading) {
    gisLoading = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = GIS_SRC;
      s.async = true;
      s.onload = () => (w.google?.accounts?.oauth2 ? resolve(w.google) : reject(new Error("Google sign-in didn't load.")));
      s.onerror = () => {
        gisLoading = null;
        reject(new Error("Couldn't reach Google (offline, or blocked by an extension)."));
      };
      document.head.appendChild(s);
    });
  }
  return gisLoading;
}

/** Ask the user to grant access (opens Google's popup). Must run from a click. */
export async function connectDrive(): Promise<void> {
  const clientId = driveClientId();
  if (!clientId) throw new Error("Google Drive backup isn't configured for this copy of the app.");
  const google = await loadGis();
  await new Promise<void>((resolve, reject) => {
    const client = google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: SCOPE,
      callback: (r) => {
        if (r.error || !r.access_token) reject(new Error(r.error_description || r.error || "Access wasn't granted."));
        else {
          token = { value: r.access_token, expires: Date.now() + (r.expires_in ?? 3600) * 1000 };
          resolve();
        }
      },
      error_callback: (e) => reject(new Error(e.type === "popup_closed" ? "The Google window was closed." : e.message || "Google sign-in failed.")),
    });
    client.requestAccessToken({ prompt: token ? "" : "consent" });
  });
}

export function disconnectDrive(): void {
  const w = window as Window & { google?: GoogleOAuth };
  if (token && w.google) w.google.accounts.oauth2.revoke(token.value);
  token = null;
}

async function api(url: string, init: RequestInit = {}): Promise<Response> {
  if (!driveConnected()) throw new Error("Connect Google Drive first (the connection lasts about an hour).");
  const res = await fetch(url, { ...init, headers: { ...(init.headers ?? {}), Authorization: `Bearer ${token!.value}` } });
  if (res.status === 401) {
    token = null;
    throw new Error("The Google connection expired. Connect again.");
  }
  if (!res.ok) throw new Error(`Google Drive error ${res.status}.`);
  return res;
}

export interface DriveFile {
  id: string;
  name: string;
  size: number | null;
  modifiedTime: string;
}

/** Upload a backup zip (resumable upload, so large audio backups work). */
export async function uploadToDrive(blob: Blob, name: string): Promise<DriveFile> {
  const start = await api("https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name,size,modifiedTime", {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=UTF-8", "X-Upload-Content-Type": "application/zip", "X-Upload-Content-Length": String(blob.size) },
    body: JSON.stringify({ name, mimeType: "application/zip", description: "Chords in a Key backup" }),
  });
  const location = start.headers.get("Location");
  if (!location) throw new Error("Google Drive didn't accept the upload.");
  const res = await api(location, { method: "PUT", headers: { "Content-Type": "application/zip" }, body: blob });
  const f = (await res.json()) as { id: string; name: string; size?: string; modifiedTime: string };
  return { id: f.id, name: f.name, size: f.size ? Number(f.size) : null, modifiedTime: f.modifiedTime };
}

/** Backups this app created (drive.file can't see anything else). */
export async function listDriveBackups(): Promise<DriveFile[]> {
  const q = encodeURIComponent(`name contains '${NAME_PREFIX}' and trashed = false`);
  const res = await api(`https://www.googleapis.com/drive/v3/files?q=${q}&orderBy=modifiedTime desc&pageSize=20&fields=files(id,name,size,modifiedTime)`);
  const data = (await res.json()) as { files?: { id: string; name: string; size?: string; modifiedTime: string }[] };
  return (data.files ?? []).map((f) => ({ id: f.id, name: f.name, size: f.size ? Number(f.size) : null, modifiedTime: f.modifiedTime }));
}

export async function downloadFromDrive(id: string): Promise<Blob> {
  const res = await api(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?alt=media`);
  return res.blob();
}

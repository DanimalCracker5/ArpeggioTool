import { useEffect, useMemo, useRef, useState } from "react";
import { closeProject, createProject, jamState, openProject } from "../jam/session";
import { downloadBlob } from "../jam/exportMix";
import { KIND_LABEL } from "../practice/exercises";
import { clearPracticeLog, deletePracticeEvent, usePracticeLog } from "../practice/log";
import {
  dailySeconds,
  describeMeasured,
  familiarity,
  formatDuration,
  keyCounts,
  neglectedKeys,
  recommendations,
  summarize,
  totals,
} from "../practice/stats";
import {
  backupFilename,
  daysSinceBackup,
  exportFullBackup,
  exportProjectZip,
  type ImportSummary,
  importProjects,
  practiceCsv,
  readArchive,
  restoreBackup,
} from "../storage/backup";
import { formatBytes, requestPersistence, type StorageInfo, storageInfo } from "../storage/db";
import { connectDrive, disconnectDrive, downloadFromDrive, driveConfigured, driveConnected, type DriveFile, listDriveBackups, uploadToDrive } from "../storage/drive";
import { deleteProject, duplicateProject, loadProjects, type Project, saveProject, useProjects } from "../storage/projects";
import { actions, store, useApp } from "../state/store";
import { keyName, parseKeyId } from "../theory/keys";
import { SubNav } from "../components/shell/Nav";

const PAGES = [
  { id: "dashboard", label: "Dashboard" },
  { id: "projects", label: "My Projects" },
  { id: "history", label: "History" },
  { id: "data", label: "Data & backup" },
];

/* --------------------------------- charts --------------------------------- */

function DailyBars({ days }: { days: { day: string; seconds: number }[] }) {
  const max = Math.max(60, ...days.map((d) => d.seconds));
  const [hover, setHover] = useState<number | null>(null);
  const label = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString(undefined, { weekday: "short", day: "numeric" });
  return (
    <figure className="chart">
      <figcaption className="chart-title">Minutes practiced, last {days.length} days</figcaption>
      <div className="bars" role="img" aria-label={`Daily practice: ${days.map((d) => `${label(d.day)} ${Math.round(d.seconds / 60)} min`).join(", ")}`} onMouseLeave={() => setHover(null)}>
        {days.map((d, i) => (
          <div key={d.day} className={`bar-col${hover === i ? " is-hover" : ""}`} onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} tabIndex={-1}>
            <div className="bar" style={{ height: `${(d.seconds / max) * 100}%` }} />
          </div>
        ))}
        {hover !== null && (
          <div className="chart-tip" style={{ left: `${((hover + 0.5) / days.length) * 100}%` }}>
            <strong>{formatDuration(days[hover].seconds)}</strong>
            <span>{label(days[hover].day)}</span>
          </div>
        )}
      </div>
      <div className="bars-axis" aria-hidden="true">
        <span>{label(days[0].day)}</span>
        <span>Today</span>
      </div>
      <details className="chart-table">
        <summary>Show as table</summary>
        <table>
          <tbody>
            {days.map((d) => (
              <tr key={d.day}>
                <th scope="row">{label(d.day)}</th>
                <td>{formatDuration(d.seconds)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}

function KeyBars({ counts }: { counts: [string, number][] }) {
  const max = Math.max(1, ...counts.map(([, n]) => n));
  return (
    <ul className="hbars" aria-label="Sessions per key">
      {counts.map(([id, n]) => {
        const k = parseKeyId(id);
        return (
          <li key={id} title={`${n} session${n === 1 ? "" : "s"}`}>
            <span className="hbar-label">{k ? keyName(k) : id}</span>
            <span className="hbar-track">
              <span className="hbar" style={{ width: `${(n / max) * 100}%` }} />
            </span>
            <span className="hbar-value">{n}</span>
          </li>
        );
      })}
    </ul>
  );
}

/* -------------------------------- dashboard -------------------------------- */

function Dashboard() {
  const { events, loaded, error } = usePracticeLog();
  const keyId = useApp((s) => s.data.key);
  const recent = useApp((s) => s.data.recent);
  const routines = useApp((s) => s.data.routines);
  const lastBackupAt = useApp((s) => s.data.lastBackupAt);
  const { projects } = useProjects();
  const t = totals(events);
  const days = dailySeconds(events, 14);
  const summary = summarize(events);
  const counts = [...keyCounts(events).entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
  const neglected = neglectedKeys(events);
  const recs = recommendations(events, Date.now(), keyId).slice(0, 4);
  const patterns = [...summary.values()].filter((s) => s.kind === "scale-pattern" || s.kind === "caged" || s.kind === "barre").sort((a, b) => b.last - a.last).slice(0, 8);
  const measured = [...summary.values()].filter((s) => s.best).sort((a, b) => b.last - a.last).slice(0, 6);
  const sinceBackup = daysSinceBackup(lastBackupAt);

  if (!loaded) return <p className="muted">Loading your practice history…</p>;

  return (
    <div className="dashboard">
      {error && <p className="notice">Your practice log couldn’t be read ({error}). New sessions may not be saved.</p>}
      <section className="card stat-row">
        {[
          ["Today", formatDuration(t.todaySec)],
          ["Last 7 days", formatDuration(t.weekSec)],
          ["All time", formatDuration(t.totalSec)],
          ["Sessions", String(t.sessions)],
          ["Streak", `${t.streak} day${t.streak === 1 ? "" : "s"}`],
        ].map(([label, value]) => (
          <div key={label} className="stat">
            <p className="eyebrow">{label}</p>
            <p className="stat-big">{value}</p>
          </div>
        ))}
      </section>

      {!events.length ? (
        <section className="card empty-state">
          <h2 className="card-title">Nothing logged yet</h2>
          <p>This page fills in from your own practice sessions: time, streaks, the keys you play in and how confident you feel. Everything stays on this device.</p>
          <ol className="ex-steps">
            <li>Open Practice and start a suggested exercise, or press “Practice this” in any Explore tool.</li>
            <li>Finish the session and (optionally) rate how it went.</li>
            <li>Come back here to see your week.</li>
          </ol>
          <button type="button" className="btn btn-primary" onClick={() => actions.navigate({ section: "practice", sub: "home" })}>
            Start practicing
          </button>
        </section>
      ) : (
        <>
          <section className="card">
            <DailyBars days={days} />
            {!t.practicedToday && t.streak > 0 && <p className="muted small">Practice today to keep your {t.streak}-day streak.</p>}
          </section>
          <div className="dash-grid">
            <section className="card">
              <h2 className="card-title">Suggested next</h2>
              <ul className="rec-list">
                {recs.map((r) => (
                  <li key={r.id} className="rec">
                    <div>
                      <p className="rec-text">{r.text}</p>
                      <p className="muted small">{r.why}</p>
                    </div>
                    <button type="button" className="btn btn-sm btn-primary" onClick={() => actions.startExercise(r.spec)}>
                      Start
                    </button>
                  </li>
                ))}
              </ul>
            </section>
            <section className="card">
              <h2 className="card-title">Keys you practice in</h2>
              {counts.length ? <KeyBars counts={counts} /> : <p className="muted">Sessions with a key show up here.</p>}
              {neglected.length > 0 && (
                <p className="muted small">
                  Not yet practiced: {neglected.map((id) => keyName(parseKeyId(id)!)).join(", ")}
                  {neglected.length >= 6 ? "…" : ""}
                </p>
              )}
            </section>
            <section className="card">
              <h2 className="card-title">Shapes & patterns</h2>
              <p className="muted small">How often and how recently, kept separate from how confident you said you feel.</p>
              {patterns.length ? (
                <ul className="ex-list">
                  {patterns.map((p) => (
                    <li key={p.item}>
                      <div>
                        <p>{p.label}</p>
                        <p className="muted small">{familiarity(p)}</p>
                      </div>
                      <button type="button" className="btn btn-sm" onClick={() => actions.startExercise(p.spec)}>
                        Again
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted">Practice a scale pattern, barre shape or CAGED form to track it here.</p>
              )}
            </section>
            <section className="card">
              <h2 className="card-title">Measured results</h2>
              {measured.length ? (
                <ul className="ex-list">
                  {measured.map((m) => (
                    <li key={m.item}>
                      <div>
                        <p>{m.label}</p>
                        <p className="muted small">
                          Latest: {describeMeasured(m.measured!)}
                          {m.best && m.best !== m.measured ? ` · best: ${describeMeasured(m.best)}` : ""}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted">The fretboard quiz, one-minute changes and the timing drill record real measurements here.</p>
              )}
            </section>
          </div>
        </>
      )}

      <div className="dash-grid">
        <section className="card">
          <h2 className="card-title">Recent chords</h2>
          {recent.length ? <p>{recent.length} chords opened recently in the Library.</p> : <p className="muted">Chords you open in the Library appear here.</p>}
          <button type="button" className="btn btn-sm" onClick={() => actions.navigate({ section: "library", sub: "" })}>
            Library →
          </button>
        </section>
        <section className="card">
          <h2 className="card-title">Recent projects</h2>
          {projects.length ? (
            <ul className="ex-list">
              {projects.slice(0, 3).map((p) => (
                <li key={p.id}>
                  <div>
                    <p>{p.name}</p>
                    <p className="muted small">edited {new Date(p.updatedAt).toLocaleDateString()}</p>
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={async () => {
                      await openProject(p.id);
                      actions.navigate({ section: "practice", sub: "jam" });
                    }}
                  >
                    Open
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">No Jam Studio projects yet.</p>
          )}
        </section>
        <section className="card">
          <h2 className="card-title">My routine</h2>
          <p className="muted">
            {routines.length ? `${routines.length} exercise${routines.length === 1 ? "" : "s"} saved.` : "No routine yet."}{" "}
            <button type="button" className="link-btn" onClick={() => actions.navigate({ section: "practice", sub: "home" })}>
              Practice home
            </button>
          </p>
        </section>
        <section className="card">
          <h2 className="card-title">Backup</h2>
          <p className="muted">{sinceBackup === null ? "You haven’t exported a full backup yet." : `Last full backup ${sinceBackup === 0 ? "today" : `${sinceBackup} days ago`}.`}</p>
          <button type="button" className="btn btn-sm" onClick={() => actions.navigate({ section: "progress", sub: "data" })}>
            Data & backup →
          </button>
        </section>
      </div>
    </div>
  );
}

/* -------------------------------- projects -------------------------------- */

function Projects() {
  const { projects, loaded } = useProjects();
  const globalKey = useApp((s) => s.data.key);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const file = useRef<HTMLInputElement | null>(null);

  const open = async (id: string) => {
    await openProject(id);
    actions.navigate({ section: "practice", sub: "jam" });
  };

  return (
    <div className="projects">
      <section className="card">
        <div className="card-head">
          <h1 className="card-title">My Projects</h1>
          <div className="control-row">
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={async () => {
                await createProject(`Jam in ${keyName(parseKeyId(globalKey)!)}`, globalKey);
                actions.navigate({ section: "practice", sub: "jam" });
              }}
            >
              New project
            </button>
            <button type="button" className="btn btn-sm" onClick={() => file.current?.click()}>
              Import project
            </button>
            <input
              ref={file}
              type="file"
              accept=".zip,application/zip"
              hidden
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (!f) return;
                try {
                  const summary = await readArchive(f);
                  if (!summary.projects.length) throw new Error("No projects were found in that file.");
                  const ids = await importProjects(summary);
                  setMessage(`Imported ${ids.length} project${ids.length === 1 ? "" : "s"} as new copies.${summary.warnings.length ? ` ${summary.warnings.join(" ")}` : ""}`);
                } catch (err) {
                  setMessage(err instanceof Error ? err.message : "Import failed.");
                }
              }}
            />
          </div>
        </div>
        {message && (
          <p className="notice" role="status">
            {message}
          </p>
        )}
        {!loaded && <p className="muted">Loading…</p>}
        {loaded && !projects.length && <p className="muted">No projects yet. A project holds a chord progression, its backing band settings and your recorded takes.</p>}
        <ul className="project-list">
          {projects.map((p) => (
            <ProjectRow key={p.id} project={p} busy={busy === p.id} onOpen={() => void open(p.id)} setBusy={setBusy} setMessage={setMessage} />
          ))}
        </ul>
      </section>
    </div>
  );
}

function ProjectRow({ project, busy, onOpen, setBusy, setMessage }: { project: Project; busy: boolean; onOpen: () => void; setBusy: (id: string | null) => void; setMessage: (m: string | null) => void }) {
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(project.name);
  const k = parseKeyId(project.key);
  return (
    <li className="project-row">
      <div className="project-info">
        {renaming ? (
          <form
            className="inline-form"
            onSubmit={async (e) => {
              e.preventDefault();
              await saveProject({ ...project, name: name.trim() || project.name });
              await loadProjects(true);
              setRenaming(false);
            }}
          >
            <input value={name} onChange={(e) => setName(e.target.value)} aria-label="Project name" maxLength={60} autoFocus />
            <button type="submit" className="btn btn-sm">
              Save
            </button>
          </form>
        ) : (
          <p className="project-title">{project.name}</p>
        )}
        <p className="muted small">
          {k ? keyName(k) : project.key} · {project.bpm} bpm · {project.chords.length} chords · {project.tracks.length} track{project.tracks.length === 1 ? "" : "s"} · edited {new Date(project.updatedAt).toLocaleString()}
        </p>
      </div>
      <div className="control-row wrap">
        <button type="button" className="btn btn-sm btn-primary" onClick={onOpen}>
          Open
        </button>
        <button type="button" className="btn btn-sm" onClick={() => setRenaming((r) => !r)}>
          Rename
        </button>
        <button
          type="button"
          className="btn btn-sm"
          disabled={busy}
          onClick={async () => {
            setBusy(project.id);
            const copy = await duplicateProject(project.id);
            await loadProjects(true);
            setBusy(null);
            setMessage(copy ? `Duplicated as “${copy.name}”.` : "Couldn't duplicate.");
          }}
        >
          Duplicate
        </button>
        <button
          type="button"
          className="btn btn-sm"
          disabled={busy}
          onClick={async () => {
            setBusy(project.id);
            try {
              downloadBlob(await exportProjectZip(project), backupFilename("project", project.name));
            } catch (e) {
              setMessage(e instanceof Error ? e.message : "Export failed.");
            }
            setBusy(null);
          }}
        >
          {busy ? "Working…" : "Export"}
        </button>
        <button
          type="button"
          className="btn btn-sm btn-quiet danger"
          onClick={async () => {
            if (!window.confirm(`Delete “${project.name}” and all of its recordings? This can’t be undone. Export it first if you might want it back.`)) return;
            await deleteProject(project.id);
            if (jamState().project?.id === project.id) closeProject();
            if (store.get().data.activeProjectId === project.id) actions.setActiveProject(null);
            await loadProjects(true);
          }}
        >
          Delete
        </button>
      </div>
    </li>
  );
}

/* --------------------------------- history --------------------------------- */

function History() {
  const { events } = usePracticeLog();
  const [limit, setLimit] = useState(50);
  const list = useMemo(() => [...events].sort((a, b) => b.start - a.start), [events]);
  return (
    <section className="card">
      <h1 className="card-title">Practice history</h1>
      {!list.length && <p className="muted">No sessions logged yet.</p>}
      <ul className="history">
        {list.slice(0, limit).map((e) => (
          <li key={e.id}>
            <div>
              <p>{e.label}</p>
              <p className="muted small">
                {new Date(e.start).toLocaleString()} · {formatDuration(e.durationSec)} · {KIND_LABEL[e.kind]}
                {e.confidence ? ` · you rated ${e.confidence}/5` : ""}
                {e.measured ? ` · ${describeMeasured(e.measured)}` : ""}
              </p>
            </div>
            <button
              type="button"
              className="btn btn-sm btn-quiet"
              aria-label={`Delete ${e.label} session`}
              onClick={() => {
                if (window.confirm("Delete this session from your history?")) void deletePracticeEvent(e.id);
              }}
            >
              Delete
            </button>
          </li>
        ))}
      </ul>
      {list.length > limit && (
        <button type="button" className="btn" onClick={() => setLimit((l) => l + 100)}>
          Show more
        </button>
      )}
    </section>
  );
}

/* ----------------------------------- data ----------------------------------- */

function DriveCard({ onArchive }: { onArchive: (blob: Blob) => void }) {
  const data = useApp((s) => s.data);
  const [connected, setConnected] = useState(driveConnected());
  const [files, setFiles] = useState<DriveFile[] | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!driveConfigured()) {
    return (
      <section className="card">
        <h2 className="card-title">Google Drive backup</h2>
        <p className="muted">Not set up in this copy of the app. Whoever hosts it can enable it by adding a Google OAuth client ID (see docs/GOOGLE_DRIVE.md). Until then, use the backup file above and keep it wherever you like.</p>
      </section>
    );
  }
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setStatus(null);
    try {
      await fn();
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "Something went wrong.");
    }
    setConnected(driveConnected());
    setBusy(false);
  };
  return (
    <section className="card">
      <h2 className="card-title">Google Drive backup (optional)</h2>
      <p className="muted small">The app asks only for access to files it creates itself (Google’s “drive.file” permission). It can’t see anything else in your Drive. Nothing uploads unless you press a button here.</p>
      {!connected ? (
        <button type="button" className="btn" disabled={busy} onClick={() => run(connectDrive)}>
          Connect Google Drive
        </button>
      ) : (
        <div className="control-row wrap">
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy}
            onClick={() =>
              run(async () => {
                setStatus("Packing backup…");
                const r = await exportFullBackup(data);
                setStatus(`Uploading ${formatBytes(r.blob.size)}…`);
                await uploadToDrive(r.blob, backupFilename("backup"));
                actions.markBackedUp();
                setStatus("Uploaded to Google Drive.");
              })
            }
          >
            Back up to Drive now
          </button>
          <button type="button" className="btn" disabled={busy} onClick={() => run(async () => setFiles(await listDriveBackups()))}>
            Show Drive backups
          </button>
          <button
            type="button"
            className="btn btn-quiet"
            onClick={() => {
              disconnectDrive();
              setConnected(false);
              setFiles(null);
            }}
          >
            Disconnect
          </button>
        </div>
      )}
      {files && (
        <ul className="ex-list">
          {!files.length && <li className="muted">No backups from this app in your Drive.</li>}
          {files.map((f) => (
            <li key={f.id}>
              <div>
                <p>{f.name}</p>
                <p className="muted small">
                  {new Date(f.modifiedTime).toLocaleString()} · {formatBytes(f.size)}
                </p>
              </div>
              <button type="button" className="btn btn-sm" disabled={busy} onClick={() => run(async () => onArchive(await downloadFromDrive(f.id)))}>
                Restore…
              </button>
            </li>
          ))}
        </ul>
      )}
      {status && <p role="status">{status}</p>}
    </section>
  );
}

function RestoreDialog({ summary, onDone }: { summary: ImportSummary; onDone: (message: string) => void }) {
  const [settings, setSettings] = useState(Boolean(summary.settings));
  const [practice, setPractice] = useState(summary.practice.length > 0 || summary.progressions.length > 0);
  const [projects, setProjects] = useState(summary.projects.length > 0);
  const [busy, setBusy] = useState(false);
  const takes = summary.projects.reduce((a, p) => a + p.takes.length, 0);
  return (
    <div className="restore card">
      <h2 className="card-title">Restore from {summary.type === "project" ? "project file" : "backup"}</h2>
      {summary.createdAt && <p className="muted small">Made {new Date(summary.createdAt).toLocaleString()}</p>}
      {summary.settings && (
        <label className="check">
          <input type="checkbox" checked={settings} onChange={(e) => setSettings(e.target.checked)} />
          <span>Settings, ratings and favorites ({Object.keys(summary.settings.progress).length} rated chords): replaces the current ones</span>
        </label>
      )}
      {(summary.practice.length > 0 || summary.progressions.length > 0) && (
        <label className="check">
          <input type="checkbox" checked={practice} onChange={(e) => setPractice(e.target.checked)} />
          <span>
            {summary.practice.length} practice sessions and {summary.progressions.length} saved progressions: merged with yours
          </span>
        </label>
      )}
      {summary.projects.length > 0 && (
        <label className="check">
          <input type="checkbox" checked={projects} onChange={(e) => setProjects(e.target.checked)} />
          <span>
            {summary.projects.length} project{summary.projects.length === 1 ? "" : "s"} with {takes} take{takes === 1 ? "" : "s"}: same projects are replaced by the backup’s version
          </span>
        </label>
      )}
      {summary.warnings.length > 0 && (
        <ul className="notice small">
          {summary.warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      )}
      <div className="control-row">
        <button
          type="button"
          className="btn btn-primary"
          disabled={busy || (!settings && !practice && !projects)}
          onClick={async () => {
            setBusy(true);
            try {
              await restoreBackup(summary, { practice, projects });
              if (settings && summary.settings) actions.replaceData(summary.settings);
              onDone("Restore complete.");
            } catch (e) {
              onDone(e instanceof Error ? `Restore failed: ${e.message}` : "Restore failed.");
            }
          }}
        >
          Restore selected
        </button>
        <button type="button" className="btn btn-quiet" onClick={() => onDone("Restore cancelled.")}>
          Cancel
        </button>
      </div>
    </div>
  );
}

function DataPage() {
  const data = useApp((s) => s.data);
  const { events } = usePracticeLog();
  const [info, setInfo] = useState<StorageInfo | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [restore, setRestore] = useState<ImportSummary | null>(null);
  const file = useRef<HTMLInputElement | null>(null);
  const refresh = () => void storageInfo().then(setInfo);
  useEffect(refresh, []);
  const sinceBackup = daysSinceBackup(data.lastBackupAt);

  const loadArchive = async (blob: Blob) => {
    try {
      setRestore(await readArchive(blob));
      setMessage(null);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "That file couldn't be read.");
    }
  };

  return (
    <div className="data-page">
      <section className="card">
        <h1 className="card-title">Storage on this device</h1>
        {info ? (
          <>
            <p>
              Using <strong>{formatBytes(info.usage)}</strong>
              {info.quota ? ` of about ${formatBytes(info.quota)} the browser allows` : ""}.{" "}
              {info.mode === "memory" ? <strong>This browser isn’t letting the app store data (private mode?): nothing will survive closing the tab.</strong> : null}
            </p>
            {info.quota && info.usage !== null && (
              <div className="meter" aria-hidden="true">
                <div className={`meter-fill${info.usage / info.quota > 0.8 ? " is-hot" : ""}`} style={{ width: `${Math.min(100, (info.usage / info.quota) * 100)}%` }} />
              </div>
            )}
            <p className="muted small">
              {info.persisted
                ? "Storage is marked persistent: the browser won’t clear it to free space."
                : "The browser may clear app data when the device runs low on space, especially if you rarely open the app. Ask for persistent storage, and keep backups."}
            </p>
            {!info.persisted && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={async () => {
                  const ok = await requestPersistence();
                  setMessage(ok ? "Storage is now persistent." : "The browser declined (it often grants this after you install the app or use it more).");
                  refresh();
                }}
              >
                Ask for persistent storage
              </button>
            )}
          </>
        ) : (
          <p className="muted">Checking…</p>
        )}
      </section>

      <section className="card">
        <h2 className="card-title">Full backup</h2>
        <p>
          One .zip with your settings, ratings, favorites, practice history, saved progressions, projects and every recording.{" "}
          {sinceBackup === null ? "You haven’t made one yet." : `Last one: ${sinceBackup === 0 ? "today" : `${sinceBackup} days ago`}.`}
        </p>
        {(sinceBackup === null || sinceBackup > 14) && events.length > 0 && <p className="notice small">It’s a good time for a backup: browser storage can be cleared, and there’s no account copy.</p>}
        <div className="control-row wrap">
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                const r = await exportFullBackup(data);
                downloadBlob(r.blob, backupFilename("backup"));
                actions.markBackedUp();
                setMessage(`Backup saved: ${r.projects} projects, ${r.takes} takes, ${formatBytes(r.blob.size)}.${r.missing ? ` ${r.missing} takes had no audio and were skipped.` : ""}`);
              } catch (e) {
                setMessage(e instanceof Error ? e.message : "Backup failed.");
              }
              setBusy(false);
            }}
          >
            {busy ? "Packing…" : "Download full backup"}
          </button>
          <button type="button" className="btn" onClick={() => file.current?.click()}>
            Restore from file…
          </button>
          <input
            ref={file}
            type="file"
            accept=".zip,application/zip"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void loadArchive(f);
            }}
          />
        </div>
        <p className="muted small">The small settings-only backup (JSON) is still in Settings ⚙ for older copies of the app.</p>
        {restore && (
          <RestoreDialog
            summary={restore}
            onDone={(m) => {
              setRestore(null);
              setMessage(m);
              refresh();
            }}
          />
        )}
        {message && (
          <p className="notice" role="status">
            {message}
          </p>
        )}
      </section>

      <DriveCard onArchive={(blob) => void loadArchive(blob)} />

      <section className="card">
        <h2 className="card-title">Practice history</h2>
        <p className="muted">{events.length} sessions logged.</p>
        <div className="control-row wrap">
          <button type="button" className="btn" disabled={!events.length} onClick={() => downloadBlob(new Blob([practiceCsv(events)], { type: "text/csv" }), `practice-history-${new Date().toISOString().slice(0, 10)}.csv`)}>
            Export as CSV
          </button>
          <button
            type="button"
            className="btn btn-quiet danger"
            disabled={!events.length}
            onClick={() => {
              if (window.confirm(`Delete all ${events.length} practice sessions? This can’t be undone unless you have a backup.`)) void clearPracticeLog();
            }}
          >
            Clear practice history
          </button>
        </div>
      </section>
    </div>
  );
}

export function ProgressView() {
  const sub = useApp((s) => s.route.sub);
  const page = PAGES.some((p) => p.id === sub) ? sub : "dashboard";
  return (
    <div className="section-progress">
      <SubNav section="progress" pages={PAGES} label="My Progress pages" />
      {page === "dashboard" && <Dashboard />}
      {page === "projects" && <Projects />}
      {page === "history" && <History />}
      {page === "data" && <DataPage />}
    </div>
  );
}

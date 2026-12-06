import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { agentLog, getProject, getSetting, getWatch, listProjects, listWatches, saveSource, saveWatch, setSetting, workspace } from './db';
import { ingest, MAX_TEXT } from './ingestion';
import { slug } from './library';
import { cancelRun, executeRun, newRun } from './pipeline';
import type { Project, RunTrigger, WatchConfig } from './types';

/**
 * The autonomous loop. It watches one inbox folder per project, files new sources, and starts a
 * re-assessment without anyone at the keyboard. Everything it is allowed to do is decided here,
 * in code: which folder, which file types, how many sources and runs, and whether it may act at all.
 */

export const POLL_MS = Number(process.env.EVIDENCELENS_POLL_MS) || 4000;
/** A file must be unchanged for this long before it is read, so half-copied files are never ingested. */
export const STABLE_MS = 2000;
export const MAX_SOURCES = 10;
export function autoRunsPerHour() {
  return Math.max(0, Number(process.env.EVIDENCELENS_AUTO_RUNS_PER_HOUR ?? 6));
}

const INSTRUCTIONS = '_HOW-TO-USE.txt';

export function watchRoot() {
  return path.resolve(/* turbopackIgnore: true */ process.env.EVIDENCELENS_WATCH_DIR || 'watch');
}

export function watchFolderFor(project: Project) {
  return path.join(/* turbopackIgnore: true */ watchRoot(), `${slug(project.title, 'project')}-${project.id.slice(0, 8)}`);
}

type AgentState = {
  timer?: ReturnType<typeof setInterval>;
  scanning: boolean;
  lastScan?: string;
  inflight: Map<string, Promise<void>>;
  autoRuns: Map<string, number[]>;
};
const globals = globalThis as unknown as { evidenceAgent?: AgentState };
const state: AgentState = (globals.evidenceAgent ??= { scanning: false, inflight: new Map(), autoRuns: new Map() });

export function isPaused() {
  return getSetting('agent_paused') === 'true';
}

export function agentStatus() {
  return {
    running: Boolean(state.timer),
    paused: isPaused(),
    lastScan: state.lastScan ?? null,
    pollMs: POLL_MS,
    autoRunsPerHour: autoRunsPerHour(),
    activeRuns: [...state.inflight.keys()],
    watchRoot: watchRoot(),
  };
}

/** Turn watching on or off for a project. The folder is created by the application, with usage instructions. */
export function configureWatch(projectId: string, enabled: boolean): WatchConfig {
  const project = getProject(projectId);
  const existing = getWatch(projectId);
  const folder = existing?.folder ?? watchFolderFor(project);
  if (enabled) {
    for (const sub of ['', 'processed', 'rejected']) mkdirSync(path.join(/* turbopackIgnore: true */ folder, sub), { recursive: true });
    const help = path.join(/* turbopackIgnore: true */ folder, INSTRUCTIONS);
    if (!existsSync(help)) {
      writeFileSync(help, `EvidenceLens watch folder for: ${project.title}\n\nDrop UTF-8 .txt, .md, .html or reading-list .json files here.\nThe agent files each new source into the project, re-assesses the question, and writes\nupdated notes to the research library. Accepted files move to processed/, refused ones to\nrejected/ with a .reason.txt explaining why. Files starting with _ or . are ignored.\n`, 'utf8');
    }
  }
  const config: WatchConfig = { newsIntervalMinutes: 60, ...existing, projectId, enabled, folder, updatedAt: new Date().toISOString() };
  saveWatch(config);
  agentLog(projectId, enabled ? 'watch_enabled' : 'watch_disabled', { folder });
  return config;
}

const INBOX_TYPES = /\.(txt|md|markdown|html?|json)$/i;
/** Files waiting in one inbox. Uploads beyond this are refused, so a hosted inbox cannot fill the disk. */
export const MAX_WAITING = MAX_SOURCES;

/**
 * Turns an uploaded file's name into one the agent will pick up: no folders, only safe characters,
 * and no leading `.` or `_`, which the agent treats as hidden. Unsupported types are refused here.
 */
export function inboxFileName(name: string) {
  const base = name.split(/[\\/]/).pop() ?? '';
  const safe = base.replace(/[^\w.-]/g, '_').slice(-120).replace(/^[._]+/, '');
  if (!INBOX_TYPES.test(safe)) throw new Error('Supported files: TXT, Markdown, HTML, reading-list JSON');
  return safe;
}

function waitingFiles(folder: string) {
  return readdirSync(folder, { withFileTypes: true }).filter(entry => entry.isFile() && !/^[._]/.test(entry.name) && !entry.name.endsWith('.tmp'));
}

/**
 * The browser's way into the agent's inbox. The file is written into the project's watch folder,
 * exactly as if someone had saved it there; the agent loop then files it on its own schedule, with
 * the same checks, budgets and kill switch as any other file. Watching is turned on if it was off.
 * The bytes go to a temporary name first and are renamed when complete, so the agent never reads half a file.
 */
export function deliverToInbox(projectId: string, name: string, bytes: Uint8Array) {
  const fileName = inboxFileName(name);
  if (bytes.byteLength > 10 * 1024 * 1024) throw new Error('Files must be 10 MB or smaller');
  const existing = getWatch(projectId);
  const config = existing?.enabled ? existing : configureWatch(projectId, true);
  mkdirSync(config.folder, { recursive: true });
  if (waitingFiles(config.folder).length >= MAX_WAITING) throw new Error(`The inbox already has ${MAX_WAITING} files waiting. Let the agent file them first.`);

  const dot = fileName.lastIndexOf('.');
  let target = fileName;
  for (let n = 2; existsSync(path.join(/* turbopackIgnore: true */ config.folder, target)); n++) target = `${fileName.slice(0, dot)}-${n}${fileName.slice(dot)}`;
  const temporary = path.join(/* turbopackIgnore: true */ config.folder, `${randomUUID()}.tmp`);
  writeFileSync(temporary, bytes);
  renameSync(temporary, path.join(/* turbopackIgnore: true */ config.folder, target));

  agentLog(projectId, 'inbox_received', { file: target, bytes: bytes.byteLength });
  return { file: target, folder: config.folder, paused: isPaused(), pollMs: POLL_MS };
}

/**
 * Kill switch. Pausing is persisted (it survives restarts) and every active run is cancelled, which
 * aborts its in-flight provider request instead of letting it finish.
 */
export function setPaused(paused: boolean) {
  setSetting('agent_paused', String(paused));
  const cancelled: string[] = [];
  if (paused) {
    // Cancel every active run, including manually started ones: the switch means "stop acting now".
    for (const project of listProjects()) {
      for (const run of workspace(project.id).runs.filter(r => r.status === 'running')) {
        cancelRun(run.id);
        cancelled.push(run.id);
      }
    }
  }
  agentLog(null, paused ? 'agent_paused' : 'agent_resumed', { cancelledRuns: cancelled });
  return { ...agentStatus(), cancelledRuns: cancelled };
}

function moveTo(folder: string, sub: 'processed' | 'rejected', file: string, reason?: string) {
  mkdirSync(path.join(/* turbopackIgnore: true */ folder, sub), { recursive: true });
  const target = path.join(/* turbopackIgnore: true */ folder, sub, `${new Date().toISOString().replace(/[:.]/g, '-')}_${file}`);
  renameSync(path.join(/* turbopackIgnore: true */ folder, file), target);
  if (reason) writeFileSync(`${target}.reason.txt`, `${reason}\n`, 'utf8');
  return path.relative(/* turbopackIgnore: true */ folder, target);
}

function withinBudget(projectId: string) {
  const hourAgo = Date.now() - 3_600_000;
  const recent = (state.autoRuns.get(projectId) ?? []).filter(t => t > hourAgo);
  state.autoRuns.set(projectId, recent);
  return recent.length < autoRunsPerHour();
}

/** Start a run on the agent's own initiative, subject to the pause switch, credentials, and hourly budget. */
export function startAutonomousRun(projectId: string, trigger: RunTrigger): string | null {
  if (isPaused()) {
    agentLog(projectId, 'run_skipped', { reason: 'Agent is paused (kill switch).', trigger });
    return null;
  }
  if (!process.env.GEMINI_API_KEY) {
    agentLog(projectId, 'run_skipped', { reason: 'GEMINI_API_KEY is not configured; sources were filed but not analysed.', trigger });
    return null;
  }
  if (!withinBudget(projectId)) {
    agentLog(projectId, 'run_skipped', { reason: `Hourly autonomous run budget (${autoRunsPerHour()}) reached.`, trigger });
    return null;
  }
  try {
    const run = newRun(projectId, trigger);
    state.autoRuns.get(projectId)!.push(Date.now());
    agentLog(projectId, 'run_started', { runId: run.id, trigger });
    const execution = executeRun(run.id)
      .catch(error => agentLog(projectId, 'run_crashed', { runId: run.id, error: String(error) }))
      .finally(() => state.inflight.delete(run.id));
    state.inflight.set(run.id, execution);
    return run.id;
  } catch (error) {
    agentLog(projectId, 'run_skipped', { reason: error instanceof Error ? error.message : String(error), trigger });
    return null;
  }
}

export type ScanReport = { projectId: string; accepted: string[]; rejected: string[]; deferred: string[]; runId: string | null };

/** One pass over one project's inbox. Exported for tests and for the "Check now" control. */
export function scanProject(config: WatchConfig, now = Date.now()): ScanReport {
  const report: ScanReport = { projectId: config.projectId, accepted: [], rejected: [], deferred: [], runId: null };
  if (isPaused()) throw new Error('The agent is paused. Resume it before checking the watch folder.');
  if (!existsSync(config.folder)) return report;
  const files = readdirSync(config.folder, { withFileTypes: true })
    .filter(entry => entry.isFile() && !entry.name.startsWith('.') && !entry.name.startsWith('_') && !entry.name.endsWith('.tmp'))
    .map(entry => entry.name)
    .sort();
  if (!files.length) return report;

  const data = workspace(config.projectId);
  if (data.runs.some(r => r.status === 'running')) {
    // Never change the source set under a running analysis; pick the files up on a later pass.
    report.deferred = files;
    return report;
  }
  let sourceCount = data.sources.length;
  let textBudget = data.sources.reduce((n, s) => n + s.text.length, 0);
  const hashes = new Set(data.sources.map(s => s.hash));

  for (const name of files) {
    const full = path.join(/* turbopackIgnore: true */ config.folder, name);
    const stat = statSync(full);
    if (now - stat.mtimeMs < STABLE_MS) {
      report.deferred.push(name);
      continue;
    }
    const reject = (reason: string) => {
      const moved = moveTo(config.folder, 'rejected', name, reason);
      report.rejected.push(name);
      agentLog(config.projectId, 'file_rejected', { file: name, movedTo: moved, reason });
    };
    if (sourceCount >= MAX_SOURCES) {
      reject(`The project already has the maximum of ${MAX_SOURCES} sources.`);
      continue;
    }
    try {
      const bytes = new Uint8Array(readFileSync(full));
      const source = ingest(config.projectId, name, bytes);
      if (hashes.has(source.hash)) {
        reject('An identical source (same SHA-256) is already in the project.');
        continue;
      }
      if (textBudget + source.text.length > MAX_TEXT) {
        reject(`Adding this file would exceed the project's ${MAX_TEXT.toLocaleString()}-character budget. Nothing was truncated.`);
        continue;
      }
      if (source.status === 'error') {
        reject(`No usable text: ${source.issues.map(i => i.message).join(' ')}`);
        continue;
      }
      source.origin = 'watch folder';
      saveSource(source, bytes);
      sourceCount++;
      textBudget += source.text.length;
      hashes.add(source.hash);
      const moved = moveTo(config.folder, 'processed', name);
      report.accepted.push(name);
      agentLog(config.projectId, 'source_filed', { file: name, sourceId: source.id, hash: source.hash, status: source.status, issues: source.issues.map(i => i.kind), movedTo: moved });
    } catch (error) {
      reject(error instanceof Error ? error.message : String(error));
    }
  }

  if (report.accepted.length) report.runId = startAutonomousRun(config.projectId, { kind: 'watch-folder', files: report.accepted });
  return report;
}

export function scanAll(): ScanReport[] {
  // While paused the agent takes no actions at all: files stay untouched in the inbox until resumed.
  if (state.scanning || isPaused()) return [];
  state.scanning = true;
  try {
    state.lastScan = new Date().toISOString();
    return listWatches()
      .filter(w => w.enabled)
      .map(config => {
        try {
          return scanProject(config);
        } catch (error) {
          agentLog(config.projectId, 'scan_failed', { error: String(error) });
          return { projectId: config.projectId, accepted: [], rejected: [], deferred: [], runId: null };
        }
      });
  } finally {
    state.scanning = false;
  }
}

/** Start the polling loop once per server process. Polling is used instead of fs.watch because it is reliable on synced folders. */
export function startAgent() {
  if (state.timer) return;
  state.timer = setInterval(scanAll, POLL_MS);
  state.timer.unref?.();
  agentLog(null, 'agent_started', { pollMs: POLL_MS, watchRoot: watchRoot(), paused: isPaused() });
}

export function stopAgent() {
  if (state.timer) clearInterval(state.timer);
  state.timer = undefined;
}

/** Resolves when every autonomous run started by this process has settled. */
export async function waitForAgentIdle() {
  while (state.inflight.size) await Promise.allSettled([...state.inflight.values()]);
}

import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type { AgentEvent, Project, Run, Source, TraceEvent, WatchConfig, Workspace } from './types';

const globals = globalThis as unknown as { evidenceDb?: DatabaseSync };
export const dataDir = path.resolve(/* turbopackIgnore: true */ process.env.EVIDENCELENS_DATA_DIR || '.data');
export function db() {
  if (!globals.evidenceDb) {
    mkdirSync(path.join(dataDir, 'originals'), { recursive: true });
    const database = new DatabaseSync(path.join(dataDir, 'evidencelens.sqlite'));
    database.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
      CREATE TABLE IF NOT EXISTS projects (id TEXT PRIMARY KEY, data TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS sources (id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id), data TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS runs (id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id), data TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS events (id INTEGER PRIMARY KEY AUTOINCREMENT, run_id TEXT NOT NULL REFERENCES runs(id), time TEXT NOT NULL, stage TEXT NOT NULL, event TEXT NOT NULL, details TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS watch_configs (project_id TEXT PRIMARY KEY REFERENCES projects(id), data TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS agent_events (id INTEGER PRIMARY KEY AUTOINCREMENT, time TEXT NOT NULL, project_id TEXT, event TEXT NOT NULL, details TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);`);
    globals.evidenceDb = database;
    // Local worker jobs cannot survive process restarts. Never leave them apparently running.
    const stale = database.prepare('SELECT data FROM runs').all() as { data: string }[];
    for (const row of stale) {
      const run = JSON.parse(row.data) as Run;
      if (run.status === 'running') {
        run.status = 'failed'; run.error = 'The local server restarted. Start a new run.'; run.finishedAt = new Date().toISOString();
        database.prepare('UPDATE runs SET data=? WHERE id=?').run(JSON.stringify(run), run.id);
      }
    }
  }
  return globals.evidenceDb;
}
export function listProjects(): Project[] {
  return (db().prepare('SELECT data FROM projects ORDER BY rowid DESC').all() as { data: string }[]).map(r => JSON.parse(r.data));
}
export function createProject(title: string, question: string): Project {
  const project = { id: randomUUID(), title, question, createdAt: new Date().toISOString() };
  db().prepare('INSERT INTO projects VALUES (?,?)').run(project.id, JSON.stringify(project)); return project;
}
export function workspace(id: string): Workspace {
  const row = db().prepare('SELECT data FROM projects WHERE id=?').get(id) as { data: string } | undefined;
  if (!row) throw new Error('Project not found');
  const sources = (db().prepare('SELECT data FROM sources WHERE project_id=? ORDER BY rowid').all(id) as { data: string }[]).map(r => JSON.parse(r.data) as Source);
  const runs = (db().prepare('SELECT data FROM runs WHERE project_id=? ORDER BY rowid DESC').all(id) as { data: string }[]).map(r => JSON.parse(r.data) as Run);
  return { project: JSON.parse(row.data), sources, runs };
}
export function saveSource(source: Source, original: Uint8Array) {
  writeFileSync(path.join(dataDir, 'originals', source.id), original, { flag: 'wx' });
  db().prepare('INSERT INTO sources VALUES (?,?,?)').run(source.id, source.projectId, JSON.stringify(source));
}
export function saveRun(run: Run) {
  db().prepare('INSERT INTO runs VALUES (?,?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data').run(run.id, run.projectId, JSON.stringify(run));
}
export function getRun(id: string): Run {
  const row = db().prepare('SELECT data FROM runs WHERE id=?').get(id) as { data: string } | undefined;
  if (!row) throw new Error('Run not found'); return JSON.parse(row.data);
}
export function redact(value: unknown): unknown {
  const serialized = JSON.stringify(value) ?? 'null';
  let safe = serialized;
  for (const key of [process.env.GEMINI_API_KEY, process.env.AKTA_API_KEY]) {
    if (key) safe = safe.split(key).join('[REDACTED]');
  }
  safe = safe.replace(/AIza[\w-]{25,}/g, '[REDACTED]');
  return JSON.parse(safe);
}
export function log(runId: string, stage: string, event: string, details: unknown = {}) {
  db().prepare('INSERT INTO events(run_id,time,stage,event,details) VALUES (?,?,?,?,?)').run(runId, new Date().toISOString(), stage, event, JSON.stringify(redact(details)));
}
export function trace(runId: string): TraceEvent[] {
  return (db().prepare('SELECT * FROM events WHERE run_id=? ORDER BY id').all(runId) as { id: number; run_id: string; time: string; stage: string; event: string; details: string }[]).map(r => ({ id: r.id, runId: r.run_id, time: r.time, stage: r.stage, event: r.event, details: JSON.parse(r.details) }));
}

export function getProject(id: string): Project {
  const row = db().prepare('SELECT data FROM projects WHERE id=?').get(id) as { data: string } | undefined;
  if (!row) throw new Error('Project not found');
  return JSON.parse(row.data);
}

export function getWatch(projectId: string): WatchConfig | undefined {
  const row = db().prepare('SELECT data FROM watch_configs WHERE project_id=?').get(projectId) as { data: string } | undefined;
  return row ? JSON.parse(row.data) : undefined;
}

export function saveWatch(config: WatchConfig) {
  db()
    .prepare('INSERT INTO watch_configs VALUES (?,?) ON CONFLICT(project_id) DO UPDATE SET data=excluded.data')
    .run(config.projectId, JSON.stringify(config));
}

export function listWatches(): WatchConfig[] {
  const rows = db().prepare('SELECT data FROM watch_configs ORDER BY rowid').all() as { data: string }[];
  return rows.map(r => JSON.parse(r.data));
}

export function getSetting(key: string): string | undefined {
  const row = db().prepare('SELECT value FROM settings WHERE key=?').get(key) as { value: string } | undefined;
  return row?.value;
}

export function setSetting(key: string, value: string) {
  db().prepare('INSERT INTO settings VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(key, value);
}

/** Record an agent-level decision. Details are redacted exactly like run traces. */
export function agentLog(projectId: string | null, event: string, details: unknown = {}) {
  db()
    .prepare('INSERT INTO agent_events(time,project_id,event,details) VALUES (?,?,?,?)')
    .run(new Date().toISOString(), projectId, event, JSON.stringify(redact(details)));
}

export function agentEvents(projectId?: string, limit = 100): AgentEvent[] {
  const rows = (projectId
    ? db().prepare('SELECT * FROM agent_events WHERE project_id=? OR project_id IS NULL ORDER BY id DESC LIMIT ?').all(projectId, limit)
    : db().prepare('SELECT * FROM agent_events ORDER BY id DESC LIMIT ?').all(limit)) as { id: number; time: string; project_id: string | null; event: string; details: string }[];
  return rows.map(r => ({ id: r.id, time: r.time, projectId: r.project_id, event: r.event, details: JSON.parse(r.details) }));
}

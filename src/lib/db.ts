import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type { Project, Run, Source, TraceEvent, Workspace } from './types';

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
      CREATE TABLE IF NOT EXISTS events (id INTEGER PRIMARY KEY AUTOINCREMENT, run_id TEXT NOT NULL REFERENCES runs(id), time TEXT NOT NULL, stage TEXT NOT NULL, event TEXT NOT NULL, details TEXT NOT NULL);`);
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

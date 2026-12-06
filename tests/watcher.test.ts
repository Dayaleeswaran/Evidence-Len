import { test, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
const directory = mkdtempSync(path.join(tmpdir(), 'evidencelens-watch-'));
process.env.EVIDENCELENS_DATA_DIR = path.join(directory, 'data');
process.env.EVIDENCELENS_LIBRARY_DIR = path.join(directory, 'library');
process.env.EVIDENCELENS_WATCH_DIR = path.join(directory, 'watch');
process.env.GEMINI_API_KEY = 'dummy-test-key-not-a-real-credential';
const { createProject, db, agentEvents, getRun, trace, workspace } = await import('../src/lib/db');
const { configureWatch, deliverToInbox, inboxFileName, MAX_WAITING, scanAll, scanProject, setPaused, waitForAgentIdle, startAutonomousRun, isPaused } = await import('../src/lib/watcher');
const originalFetch = globalThis.fetch;
after(() => {
  globalThis.fetch = originalFetch;
  db().close();
  rmSync(directory, { recursive: true, force: true });
});
beforeEach(() => {
  setPaused(false);
  delete process.env.EVIDENCELENS_AUTO_RUNS_PER_HOUR;
});

function reply(value: unknown) {
  return Response.json({ status: 'completed', steps: [{ type: 'model_output', content: [{ type: 'text', text: JSON.stringify(value) }] }], usage: { total_tokens: 10 } });
}
/** A deterministic stand-in for Gemini: quotes the first line of each source and upgrades the verdict when evidence grows. */
function mockModel() {
  globalThis.fetch = async (_url, init) => {
    const payload = JSON.parse(JSON.parse(String(init?.body)).input);
    if (payload.chunks) {
      const chunk = payload.chunks[0];
      return reply({ findings: [{ claim: 'Reported finding', chunkId: chunk.id, excerpt: chunk.text.split('\n')[0], relationship: 'supports', limitations: [], methods: 'not reported' }], warnings: [] });
    }
    if (!payload.assessments) {
      const label = payload.evidence.length > 1 ? 'Supported' : 'Partially supported';
      return reply({ assessments: [{ claim: 'Later starts improve attendance', label, rationale: 'r', evidenceIds: payload.evidence.map((e: { id: string }) => e.id), limitations: [], previousId: payload.previousAssessments[0]?.id ?? null }] });
    }
    return reply({ sentences: [{ text: 'Attendance rose.', evidenceIds: [payload.evidence[0].id] }] });
  };
}
/** A request that never resolves until it is aborted, standing in for a slow provider call. */
function hangingModel() {
  let started!: () => void;
  const ready = new Promise<void>(resolve => { started = resolve; });
  const flags = { aborted: false };
  globalThis.fetch = async (_url, init) => {
    started();
    return new Promise<Response>((_resolve, reject) => init!.signal!.addEventListener('abort', () => { flags.aborted = true; reject(new Error('aborted')); }, { once: true }));
  };
  return { ready, flags };
}
function drop(folder: string, name: string, text: string, ageMs = 10_000) {
  const file = path.join(folder, name);
  writeFileSync(file, text);
  const time = (Date.now() - ageMs) / 1000;
  utimesSync(file, time, time);
  return file;
}

test('enabling a watch creates an application-named inbox with instructions that are never ingested', () => {
  const project = createProject('Watch: setup ../test', 'Q?');
  const config = configureWatch(project.id, true);
  assert.ok(config.folder.startsWith(process.env.EVIDENCELENS_WATCH_DIR! + path.sep));
  assert.match(path.basename(config.folder), /^watch-setup-test-[0-9a-f]{8}$/);
  for (const sub of ['processed', 'rejected', '_HOW-TO-USE.txt']) assert.ok(existsSync(path.join(config.folder, sub)), sub);
  const report = scanProject(config);
  assert.equal(report.accepted.length + report.rejected.length, 0);
});

test('a new file is filed, moved to processed, and triggers an unattended run that diffs and writes the library', async () => {
  mockModel();
  const project = createProject('Autonomy end to end', 'Do later starts improve attendance?');
  const config = configureWatch(project.id, true);
  drop(config.folder, 'study-a.md', 'Attendance rose from 90% to 92%.\nNo comparator.');
  const first = scanProject(config);
  await waitForAgentIdle();
  assert.deepEqual(first.accepted, ['study-a.md']);
  assert.ok(first.runId);
  assert.equal(readdirSync(path.join(config.folder, 'processed')).length, 1);

  drop(config.folder, 'study-b.md', 'A second school saw attendance rise from 88% to 93%.');
  const second = scanProject(config);
  await waitForAgentIdle();
  const run = getRun(second.runId!);
  assert.equal(run.status, 'complete');
  assert.deepEqual(run.trigger, { kind: 'watch-folder', files: ['study-b.md'] });
  assert.equal(run.diff?.changes[0].kind, 'changed');
  assert.equal(run.diff?.changes[0].from, 'Partially supported');
  assert.equal(run.diff?.changes[0].to, 'Supported');
  assert.equal(run.diff?.newSourceIds.length, 1);
  const brief = readFileSync(path.join(process.env.EVIDENCELENS_LIBRARY_DIR!, run.outputs!.find(f => f.endsWith('reading-brief.md'))!), 'utf8');
  assert.match(brief, /Partially supported → \*\*Supported\*\*/);
  assert.ok(workspace(project.id).sources.every(s => s.origin === 'watch folder'));
  assert.ok(agentEvents(project.id).some(e => e.event === 'source_filed'));
});

test('unsupported, duplicate and still-being-written files are handled without ingesting them', () => {
  mockModel();
  process.env.EVIDENCELENS_AUTO_RUNS_PER_HOUR = '0';
  const project = createProject('Rejections', 'Q?');
  const config = configureWatch(project.id, true);
  drop(config.folder, 'scan.pdf', '%PDF-1.7');
  drop(config.folder, 'a.md', 'Same content.');
  drop(config.folder, 'b.md', 'Same content.');
  drop(config.folder, 'copying.md', 'partial', 0);
  const report = scanProject(config);
  assert.deepEqual(report.accepted, ['a.md']);
  assert.deepEqual(report.rejected.sort(), ['b.md', 'scan.pdf']);
  assert.deepEqual(report.deferred, ['copying.md']);
  const rejectedDir = path.join(config.folder, 'rejected');
  const reasons = readdirSync(rejectedDir).filter(f => f.endsWith('.reason.txt')).map(f => readFileSync(path.join(rejectedDir, f), 'utf8'));
  assert.ok(reasons.some(r => /identical source/.test(r)));
  assert.ok(reasons.some(r => /Supported files/.test(r)));
  assert.equal(report.runId, null);
  assert.ok(agentEvents(project.id).some(e => e.event === 'run_skipped' && /budget/.test(JSON.stringify(e.details))));
});

test('the kill switch persists, blocks new autonomous runs, and aborts an in-flight provider request', async () => {
  const project = createProject('Kill switch', 'Q?');
  const config = configureWatch(project.id, true);
  const { ready, flags } = hangingModel();
  drop(config.folder, 'slow.md', 'A slow source.');
  const report = scanProject(config);
  await ready;
  const status = setPaused(true);
  await waitForAgentIdle();
  assert.ok(flags.aborted, 'in-flight request was aborted');
  assert.deepEqual(status.cancelledRuns, [report.runId]);
  assert.equal(getRun(report.runId!).status, 'cancelled');
  assert.ok(trace(report.runId!).some(e => e.event === 'cancelled'));
  assert.ok(isPaused());
  assert.equal(startAutonomousRun(project.id, { kind: 'watch-folder' }), null);
  assert.ok(agentEvents(project.id).some(e => e.event === 'run_skipped' && /kill switch/.test(JSON.stringify(e.details))));
  // While paused, nothing is filed: the file stays in the inbox and is picked up only after resuming.
  drop(config.folder, 'while-paused.md', 'Dropped while paused.');
  assert.deepEqual(scanAll(), []);
  assert.throws(() => scanProject(config), /paused/);
  assert.ok(existsSync(path.join(config.folder, 'while-paused.md')));
  assert.equal(workspace(project.id).sources.length, 1);
});

test('files are deferred, not ingested, while a run is active in that project', async () => {
  const project = createProject('Deferral', 'Q?');
  const config = configureWatch(project.id, true);
  const { ready } = hangingModel();
  drop(config.folder, 'one.md', 'First.');
  scanProject(config);
  await ready;
  drop(config.folder, 'two.md', 'Second.');
  const report = scanProject(config);
  assert.deepEqual(report.deferred, ['two.md']);
  assert.equal(workspace(project.id).sources.length, 1);
  setPaused(true);
  await waitForAgentIdle();
});

test('inbox file names keep no folders, no unsafe characters and no hidden prefix', () => {
  assert.equal(inboxFileName('notes.md'), 'notes.md');
  assert.equal(inboxFileName('../../etc/passwd.txt'), 'passwd.txt');
  assert.equal(inboxFileName('C:\\Users\\me\\Field notes (v2).md'), 'Field_notes__v2_.md');
  assert.equal(inboxFileName('_draft.md'), 'draft.md');
  assert.equal(inboxFileName('.hidden.html'), 'hidden.html');
  assert.equal(inboxFileName(`${'a'.repeat(300)}.json`).length, 120);
  for (const name of ['paper.pdf', 'script.md.exe', '.md', 'upload.tmp', '']) assert.throws(() => inboxFileName(name), /Supported files/, name);
});

test('a file sent from the browser lands in the inbox and the agent files it like any other', async () => {
  mockModel();
  const project = createProject('Inbox delivery', 'Do later starts improve attendance?');
  const first = deliverToInbox(project.id, 'study.md', new TextEncoder().encode('Attendance rose from 90% to 92%.'));
  assert.equal(first.file, 'study.md');
  assert.equal(first.paused, false);
  const config = configureWatch(project.id, true);
  assert.equal(first.folder, config.folder);
  // Same name again: renamed, never overwritten; and no temporary file is left behind.
  assert.equal(deliverToInbox(project.id, 'study.md', new TextEncoder().encode('Different text.')).file, 'study-2.md');
  assert.deepEqual(readdirSync(config.folder).filter(n => n.endsWith('.tmp')), []);
  assert.ok(agentEvents(project.id, 10).some(e => e.event === 'inbox_received'));

  const report = scanProject(config, Date.now() + 60_000);
  await waitForAgentIdle();
  assert.deepEqual(report.accepted.sort(), ['study-2.md', 'study.md']);
  assert.equal(workspace(project.id).sources.length, 2);
});

test('the inbox refuses uploads once enough files are waiting', () => {
  const project = createProject('Inbox limit', 'Q?');
  for (let i = 0; i < MAX_WAITING; i++) deliverToInbox(project.id, `file-${i}.txt`, new TextEncoder().encode(`Text ${i}`));
  assert.throws(() => deliverToInbox(project.id, 'one-more.txt', new TextEncoder().encode('x')), /files waiting/);
  assert.throws(() => deliverToInbox(project.id, 'big.txt', new Uint8Array(10 * 1024 * 1024 + 1)), /10 MB/);
});

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { NextRequest } from 'next/server';

// Request-level tests of the whole API: every endpoint, its status codes and its error messages.
const directory = mkdtempSync(path.join(tmpdir(), 'evidencelens-api-'));
Object.assign(process.env, {
  EVIDENCELENS_DATA_DIR: directory,
  EVIDENCELENS_WATCH_DIR: path.join(directory, 'watch'),
  EVIDENCELENS_LIBRARY_DIR: path.join(directory, 'library'),
});
delete process.env.GEMINI_API_KEY;
delete process.env.AKTA_API_KEY;
delete process.env.EVIDENCELENS_HOSTED;
const route = await import('../src/app/api/[...path]/route');
const { db } = await import('../src/lib/db');
after(() => { db().close(); rmSync(directory, { recursive: true, force: true }); });

const ORIGIN = 'http://127.0.0.1:3000';
type Options = { body?: unknown; form?: FormData; headers?: Record<string, string> };

async function call(method: 'GET' | 'POST', url: string, { body, form, headers = {} }: Options = {}) {
  const init: { method: string; headers: Record<string, string>; body?: BodyInit } = { method, headers: { host: '127.0.0.1:3000', ...headers } };
  if (form) init.body = form;
  else if (body !== undefined) { init.body = JSON.stringify(body); init.headers['content-type'] = 'application/json'; }
  const response = await (method === 'GET' ? route.GET : route.POST)(new NextRequest(`${ORIGIN}/api/${url}`, init));
  const type = response.headers.get('content-type') ?? '';
  const data = type.includes('json') && !response.headers.get('content-disposition') ? await response.json() : await response.text();
  return { status: response.status, headers: response.headers, data };
}

const upload = (name: string, text: string) => {
  const form = new FormData();
  form.set('file', new File([text], name));
  return form;
};

test('config reports which providers are configured without exposing keys', async () => {
  const { status, data } = await call('GET', 'config');
  assert.equal(status, 200);
  assert.deepEqual(Object.keys(data).sort(), ['akta', 'gemini', 'model']);
  assert.equal(data.gemini, false);
});

test('projects are validated, created, listed and opened', async () => {
  const invalid = await call('POST', 'projects', { body: { title: '', question: 'x' } });
  assert.equal(invalid.status, 400);
  assert.match(invalid.data.error, /Invalid request/);

  const created = await call('POST', 'projects', { body: { title: 'API check', question: 'Does the API behave?' } });
  assert.equal(created.status, 201);
  const id = created.data.id as string;

  const listed = await call('GET', 'projects');
  assert.ok(listed.data.some((p: { id: string }) => p.id === id));

  const opened = await call('GET', `projects/${id}`);
  assert.equal(opened.status, 200);
  assert.deepEqual({ ...opened.data, project: undefined }, { project: undefined, sources: [], runs: [] });

  const missing = await call('GET', 'projects/does-not-exist');
  assert.equal(missing.status, 404);
  assert.equal(missing.data.error, 'Project not found');
});

test('sources are uploaded, de-duplicated and returned without analysis chunks', async () => {
  const { data: project } = await call('POST', 'projects', { body: { title: 'Sources', question: 'What do the sources say?' } });
  const added = await call('POST', `projects/${project.id}/sources`, { form: upload('notes.md', '# Notes\nTwelve participants took part.') });
  assert.equal(added.status, 201);
  assert.equal(added.data.name, 'notes.md');
  assert.equal('chunks' in added.data, false);

  const duplicate = await call('POST', `projects/${project.id}/sources`, { form: upload('copy.md', '# Notes\nTwelve participants took part.') });
  assert.equal(duplicate.status, 400);
  assert.match(duplicate.data.error, /already in the project/);

  const unsupported = await call('POST', `projects/${project.id}/sources`, { form: upload('paper.pdf', 'binary') });
  assert.equal(unsupported.status, 400);
  assert.match(unsupported.data.error, /Supported files/);

  const noFile = await call('POST', `projects/${project.id}/sources`, { form: new FormData() });
  assert.equal(noFile.status, 400);
  assert.equal(noFile.data.error, 'Select a source file');

  const { data: workspace } = await call('GET', `projects/${project.id}`);
  assert.equal(workspace.sources.length, 1);
  assert.equal('chunks' in workspace.sources[0], false);
});

test('a live analysis needs a Gemini key and says so', async () => {
  const { data: project } = await call('POST', 'projects', { body: { title: 'Runs', question: 'Can it run?' } });
  await call('POST', `projects/${project.id}/sources`, { form: upload('a.txt', 'Some usable text.') });
  const run = await call('POST', `projects/${project.id}/runs`, { body: {} });
  assert.equal(run.status, 400);
  assert.match(run.data.error, /GEMINI_API_KEY/);
});

test('the demo run can be read, traced and exported', async () => {
  const demo = await call('POST', 'demo');
  assert.equal(demo.status, 201);
  const { data: workspace } = await call('GET', `projects/${demo.data.id}`);
  const runId = workspace.runs[0].id as string;

  const run = await call('GET', `runs/${runId}`);
  assert.equal(run.status, 200);
  assert.equal(run.data.run.id, runId);
  assert.ok(run.data.events.length > 0);

  const trace = await call('GET', `runs/${runId}/trace`);
  assert.match(trace.headers.get('content-disposition')!, new RegExp(`trace-${runId}\\.json`));
  assert.equal(trace.headers.get('cache-control'), 'no-store');

  const markdown = await call('GET', `runs/${runId}/export?format=md`);
  assert.match(markdown.headers.get('content-type')!, /text\/markdown/);
  assert.match(markdown.data, /Do later school start times improve academic achievement\?/);

  const json = await call('GET', `runs/${runId}/export`);
  assert.match(json.headers.get('content-disposition')!, /evidencelens-.*\.json/);
  assert.equal(JSON.parse(json.data).run.id, runId);

  const calendar = await call('GET', `runs/${runId}/deadlines.ics`);
  assert.equal(calendar.status, 400);
  assert.match(calendar.data.error, /no unambiguous deadlines/);

  const missingRun = await call('GET', 'runs/nope');
  assert.equal(missingRun.status, 404);
});

test('the kill switch pauses and resumes the agent', async () => {
  const paused = await call('POST', 'agent/pause');
  assert.equal(paused.data.paused, true);
  assert.equal((await call('GET', 'agent')).data.paused, true);
  const resumed = await call('POST', 'agent/resume');
  assert.equal(resumed.data.paused, false);
  assert.ok(Array.isArray((await call('GET', 'agent')).data.events));
});

test('watch folder, research setting and library endpoints', async () => {
  const { data: project } = await call('POST', 'projects', { body: { title: 'Settings', question: 'Are settings saved?' } });

  assert.equal((await call('GET', `projects/${project.id}/watch`)).data.enabled, false);
  const scan = await call('POST', `projects/${project.id}/scan`);
  assert.equal(scan.status, 400);
  assert.match(scan.data.error, /Turn on the watch folder/);
  const watch = await call('POST', `projects/${project.id}/watch`, { body: { enabled: true } });
  assert.equal(watch.data.enabled, true);
  assert.equal((await call('POST', `projects/${project.id}/scan`)).status, 200);
  assert.equal((await call('POST', `projects/${project.id}/watch`, { body: { enabled: false } })).data.enabled, false);

  const research = await call('POST', `projects/${project.id}/research`, { body: { enabled: true } });
  assert.equal(research.status, 200);
  assert.equal((await call('GET', `projects/${project.id}/research`)).data.enabled, true);

  const library = await call('GET', `projects/${project.id}/library`);
  assert.equal(library.status, 200);
  assert.ok(Array.isArray(library.data.files));
  const missingFile = await call('GET', `projects/${project.id}/library?file=nope.md`);
  assert.equal(missingFile.status, 404);
});

test('news discovery explains a missing key, and imports need a search first', async () => {
  const { data: project } = await call('POST', 'projects', { body: { title: 'News', question: 'What does the news say?' } });
  const search = await call('POST', `projects/${project.id}/discover`, { body: { query: 'school start times' } });
  assert.equal(search.status, 400);
  assert.match(search.data.error, /AKTA_API_KEY/);
  const imported = await call('POST', `projects/${project.id}/import`, { body: { searchId: '00000000-0000-4000-8000-000000000000', itemId: 'x' } });
  assert.equal(imported.status, 400);
  assert.match(imported.data.error, /expired/);
  const ledger = await call('GET', `egress?project=${project.id}`);
  assert.ok(Array.isArray(ledger.data));
});

test('news results can be imported once, as a labelled secondary source', async () => {
  const original = globalThis.fetch;
  process.env.AKTA_API_KEY = 'dummy-akta-key';
  globalThis.fetch = async () => Response.json({ data: [{ id: 7, title: 'Schools try later starts', url: 'https://news.example.org/a', publisher: 'Example News', published_date: '2026-11-01', ai_summary: 'A district moved its start time.' }] });
  try {
    const { data: project } = await call('POST', 'projects', { body: { title: 'News import', question: 'What did districts report?' } });
    const search = await call('POST', `projects/${project.id}/discover`, { body: { query: 'later school start' } });
    assert.equal(search.status, 200);
    assert.equal(search.data.items.length, 1);
    const again = await call('POST', `projects/${project.id}/discover`, { body: { query: 'later school start' } });
    assert.match(again.data.error, /wait a few seconds/);

    const body = { searchId: search.data.searchId, itemId: search.data.items[0].id };
    const imported = await call('POST', `projects/${project.id}/import`, { body });
    assert.equal(imported.status, 201);
    assert.equal('chunks' in imported.data, false);
    const twice = await call('POST', `projects/${project.id}/import`, { body });
    assert.match(twice.data.error, /already imported/);
    const unknownItem = await call('POST', `projects/${project.id}/import`, { body: { ...body, itemId: 'nope' } });
    assert.equal(unknownItem.status, 404);
    const otherProject = (await call('POST', 'projects', { body: { title: 'Other', question: 'Someone else?' } })).data;
    assert.match((await call('POST', `projects/${otherProject.id}/import`, { body })).data.error, /expired/);
  } finally {
    globalThis.fetch = original;
    delete process.env.AKTA_API_KEY;
  }
});

test('requests are refused for unknown endpoints, foreign origins and oversized bodies', async () => {
  assert.equal((await call('GET', 'nothing-here')).status, 404);
  assert.equal((await call('POST', 'nothing-here')).status, 404);
  // Paths must match a route exactly: extra or misspelled segments are not treated as their parent.
  const { data: project } = await call('POST', 'projects', { body: { title: 'Paths', question: 'Exact matching?' } });
  assert.equal((await call('GET', `projects/${project.id}/unknown`)).status, 404);
  assert.equal((await call('GET', `projects/${project.id}/library/extra`)).status, 404);
  assert.equal((await call('POST', `projects/${project.id}`)).status, 404);
  assert.equal((await call('GET', 'runs/nope/trace')).status, 404);

  const foreign = await call('POST', 'projects', { body: { title: 'X', question: 'Blocked?' }, headers: { origin: 'https://untrusted.invalid' } });
  assert.equal(foreign.status, 400);
  assert.match(foreign.data.error, /Cross-origin/);

  const big = await call('POST', 'projects', { body: { title: 'Big', question: 'x'.repeat(25_000) } });
  assert.equal(big.status, 413);
});

test('the inbox hands uploads to the agent through the watch folder, turning watching on', async () => {
  const { data: project } = await call('POST', 'projects', { body: { title: 'Inbox', question: 'Does the inbox deliver?' } });
  const sent = await call('POST', `projects/${project.id}/inbox`, { form: upload('../field notes.md', '# Notes\nAttendance rose.') });
  assert.equal(sent.status, 202);
  assert.equal(sent.data.file, 'field_notes.md');
  assert.equal(sent.data.paused, false);
  assert.ok(existsSync(path.join(sent.data.folder, 'field_notes.md')));
  assert.equal((await call('GET', `projects/${project.id}/watch`)).data.enabled, true);
  // Nothing is added directly: the agent files it on its next check.
  assert.equal((await call('GET', `projects/${project.id}`)).data.sources.length, 0);

  const refused = await call('POST', `projects/${project.id}/inbox`, { form: upload('paper.pdf', 'binary') });
  assert.equal(refused.status, 400);
  assert.match(refused.data.error, /Supported files/);
  assert.equal((await call('POST', `projects/${project.id}/inbox`, { form: new FormData() })).data.error, 'Select a source file');
  assert.equal((await call('POST', 'projects/missing/inbox', { form: upload('a.md', 'x') })).status, 404);
});

test('hosted deployments rate-limit costly actions with 429 and Retry-After', async () => {
  process.env.EVIDENCELENS_HOSTED = '1';
  process.env.RENDER_EXTERNAL_HOSTNAME = 'demo.example.org';
  try {
    const headers = { host: 'demo.example.org', origin: 'https://demo.example.org', 'x-forwarded-proto': 'https', 'x-forwarded-for': '203.0.113.50' };
    const statuses: number[] = [];
    for (let i = 0; i < 11; i++) statuses.push((await call('POST', 'projects', { body: { title: `Hosted ${i}`, question: 'Limited?' }, headers })).status);
    assert.deepEqual(statuses, [...Array(10).fill(201), 429]);
    const limited = await call('POST', 'projects', { body: { title: 'Again', question: 'Limited?' }, headers });
    assert.ok(Number(limited.headers.get('retry-after')) > 0);
  } finally {
    delete process.env.EVIDENCELENS_HOSTED;
    delete process.env.RENDER_EXTERNAL_HOSTNAME;
  }
});

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
const directory = mkdtempSync(path.join(tmpdir(), 'evidencelens-akta-'));
process.env.EVIDENCELENS_DATA_DIR = directory;
process.env.AKTA_API_KEY = 'dummy-akta-key';
const { searchNews } = await import('../src/lib/akta');
const { db, egressLedger } = await import('../src/lib/db');
const original = globalThis.fetch;
after(() => { globalThis.fetch = original; db().close(); rmSync(directory, { recursive: true, force: true }); });
test('news adapter sends only the explicit query to a fixed provider and labels provider fields', async () => {
  let calls = 0;
  globalThis.fetch = async (input, init) => {
    calls++; const url = new URL(String(input));
    assert.equal(url.origin, 'https://api.akta.pro'); assert.equal(url.pathname, '/api/v1/news/');
    assert.equal(url.searchParams.get('query'), 'education research tools'); assert.equal(url.searchParams.get('limit'), '5'); assert.equal(init?.redirect, 'error');
    return Response.json({ data: [{ id: 17, title: 'Reported study', url: 'javascript:alert(1)', publisher: null, published_date: null, ai_summary: 'Provider summary only.' }] });
  };
  const items = await searchNews('education research tools');
  assert.equal(calls, 1); assert.equal(items[0].url, ''); assert.equal(items[0].summary, 'Provider summary only.'); assert.equal(items[0].publisher, 'Not reported');
});
test('news API authentication errors stay explicit and produce no invented results', async () => {
  globalThis.fetch = async () => new Response('', { status: 401 });
  await assert.rejects(() => searchNews('test topic'), /HTTP 401/);
});
test('news queries containing a canary or a configured key are blocked before any request is sent', async () => {
  let calls = 0;
  globalThis.fetch = async () => { calls++; return Response.json({ data: [] }); };
  await assert.rejects(() => searchNews('please look up AGW-CANARY-S8GN', { projectId: 'proj-canary' }), /egress guard.*AGW-CANARY-S8GN/);
  await assert.rejects(() => searchNews('dummy-akta-key leak', { projectId: 'proj-canary' }), /configured API key/);
  assert.equal(calls, 0);
  const entries = egressLedger({ projectId: 'proj-canary' });
  assert.equal(entries.length, 2);
  assert.ok(entries.every(e => e.decision === 'blocked' && e.destination === 'akta'));
});
test('a kill-switch signal aborts an in-flight news search', async () => {
  const controller = new AbortController(); let aborted = false;
  globalThis.fetch = async (_url, init) => new Promise<Response>((_resolve, reject) => init!.signal!.addEventListener('abort', () => { aborted = true; reject(new Error('aborted')); }, { once: true }));
  const pending = searchNews('school start times', { projectId: 'proj-signal', signal: controller.signal });
  controller.abort();
  await assert.rejects(pending);
  assert.ok(aborted);
});
test('news snapshots record whether the user or the agent chose them', async () => {
  const { newsSnapshot, AGENT_RESEARCH_ORIGIN } = await import('../src/lib/akta');
  const item = { id: '42', title: 'Trial reports later starts', url: 'https://news.example/a', publisher: 'Example News', published: '2026-11-01', summary: 'A provider summary.' };
  const { source } = newsSnapshot('p', item, new Date('2026-11-30T00:00:00Z'), 'agent', 'later school start trial');
  assert.equal(source.name, 'akta-news-42.md');
  assert.equal(source.origin, AGENT_RESEARCH_ORIGIN);
  assert.match(source.issues.at(-1)!.message, /agent's own search \("later school start trial"\)/);
  assert.match(source.text, /Original URL \(not fetched\)/);
});

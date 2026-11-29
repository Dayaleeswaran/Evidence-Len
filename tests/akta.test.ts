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
  await assert.rejects(() => searchNews('please look up AGW-CANARY-S8GN', 'proj-canary'), /egress guard.*AGW-CANARY-S8GN/);
  await assert.rejects(() => searchNews('dummy-akta-key leak', 'proj-canary'), /configured API key/);
  assert.equal(calls, 0);
  const entries = egressLedger({ projectId: 'proj-canary' });
  assert.equal(entries.length, 2);
  assert.ok(entries.every(e => e.decision === 'blocked' && e.destination === 'akta'));
});

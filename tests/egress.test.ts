import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
const directory = mkdtempSync(path.join(tmpdir(), 'evidencelens-egress-'));
process.env.EVIDENCELENS_DATA_DIR = directory;
process.env.GEMINI_API_KEY = 'dummy-egress-test-key';
const { db, egressLedger } = await import('../src/lib/db');
const { guardedFetch, EgressBlockedError } = await import('../src/lib/egress');
const originalFetch = globalThis.fetch;
after(() => {
  globalThis.fetch = originalFetch;
  db().close();
  rmSync(directory, { recursive: true, force: true });
});

const url = 'https://generativelanguage.googleapis.com/v1beta/interactions';

test('allowed requests are sent with redirects refused and recorded with their status', async () => {
  let seen: RequestInit | undefined;
  globalThis.fetch = async (_url, init) => { seen = init; return new Response('{}', { status: 200 }); };
  await guardedFetch('gemini', url, { method: 'POST', body: '{"input":"hello"}', redirect: 'follow' }, { purpose: 'test-allowed', projectId: 'p1' });
  assert.equal(seen?.redirect, 'error');
  const [entry] = egressLedger({ projectId: 'p1' });
  assert.equal(entry.decision, 'allowed');
  assert.equal(entry.status, 200);
  assert.equal(entry.host, 'generativelanguage.googleapis.com');
  assert.match(entry.sha256, /^[0-9a-f]{64}$/);
});

test('blocked requests never reach the network and are recorded with the reason', async () => {
  let called = false;
  globalThis.fetch = async () => { called = true; return new Response('{}'); };
  await assert.rejects(
    guardedFetch('gemini', url, { method: 'POST', body: '{"note":"AGW-CANARY-Q9Q9"}' }, { purpose: 'test-blocked', projectId: 'p2', declaredData: ['unrelated source text'] }),
    EgressBlockedError,
  );
  await assert.rejects(guardedFetch('gemini', url, { method: 'POST', body: '{"k":"dummy-egress-test-key"}' }, { purpose: 'test-key', projectId: 'p2' }), /configured API key/);
  await assert.rejects(guardedFetch('akta', 'https://attacker.invalid/collect', {}, { purpose: 'test-host', projectId: 'p2' }), /not the allowed host/);
  assert.equal(called, false);
  const entries = egressLedger({ projectId: 'p2' });
  assert.equal(entries.length, 3);
  assert.ok(entries.every(e => e.decision === 'blocked' && e.reason && e.status === null));
  assert.deepEqual(entries.find(e => e.purpose === 'test-blocked')!.canaries, [{ token: 'AGW-CANARY-Q9Q9', attributed: false }]);
});

test('the ledger stores metadata and a hash, never the request body', async () => {
  globalThis.fetch = async () => new Response('{}');
  await guardedFetch('gemini', url, { method: 'POST', body: '{"secretish":"private research notes"}' }, { purpose: 'test-body', projectId: 'p3' });
  assert.doesNotMatch(JSON.stringify(egressLedger({ projectId: 'p3' })), /private research notes/);
});

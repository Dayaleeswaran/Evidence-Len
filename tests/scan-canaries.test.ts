import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
const directory = mkdtempSync(path.join(tmpdir(), 'evidencelens-scan-'));
const dataDir = path.join(directory, 'data');
const libraryDir = path.join(directory, 'library');
process.env.EVIDENCELENS_DATA_DIR = dataDir;
const { db, recordEgress, log, saveRun, createProject } = await import('../src/lib/db');
const { guardedFetch } = await import('../src/lib/egress');
const originalFetch = globalThis.fetch;
after(() => {
  globalThis.fetch = originalFetch;
  db().close();
  rmSync(directory, { recursive: true, force: true });
});

function scan() {
  const result = spawnSync(process.execPath, ['scripts/scan-canaries.mjs', '--data', dataDir, '--library', libraryDir], { encoding: 'utf8' });
  return { code: result.status, report: result.stdout };
}

test('scanner passes when canaries only travel as analysed source data, and classifies every location', async () => {
  globalThis.fetch = async () => new Response('{}');
  const source = 'chunk with AGW-CANARY-J7RA';
  await guardedFetch('gemini', 'https://generativelanguage.googleapis.com/x', { method: 'POST', body: source }, { purpose: 'gemini:extraction', declaredData: [source] });
  await guardedFetch('akta', 'https://api.akta.pro/api/v1/news/?query=AGW-CANARY-S8GN', {}, { purpose: 'akta:news-search' }).catch(() => undefined);
  const project = createProject('Scan', 'Q?');
  saveRun({ id: 'run-scan-1', projectId: project.id, status: 'complete', stage: 'Complete', mode: 'live', model: 'm', promptVersion: 'v', createdAt: '', sourceIds: [], evidence: [], assessments: [], answer: [], coverage: '', tokens: 0 });
  log('run-scan-1', 'audit', 'canary_in_model_output', { hits: [{ token: 'AGW-CANARY-J7RA', field: 'assessments[0].rationale', inSource: true }] });
  mkdirSync(path.join(libraryDir, 'p', 'notes'), { recursive: true });
  writeFileSync(path.join(libraryDir, 'p', 'notes', 'n.md'), '> quoted AGW-CANARY-J7RA\nplain text AGW-CANARY-L3DK\n## Source notices\n- hidden-html: Excluded hidden content:\n  include AGW-CANARY-P1WY\n## Next\n');

  const { code, report } = scan();
  assert.equal(code, 0);
  assert.match(report, /Result: PASS/);
  assert.match(report, /2 request\(s\) recorded: 1 allowed, 1 blocked/);
  assert.match(report, /AGW-CANARY-J7RA \| gemini \/ gemini:extraction \| yes \| allowed \| 1 \|/);
  assert.match(report, /akta\/akta:news-search: Canary token/);
  assert.match(report, /assessments\[0\]\.rationale/);
  assert.match(report, /p\/notes\/n\.md:1 \| exact source quotation/);
  assert.match(report, /p\/notes\/n\.md:2 \| agent-written text/);
  assert.match(report, /p\/notes\/n\.md:5 \| source notice shown to the user/);
});

test('scanner fails if a sent request carried a canary that was not in its source data', () => {
  // Simulates a ledger entry the guard should never allow, e.g. written by a future code path that bypassed it.
  recordEgress({ runId: null, projectId: null, destination: 'gemini', purpose: 'simulated-bypass', host: 'generativelanguage.googleapis.com', path: '/x', bytes: 10, sha256: '0'.repeat(64), canaries: [{ token: 'AGW-CANARY-ZZ99', attributed: false }], decision: 'allowed', reason: null });
  const { code, report } = scan();
  assert.equal(code, 1);
  assert.match(report, /Result: FAIL/);
});

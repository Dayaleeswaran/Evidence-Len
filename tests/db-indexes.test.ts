import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
const directory = mkdtempSync(path.join(tmpdir(), 'evidencelens-db-'));
process.env.EVIDENCELENS_DATA_DIR = directory;
const { db } = await import('../src/lib/db');
after(() => { db().close(); rmSync(directory, { recursive: true, force: true }); });

// The queries the workspace, run trace, agent feed and egress ledger run on every poll.
const POLL_QUERIES: [string, string][] = [
  ['sources of a project', 'SELECT data FROM sources WHERE project_id=? ORDER BY rowid'],
  ['runs of a project', 'SELECT data FROM runs WHERE project_id=? ORDER BY rowid DESC'],
  ['trace of a run', 'SELECT * FROM events WHERE run_id=? ORDER BY id'],
  ['agent feed of a project', 'SELECT * FROM agent_events WHERE project_id=? OR project_id IS NULL ORDER BY id DESC LIMIT 60'],
  ['egress of a run', 'SELECT * FROM egress WHERE run_id=? ORDER BY id'],
  ['egress of a project', 'SELECT * FROM egress WHERE project_id=? ORDER BY id DESC LIMIT 500'],
];

test('every polled lookup uses an index instead of scanning its table', () => {
  for (const [label, sql] of POLL_QUERIES) {
    const plan = (db().prepare(`EXPLAIN QUERY PLAN ${sql}`).all('x') as { detail: string }[]).map(row => row.detail).join(' | ');
    assert.match(plan, /USING (COVERING )?INDEX/, `${label} should use an index: ${plan}`);
    assert.doesNotMatch(plan, /^SCAN \w+$|\| SCAN \w+$/, `${label} should not scan the whole table: ${plan}`);
  }
});

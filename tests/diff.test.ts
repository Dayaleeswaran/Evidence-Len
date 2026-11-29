import { test } from 'node:test';
import assert from 'node:assert/strict';
import { claimSimilarity, diffRuns, previousRun } from '../src/lib/diff';
import type { Assessment, Evidence, Run } from '../src/lib/types';

function assessment(id: string, claim: string, label: Assessment['label'], evidenceIds: string[] = [], previousId?: string): Assessment {
  return { id, claim, label, rationale: '', evidenceIds, limitations: [], previousId };
}
function evidence(id: string, sourceId: string): Evidence {
  return { id, sourceId, chunkId: `${sourceId}:1`, claim: '', excerpt: 'x', start: 0, end: 1, line: 1, relationship: 'supports', limitations: [], methods: '', citationStatus: 'validated' };
}
function run(id: string, createdAt: string, sourceIds: string[], assessments: Assessment[], ev: Evidence[] = [], extra: Partial<Run> = {}): Run {
  return { id, projectId: 'p', status: 'complete', stage: 'Complete', mode: 'live', model: 'm', promptVersion: 'v', createdAt, sourceIds, evidence: ev, assessments, answer: [], coverage: '', tokens: 0, ...extra };
}

test('wording similarity separates claims that differ only by numbers', () => {
  assert.ok(claimSimilarity('Later start times improve attendance', 'Later school start times improve attendance') >= 0.6);
  assert.ok(claimSimilarity('Scores rose by 3 points', 'Scores rose by 5 points') < 1);
  assert.ok(claimSimilarity('Later starts improve attendance', 'Homework load reduces sleep') < 0.2);
});

test('first run reports every claim as new and every source as added', () => {
  const next = run('r1', '2026-11-29T10:00:00Z', ['s1'], [assessment('a1', 'Claim one', 'Supported')]);
  const diff = diffRuns(undefined, next);
  assert.equal(diff.previousRunId, null);
  assert.deepEqual(diff.newSourceIds, ['s1']);
  assert.equal(diff.changes[0].kind, 'new');
  assert.match(diff.summary, /First assessment/);
});

test('verdict changes are attributed to evidence from newly added sources', () => {
  const prev = run('r1', '2026-11-29T10:00:00Z', ['s1'], [
    assessment('a1', 'Later school start times improve academic achievement', 'Insufficient evidence'),
    assessment('a2', 'Later start times improve attendance', 'Supported'),
  ]);
  const next = run('r2', '2026-11-29T11:00:00Z', ['s1', 's2'], [
    assessment('b1', 'Later school start times improve academic achievement', 'Partially supported', ['e1', 'e2']),
    assessment('b2', 'Later start times improve attendance', 'Supported', ['e1']),
    assessment('b3', 'Effects differ by age group', 'Mixed evidence', ['e2']),
  ], [evidence('e1', 's1'), evidence('e2', 's2')]);
  const diff = diffRuns(prev, next);
  assert.deepEqual(diff.newSourceIds, ['s2']);
  const changed = diff.changes.find(c => c.kind === 'changed')!;
  assert.equal(changed.from, 'Insufficient evidence');
  assert.equal(changed.to, 'Partially supported');
  assert.deepEqual(changed.addedEvidenceIds, ['e2']);
  assert.equal(diff.changes.filter(c => c.kind === 'unchanged').length, 1);
  assert.equal(diff.changes.filter(c => c.kind === 'new').length, 1);
  assert.match(diff.summary, /1 verdict changed, 1 new claim\(s\), 0 dropped, 1 unchanged after 1 new source\./);
});

test('a model-proposed previousId wins over wording, and each prior claim matches only once', () => {
  const prev = run('r1', '2026-11-29T10:00:00Z', ['s1'], [assessment('a1', 'Original wording about attendance', 'Supported'), assessment('a2', 'A claim nobody repeats', 'Contradicted')]);
  const next = run('r2', '2026-11-29T11:00:00Z', ['s1'], [
    assessment('b1', 'Completely reworded claim', 'Mixed evidence', [], 'a1'),
    assessment('b2', 'Original wording about attendance', 'Supported'),
  ]);
  const diff = diffRuns(prev, next);
  assert.equal(diff.changes[0].matchedBy, 'model-reference');
  assert.equal(diff.changes[0].kind, 'changed');
  assert.equal(diff.changes[1].kind, 'new');
  assert.equal(diff.changes.find(c => c.kind === 'dropped')?.claim, 'A claim nobody repeats');
});

test('baseline is the latest earlier finished live run, skipping demo, failed and cancelled runs', () => {
  const target = run('r5', '2026-11-29T15:00:00Z', [], []);
  const runs = [
    run('r1', '2026-11-29T10:00:00Z', [], []),
    run('r2', '2026-11-29T11:00:00Z', [], [], [], { status: 'partial' }),
    run('r3', '2026-11-29T12:00:00Z', [], [], [], { status: 'failed' }),
    run('r4', '2026-11-29T13:00:00Z', [], [], [], { mode: 'demo' }),
    target,
    run('r6', '2026-11-29T16:00:00Z', [], []),
  ];
  assert.equal(previousRun(runs, target)?.id, 'r2');
});

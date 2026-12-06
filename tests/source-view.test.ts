import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sourceView, workspaceView } from '../src/lib/db';

test('the browser gets sources without the server-only analysis chunks', () => {
  const source = { id: 's1', projectId: 'p1', name: 'a.md', type: 'markdown', hash: 'h', text: 'Line one', chunks: [{ id: 'c1', sourceId: 's1', text: 'Line one', start: 0, end: 8, line: 1 }], issues: [], status: 'ready' as const, createdAt: '2026-12-06T00:00:00.000Z' };
  const view = sourceView(source);
  assert.equal('chunks' in view, false);
  assert.equal(view.text, 'Line one');
  assert.equal(source.chunks.length, 1, 'the stored source is not modified');
  const project = { id: 'p1', title: 'T', question: 'Q?', createdAt: source.createdAt };
  assert.deepEqual(workspaceView({ project, sources: [source], runs: [] }), { project, sources: [view], runs: [] });
});

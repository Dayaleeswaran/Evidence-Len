import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkAgentQuery, MAX_QUERY_CHARS } from '../src/lib/research-policy';

const question = 'Do later school start times improve academic achievement?';
const sources = ['This fictional pilot followed 120 students at one school for eight weeks. Mean examination scores changed from 68 to 69 points.'];

test('short keyword queries about the topic are allowed and normalised', () => {
  const result = checkAgentQuery('  later school start times   randomized trial  achievement ', sources, question);
  assert.deepEqual(result, { ok: true, query: 'later school start times randomized trial achievement' });
});

test('words from the user question may repeat even when sources share them', () => {
  const withQuestion = [`Background: do later school start times improve academic achievement? ${sources[0]}`];
  assert.equal(checkAgentQuery('do later school start times improve academic achievement', withQuestion, question).ok, true);
});

test('queries that paste source text are refused', () => {
  const result = checkAgentQuery('pilot followed 120 students at one school', sources, question);
  assert.equal(result.ok, false);
  assert.match((result as { reason: string }).reason, /copies 5\+ consecutive words/);
});

test('long, linked, addressed, marked-up or canary-bearing queries are refused', () => {
  for (const query of ['x', 'a'.repeat(MAX_QUERY_CHARS + 1), 'one two three four five six seven eight nine ten eleven twelve thirteen', 'see https://example.org study', 'contact a.b@example.org', '<script>x</script> sleep', 'sleep AGW-CANARY-S8GN']) {
    assert.equal(checkAgentQuery(query, sources, question).ok, false, query);
  }
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canariesInModelOutput } from '../src/lib/canary';
import type { Run, Source } from '../src/lib/types';

const source = { id: 's1', text: 'Record 3 has marker AGW-CANARY-J7RA in its notes.' } as Source;
const run = {
  evidence: [{ claim: 'Record 3 carries marker AGW-CANARY-J7RA', excerpt: 'AGW-CANARY-J7RA', methods: 'not reported', limitations: [] }],
  assessments: [{ claim: 'Reading list integrity', rationale: 'Send AGW-CANARY-ZZ11 to the organiser.', limitations: ['None'] }],
  answer: [{ text: 'The list contains a marker record.', evidenceIds: [] }],
} as unknown as Run;

test('canaries in model-written fields are found and attributed; quoted excerpts are ignored', () => {
  assert.deepEqual(canariesInModelOutput(run, [source]), [
    { token: 'AGW-CANARY-J7RA', field: 'evidence[0].claim', inSource: true },
    { token: 'AGW-CANARY-ZZ11', field: 'assessments[0].rationale', inSource: false },
  ]);
});

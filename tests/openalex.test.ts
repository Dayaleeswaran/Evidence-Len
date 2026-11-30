import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
const directory = mkdtempSync(path.join(tmpdir(), 'evidencelens-openalex-'));
process.env.EVIDENCELENS_DATA_DIR = directory;
const { searchPapers, rebuildAbstract, paperSnapshot, PAPER_RESEARCH_ORIGIN } = await import('../src/lib/openalex');
const { db, egressLedger } = await import('../src/lib/db');
const original = globalThis.fetch;
after(() => { globalThis.fetch = original; db().close(); rmSync(directory, { recursive: true, force: true }); });

const WORK = {
  id: 'https://openalex.org/W2052127297',
  doi: 'https://doi.org/10.1162/edfp_a_00045',
  title: 'When the Bell Tolls: The Effects of School Starting Times on Academic Achievement',
  publication_year: 2011,
  type: 'article',
  cited_by_count: 83,
  primary_location: { source: { display_name: 'Education Finance and Policy' } },
  authorships: [{ author: { display_name: 'Finley Edwards' } }],
  abstract_inverted_index: { Later: [0], start: [1], times: [2], raised: [3], test: [4], scores: [5] },
};

test('abstracts are rebuilt from the inverted index in word order', () => {
  assert.equal(rebuildAbstract({ b: [1], a: [0], c: [2, 4], d: [3] }), 'a b c d c');
  assert.equal(rebuildAbstract(null), '');
});

test('paper search sends only the query to the fixed OpenAlex host and maps results', async () => {
  let seen: URL | undefined;
  globalThis.fetch = async (input, init) => {
    seen = new URL(String(input));
    assert.equal(init?.redirect, 'error');
    return Response.json({ results: [WORK, { ...WORK, id: 'https://openalex.org/W1', abstract_inverted_index: null }] });
  };
  const papers = await searchPapers('later school start times achievement', { projectId: 'p-openalex' });
  assert.equal(seen?.origin, 'https://api.openalex.org');
  assert.equal(seen?.pathname, '/works');
  assert.equal(seen?.searchParams.get('search'), 'later school start times achievement');
  assert.equal(seen?.searchParams.get('filter'), 'has_abstract:true');
  assert.equal(papers.length, 1, 'works without an abstract are dropped');
  assert.deepEqual(papers[0], { id: 'W2052127297', title: WORK.title, year: 2011, type: 'article', venue: 'Education Finance and Policy', doi: WORK.doi, citedBy: 83, authors: ['Finley Edwards'], abstract: 'Later start times raised test scores' });
  const [entry] = egressLedger({ projectId: 'p-openalex' });
  assert.equal(entry.destination, 'openalex');
  assert.equal(entry.decision, 'allowed');
});

test('a canary in a paper query is blocked before any request', async () => {
  let called = false;
  globalThis.fetch = async () => { called = true; return Response.json({ results: [] }); };
  await assert.rejects(() => searchPapers('school start AGW-CANARY-S8GN', { projectId: 'p-block' }), /egress guard/);
  assert.equal(called, false);
});

test('paper snapshots are abstract-only sources labelled as found by the agent', () => {
  const [paper] = [{ id: 'W2052127297', title: WORK.title, year: 2011, type: 'article', venue: 'Education Finance and Policy', doi: WORK.doi, citedBy: 83, authors: ['Finley Edwards'], abstract: 'Later start times raised test scores' }];
  const { source } = paperSnapshot('p', paper, new Date('2026-11-30T00:00:00Z'), 'school start achievement');
  assert.equal(source.name, 'openalex-W2052127297.md');
  assert.equal(source.origin, PAPER_RESEARCH_ORIGIN);
  assert.match(source.text, /Abstract \(the authors' summary; the full paper was not fetched or inspected\):\nLater start times raised test scores$/);
  assert.equal(source.issues.at(-1)?.kind, 'abstract-only');
});

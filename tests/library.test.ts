import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
const directory = mkdtempSync(path.join(tmpdir(), 'evidencelens-library-'));
process.env.EVIDENCELENS_LIBRARY_DIR = directory;
const { writeLibrary, slug, projectFolderName } = await import('../src/lib/library');
const { ingest } = await import('../src/lib/ingestion');
import type { Project, Run } from '../src/lib/types';
after(() => rmSync(directory, { recursive: true, force: true }));

const project: Project = { id: '12345678-aaaa-bbbb-cccc-000000000000', title: 'Sleep & Grades: 2026?', question: 'Do later starts help?', createdAt: '2026-11-29T00:00:00Z' };

test('slugs never contain path separators or traversal', () => {
  assert.equal(slug('../../etc/passwd'), 'etc-passwd');
  assert.equal(slug(String.raw`C:\Windows\system32`), 'c-windows-system32');
  assert.equal(slug('!!!', 'fallback'), 'fallback');
  assert.equal(projectFolderName(project), 'sleep-grades-2026-12345678');
});

test('library writes a dated brief, per-source notes, and a reading brief with the change log', () => {
  const source = ingest(project.id, '../evil name.md', new TextEncoder().encode('Attendance rose from 90% to 92%.'));
  const run: Run = {
    id: 'abcdef12-0000-0000-0000-000000000000', projectId: project.id, status: 'complete', stage: 'Complete', mode: 'live', model: 'm', promptVersion: 'v',
    createdAt: '2026-11-29T10:15:30.123Z', finishedAt: '2026-11-29T10:16:00.000Z', sourceIds: [source.id],
    evidence: [{ id: 'e1', sourceId: source.id, chunkId: source.chunks[0].id, claim: 'Attendance rose', excerpt: 'Attendance rose from 90% to 92%.', start: 0, end: 32, line: 1, relationship: 'supports', limitations: [], methods: 'not reported', citationStatus: 'validated' }],
    assessments: [{ id: 'a1', claim: 'Attendance improved', label: 'Supported', rationale: '', evidenceIds: ['e1'], limitations: [] }],
    answer: [{ text: 'Attendance rose.', evidenceIds: ['e1'] }], coverage: '', tokens: 0,
    trigger: { kind: 'watch-folder', files: ['evil name.md'] },
    diff: { previousRunId: 'old', newSourceIds: [source.id], summary: '1 verdict changed', changes: [{ kind: 'changed', claim: 'Attendance improved', from: 'Insufficient evidence', to: 'Supported', addedEvidenceIds: ['e1'] }] },
  };
  const files = writeLibrary(project, run, [], [source]);
  assert.equal(files.length, 3);
  for (const file of files) assert.ok(path.resolve(directory, file).startsWith(directory + path.sep));
  const folder = path.join(directory, projectFolderName(project));
  const brief = readFileSync(path.join(folder, 'reading-brief.md'), 'utf8');
  assert.match(brief, /\| Attendance improved \| Supported \|/);
  assert.match(brief, /Watch folder: evil name\.md/);
  assert.match(brief, /Insufficient evidence → \*\*Supported\*\*/);
  const dated = readFileSync(path.join(directory, files[0]), 'utf8');
  assert.match(files[0], /briefs\/20261129-101530-abcdef12\.md$/);
  assert.match(dated, /^# What changed/);
  const note = readFileSync(path.join(directory, files[1]), 'utf8');
  assert.match(note, /> Attendance rose from 90% to 92%\./);
  assert.match(note, /Attendance improved: \*\*Supported\*\*/);
});

test('source notes are titled with the paper or article title when the agent found the source', async () => {
  const { sourceDisplayName } = await import('../src/lib/library');
  const paper = ingest(project.id, 'openalex-W1.md', new TextEncoder().encode('# OpenAlex record: When the Bell Tolls\nAuthors: A\n\nAbstract: x'));
  const news = ingest(project.id, 'akta-news-7.md', new TextEncoder().encode('# akta.pro provider snapshot\nTitle: Later starts help, study says\nPublisher: P'));
  const upload = ingest(project.id, 'pilot.md', new TextEncoder().encode('# Title: not a news snapshot'));
  assert.equal(sourceDisplayName(paper), 'Paper: When the Bell Tolls');
  assert.equal(sourceDisplayName(news), 'News: Later starts help, study says');
  assert.equal(sourceDisplayName(upload), 'pilot.md');
});

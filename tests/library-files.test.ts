import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
const directory = mkdtempSync(path.join(tmpdir(), 'evidencelens-libfiles-'));
process.env.EVIDENCELENS_LIBRARY_DIR = directory;
const { listLibrary, readLibraryFile } = await import('../src/lib/library-files');
const { projectFolderName } = await import('../src/lib/library');
import type { Project } from '../src/lib/types';
after(() => rmSync(directory, { recursive: true, force: true }));

const project: Project = { id: 'abcdef12-0000-0000-0000-000000000000', title: 'School start times', question: 'Q?', createdAt: '' };
const folder = path.join(directory, projectFolderName(project));
mkdirSync(path.join(folder, 'briefs'), { recursive: true });
mkdirSync(path.join(folder, 'notes'), { recursive: true });
writeFileSync(path.join(folder, 'reading-brief.md'), '# School start times\n');
writeFileSync(path.join(folder, 'deadlines.md'), '# Deadlines\n');
writeFileSync(path.join(folder, 'deadlines.ics'), 'BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n');
writeFileSync(path.join(folder, 'briefs', '20261130-091508-6c027125.md'), '# What changed\n');
writeFileSync(path.join(folder, 'briefs', '20261130-101508-7d038236.md'), '# What changed\n');
writeFileSync(path.join(folder, 'notes', 'weak-pilot-16a35326.md'), '# weak-pilot.md\n');
writeFileSync(path.join(folder, 'notes', 'openalex-w1-1234.md'), '# openalex-W1.md\n');
writeFileSync(path.join(folder, 'secrets.txt'), 'not a library file');
writeFileSync(path.join(directory, 'outside.md'), 'another project');

test('the library lists only files the writer produces, in a useful order with readable titles', () => {
  const files = listLibrary(project);
  assert.deepEqual(files.map(f => f.path), ['reading-brief.md', 'deadlines.md', 'deadlines.ics', 'briefs/20261130-101508-7d038236.md', 'briefs/20261130-091508-6c027125.md', 'notes/openalex-w1-1234.md', 'notes/weak-pilot-16a35326.md']);
  assert.equal(files[0].title, 'Reading brief');
  assert.equal(files[3].title, 'Run brief · 2026-11-30 10:15 UTC');
  assert.equal(files.find(f => f.kind === 'note' && f.path.includes('weak'))!.title, 'weak-pilot.md');
});

test('only listed library files can be read; traversal and other files are refused', () => {
  assert.equal(readLibraryFile(project, 'reading-brief.md').text, '# School start times\n');
  for (const bad of ['secrets.txt', '../outside.md', 'notes/../../outside.md', 'briefs\\..\\secrets.txt', '/etc/passwd', 'notes/missing.md']) {
    assert.throws(() => readLibraryFile(project, bad), /not found/, bad);
  }
});

test('a project with no runs yet has an empty library', () => {
  assert.deepEqual(listLibrary({ ...project, id: 'ffffffff-0000-0000-0000-000000000000' }), []);
});

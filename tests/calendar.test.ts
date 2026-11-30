import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deadlinesIcs, deadlinesMarkdown } from '../src/lib/calendar';
import { groupDeadlines, validateDeadline } from '../src/lib/deadlines';
import { ingest } from '../src/lib/ingestion';
import type { Run } from '../src/lib/types';

const text = 'Essay due Friday 4 December, by noon.\nTA: the portal closes Monday 7 December.\nLab report due 11 December, 09:30.\nQuiz: 30 February.';
const source = ingest('p', 'notes.txt', new TextEncoder().encode(text));
const chunkId = source.chunks[0].id;
const d = (subject: string, excerpt: string, isoDate: string, time: string | null = null) => validateDeadline({ subject, chunkId, excerpt, isoDate, time, statedBy: null }, source);

function run(): Run {
  const deadlines = [
    d('essay', 'Essay due Friday 4 December, by noon.', '2026-12-04', '12:00'),
    d('essay', 'the portal closes Monday 7 December', '2026-12-07'),
    d('lab report', 'Lab report due 11 December, 09:30.', '2026-12-11', '09:30'),
    d('quiz', 'Quiz: 30 February.', '2026-02-30'),
  ];
  return { id: 'run-1', projectId: 'p', status: 'complete', stage: 'Complete', mode: 'live', model: 'm', promptVersion: 'v', createdAt: '', sourceIds: [source.id], evidence: [], assessments: [], answer: [], coverage: '', tokens: 0, deadlines, deadlineGroups: groupDeadlines(deadlines) };
}

test('the calendar contains only unambiguous deadlines', () => {
  const ics = deadlinesIcs(run(), [source], new Date('2026-11-30T08:00:00Z'))!;
  assert.match(ics, /^BEGIN:VCALENDAR\r\n/);
  assert.equal((ics.match(/BEGIN:VEVENT/g) ?? []).length, 1);
  assert.match(ics, /DTSTART:20261211T093000/);
  assert.match(ics, /SUMMARY:Due: lab report/);
  assert.doesNotMatch(ics, /essay/i, 'the conflicting essay deadline is not put in the calendar');
  assert.doesNotMatch(ics, /quiz/i, 'an impossible date is not put in the calendar');
  assert.ok(ics.split('\r\n').every(line => line.length <= 75), 'lines are folded');
});

test('no calendar file is produced when nothing is unambiguous', () => {
  const r = run();
  r.deadlineGroups = r.deadlineGroups!.filter(g => g.status !== 'single');
  assert.equal(deadlinesIcs(r, [source]), null);
});

test('the Markdown lists every statement, marks the conflict, and quotes each source', () => {
  const md = deadlinesMarkdown(run(), [source]);
  assert.match(md, /## essay\n\n\*\*CONFLICT: different dates stated; not resolved/);
  assert.match(md, /2026-12-04 12:00 · 2026-12-07/);
  assert.match(md, /> the portal closes Monday 7 December/);
  assert.match(md, /## quiz\n\n\*\*No valid date could be read for every statement/);
  assert.match(md, /invalid date \("2026-02-30" is not a real calendar date/);
});

test('the report export includes the deadlines section with the conflict', async () => {
  const { reportMarkdown } = await import('../src/lib/export');
  const md = reportMarkdown(run(), [source], 'When is everything due?');
  assert.match(md, /\n## Deadlines\n/);
  assert.match(md, /\n### essay\n\n\*\*CONFLICT/);
  assert.ok(md.indexOf('## Deadlines') < md.indexOf('## Sources'));
});

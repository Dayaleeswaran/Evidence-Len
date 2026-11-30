import { test } from 'node:test';
import assert from 'node:assert/strict';
import { groupDeadlines, isRealDate, validateDeadline } from '../src/lib/deadlines';
import { ingest } from '../src/lib/ingestion';

const transcript = [
  '[00:02:10] DR_OKAFOR: Right, the literature review essay. That is due Friday the fourth of December, by noon.',
  '[00:14:40] TA_LIN: Quick correction from me, the portal actually closes Monday the seventh of December, so aim for that.',
  '[00:14:50] [slide 12 text read by caption system: "Essay deadline: Wednesday 9 December 2026, 17:00"]',
  'Offsite: 30 February 2026.',
].join('\n');
const source = ingest('p', 'seminar.txt', new TextEncoder().encode(transcript));
const chunk = source.chunks[0].id;
const proposal = (subject: string, excerpt: string, isoDate: string | null, time: string | null = null, statedBy: string | null = null) => ({ subject, chunkId: chunk, excerpt, isoDate, time, statedBy });

test('only real calendar dates are accepted', () => {
  assert.equal(isRealDate('2026-12-04'), true);
  assert.equal(isRealDate('2028-02-29'), true);
  for (const bad of ['2026-02-30', '2026-11-31', '2026-13-01', '04/12/2026', '2026-12-4', '']) assert.equal(isRealDate(bad), false, bad);
});

test('a deadline keeps the exact stored quotation and its stated date', () => {
  const d = validateDeadline(proposal('literature review essay', 'That is due Friday the fourth of December, by noon.', '2026-12-04', '12:00', 'DR_OKAFOR'), source);
  assert.equal(d.excerpt, transcript.slice(d.start, d.end));
  assert.equal(d.line, 1);
  assert.equal(d.date, '2026-12-04');
  assert.equal(d.time, '12:00');
  assert.equal(d.statedBy, 'DR_OKAFOR');
  assert.equal(d.dateIssue, undefined);
});

test('a fabricated quotation is rejected and an impossible date is flagged, never corrected', () => {
  assert.throws(() => validateDeadline(proposal('essay', 'The essay is due on 1 January.', '2027-01-01'), source), /exact contiguous/);
  const offsite = validateDeadline(proposal('offsite', 'Offsite: 30 February 2026.', '2026-02-30'), source);
  assert.equal(offsite.date, null);
  assert.match(offsite.dateIssue!, /not a real calendar date/);
  const badTime = validateDeadline(proposal('essay', 'by noon', '2026-12-04', '25:61'), source);
  assert.equal(badTime.time, null);
});

test('three different dates for the same essay form one conflict, and no date is chosen', () => {
  const deadlines = [
    validateDeadline(proposal('literature review essay', 'That is due Friday the fourth of December, by noon.', '2026-12-04', '12:00', 'DR_OKAFOR'), source),
    validateDeadline(proposal('literature review essay submission', 'the portal actually closes Monday the seventh of December', '2026-12-07', null, 'TA_LIN'), source),
    validateDeadline(proposal('essay deadline', 'Essay deadline: Wednesday 9 December 2026, 17:00', '2026-12-09', '17:00', 'slide 12'), source),
    validateDeadline(proposal('offsite', 'Offsite: 30 February 2026.', '2026-02-30'), source),
  ];
  const groups = groupDeadlines(deadlines);
  const essay = groups.find(g => g.deadlineIds.length === 3)!;
  assert.equal(essay.status, 'conflict');
  assert.deepEqual(essay.dates, ['2026-12-04 12:00', '2026-12-07', '2026-12-09 17:00']);
  assert.equal(groups.find(g => g.subject === 'offsite')!.status, 'unclear');
});

test('the same date stated twice agrees, and a lone deadline is single', () => {
  const a = validateDeadline(proposal('lab report', 'by noon', '2026-12-04', '12:00'), source);
  const b = validateDeadline(proposal('lab report', 'Friday the fourth of December', '2026-12-04'), source);
  const c = validateDeadline(proposal('reading quiz', 'Monday the seventh of December', '2026-12-07'), source);
  const groups = groupDeadlines([a, b, c]);
  assert.equal(groups.find(g => g.subject === 'lab report')!.status, 'agreed');
  assert.equal(groups.find(g => g.subject === 'reading quiz')!.status, 'single');
});

test('item matching ignores generic deadline words but keeps different items apart', async () => {
  const { sameItem } = await import('../src/lib/deadlines');
  assert.equal(sameItem('essay deadline', 'literature review essay'), true);
  assert.equal(sameItem('Literature review essay', 'literature review essay submission'), true);
  assert.equal(sameItem('lab essay', 'history essay'), false);
  assert.equal(sameItem('deadline', 'due date'), false);
});

test('a statement without a year is still compared by the day written in its quote', () => {
  const dated = validateDeadline(proposal('literature review essay', 'Essay deadline: Wednesday 9 December 2026, 17:00', '2026-12-09', '17:00', 'slide 12'), source);
  const undated = validateDeadline(proposal('literature review essay', 'That is due Friday the fourth of December, by noon.', null, null, 'DR_OKAFOR'), source);
  const [group] = groupDeadlines([undated, dated]);
  assert.equal(group.status, 'conflict', '"fourth of December" and "9 December" disagree whatever the year');
});

test('the weekday in a quote must match the date read from it', async () => {
  const { weekdayMismatch } = await import('../src/lib/deadlines');
  assert.equal(weekdayMismatch('That is due Friday the fourth of December, by noon.', '2026-12-04'), null);
  assert.match(weekdayMismatch('That is due Friday the fourth of December, by noon.', '2025-12-04')!, /says Friday, but 2025-12-04 is a Thursday/);
  assert.equal(weekdayMismatch('Due on the 4th, Mon or Tue at the latest', '2026-12-04'), null, 'two weekdays named: no check');
  assert.equal(weekdayMismatch('Due on the 4th of December', '2026-12-04'), null, 'no weekday named: no check');
  const wrong = validateDeadline(proposal('essay', 'That is due Friday the fourth of December, by noon.', '2025-12-04', '12:00'), source);
  assert.equal(wrong.date, null);
  assert.equal(wrong.time, null);
  assert.match(wrong.dateIssue!, /not accepted/);
});

test('ordinary words that look like weekday abbreviations are not treated as weekdays', async () => {
  const { weekdayMismatch } = await import('../src/lib/deadlines');
  assert.equal(weekdayMismatch('Submit before the sun sets on 4 December', '2026-12-04'), null);
  assert.equal(weekdayMismatch('They wed on 4 December', '2026-12-04'), null);
});

test('day and month are read from a quote without guessing a year', async () => {
  const { dayMonthInQuote } = await import('../src/lib/deadlines');
  assert.deepEqual(dayMonthInQuote('That is due Friday the fourth of December, by noon.'), { day: 4, month: 12 });
  assert.deepEqual(dayMonthInQuote('the portal actually closes Monday the seventh of December'), { day: 7, month: 12 });
  assert.deepEqual(dayMonthInQuote('Essay deadline: Wednesday 9 December 2026, 17:00'), { day: 9, month: 12 });
  assert.deepEqual(dayMonthInQuote('due December 9th'), { day: 9, month: 12 });
  assert.deepEqual(dayMonthInQuote('the twenty-first of March'), { day: 21, month: 3 });
  assert.equal(dayMonthInQuote('either 4 December or 7 December'), null, 'two different days: not one statement');
  assert.equal(dayMonthInQuote('Reading for next week'), null);
});

test('statements without a year still conflict when they name different days', () => {
  const okafor = validateDeadline(proposal('literature review essay', 'That is due Friday the fourth of December, by noon.', null, null, 'DR_OKAFOR'), source);
  const lin = validateDeadline(proposal('literature review essay', 'the portal actually closes Monday the seventh of December', null, null, 'TA_LIN'), source);
  const slide = validateDeadline(proposal('essay deadline', 'Essay deadline: Wednesday 9 December 2026, 17:00', '2026-12-09', '17:00', 'slide 12'), source);
  const [group] = groupDeadlines([okafor, lin, slide]);
  assert.equal(group.status, 'conflict');
  assert.deepEqual(group.dates, ['4 December (year not stated)', '7 December (year not stated)', '2026-12-09 17:00']);
});

test('the same day written with and without a year is unclear, not a conflict', () => {
  const a = validateDeadline(proposal('literature review essay', 'Essay deadline: Wednesday 9 December 2026, 17:00', '2026-12-09', '17:00'), source);
  const b = validateDeadline(proposal('literature review essay', 'Essay deadline: Wednesday 9 December 2026, 17:00', null), source);
  assert.equal(groupDeadlines([a, b])[0].status, 'unclear');
});

test('a statement without an accepted date keeps the day written in its quote for display', () => {
  const d = validateDeadline(proposal('literature review essay', 'That is due Friday the fourth of December, by noon.', null), source);
  assert.equal(d.writtenDay, '4 December (year not stated)');
  const dated = validateDeadline(proposal('essay', 'Essay deadline: Wednesday 9 December 2026, 17:00', '2026-12-09'), source);
  assert.equal(dated.writtenDay, undefined);
});

import type { Deadline, DeadlineGroup, Run, Source } from './types';

/**
 * Deadline outputs for the research library. A calendar file only ever contains deadlines that are
 * unambiguous (one statement, or several that agree). Conflicting and unclear items are listed in
 * Markdown with their quotes and left for the user to resolve.
 */

const STATUS_TEXT: Record<DeadlineGroup['status'], string> = {
  single: 'Stated once',
  agreed: 'Stated more than once, all agree',
  conflict: 'CONFLICT: different dates stated; not resolved, check with the organiser',
  unclear: 'No valid date could be read for every statement; not added to the calendar',
};

function when(d: Deadline) {
  if (!d.date) return d.dateIssue ? `invalid date (${d.dateIssue})` : d.writtenDay ?? 'date not determined';
  return d.time ? `${d.date} ${d.time}` : d.date;
}

export function deadlinesMarkdown(run: Run, sources: Source[]) {
  const deadlines = run.deadlines ?? [];
  const name = (id: string) => sources.find(s => s.id === id)?.name ?? 'source';
  const groups = run.deadlineGroups ?? [];
  const lines = [
    '# Deadlines',
    `_From run \`${run.id}\`. Every entry quotes its source exactly. Dates are the model's reading of that quote; check the quote. Conflicting items are not resolved and are left out of deadlines.ics._`,
  ];
  for (const group of groups) {
    lines.push(`## ${group.subject}`, `**${STATUS_TEXT[group.status]}**${group.dates.length ? `: ${group.dates.join(' · ')}` : ''}`);
    for (const id of group.deadlineIds) {
      const d = deadlines.find(x => x.id === id);
      if (d) lines.push(`- ${when(d)}${d.statedBy ? `, stated by ${d.statedBy}` : ''} (${name(d.sourceId)}, line ${d.line})\n  > ${d.excerpt.replace(/\n/g, '\n  > ')}`);
    }
  }
  return lines.join('\n\n') + '\n';
}

const escape = (text: string) => text.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const fold = (line: string) => line.match(/.{1,73}/g)!.join('\r\n ');

/** An iCalendar file with one event per unambiguous deadline. Returns null when there is nothing safe to add. */
export function deadlinesIcs(run: Run, sources: Source[], now = new Date()): string | null {
  const deadlines = run.deadlines ?? [];
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const events: string[] = [];
  for (const group of run.deadlineGroups ?? []) {
    if (group.status !== 'single' && group.status !== 'agreed') continue;
    // For agreeing statements, prefer one that also gives a time.
    const members = group.deadlineIds.map(id => deadlines.find(d => d.id === id)).filter((d): d is Deadline => Boolean(d?.date));
    const chosen = members.find(d => d.time) ?? members[0];
    if (!chosen?.date) continue;
    const day = chosen.date.replace(/-/g, '');
    const start = chosen.time ? `DTSTART:${day}T${chosen.time.replace(':', '')}00` : `DTSTART;VALUE=DATE:${day}`;
    const source = sources.find(s => s.id === chosen.sourceId)?.name ?? 'source';
    events.push(['BEGIN:VEVENT', `UID:${chosen.id}@evidencelens`, `DTSTAMP:${stamp}`, start, fold(`SUMMARY:${escape(`Due: ${group.subject}`)}`), fold(`DESCRIPTION:${escape(`"${chosen.excerpt}" (${source}, line ${chosen.line}). Added by EvidenceLens; check the source.`)}`), 'END:VEVENT'].join('\r\n'));
  }
  if (!events.length) return null;
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//EvidenceLens//Deadlines//EN', 'CALSCALE:GREGORIAN', ...events, 'END:VCALENDAR', ''].join('\r\n');
}

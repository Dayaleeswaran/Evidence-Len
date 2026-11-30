import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { claimSimilarity } from './diff';
import { deadlineSchema, locateQuote } from './validation';
import type { Deadline, DeadlineGroup, Source } from './types';

/**
 * Dates and deadlines stated in sources. The model only reads them out; code decides what is kept:
 *  - every deadline must quote the source exactly (same check as evidence);
 *  - a date is accepted only if it is a real calendar date; impossible dates are flagged, not fixed;
 *  - statements about the same item are grouped, and if they disagree the group is a conflict and
 *    no date is chosen. Nothing is ever written to a calendar for a conflicting or unclear item.
 */

export { deadlineSchema };
export type ProposedDeadline = z.infer<typeof deadlineSchema>;

/** True only for a real Gregorian date written as YYYY-MM-DD (rejects 2026-02-30, 2026-11-31, month 13). */
export function isRealDate(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const [year, month, day] = match.slice(1).map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

export function validateDeadline(proposed: ProposedDeadline, source: Source): Deadline {
  const located = locateQuote(source, proposed.chunkId, proposed.excerpt);
  const iso = proposed.isoDate?.trim() || null;
  const time = proposed.time?.trim() && /^([01]\d|2[0-3]):[0-5]\d$/.test(proposed.time.trim()) ? proposed.time.trim() : null;
  const real = iso !== null && isRealDate(iso);
  const weekday = real ? weekdayMismatch(located.excerpt, iso!) : null;
  const valid = real && !weekday;
  const dateIssue = iso && !real ? `"${iso}" is not a real calendar date; the stated date was not corrected.` : weekday;
  return {
    id: randomUUID(),
    sourceId: source.id,
    ...located,
    subject: proposed.subject.trim(),
    statedBy: proposed.statedBy?.trim() || null,
    date: valid ? iso : null,
    time: valid ? time : null,
    ...(dateIssue ? { dateIssue } : {}),
  };
}

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
// Full names only: abbreviations such as "sun", "sat" or "wed" are also ordinary words.
const WEEKDAY_WORD = /\b(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/gi;

/**
 * When the quote names exactly one weekday, the date read from it must fall on that weekday. This
 * catches a wrongly inferred year or day ("Friday the fourth of December" read as a Monday).
 */
export function weekdayMismatch(excerpt: string, iso: string): string | null {
  const named = new Set((excerpt.match(WEEKDAY_WORD) ?? []).map(w => w.toLowerCase()));
  if (named.size !== 1) return null;
  const [stated] = named;
  const actual = WEEKDAYS[new Date(`${iso}T00:00:00Z`).getUTCDay()];
  if (stated === actual) return null;
  const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
  return `The quote says ${cap(stated)}, but ${iso} is a ${cap(actual)}; the date was not accepted.`;
}

const key = (d: Deadline) => (d.date ? `${d.date}${d.time ? ` ${d.time}` : ''}` : '');

/** Words that say "this is a date" rather than what the item is. */
const GENERIC = new Set(['deadline', 'deadlines', 'due', 'date', 'dates', 'submission', 'submit', 'portal', 'closes', 'closing', 'final', 'the', 'a', 'an', 'of', 'for', 'and']);
const itemWords = (subject: string) => new Set((subject.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter(w => !GENERIC.has(w)));

/**
 * Same item if the subjects match exactly, or most of the shorter subject's item words appear in the
 * other ("essay deadline" ~ "literature review essay"), while "lab essay" and "history essay" stay apart.
 */
export function sameItem(a: string, b: string) {
  if (a.toLowerCase().trim() === b.toLowerCase().trim()) return true;
  const x = itemWords(a);
  const y = itemWords(b);
  if (!x.size || !y.size) return false;
  let shared = 0;
  for (const w of x) if (y.has(w)) shared++;
  return shared / Math.min(x.size, y.size) > 0.5 || claimSimilarity(a, b) >= 0.6;
}

/** Group statements about the same item and mark agreement or conflict. */
export function groupDeadlines(deadlines: Deadline[]): DeadlineGroup[] {
  const groups: { subject: string; members: Deadline[] }[] = [];
  for (const deadline of deadlines) {
    const group = groups.find(g => g.members.some(m => sameItem(m.subject, deadline.subject)));
    if (group) group.members.push(deadline);
    else groups.push({ subject: deadline.subject, members: [deadline] });
  }
  return groups.map(({ subject, members }) => {
    const dates = [...new Set(members.map(key).filter(Boolean))];
    // Same day stated with and without a time is not a disagreement; different days or times are.
    const days = new Set(members.filter(m => m.date).map(m => m.date));
    const timed = new Set(members.filter(m => m.time).map(key));
    const conflict = days.size > 1 || timed.size > 1;
    // If any statement about the item has no readable date, agreement cannot be shown: the group is
    // unclear (never "agreed", never added to a calendar) unless the dated statements already conflict.
    const undated = members.some(m => !m.date);
    const status: DeadlineGroup['status'] = conflict ? 'conflict' : !dates.length || undated ? 'unclear' : members.length > 1 ? 'agreed' : 'single';
    return { subject, deadlineIds: members.map(m => m.id), dates, status };
  });
}

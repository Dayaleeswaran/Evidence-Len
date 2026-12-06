'use client';

import { AlertTriangle, CalendarClock, CalendarPlus, Check, Quote } from 'lucide-react';
import type { Deadline, DeadlineGroup, Run, SourceView } from '@/lib/types';
import { Badge } from './ui';

const STATUS: Record<DeadlineGroup['status'], { tone: 'red' | 'green' | 'cyan' | 'amber'; text: string; help: string }> = {
  conflict: { tone: 'red', text: 'Conflict: not resolved', help: 'Different dates were stated for this item. EvidenceLens does not pick one; check with whoever set it.' },
  agreed: { tone: 'green', text: 'Agreed', help: 'Stated more than once and every statement gives the same date.' },
  single: { tone: 'cyan', text: 'Stated once', help: 'Only one statement gives this date.' },
  unclear: { tone: 'amber', text: 'Date unclear', help: 'At least one statement has a missing, incomplete or invalid date, so agreement cannot be confirmed. Not added to the calendar.' },
};

function formatDate(d: Deadline) {
  if (!d.date) return d.writtenDay ?? (d.dateIssue ? 'Invalid date' : 'Date not determined');
  const date = new Date(`${d.date}T${d.time ?? '00:00'}:00`);
  const day = date.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  return d.time ? `${day}, ${d.time}` : day;
}

/** Dates and deadlines found in the sources, grouped by item, with conflicts shown rather than resolved. */
export function DeadlinesCard({ run, sources, onOpen }: { run: Run; sources: SourceView[]; onOpen: (deadline: Deadline) => void }) {
  const groups = run.deadlineGroups ?? [];
  const deadlines = run.deadlines ?? [];
  if (!groups.length) return null;
  const conflicts = groups.filter(g => g.status === 'conflict').length;
  const calendarReady = groups.some(g => g.status === 'single' || g.status === 'agreed');
  return (
    <section className="card card-pad" aria-label="Deadlines">
      <div className="card-head">
        <h2><CalendarClock size={17} color="var(--cyan)" /> Dates and deadlines ({groups.length})</h2>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          {conflicts > 0 && <Badge tone="red">{conflicts} conflict{conflicts === 1 ? '' : 's'}</Badge>}
          {calendarReady && <a className="btn secondary sm" href={`/api/runs/${run.id}/deadlines.ics`}><CalendarPlus size={14} /> Add to calendar (.ics)</a>}
        </div>
      </div>
      <ul className="change-list">
        {groups.map(group => {
          const status = STATUS[group.status];
          const members = group.deadlineIds.map(id => deadlines.find(d => d.id === id)).filter((d): d is Deadline => Boolean(d));
          return (
            <li key={group.subject} className="deadline-group">
              <div className="deadline-head">
                <strong>{group.subject}</strong>
                <span title={status.help}><Badge tone={status.tone}>{group.status === 'conflict' ? <AlertTriangle size={12} /> : <Check size={12} />} {status.text}</Badge></span>
              </div>
              {group.status === 'conflict' && <p className="deadline-note">{status.help}</p>}
              <div className="quotes">
                {members.map(d => (
                  <button key={d.id} className="quote-btn" onClick={() => onOpen(d)}>
                    <div className="quote-meta">
                      <span><CalendarClock size={13} /> <strong style={{ color: 'var(--text)' }}>{formatDate(d)}</strong>{d.statedBy && <> · stated by {d.statedBy}</>}</span>
                      <span>{sources.find(s => s.id === d.sourceId)?.name ?? 'source'} · line {d.line}</span>
                    </div>
                    <blockquote><Quote size={12} /> {d.excerpt}</blockquote>
                    {d.dateIssue && <div className="quote-foot" style={{ color: 'var(--amber)' }}><span><AlertTriangle size={13} /> {d.dateIssue}</span></div>}
                  </button>
                ))}
              </div>
            </li>
          );
        })}
      </ul>
      <p className="privacy-note"><Check size={15} /> Every date quotes its source exactly. The calendar file contains only items that are stated once or agree; conflicts are left for you to resolve.</p>
    </section>
  );
}

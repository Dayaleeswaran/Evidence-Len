import { NextResponse } from 'next/server';
import { getRun, redact, trace, workspace } from '@/lib/db';
import { cancelRun } from '@/lib/pipeline';
import { reportMarkdown } from '@/lib/export';
import { deadlinesIcs } from '@/lib/calendar';
import { attachment, jsonAttachment } from '../http';
import type { Route } from '../router';

/** A run with its project and the sources it analysed. */
function runWithSources(id: string) {
  const run = getRun(id);
  const { project, sources } = workspace(run.projectId);
  return { run, project, included: sources.filter(s => run.sourceIds.includes(s.id)) };
}

export const runRoutes: Route[] = [
  { method: 'GET', pattern: 'runs/:id', handle: ({ params }) => NextResponse.json({ run: getRun(params.id), events: trace(params.id) }) },

  {
    method: 'GET', pattern: 'runs/:id/trace', handle: ({ params }) => {
      getRun(params.id);
      return jsonAttachment(redact(trace(params.id)), `trace-${params.id}.json`);
    },
  },

  {
    method: 'GET', pattern: 'runs/:id/export', handle: ({ params, query }) => {
      const { run, project, included } = runWithSources(params.id);
      if (query.get('format') === 'md') return attachment(reportMarkdown(run, included, project.question), `evidencelens-${params.id}.md`, 'text/markdown');
      return jsonAttachment(redact({ project, run, sources: included }), `evidencelens-${params.id}.json`);
    },
  },

  {
    method: 'GET', pattern: 'runs/:id/deadlines.ics', handle: ({ params }) => {
      const { run, included } = runWithSources(params.id);
      const ics = deadlinesIcs(run, included);
      if (!ics) throw new Error('This run has no unambiguous deadlines to add to a calendar');
      return attachment(ics, `evidencelens-deadlines-${params.id.slice(0, 8)}.ics`, 'text/calendar');
    },
  },

  { method: 'POST', pattern: 'runs/:id/cancel', handle: ({ params }) => NextResponse.json(cancelRun(params.id)) },
];

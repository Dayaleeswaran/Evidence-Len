import { NextResponse } from 'next/server';
import { agentEvents, egressLedger } from '@/lib/db';
import { agentStatus, setPaused } from '@/lib/watcher';
import { createDemo } from '@/lib/demo';
import { MODEL } from '@/lib/model';
import { limitHosted } from '@/lib/rate-limit';
import type { Route } from '../router';

/** The agent loop, the kill switch, provider configuration, the egress ledger and the synthetic demo. */
export const agentRoutes: Route[] = [
  {
    method: 'GET', pattern: 'config', handle: () =>
      // Whether keys are configured, never the keys themselves.
      NextResponse.json({ gemini: Boolean(process.env.GEMINI_API_KEY), akta: Boolean(process.env.AKTA_API_KEY), model: MODEL }),
  },

  {
    method: 'GET', pattern: 'agent', handle: ({ query }) =>
      NextResponse.json({ ...agentStatus(), events: agentEvents(query.get('project') || undefined, 60) }),
  },
  { method: 'POST', pattern: 'agent/pause', handle: () => NextResponse.json(setPaused(true)) },
  { method: 'POST', pattern: 'agent/resume', handle: () => NextResponse.json(setPaused(false)) },

  {
    method: 'GET', pattern: 'egress', handle: ({ query }) =>
      NextResponse.json(egressLedger({ runId: query.get('run') || undefined, projectId: query.get('project') || undefined })),
  },

  {
    method: 'POST', pattern: 'demo', handle: ({ request }) => {
      limitHosted('create-project', request.headers);
      return NextResponse.json(createDemo(), { status: 201 });
    },
  },
];

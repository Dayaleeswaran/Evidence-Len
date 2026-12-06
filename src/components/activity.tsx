'use client';

import { Activity, Download } from 'lucide-react';
import type { Run, TraceEvent } from '@/lib/types';
import { EgressLedger } from './egress-ledger';
import { Badge, EmptyState } from './ui';

const PROBLEM = /failed|rejected|blocked|error|cancel|dropped|skipped/;

function runLabel(run: Run) {
  const trigger = run.trigger?.kind === 'watch-folder' ? 'agent' : run.trigger?.kind === 'news-monitor' ? 'news monitor' : run.mode === 'demo' ? 'demo' : 'manual';
  return `${new Date(run.createdAt).toLocaleString()} · ${trigger} · ${run.status}`;
}

/** Everything a run did, for people who want to check the agent: outbound requests and every recorded event. */
export function ActivityTab({ runs, run, events, onSelect }: { runs: Run[]; run?: Run; events: TraceEvent[]; onSelect: (id: string) => void }) {
  if (!run) {
    return <div className="card"><EmptyState icon={<Activity size={26} />} title="No runs yet">Each analysis is recorded here step by step: model requests, quote checks, outbound traffic, and the final result.</EmptyState></div>;
  }
  return (
    <div className="results-grid">
      <section className="card card-pad">
        <div className="card-head">
          <label className="run-picker">
            <strong>Recorded run</strong>
            <select value={run.id} onChange={event => onSelect(event.target.value)}>
              {runs.map(r => <option key={r.id} value={r.id}>{runLabel(r)}</option>)}
            </select>
          </label>
          <a className="btn secondary sm" href={`/api/runs/${run.id}/trace`}><Download size={14} /> Trace JSON</a>
        </div>
        <div className="run-facts">
          <Badge tone="slate">{run.model}</Badge>
          <Badge tone="slate">{run.tokens.toLocaleString()} tokens</Badge>
          <Badge tone="slate">Run {run.id.slice(0, 8)}</Badge>
          <Badge tone={run.status === 'complete' ? 'green' : run.status === 'running' ? 'cyan' : run.status === 'partial' ? 'amber' : 'red'}>{run.status}</Badge>
        </div>
      </section>

      {run.mode === 'live' && <section className="card card-pad"><EgressLedger runId={run.id} live={run.status === 'running'} /></section>}

      <section className="card card-pad">
        <div className="card-head"><h2>Step-by-step log ({events.length})</h2><span className="muted" style={{ fontSize: 13 }}>Click a step to see its details</span></div>
        <div className="events">
          {events.map(event => (
            <details key={event.id} className={`event ${PROBLEM.test(event.event) ? 'bad' : ''}`}>
              <summary><span className="event-dot" /><strong>{event.event.replaceAll('_', ' ')}</strong><span>{event.stage}</span><time>{new Date(event.time).toLocaleTimeString()}</time></summary>
              <pre>{JSON.stringify(event.details, null, 2)}</pre>
            </details>
          ))}
        </div>
      </section>
    </div>
  );
}

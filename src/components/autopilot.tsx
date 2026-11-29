'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight, Bot, Copy, FolderInput, GitCompareArrows, LibraryBig, OctagonX, Play, RefreshCw } from 'lucide-react';
import type { AgentEvent, ClaimChange, Run, WatchConfig } from '@/lib/types';

type AgentStatus = {
  running: boolean;
  paused: boolean;
  lastScan: string | null;
  pollMs: number;
  autoRunsPerHour: number;
  activeRuns: string[];
  watchRoot: string;
  events: AgentEvent[];
};

async function call<T>(path: string, body?: unknown): Promise<T> {
  const init: RequestInit = body === undefined
    ? { cache: 'no-store' }
    : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
  const response = await fetch(`/api/${path}`, init);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Request failed');
  return data;
}

const EVENT_TEXT: Record<string, string> = {
  agent_started: 'Agent loop started',
  agent_paused: 'Kill switch: agent paused',
  agent_resumed: 'Agent resumed',
  watch_enabled: 'Watch folder turned on',
  watch_disabled: 'Watch folder turned off',
  source_filed: 'New source filed',
  file_rejected: 'File refused',
  run_started: 'Re-assessment started',
  run_skipped: 'Run not started',
  run_crashed: 'Run crashed',
  scan_failed: 'Scan failed',
};

function describe(event: AgentEvent) {
  const details = (event.details ?? {}) as { file?: string; reason?: string; cancelledRuns?: string[]; runId?: string; trigger?: { files?: string[] } };
  if (event.event === 'run_started' && details.runId) return `Run ${details.runId.slice(0, 8)} for ${details.trigger?.files?.join(', ') || 'new material'}`;
  if (details.file) return `${details.file}${details.reason ? ` — ${details.reason}` : ''}`;
  if (details.reason) return details.reason;
  if (details.cancelledRuns?.length) return `${details.cancelledRuns.length} active run(s) cancelled`;
  return '';
}

/**
 * The autonomous side of a project: whether its inbox is watched, the kill switch, and a live feed
 * of the agent's own decisions. It polls the server, so runs the agent starts appear without a click.
 */
export function AutopilotPanel({ projectId, onAgentActivity }: { projectId: string; onAgentActivity: () => void }) {
  const [status, setStatus] = useState<AgentStatus | null>(null);
  const [watch, setWatch] = useState<Partial<WatchConfig>>({ enabled: false });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const lastEventId = useRef<number | null>(null);

  const load = useCallback(async () => {
    const [agent, config] = await Promise.all([call<AgentStatus>(`agent?project=${projectId}`), call<Partial<WatchConfig>>(`projects/${projectId}/watch`)]);
    setStatus(agent);
    setWatch(config);
    const newest = agent.events[0]?.id ?? 0;
    if (lastEventId.current !== null && newest !== lastEventId.current) onAgentActivity();
    lastEventId.current = newest;
  }, [projectId, onAgentActivity]);

  useEffect(() => {
    lastEventId.current = null;
    let live = true;
    const tick = () => load().catch(e => { if (live) setError(e.message); });
    void tick();
    const timer = setInterval(tick, 3000);
    return () => { live = false; clearInterval(timer); };
  }, [load]);

  async function act(task: () => Promise<unknown>) {
    setBusy(true);
    setError('');
    try {
      await task();
      await load();
      onAgentActivity();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Request failed');
    } finally {
      setBusy(false);
    }
  }

  const state = !status ? 'Connecting' : status.paused ? 'Paused' : watch.enabled ? 'Watching' : 'Off';
  const tone = state === 'Watching' ? 'green' : state === 'Paused' ? 'red' : 'gray';

  return (
    <section className="autopilot panel" aria-label="Autonomous agent">
      <div className="autopilot-head">
        <div className="autopilot-title">
          <span className="autopilot-icon"><Bot size={19} /></span>
          <div>
            <span className="section-label">AUTOPILOT</span>
            <h3>Watch folder agent <span className={`pill ${tone}`}><span className={`pulse ${tone}`} />{state}</span></h3>
            <p className="muted">Drop new sources into the folder. The agent files them, re-assesses the question, and updates your library — no clicks needed.</p>
          </div>
        </div>
        <div className="autopilot-actions">
          <button className="button secondary small" disabled={busy} onClick={() => void act(() => call(`projects/${projectId}/watch`, { enabled: !watch.enabled }))}>
            <FolderInput size={14} /> {watch.enabled ? 'Stop watching' : 'Watch a folder'}
          </button>
          {watch.enabled && (
            <button className="button secondary small" disabled={busy || status?.paused} onClick={() => void act(() => call(`projects/${projectId}/scan`, {}))}>
              <RefreshCw size={14} /> Check now
            </button>
          )}
          {status?.paused ? (
            <button className="button primary small" disabled={busy} onClick={() => void act(() => call('agent/resume', {}))}>
              <Play size={14} /> Resume agent
            </button>
          ) : (
            <button className="button danger kill" disabled={busy} onClick={() => void act(() => call('agent/pause', {}))} title="Pauses all autonomous work and cancels every active run">
              <OctagonX size={14} /> Kill switch
            </button>
          )}
        </div>
      </div>

      {watch.enabled && watch.folder && (
        <div className="watch-path">
          <code>{watch.folder}</code>
          <button aria-label="Copy folder path" onClick={() => void navigator.clipboard?.writeText(watch.folder!)}><Copy size={13} /></button>
        </div>
      )}

      <div className="autopilot-meta">
        <span>Checks every {Math.round((status?.pollMs ?? 4000) / 1000)}s</span>
        <span>Max {status?.autoRunsPerHour ?? '–'} unattended runs/hour</span>
        <span>Last check {status?.lastScan ? new Date(status.lastScan).toLocaleTimeString() : '—'}</span>
        <span>TXT · MD · HTML · JSON only</span>
      </div>

      {error && <p className="autopilot-error" role="alert">{error}</p>}

      <ol className="agent-feed" aria-label="Agent decisions">
        {(status?.events ?? []).slice(0, 6).map(event => (
          <li key={event.id} className={`feed-${event.event}`}>
            <time>{new Date(event.time).toLocaleTimeString()}</time>
            <strong>{EVENT_TEXT[event.event] ?? event.event.replaceAll('_', ' ')}</strong>
            <span>{describe(event)}</span>
          </li>
        ))}
        {status && !status.events.length && <li className="muted">No agent activity yet.</li>}
      </ol>
    </section>
  );
}

function labelTone(label: string) {
  return label === 'Supported' ? 'green' : label === 'Partially supported' ? 'amber' : label === 'Contradicted' ? 'red' : label === 'Mixed evidence' ? 'purple' : 'gray';
}

const CHANGE_LABEL: Record<ClaimChange['kind'], string> = { changed: 'Verdict changed', new: 'New claim', dropped: 'No longer assessed', unchanged: 'Unchanged' };

/** "What changed" for one run: the trigger, each verdict that moved, and the library files the agent wrote. */
export function ChangesCard({ run }: { run: Run }) {
  if (!run.diff && !run.trigger) return null;
  const trigger = run.trigger ?? { kind: 'manual' as const };
  const moved = run.diff?.changes.filter(c => c.kind !== 'unchanged') ?? [];
  const unchanged = (run.diff?.changes.length ?? 0) - moved.length;
  return (
    <section className="changes-card">
      <div className="changes-head">
        <span><GitCompareArrows size={15} /> WHAT CHANGED</span>
        <span className="pill gray">
          {trigger.kind === 'watch-folder' ? `Triggered by watch folder: ${trigger.files?.join(', ')}` : trigger.kind === 'news-monitor' ? `Triggered by news monitor: ${trigger.detail}` : 'Manual run'}
        </span>
      </div>
      <p className="changes-summary">{run.diff?.summary ?? 'No comparison recorded for this run.'}</p>
      {moved.length > 0 && (
        <ul className="change-list">
          {moved.map((change, i) => (
            <li key={i} className={`change ${change.kind}`}>
              <span className="change-kind">{CHANGE_LABEL[change.kind]}</span>
              <span className="change-claim">{change.claim}</span>
              <span className="change-labels">
                {change.from && <span className="pill gray">{change.from}</span>}
                {change.from && change.to && <ArrowRight size={12} />}
                {change.to && <span className={`pill ${labelTone(change.to)}`}>{change.to}</span>}
              </span>
              {change.addedEvidenceIds.length > 0 && <small>{change.addedEvidenceIds.length} passage(s) from newly added sources</small>}
            </li>
          ))}
        </ul>
      )}
      {unchanged > 0 && <p className="muted">{unchanged} verdict(s) unchanged.</p>}
      {run.outputs && run.outputs.length > 0 && (
        <details className="library-files">
          <summary><LibraryBig size={14} /> Filed to your research library ({run.outputs.length} files)</summary>
          <ul>{run.outputs.map(file => <li key={file}><code>library/{file}</code></li>)}</ul>
        </details>
      )}
    </section>
  );
}

'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Bot, Copy, FolderInput, Inbox, OctagonX, Play, RefreshCw } from 'lucide-react';
import type { AgentEvent, WatchConfig } from '@/lib/types';
import { ACCEPT, api, errorMessage } from './client';
import { Badge } from './ui';
import { pollWhileVisible } from './polling';

export type AgentStatus = {
  running: boolean;
  paused: boolean;
  lastScan: string | null;
  pollMs: number;
  autoRunsPerHour: number;
  activeRuns: string[];
  watchRoot: string;
  events: AgentEvent[];
};

/**
 * Polls the agent's status (and the project's watch settings) every few seconds. When the agent
 * records something new, `onActivity` fires so the workspace can follow runs it started on its own.
 */
export function useAgent(projectId: string | undefined, onActivity: () => void) {
  const [status, setStatus] = useState<AgentStatus | null>(null);
  const [watch, setWatch] = useState<Partial<WatchConfig>>({ enabled: false });
  const lastEventId = useRef<number | null>(null);
  const activity = useRef(onActivity);
  useEffect(() => { activity.current = onActivity; }, [onActivity]);

  const reload = useCallback(async () => {
    const [agent, config] = await Promise.all([
      api<AgentStatus>(projectId ? `agent?project=${projectId}` : 'agent'),
      projectId ? api<Partial<WatchConfig>>(`projects/${projectId}/watch`) : Promise.resolve({ enabled: false }),
    ]);
    setStatus(agent);
    setWatch(config);
    const newest = agent.events[0]?.id ?? 0;
    if (lastEventId.current !== null && newest !== lastEventId.current) activity.current();
    lastEventId.current = newest;
  }, [projectId]);

  useEffect(() => {
    lastEventId.current = null;
    let live = true;
    const tick = () => { reload().catch(() => { if (live) setStatus(s => s); }); };
    tick();
    const stop = pollWhileVisible(tick, 3000);
    return () => { live = false; stop(); };
  }, [reload]);

  return { status, watch, reload };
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
  research_enabled: 'Agent research turned on',
  research_disabled: 'Agent research turned off',
  inbox_received: 'File received from the browser',
};
const BAD = new Set(['file_rejected', 'run_skipped', 'agent_paused', 'run_crashed', 'scan_failed']);
const GOOD = new Set(['inbox_received', 'source_filed', 'run_started', 'agent_resumed', 'watch_enabled', 'research_enabled']);

function describe(event: AgentEvent) {
  const details = (event.details ?? {}) as { file?: string; reason?: string; cancelledRuns?: string[]; runId?: string; trigger?: { files?: string[] } };
  if (event.event === 'run_started' && details.runId) return `Run ${details.runId.slice(0, 8)} for ${details.trigger?.files?.join(', ') || 'new material'}`;
  if (details.file) return `${details.file}${details.reason ? ` — ${details.reason}` : ''}`;
  if (details.reason) return details.reason;
  if (details.cancelledRuns?.length) return `${details.cancelledRuns.length} active run(s) cancelled`;
  return '';
}

export function AutopilotPanel({ projectId, status, watch, reload, onChanged }: {
  projectId: string;
  status: AgentStatus | null;
  watch: Partial<WatchConfig>;
  reload: () => Promise<void>;
  onChanged: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [delivered, setDelivered] = useState('');
  const inboxInput = useRef<HTMLInputElement>(null);

  /** Hands the chosen files to the agent's inbox; the agent files them on its next check. */
  function sendToAgent(files: FileList | null) {
    const chosen = [...(files ?? [])];
    if (inboxInput.current) inboxInput.current.value = '';
    if (!chosen.length) return;
    setDelivered('');
    void act(async () => {
      const names: string[] = [];
      let paused = false;
      for (const file of chosen) {
        const form = new FormData();
        form.set('file', file);
        const result = await api<{ file: string; paused: boolean }>(`projects/${projectId}/inbox`, form);
        names.push(result.file);
        paused = result.paused;
      }
      setDelivered(paused
        ? `${names.join(', ')} waiting in the inbox. The agent is paused: resume it to let it file them.`
        : `${names.join(', ')} sent to the agent. It picks files up within a few seconds; watch the feed.`);
    });
  }

  async function act(task: () => Promise<unknown>) {
    setBusy(true);
    setError('');
    try {
      await task();
      await reload();
      onChanged();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const state = !status ? 'Connecting' : status.paused ? 'Paused' : watch.enabled ? 'Watching' : 'Off';
  const tone = state === 'Watching' ? 'green' : state === 'Paused' ? 'red' : 'slate';

  return (
    <div className="results-grid">
      <section className="card card-pad autopilot" aria-label="Autonomous agent">
        <div className="autopilot-head">
          <div className="autopilot-title">
            <span className="autopilot-icon"><Bot size={22} /></span>
            <div>
              <span className="eyebrow">Autopilot</span>
              <h2>Watch folder agent <Badge tone={tone} live={state === 'Watching'}>{state}</Badge></h2>
              <p>Save files into this project&apos;s folder, or send them from this page, and the agent does the rest: it adds them as sources, re-checks your question, and tells you which verdicts changed. Nobody needs to be at the keyboard.</p>
            </div>
          </div>
          <div className="autopilot-actions">
            <button className={`btn ${watch.enabled ? 'secondary' : 'primary'}`} disabled={busy} onClick={() => void act(() => api(`projects/${projectId}/watch`, { enabled: !watch.enabled }))}>
              <FolderInput size={16} /> {watch.enabled ? 'Stop watching' : 'Watch a folder'}
            </button>
            {watch.enabled && (
              <button className="btn secondary" disabled={busy || status?.paused} onClick={() => void act(() => api(`projects/${projectId}/scan`, {}))}>
                <RefreshCw size={16} /> Check now
              </button>
            )}
            <button className="btn secondary" disabled={busy} onClick={() => inboxInput.current?.click()} title="Uploads files into this project's watch folder for the agent to file">
              <Inbox size={16} /> Send files to the agent
            </button>
            <input ref={inboxInput} type="file" multiple accept={ACCEPT} hidden onChange={event => sendToAgent(event.target.files)} />
            {status?.paused ? (
              <button className="btn primary" disabled={busy} onClick={() => void act(() => api('agent/resume', {}))}><Play size={16} /> Resume agent</button>
            ) : (
              <button className="btn danger" disabled={busy} onClick={() => void act(() => api('agent/pause', {}))} title="Pauses all automatic work and cancels every active run"><OctagonX size={16} /> Kill switch</button>
            )}
          </div>
        </div>

        {watch.enabled && watch.folder ? (
          <div className="watch-path">
            <FolderInput size={16} color="var(--cyan)" />
            <code>{watch.folder}</code>
            <button className="btn ghost sm" onClick={() => { void navigator.clipboard?.writeText(watch.folder!); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>
              <Copy size={14} /> {copied ? 'Copied' : 'Copy path'}
            </button>
          </div>
        ) : (
          <div className="how-autopilot">
            <div><strong>1 · Turn it on</strong>The app creates a folder just for this project.</div>
            <div><strong>2 · Drop files in</strong>Save .txt, .md, .html or .json files there, or use Send files to the agent.</div>
            <div><strong>3 · Get updates</strong>New verdicts and notes appear here and in your research library.</div>
          </div>
        )}

        <div className="autopilot-meta">
          <span>Checks every {Math.round((status?.pollMs ?? 4000) / 1000)} s</span>
          <span>At most {status?.autoRunsPerHour ?? '–'} automatic runs per hour</span>
          <span>Last check {status?.lastScan ? new Date(status.lastScan).toLocaleTimeString() : '—'}</span>
        </div>
        <p className="autopilot-delivered" role="status">{delivered}</p>
        {error && <p className="autopilot-error" role="alert">{error}</p>}
      </section>

      <section className="card card-pad">
        <div className="card-head"><h2>What the agent did</h2><span className="muted" style={{ fontSize: 13 }}>Newest first</span></div>
        <ol className="agent-feed" aria-label="Agent decisions">
          {(status?.events ?? []).slice(0, 12).map(event => (
            <li key={event.id} className={BAD.has(event.event) ? 'bad' : GOOD.has(event.event) ? 'good' : ''}>
              <time>{new Date(event.time).toLocaleTimeString()}</time>
              <strong>{EVENT_TEXT[event.event] ?? event.event.replaceAll('_', ' ')}</strong>
              <span>{describe(event)}</span>
            </li>
          ))}
          {status && !status.events.length && <li><span>No agent activity yet.</span></li>}
        </ol>
      </section>
    </div>
  );
}

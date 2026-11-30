'use client';

import { useCallback, useEffect, useState } from 'react';
import { Ban, Globe2, Search, ShieldCheck, Telescope } from 'lucide-react';
import type { ResearchSummary, Source } from '@/lib/types';
import { api, errorMessage } from './client';
import { Badge } from './ui';

type Status = { enabled: boolean; providerConfigured: boolean };

/** Autopilot setting: may the agent search for more evidence on its own? Off until the user turns it on. */
export function ResearchSettings({ projectId, onChanged }: { projectId: string; onChanged: (message: string) => void }) {
  const [status, setStatus] = useState<Status | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const load = useCallback(() => api<Status>(`projects/${projectId}/research`).then(setStatus).catch(e => setError(errorMessage(e))), [projectId]);
  useEffect(() => { void load(); }, [load]);

  async function toggle() {
    if (!status) return;
    setBusy(true);
    setError('');
    try {
      const next = await api<Status>(`projects/${projectId}/research`, { enabled: !status.enabled });
      setStatus(next);
      onChanged(next.enabled ? 'Agent research turned on for this project.' : 'Agent research turned off.');
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const on = Boolean(status?.enabled);
  return (
    <section className="card card-pad" aria-label="Agent research">
      <div className="autopilot-head">
        <div className="autopilot-title">
          <span className="autopilot-icon"><Telescope size={22} /></span>
          <div>
            <span className="eyebrow">Agent research</span>
            <h3>Look for more evidence <Badge tone={on ? 'green' : 'slate'} live={on}>{on ? 'On' : 'Off'}</Badge></h3>
            <p>When a verdict is uncertain, the agent can decide to search akta.pro news, pick relevant results, add them as secondary sources and re-check your question — on its own, during any run.</p>
          </div>
        </div>
        <div className="autopilot-actions">
          <button className={`btn ${on ? 'secondary' : 'primary'}`} role="switch" aria-checked={on} disabled={busy || !status || (!status.providerConfigured && !on)} onClick={() => void toggle()}>
            <Search size={16} /> {on ? 'Turn off research' : 'Let the agent search'}
          </button>
        </div>
      </div>
      <div className="how-autopilot">
        <div><strong>Only when needed</strong>Runs only for verdicts that are insufficient, mixed or partly supported.</div>
        <div><strong>Strict limits</strong>At most 2 searches and 2 new sources per run, 10 sources per project. The kill switch stops it.</div>
        <div><strong>Private by design</strong>Queries are short keywords checked by code so they never copy your documents, and every request is logged.</div>
      </div>
      {status && !status.providerConfigured && <p className="autopilot-error">Add <code>AKTA_API_KEY</code> to <code>.env.local</code> and restart to enable agent research.</p>}
      {error && <p className="autopilot-error" role="alert">{error}</p>}
    </section>
  );
}

const STATUS_TONE = { searched: 'green', blocked: 'red', failed: 'amber' } as const;

/** Results card: what the agent searched for during this run, and which sources it added. */
export function ResearchCard({ research, sources, onView }: { research?: ResearchSummary; sources: Source[]; onView: (source: Source) => void }) {
  if (!research || (research.decision === 'skipped' && !research.searches.length)) return null;
  const added = research.importedSourceIds.map(id => sources.find(s => s.id === id)).filter((s): s is Source => Boolean(s));
  return (
    <section className="card card-pad" aria-label="Agent research">
      <div className="card-head">
        <h3><Telescope size={17} color="var(--cyan)" /> {research.decision === 'not-needed' ? 'The agent decided no search was needed' : 'The agent looked for more evidence'}</h3>
        {added.length > 0 && <Badge tone="cyan">{added.length} source{added.length === 1 ? '' : 's'} added</Badge>}
      </div>
      <p style={{ color: 'var(--text-2)' }}>{research.reason}</p>
      {research.searches.length > 0 && (
        <ul className="change-list">
          {research.searches.map((search, i) => (
            <li key={i} className="change">
              <span className="change-kind">{search.status === 'blocked' ? <><Ban size={12} /> Blocked</> : <><Search size={12} /> Search</>}</span>
              <span>&ldquo;{search.query}&rdquo;{search.gap && <small style={{ display: 'block', color: 'var(--muted)' }}>for: {search.gap}</small>}</span>
              <span className="change-labels"><Badge tone={STATUS_TONE[search.status]}>{search.status === 'searched' ? `${search.results} result${search.results === 1 ? '' : 's'}` : search.status}</Badge></span>
              {search.reason && <small>{search.reason}</small>}
            </li>
          ))}
        </ul>
      )}
      {added.length > 0 && (
        <div className="quotes">
          {added.map(source => (
            <button key={source.id} className="quote-btn" onClick={() => onView(source)}>
              <div className="quote-meta"><span><Globe2 size={13} /> Added by the agent · news summary</span><span>View</span></div>
              <blockquote>{source.text.split('\n').find(line => line.startsWith('Title: '))?.slice(7) ?? source.name}</blockquote>
            </button>
          ))}
        </div>
      )}
      <p className="privacy-note"><ShieldCheck size={15} /> Provider summaries are secondary accounts; the original articles were not fetched.</p>
    </section>
  );
}

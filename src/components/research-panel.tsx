'use client';

import { useCallback, useEffect, useState } from 'react';
import { Ban, BookOpenText, Globe2, Search, ShieldCheck, Telescope } from 'lucide-react';
import type { ResearchSummary, SourceView } from '@/lib/types';
import { api, errorMessage } from './client';
import { Badge } from './ui';

type Status = { enabled: boolean; providerConfigured: boolean; providers?: { papers: boolean; news: boolean } };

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
            <h2>Look for more evidence <Badge tone={on ? 'green' : 'slate'} live={on}>{on ? 'On' : 'Off'}</Badge></h2>
            <p>When a verdict is uncertain, the agent can decide to search for scholarly papers (OpenAlex) or news (akta.pro), pick relevant results, add them as sources and re-check your question — on its own, during any run.</p>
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
      {status && (
        <div className="autopilot-meta">
          <span><Badge tone="green">Papers · OpenAlex</Badge> free, no key needed</span>
          <span><Badge tone={status.providers?.news ? 'green' : 'slate'}>News · akta.pro</Badge> {status.providers?.news ? 'configured' : <>add <code>AKTA_API_KEY</code> to enable</>}</span>
        </div>
      )}
      {error && <p className="autopilot-error" role="alert">{error}</p>}
    </section>
  );
}

/** Title of an agent-added source: a news snapshot's Title line, or an OpenAlex record's heading. */
function titleOf(source: SourceView) {
  const lines = source.text.split('\n');
  return lines.find(line => line.startsWith('Title: '))?.slice(7) ?? lines[0]?.replace(/^# OpenAlex record: /, '') ?? source.name;
}

/** "Venue, Year" for an OpenAlex record, skipping fields that were not reported. */
function paperMeta(source: SourceView) {
  const field = (name: string) => source.text.split('\n').find(line => line.startsWith(`${name}: `))?.slice(name.length + 2);
  return [field('Venue'), field('Year')].filter(value => value && value !== 'Not reported').join(', ');
}

const STATUS_TONE ={ searched: 'green', blocked: 'red', failed: 'amber' } as const;

/** Results card: what the agent searched for during this run, and which sources it added. */
export function ResearchCard({ research, sources, onView }: { research?: ResearchSummary; sources: SourceView[]; onView: (source: SourceView) => void }) {
  if (!research || (research.decision === 'skipped' && !research.searches.length)) return null;
  const added = research.importedSourceIds.map(id => sources.find(s => s.id === id)).filter((s): s is SourceView => Boolean(s));
  return (
    <section className="card card-pad" aria-label="Agent research">
      <div className="card-head">
        <h2><Telescope size={17} color="var(--cyan)" /> {research.decision === 'not-needed' ? 'The agent decided no search was needed' : 'The agent looked for more evidence'}</h2>
        {added.length > 0 && <Badge tone="cyan">{added.length} source{added.length === 1 ? '' : 's'} added</Badge>}
      </div>
      <p style={{ color: 'var(--text-2)' }}>{research.reason}</p>
      {research.searches.length > 0 && (
        <ul className="change-list">
          {research.searches.map((search, i) => (
            <li key={i} className="change">
              <span className="change-kind">{search.status === 'blocked' ? <><Ban size={12} /> Blocked</> : search.tool === 'search_papers' ? <><BookOpenText size={12} /> Papers</> : <><Globe2 size={12} /> News</>}</span>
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
              <div className="quote-meta">
                {source.name.startsWith('openalex-')
                  ? <span><BookOpenText size={13} /> Added by the agent · paper abstract{paperMeta(source) && ` · ${paperMeta(source)}`}</span>
                  : <span><Globe2 size={13} /> Added by the agent · news summary</span>}
                <span>View</span>
              </div>
              <blockquote>{titleOf(source)}</blockquote>
            </button>
          ))}
        </div>
      )}
      <p className="privacy-note"><ShieldCheck size={15} /> Only abstracts and provider summaries were read; full papers, DOIs and article links were not fetched.</p>
    </section>
  );
}

'use client';

import { useState } from 'react';
import { ArrowRight, CircleHelp, ExternalLink, FolderPlus, LoaderCircle, Plus, Radio, Search, Settings2, ShieldCheck } from 'lucide-react';
import type { NewsItem, SourceView } from '@/lib/types';
import { api, errorMessage } from './client';
import { Badge, Modal } from './ui';

const EXAMPLES = [
  { title: 'School start times', question: 'Do later school start times improve academic achievement?' },
  { title: 'Retrieval method claims', question: 'Does the new sparse retrieval method really outperform BM25, and how strong is the evidence?' },
  { title: 'Seminar takeaways', question: 'What claims, disagreements and open questions came up in this seminar?' },
];

export function NewProjectDialog({ onClose, onCreate }: { onClose: () => void; onCreate: (title: string, question: string) => Promise<void> }) {
  const [title, setTitle] = useState('');
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <Modal title="Start with a clear question" icon={<FolderPlus size={22} />} onClose={onClose}>
      <form onSubmit={event => {
        event.preventDefault();
        setBusy(true);
        setError('');
        onCreate(title.trim(), question.trim()).catch(e => { setError(errorMessage(e)); setBusy(false); });
      }}>
        <p>A specific question gives sharper verdicts. You will add sources on the next screen.</p>
        <div className="field">
          <label htmlFor="project-title">Project title</label>
          <input id="project-title" autoFocus required maxLength={150} placeholder="e.g. School start times" value={title} onChange={e => setTitle(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="project-question">Research question or claim</label>
          <textarea id="project-question" aria-describedby="project-question-tip" required minLength={3} maxLength={3000} rows={3} placeholder="What do you want to check against your sources?" value={question} onChange={e => setQuestion(e.target.value)} />
          <small id="project-question-tip">Tip: name the outcome and the group, e.g. &ldquo;Do later start times improve exam scores for secondary students?&rdquo;</small>
        </div>
        <div style={{ marginTop: 14 }}>
          <span className="muted" style={{ fontSize: 13 }}>Or start from an example:</span>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
            {EXAMPLES.map(example => (
              <button key={example.title} type="button" className="btn ghost sm" onClick={() => { setTitle(example.title); setQuestion(example.question); }}>{example.title}</button>
            ))}
          </div>
        </div>
        {error && <p className="autopilot-error" role="alert">{error}</p>}
        <div className="modal-actions">
          <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
          <button className="btn primary" disabled={busy}>{busy ? <LoaderCircle size={16} className="spin" /> : null} Create research project <ArrowRight size={16} /></button>
        </div>
      </form>
    </Modal>
  );
}

export type Config = { gemini: boolean; akta: boolean; model: string };

export function SettingsDialog({ config, onClose, onRefresh }: { config: Config; onClose: () => void; onRefresh: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  return (
    <Modal title="Settings & connections" icon={<Settings2 size={22} />} onClose={onClose}>
      <p>Keys stay on this computer. Put them in <code>.env.local</code> in the app folder, then restart the app.</p>
      <div className="connection">
        <div><strong>Gemini</strong><small>Reads your sources and writes the analysis{config.model ? ` · model ${config.model}` : ''}</small></div>
        <Badge tone={config.gemini ? 'green' : 'amber'}>{config.gemini ? 'Connected' : 'Key needed'}</Badge>
      </div>
      {!config.gemini && <pre className="code-block">GEMINI_API_KEY=your_key_here</pre>}
      <div className="connection">
        <div><strong>akta.pro</strong><small>Optional: search company and news sources</small></div>
        <Badge tone={config.akta ? 'green' : 'slate'}>{config.akta ? 'Connected' : 'Optional'}</Badge>
      </div>
      {!config.akta && <pre className="code-block">AKTA_API_KEY=your_key_here</pre>}
      <div className="info"><ShieldCheck size={18} /><p>Your files stay in local storage. Analysis sends source text only to Gemini; news search sends only the words you type to akta.pro. Every outbound request is checked and logged.</p></div>
      <div className="modal-actions">
        <button className="btn secondary" disabled={busy} onClick={() => { setBusy(true); void onRefresh().finally(() => setBusy(false)); }}>Check again</button>
        <button className="btn primary" onClick={onClose}>Done</button>
      </div>
    </Modal>
  );
}

export function DiscoverDialog({ projectId, aktaReady, locked, onClose, onImported }: { projectId: string; aktaReady: boolean; locked: boolean; onClose: () => void; onImported: (source: SourceView) => Promise<void> }) {
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<NewsItem[]>([]);
  const [searchId, setSearchId] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  async function run(name: string, task: () => Promise<void>) {
    setBusy(name);
    setError('');
    try { await task(); } catch (e) { setError(errorMessage(e)); } finally { setBusy(''); }
  }

  return (
    <Modal title="Find news sources" icon={<Radio size={22} />} onClose={onClose} wide>
      <p>Search akta.pro for news on your topic. Imported items are the provider&apos;s summaries, kept as secondary sources; the original articles are not fetched.</p>
      <form className="news-form" onSubmit={event => {
        event.preventDefault();
        void run('search', async () => { const result = await api<{ searchId: string; items: NewsItem[] }>(`projects/${projectId}/discover`, { query }); setItems(result.items); setSearchId(result.searchId); });
      }}>
        <label className="search"><Search size={16} /><input aria-label="News search query" required minLength={3} maxLength={300} placeholder="e.g. school start times research" value={query} onChange={e => setQuery(e.target.value)} /></label>
        <button className="btn primary" disabled={Boolean(busy) || !aktaReady}>{busy === 'search' ? <LoaderCircle size={16} className="spin" /> : <Search size={16} />} Search</button>
      </form>
      {!aktaReady && <div className="info"><CircleHelp size={18} /><p>Add <code>AKTA_API_KEY</code> to <code>.env.local</code> and restart the app to enable news search.</p></div>}
      {error && <p className="autopilot-error" role="alert">{error}</p>}
      {searchId && !items.length && <p className="muted" style={{ marginTop: 14 }}>No results. Try a more specific query.</p>}
      <div className="news-results">
        {items.map(item => (
          <article key={item.id} className="card news-item">
            <small>{item.publisher} · {item.published}</small>
            <h3>{item.title}</h3>
            <p>{item.summary || 'No provider summary available.'}</p>
            <div>
              {item.url ? <a href={item.url} target="_blank" rel="noopener noreferrer">Open publisher <ExternalLink size={12} /></a> : <span />}
              <button className="btn secondary sm" disabled={Boolean(busy) || locked} onClick={() => void run(item.id, async () => { const source = await api<SourceView>(`projects/${projectId}/import`, { searchId, itemId: item.id }); await onImported(source); })}>
                <Plus size={14} /> Add as source
              </button>
            </div>
          </article>
        ))}
      </div>
      <p className="muted" style={{ marginTop: 14, fontSize: 13 }}>Searches may use akta.pro credits. Links are never followed automatically.</p>
    </Modal>
  );
}

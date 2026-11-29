'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowDownToLine, ArrowRight, BookOpen, Check, CheckCheck, ChevronDown, ChevronRight, CircleHelp, FileJson, FileText, FlaskConical, FolderOpen, Layers3, LoaderCircle, Microscope, Plus, Search, Settings2, ShieldCheck, Sparkles, Square, Upload, X, ExternalLink, AlertTriangle, Radio } from 'lucide-react';
import { AutopilotPanel, ChangesCard } from './autopilot';
import { EgressLedger } from './egress-ledger';
import type { Assessment, Evidence, NewsItem, Project, Run, Source, TraceEvent, Workspace as WorkspaceData } from '@/lib/types';

async function api<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(`/api/${path}`, body === undefined ? { cache: 'no-store' } : { method: 'POST', ...(body instanceof FormData ? { body } : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) });
  const data = await response.json(); if (!response.ok) throw new Error(data.error || 'Request failed'); return data;
}
function tone(label: string) { return label === 'Supported' ? 'green' : label === 'Partially supported' ? 'amber' : label === 'Contradicted' ? 'red' : label === 'Mixed evidence' ? 'purple' : 'gray'; }

export default function Workspace() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [data, setData] = useState<WorkspaceData | null>(null);
  const [config, setConfig] = useState({ gemini: false, akta: false, model: '' });
  const [tab, setTab] = useState('Evidence matrix');
  const [activeRunId, setActiveRunId] = useState('');
  const [events, setEvents] = useState<TraceEvent[]>([]);
  const [sourceId, setSourceId] = useState('');
  const [evidenceId, setEvidenceId] = useState('');
  const [filter, setFilter] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [modal, setModal] = useState<'new' | 'settings' | 'discover' | null>(null);
  const [title, setTitle] = useState(''); const [question, setQuestion] = useState('');
  const [query, setQuery] = useState(''); const [news, setNews] = useState<NewsItem[]>([]); const [searchId, setSearchId] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const mark = useRef<HTMLElement>(null);
  const run = data?.runs.find(r => r.id === activeRunId) || data?.runs[0];
  const source = data?.sources.find(s => s.id === sourceId);
  const evidence = run?.evidence.find(e => e.id === evidenceId);
  const running = data?.runs.some(r => r.status === 'running') || false;

  const openProject = useCallback(async (id: string) => {
    const workspace = await api<WorkspaceData>(`projects/${id}`); setData(workspace); setSourceId(workspace.sources[0]?.id || ''); setEvidenceId(''); setActiveRunId(workspace.runs[0]?.id || ''); setEvents([]); setNews([]); setSearchId(''); setError(''); localStorage.setItem('evidencelens-project', id);
  }, []);
  const refresh = useCallback(async (id: string) => { const workspace = await api<WorkspaceData>(`projects/${id}`); setData(workspace); return workspace; }, []);
  const projectId = data?.project.id;
  // The agent can start runs on its own; follow the newest one when it reports activity.
  const followAgent = useCallback(() => {
    if (!projectId) return;
    refresh(projectId).then(w => setActiveRunId(w.runs[0]?.id || '')).catch(e => setError(e.message));
  }, [projectId, refresh]);
  useEffect(() => {
    let live = true;
    Promise.all([api<Project[]>('projects'), api<typeof config>('config')]).then(async ([items, settings]) => {
      if (!live) return; setProjects(items); setConfig(settings);
      const remembered = localStorage.getItem('evidencelens-project');
      const id = items.find(p => p.id === remembered)?.id || items[0]?.id;
      if (id) await openProject(id);
    }).catch(e => { if (live) setError(e.message); });
    return () => { live = false; };
  }, [openProject]);
  useEffect(() => {
    if (!data?.project.id || !running) return;
    const id = data.project.id;
    const timer = setInterval(() => { refresh(id).catch(e => setError(e.message)); }, 1500);
    return () => clearInterval(timer);
  }, [data?.project.id, running, refresh]);
  useEffect(() => {
    if (!run?.id) return; let live = true;
    const load = () => api<{ events: TraceEvent[] }>(`runs/${run.id}`).then(result => { if (live) setEvents(result.events); }).catch(e => { if (live) setError(e.message); });
    void load(); const timer = run.status === 'running' ? setInterval(load, 1800) : undefined;
    return () => { live = false; clearInterval(timer); };
  }, [run?.id, run?.status]);
  useEffect(() => { mark.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, [evidenceId]);

  async function act(name: string, task: () => Promise<void>) {
    setBusy(name); setError(''); try { await task(); } catch (e) { setError(e instanceof Error ? e.message : 'Something went wrong'); } finally { setBusy(''); }
  }
  async function demo() { await act('Opening demo', async () => { const p = await api<Project>('demo', {}); setProjects(await api('projects')); await openProject(p.id); }); }
  async function upload(files: FileList | null) {
    if (!files || !data || running || busy) return;
    const id = data.project.id;
    await act('Uploading sources', async () => {
      try { for (const file of Array.from(files)) { const form = new FormData(); form.set('file', file); const s = await api<Source>(`projects/${id}/sources`, form); setSourceId(s.id); } }
      finally { await refresh(id); }
    });
    if (input.current) input.current.value = '';
  }
  function inspect(item: Evidence) { setSourceId(item.sourceId); setEvidenceId(item.id); }
  const assessments = (run?.assessments || []).filter(a => `${a.claim} ${a.label} ${a.rationale}`.toLowerCase().includes(filter.toLowerCase()));
  const issueCount = data?.sources.reduce((n, s) => n + s.issues.length, 0) || 0;

  return <div className="shell">
    <aside className="rail">
      <Link className="brand" href="/" aria-label="EvidenceLens home"><span className="brand-icon"><Microscope size={23} /></span><span>Evidence<span className="brand-light">Lens</span><small>RESEARCH WORKSPACE</small></span></Link>
      <div className="rail-section">WORKSPACE</div>
      <button className="nav-item selected" onClick={() => setTab('Evidence matrix')}><Layers3 size={17} /> Research projects <span>{projects.length}</span></button>
      <div className="project-heading">YOUR PROJECTS <button aria-label="New project" onClick={() => setModal('new')}><Plus size={16} /></button></div>
      <div className="projects">{projects.length ? projects.map(p => <button key={p.id} className={`project-link ${data?.project.id === p.id ? 'current' : ''}`} onClick={() => void act('Opening project', () => openProject(p.id))}><FolderOpen size={16} /><span>{p.title}</span>{data?.project.id === p.id && <span className="project-dot" />}</button>) : <p className="rail-empty">Your research starts here.<br />Create your first project.</p>}</div>
      <button className="new-project" onClick={() => setModal('new')}><Plus size={16} /> New research project</button>
      <div className="rail-bottom"><div className="local-note"><ShieldCheck size={20} /><div>Local-first by design<small>Your sources. Traceable answers.</small></div></div><button className="nav-item" onClick={() => setModal('settings')}><Settings2 size={17} /> Settings & connections</button><div className="profile"><span>R</span><div>Research workspace<small>Agentware · Research & Study</small></div></div></div>
    </aside>

    <main className="main">
      <header className="topbar"><div><span>Workspace</span><ChevronRight size={13} /><strong>{data?.project.title || 'Research projects'}</strong></div><button className="help-button" onClick={() => setModal('settings')}><CircleHelp size={16} /><span>How it works</span></button></header>
      <div className="content">
        <div className="page-heading"><div><div className="eyebrow"><span /> YOUR EVIDENCE, IN FOCUS</div><h1>{data ? 'From claims to clarity.' : 'Good research starts with evidence.'}</h1><p>Trace every claim. Inspect the source. Understand the limits.</p></div><div className="heading-actions"><button className="button secondary" onClick={() => void demo()} disabled={!!busy}><FlaskConical size={16} /> Try a demo</button><button className="button primary" onClick={() => setModal('new')}><Plus size={16} /> New project</button></div></div>
        {error && <div role="alert" className="error-banner"><AlertTriangle size={17} /><span>{error}</span><button aria-label="Dismiss error" onClick={() => setError('')}><X size={16} /></button></div>}
        {busy && <div className="busy-line" role="status"><LoaderCircle size={14} className="spin" />{busy}…</div>}

        {!data ? <>
          <section className="welcome-card"><div className="welcome-copy"><span className="pill green"><ShieldCheck size={13} /> BUILT FOR INSPECTABLE RESEARCH</span><h2>A confident answer needs<br /><em>evidence you can open.</em></h2><p>Bring your papers, notes, and transcripts together. EvidenceLens connects claims to exact source passages and keeps uncertainty visible.</p><button className="button primary" onClick={() => setModal('new')}>Start your first research project <ArrowRight size={17} /></button><small>TXT · Markdown · HTML · Reading-list JSON</small></div><div className="evidence-illustration" aria-hidden="true"><div className="illustration-top"><span className="tiny-dot" /><span className="tiny-dot" /><span className="tiny-dot" /><span>EVIDENCE EXAMPLE</span></div><div className="illustration-question">What does the source actually establish?</div><div className="illustration-row"><span className="illustration-check"><Check size={17} /></span><div><b>Claim linked to a passage</b><div className="skeleton long" /><div className="skeleton" /></div><span className="citation">01</span></div><div className="illustration-quote">“Every published quotation opens<br />at its stored source location.”<small>PROVENANCE CHECK</small></div><div className="illustration-footer"><ShieldCheck size={15} /> Exact quote verified<span>Support assessed separately</span></div></div></section>
          <div className="features"><Feature icon={<BookOpen size={19} />} title="Bring your sources" text="Upload a bounded collection of documents and keep source identity intact." /><Feature icon={<Layers3 size={19} />} title="Compare the evidence" text="See support, disagreement, and missing information side by side." /><Feature icon={<CheckCheck size={19} />} title="Inspect every citation" text="Open the exact passage behind a finding and see its limitations." /></div>
          <div className="starter-footer"><span><ShieldCheck size={15} /> Your documents stay in local storage. Live analysis sends text to Gemini.</span><button onClick={() => setModal('settings')}>Configure connections <ArrowRight size={14} /></button></div>
        </> : <>
          <section className="question-card"><div className="question-icon"><BookOpen size={21} /></div><div><span className="section-label">RESEARCH QUESTION</span><h2>{data.project.question}</h2><p>{data.project.title}<span className="dot-separator">·</span>{new Date(data.project.createdAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}</p></div><span className="pill gray">{run?.mode === 'demo' ? 'Synthetic demo' : 'Uploaded-source research'}</span></section>
          <div className="stat-grid"><Stat icon={<FileText size={18} />} value={data.sources.length} label="Sources in project" detail={`${data.sources.filter(s => s.status !== 'error').length} usable sources`} /><Stat icon={<Layers3 size={18} />} value={run?.assessments.length || 0} label="Claims assessed" detail="Scoped to your source set" /><Stat icon={<CheckCheck size={18} />} value={run?.evidence.length || 0} label="Validated quotations" detail="Exact source spans checked" /><Stat icon={<ShieldCheck size={18} />} value={issueCount} label="Source notices" detail="Integrity & coverage details" /></div>
          <AutopilotPanel projectId={data.project.id} onAgentActivity={followAgent} />
          {run?.mode === 'demo' && <div className="demo-banner"><FlaskConical size={17} /><span><strong>Synthetic demo.</strong> These sources and assessments are invented. No model was called; they demonstrate the workflow only.</span></div>}
          {running && <div className="progress-card" role="status"><LoaderCircle size={18} className="spin" /><div><strong>{data.runs.find(r => r.status === 'running')?.stage}</strong><small>Analyzing your sources. You can leave this workspace open.</small></div><button className="button danger" onClick={() => void act('Cancelling', async () => { const active = data.runs.find(r => r.status === 'running'); if (active) await api(`runs/${active.id}/cancel`, {}); await refresh(data.project.id); })}><Square size={13} /> Stop run</button></div>}
          {run?.error && <div className="error-banner"><AlertTriangle size={17} /><span>{run.error}</span></div>}

          <section className="research-grid">
            <aside className="sources-panel panel"><div className="panel-heading"><h3>Sources <span className="count">{data.sources.length}</span></h3><button aria-label="Add source" disabled={running || !!busy} onClick={() => input.current?.click()}><Plus size={17} /></button></div><div className="source-list">{data.sources.map((s, i) => <button key={s.id} className={`source-item ${sourceId === s.id ? 'active' : ''}`} onClick={() => { setSourceId(s.id); setEvidenceId(''); }}><span className="file-icon">{s.type === 'reading-list' ? <FileJson size={20} /> : <FileText size={20} />}</span><div><strong>{s.name}</strong><small>Source {String(i + 1).padStart(2, '0')} · {s.text.split('\n').length} lines</small><span className={`source-state ${s.status}`}><span />{s.status === 'ready' ? 'Ready to analyze' : s.status === 'partial' ? 'Partially recovered' : 'Could not parse'}</span></div></button>)}</div><button className="upload-zone" disabled={running || !!busy} onClick={() => input.current?.click()} onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); void upload(e.dataTransfer.files); }}><Upload size={23} /><strong>Add your sources</strong><span>Choose files or drop them here</span><small>TXT, MD, HTML, JSON · up to 10 MB</small></button><input ref={input} type="file" multiple accept=".txt,.md,.markdown,.html,.htm,.json" hidden onChange={e => void upload(e.target.files)} /><button className="discover-button" onClick={() => setModal('discover')}><Radio size={15} /><span>Discover company & news sources<small>Powered by akta.pro</small></span><ChevronRight size={14} /></button><div className="sources-foot"><ShieldCheck size={14} /> Files are parsed without running scripts or loading remote content.</div></aside>

            <div className="results-panel panel"><div className="results-toolbar"><div className="tabs">{['Evidence matrix', 'Source notices', 'Run activity'].map(t => <button key={t} className={tab === t ? 'active' : ''} onClick={() => setTab(t)}>{t}{t === 'Source notices' && issueCount > 0 && <span>{issueCount}</span>}</button>)}</div><button className="button primary small" disabled={!!busy || running || !data.sources.some(s => s.status !== 'error')} onClick={() => void act('Starting analysis', async () => { const r = await api<Run>(`projects/${data.project.id}/runs`, {}); setActiveRunId(r.id); await refresh(data.project.id); })}><Sparkles size={14} /> Analyze sources</button></div>
              {tab === 'Evidence matrix' && <>
                {run?.mode === 'live' && run.status !== 'running' && <ChangesCard run={run} />}
                {run?.answer.length ? <div className="synthesis"><div className="synthesis-heading"><span><Sparkles size={15} /> EVIDENCE BRIEF</span><span className={`pill ${run.status === 'complete' ? 'green' : 'amber'}`}>{run.status === 'complete' ? 'Complete' : run.status}</span></div>{run.answer.map((sentence, i) => <p key={i}>{sentence.text}{sentence.evidenceIds.map(id => { const e = run.evidence.find(item => item.id === id); return e ? <button key={id} className="inline-cite" onClick={() => inspect(e)} aria-label={`Inspect citation ${run.evidence.indexOf(e) + 1}`}>{run.evidence.indexOf(e) + 1}</button> : null; })}</p>)}<div className="coverage"><CircleHelp size={13} /><span>{run.coverage}</span></div></div> : <div className="analysis-intro"><span className="empty-icon"><Microscope size={27} /></span><h3>{running ? 'Following the evidence…' : 'Your evidence workspace is ready'}</h3><p>{running ? 'Validated passages will appear here as sources are processed.' : 'Add sources and start analysis to connect claims with exact passages, limitations, and opposing findings.'}</p>{!config.gemini && <button onClick={() => setModal('settings')}>Set up Gemini to start live analysis <ArrowRight size={14} /></button>}</div>}
                {run && <div className="matrix-heading"><h3>Claim-to-evidence matrix <span className="count">{run.assessments.length}</span></h3><label className="filter"><Search size={14} /><input value={filter} onChange={e => setFilter(e.target.value)} placeholder="Filter claims" aria-label="Filter claims" /></label></div>}
                <div className="claim-list">{assessments.map((assessment, i) => <ClaimCard key={assessment.id} assessment={assessment} index={i} run={run!} sources={data.sources} inspect={inspect} selected={evidenceId} />)}{run && !assessments.length && !running && <p className="muted padded">No claims match this view.</p>}</div>
                {run && <div className="report-footer"><span><ShieldCheck size={14} /> Provenance verified · Logical support is a preliminary appraisal</span><div><a href={`/api/runs/${run.id}/export?format=md`}><ArrowDownToLine size={14} /> Report</a><a href={`/api/runs/${run.id}/export?format=json`}>JSON</a></div></div>}
              </>}
              {tab === 'Source notices' && <div className="notices"><h3>Integrity & parsing notices</h3><p className="muted">A notice does not automatically make a source unusable. Inspect its relevance and context.</p>{data.sources.map(s => <section key={s.id}><h4><FileText size={15} />{s.name}</h4>{s.issues.length ? s.issues.map((issue, i) => <div className="issue" key={i}><span className="pill gray">{issue.kind}</span><p>{issue.location && <strong>{issue.location}: </strong>}{issue.message}</p></div>) : <p className="muted">No parser notices.</p>}</section>)}</div>}
              {tab === 'Run activity' && <div className="activity"><div className="activity-heading"><div><h3>Run activity</h3><p className="muted">Observable actions and validation events.</p></div>{run && <a className="button secondary small" href={`/api/runs/${run.id}/trace`}><ArrowDownToLine size={14} /> Trace JSON</a>}</div>{data.runs.length > 0 && <label className="run-select">Recorded run<select value={run?.id || ''} onChange={e => setActiveRunId(e.target.value)}>{data.runs.map(r => <option key={r.id} value={r.id}>{r.mode} · {r.trigger?.kind ?? 'manual'} · {r.status} · {new Date(r.createdAt).toLocaleString()}</option>)}</select><ChevronDown size={14} /></label>}{run && <div className="run-meta"><span>{run.model}</span><span>{run.tokens.toLocaleString()} tokens</span><span>{run.id.slice(0, 8)}</span></div>}{run && run.mode === 'live' && <EgressLedger runId={run.id} live={run.status === 'running'} />}{events.map(event => <details className="event" key={event.id}><summary><span className="event-dot" /><strong>{event.event.replaceAll('_', ' ')}</strong><span>{event.stage}</span><time>{new Date(event.time).toLocaleTimeString()}</time></summary><pre>{JSON.stringify(event.details, null, 2)}</pre></details>)}{!run && <p className="muted">Start an analysis to record a run.</p>}</div>}
            </div>

            <aside className="viewer-panel panel"><div className="panel-heading"><h3><BookOpen size={16} /> Source inspector</h3><span className="pill gray">Read only</span></div>{source ? <><div className="viewer-meta"><span className="section-label">{source.origin === 'watch folder' ? 'FILED BY AGENT FROM WATCH FOLDER' : source.origin ? 'PROVIDER SNAPSHOT' : 'UPLOADED SOURCE'}</span><h4>{source.name}</h4><p>{source.text.split('\n').length} lines · {source.type}</p>{evidence?.sourceId === source.id && <div className="validated-note"><CheckCheck size={14} /> Exact quotation · line {evidence.line}</div>}</div><div className="source-text">{evidence?.sourceId === source.id ? <>{source.text.slice(0, evidence.start)}<mark ref={mark}>{source.text.slice(evidence.start, evidence.end)}</mark>{source.text.slice(evidence.end)}</> : source.text || 'No usable text was extracted.'}</div><div className="viewer-footer"><ShieldCheck size={13} /><span>Stored source text. HTML is never executed.<br />SHA-256: {source.hash.slice(0, 16)}…</span></div></> : <div className="viewer-empty"><BookOpen size={31} /><h4>See the source behind the claim</h4><p>Select a source or click a citation to inspect the original passage in context.</p></div>}</aside>
          </section>
        </>}
        <footer className="page-footer"><span><span className="tiny-dot" /> EvidenceLens</span><span>Built for questions that deserve a closer look.</span><span>Agentware 2026</span></footer>
      </div>
    </main>

    {modal && <div className="modal-backdrop" onClick={e => { if (e.target === e.currentTarget && !busy) setModal(null); }}><section className={`modal ${modal === 'discover' ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-labelledby="modal-title"><button className="modal-close" aria-label="Close dialog" onClick={() => setModal(null)}><X size={20} /></button>
      {modal === 'new' && <form onSubmit={e => { e.preventDefault(); void act('Creating project', async () => { const p = await api<Project>('projects', { title, question }); setProjects(await api('projects')); await openProject(p.id); setTitle(''); setQuestion(''); setModal(null); }); }}><span className="modal-icon"><FolderOpen size={24} /></span><h2 id="modal-title">Start with a good question.</h2><p>Give your research a home. Add your sources after creating the project.</p><label>Project title<input autoFocus required maxLength={150} placeholder="e.g. School start times and learning" value={title} onChange={e => setTitle(e.target.value)} /></label><label>Research question or claim<textarea required minLength={3} maxLength={3000} placeholder="What do you want to check against your sources?" value={question} onChange={e => setQuestion(e.target.value)} rows={4} /></label><button className="button primary full" disabled={!!busy}>Create research project <ArrowRight size={16} /></button></form>}
      {modal === 'settings' && <><span className="modal-icon"><Settings2 size={24} /></span><h2 id="modal-title">Your research connections</h2><p>Keys stay on the server. Add them to <code>.env.local</code> in the app folder and restart the app.</p><div className="connection"><div><strong>Gemini API</strong><small>Evidence extraction, appraisal & synthesis</small></div><span className={`pill ${config.gemini ? 'green' : 'amber'}`}>{config.gemini ? 'Configured' : 'Key needed'}</span></div><pre className="config-example">GEMINI_API_KEY=your_key_here{'\n'}GEMINI_MODEL=gemini-3.5-flash-lite</pre><div className="connection"><div><strong>akta.pro</strong><small>Optional company & news discovery</small></div><span className={`pill ${config.akta ? 'green' : 'gray'}`}>{config.akta ? 'Configured' : 'Optional'}</span></div><pre className="config-example">AKTA_API_KEY=your_key_here</pre><div className="info-note"><ShieldCheck size={18} /><p>Uploads stay in local storage. Live research sends included source text to Gemini. News search sends only the query you enter to akta.pro. Imported summaries are labeled as secondary accounts.</p></div><button className="button secondary full" onClick={() => void act('Checking connections', async () => setConfig(await api('config')))}>Refresh connection status</button><p className="fine-print">Configured means a key is present. Provider access is verified only when a request succeeds.</p></>}
      {modal === 'discover' && <><span className="modal-icon"><Radio size={24} /></span><h2 id="modal-title">Explore company & news sources</h2><p>Use your akta.pro account to discover news. Imported AI summaries are secondary sources; original articles are not fetched.</p><form className="news-search" onSubmit={e => { e.preventDefault(); if (!data) return; void act('Searching akta.pro', async () => { const result = await api<{ searchId: string; items: NewsItem[] }>(`projects/${data.project.id}/discover`, { query }); setNews(result.items); setSearchId(result.searchId); }); }}><Search size={18} /><input aria-label="News search query" required minLength={3} maxLength={300} placeholder="e.g. AI research tools in education" value={query} onChange={e => setQuery(e.target.value)} /><button className="button primary" disabled={!!busy || !config.akta}>Search</button></form>{!config.akta && <div className="info-note"><CircleHelp size={18} /><p>Add your akta.pro account <code>AKTA_API_KEY</code> to <code>.env.local</code> and restart to enable search. Your subscription and API entitlement are checked by akta.pro.</p></div>}{searchId && !news.length && <p>No results returned. Try a more specific query.</p>}<div className="news-results">{news.map(item => <article key={item.id}><small>{item.publisher} · {item.published}</small><h3>{item.title}</h3><p>{item.summary || 'No provider summary available.'}</p><div>{item.url && <a href={item.url} target="_blank" rel="noopener noreferrer">Open publisher <ExternalLink size={12} /></a>}<button className="button secondary small" disabled={!!busy || running} onClick={() => { if (!data) return; void act('Importing snapshot', async () => { const s = await api<Source>(`projects/${data.project.id}/import`, { searchId, itemId: item.id }); await refresh(data.project.id); setSourceId(s.id); setModal(null); }); }}><Plus size={14} /> Import summary</button></div></article>)}</div><p className="fine-print">Searches may use your akta.pro credits. Only your explicit query is sent. Result URLs are never followed automatically.</p></>}
      {error && <div className="error-banner" role="alert">{error}</div>}
    </section></div>}
  </div>;
}

function Feature({ icon, title, text }: { icon: React.ReactNode; title: string; text: string }) { return <div className="feature"><span>{icon}</span><h3>{title}</h3><p>{text}</p></div>; }
function Stat({ icon, value, label, detail }: { icon: React.ReactNode; value: number; label: string; detail: string }) { return <div className="stat"><div><span>{label}</span>{icon}</div><strong>{value.toString().padStart(2, '0')}</strong><small>{detail}</small></div>; }
function ClaimCard({ assessment: a, index, run, sources, inspect, selected }: { assessment: Assessment; index: number; run: Run; sources: Source[]; inspect: (e: Evidence) => void; selected: string }) {
  return <article className="claim-card"><div className="claim-top"><span className="claim-number">CLAIM {String(index + 1).padStart(2, '0')}</span><span className={`pill ${tone(a.label)}`}>{a.label}</span></div><h4>{a.claim}</h4><p className="claim-rationale">{a.rationale}</p><div className="evidence-passages">{a.evidenceIds.map(id => { const e = run.evidence.find(item => item.id === id); if (!e) return null; const s = sources.find(s => s.id === e.sourceId); return <button className={`evidence-passage ${selected === id ? 'selected' : ''}`} key={id} onClick={() => inspect(e)}><div><span><FileText size={12} /> {s?.name}</span><small>{e.relationship} · line {e.line}</small></div><blockquote>“{e.excerpt}”</blockquote><span className="passage-bottom"><span><Check size={12} /> Exact quote verified</span><span>Inspect passage <ArrowRight size={12} /></span></span></button>; })}</div>{a.limitations.length > 0 && <div className="limitations"><AlertTriangle size={13} /><p><strong>Keep in mind:</strong> {a.limitations.join(' ')}</p></div>}</article>;
}

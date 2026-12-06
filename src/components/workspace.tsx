'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { Evidence, Project, Run, SourceView, TraceEvent, WorkspaceView as WorkspaceData } from '@/lib/types';
import { ActivityTab } from './activity';
import { AutopilotPanel, useAgent } from './autopilot';
import { api, errorMessage } from './client';
import { DiscoverDialog, NewProjectDialog, SettingsDialog, type Config } from './dialogs';
import { ProjectHeader, type TabId } from './project-header';
import { ResearchSettings } from './research-panel';
import { LibraryTab } from './library-tab';
import { ResultsTab } from './results';
import { Sidebar, Welcome } from './shell';
import { SourcesTab, SourceViewer } from './sources';
import { Toasts, useToasts } from './ui';
import { pollWhileVisible } from './polling';

type Viewer = { sourceId: string; evidenceId?: string } | null;
const REMEMBERED = 'evidencelens-project';
const ACCEPT = '.txt,.md,.markdown,.html,.htm,.json';

function remember(id: string) {
  try { localStorage.setItem(REMEMBERED, id); } catch { /* storage may be unavailable */ }
}
function recall() {
  try { return localStorage.getItem(REMEMBERED); } catch { return null; }
}

export default function Workspace() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [data, setData] = useState<WorkspaceData | null>(null);
  const [config, setConfig] = useState<Config>({ gemini: false, akta: false, model: '' });
  const [tab, setTab] = useState<TabId>('results');
  const [selectedRunId, setSelectedRunId] = useState('');
  const [events, setEvents] = useState<TraceEvent[]>([]);
  const [viewer, setViewer] = useState<Viewer>(null);
  const [modal, setModal] = useState<'new' | 'settings' | 'discover' | null>(null);
  const [busy, setBusy] = useState(false);
  const { toasts, push, dismiss } = useToasts();
  const fileInput = useRef<HTMLInputElement>(null);

  const projectId = data?.project.id;
  const active = data?.runs.find(r => r.status === 'running');
  const latest = data?.runs.find(r => r.status !== 'running') ?? active;
  const selectedRun = data?.runs.find(r => r.id === selectedRunId) ?? data?.runs[0];

  const refresh = useCallback(async (id: string) => {
    const workspace = await api<WorkspaceData>(`projects/${id}`);
    setData(workspace);
    return workspace;
  }, []);

  // Only the most recent open request may change the screen. Without this, the start-up load of the
  // last project could finish after a project the user just chose and replace it, closing any open viewer.
  const openRequest = useRef(0);
  const openProject = useCallback(async (id: string) => {
    const request = ++openRequest.current;
    const workspace = await api<WorkspaceData>(`projects/${id}`);
    if (request !== openRequest.current) return;
    setData(workspace);
    setSelectedRunId(workspace.runs[0]?.id ?? '');
    setTab(workspace.runs.length ? 'results' : 'sources');
    setViewer(null);
    setEvents([]);
    remember(id);
  }, []);

  // Runs the agent starts on its own are followed automatically.
  const followAgent = useCallback(() => {
    if (!projectId) return;
    refresh(projectId).then(w => setSelectedRunId(w.runs[0]?.id ?? '')).catch(() => undefined);
  }, [projectId, refresh]);
  const agent = useAgent(projectId, followAgent);

  useEffect(() => {
    let live = true;
    Promise.all([api<Project[]>('projects'), api<Config>('config')])
      .then(async ([items, settings]) => {
        if (!live) return;
        setProjects(items);
        setConfig(settings);
        const id = items.find(p => p.id === recall())?.id ?? items[0]?.id;
        // Skip the start-up load if the user already opened or created a project while the list loaded.
        if (id && openRequest.current === 0) await openProject(id);
      })
      .catch(e => push('error', errorMessage(e)));
    return () => { live = false; };
  }, [openProject, push]);

  // Poll while a run is active so progress and results appear without reloading.
  useEffect(() => {
    if (!projectId || !active) return;
    return pollWhileVisible(() => { refresh(projectId).catch(() => undefined); }, 1500);
  }, [projectId, active, refresh]);

  useEffect(() => {
    if (!selectedRun?.id) return;
    let live = true;
    const load = () => api<{ events: TraceEvent[] }>(`runs/${selectedRun.id}`).then(result => { if (live) setEvents(result.events); }).catch(() => undefined);
    void load();
    const stop = selectedRun.status === 'running' ? pollWhileVisible(load, 1800) : undefined;
    return () => { live = false; stop?.(); };
  }, [selectedRun?.id, selectedRun?.status]);

  async function act(task: () => Promise<void>, success?: string) {
    setBusy(true);
    try {
      await task();
      if (success) push('success', success);
    } catch (e) {
      push('error', errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const reloadProjects = async () => setProjects(await api<Project[]>('projects'));

  async function createProject(title: string, question: string) {
    const project = await api<Project>('projects', { title, question });
    await reloadProjects();
    await openProject(project.id);
    setModal(null);
    push('success', 'Project created. Add your sources to begin.');
  }

  function upload(files: FileList | null) {
    if (!files?.length || !data || active) return;
    const id = data.project.id;
    const list = Array.from(files);
    void act(async () => {
      let added = 0;
      try {
        for (const file of list) {
          const form = new FormData();
          form.set('file', file);
          await api<SourceView>(`projects/${id}/sources`, form);
          added++;
        }
      } finally {
        await refresh(id);
        if (fileInput.current) fileInput.current.value = '';
        setTab('sources');
        if (added) push('success', `Added ${added} source${added === 1 ? '' : 's'}.`);
      }
    });
  }

  function analyze() {
    if (!data) return;
    void act(async () => {
      const run = await api<Run>(`projects/${data.project.id}/runs`, {});
      setSelectedRunId(run.id);
      await refresh(data.project.id);
      setTab('results');
    }, 'Analysis started. Progress is shown above.');
  }

  function stop() {
    if (!data || !active) return;
    void act(async () => { await api(`runs/${active.id}/cancel`, {}); await refresh(data.project.id); }, 'Run stopped.');
  }

  function togglePause() {
    const paused = agent.status?.paused;
    void act(async () => {
      await api(paused ? 'agent/resume' : 'agent/pause', {});
      await agent.reload();
      if (projectId) await refresh(projectId);
    }, paused ? 'Agent resumed.' : 'Agent stopped. Active runs were cancelled.');
  }

  const inspect = (evidence: Evidence) => setViewer({ sourceId: evidence.sourceId, evidenceId: evidence.id });
  const viewerSource = viewer && data?.sources.find(s => s.id === viewer.sourceId);
  const viewerEvidence = viewer?.evidenceId ? data?.runs.flatMap(r => [...r.evidence, ...(r.deadlines ?? [])]).find(e => e.id === viewer.evidenceId) : undefined;
  const addSources = () => fileInput.current?.click();

  const tabs: { id: TabId; label: string; count?: number }[] = [
    { id: 'results', label: 'Results', count: latest?.assessments.length || undefined },
    { id: 'sources', label: 'Sources', count: data?.sources.length },
    { id: 'library', label: 'Library' },
    { id: 'autopilot', label: 'Autopilot' },
    { id: 'activity', label: 'Activity' },
  ];

  return (
    <div className="app">
      <Sidebar
        projects={projects}
        currentId={projectId}
        onOpen={id => void act(() => openProject(id))}
        onNew={() => setModal('new')}
        onSettings={() => setModal('settings')}
        agent={agent.status}
        onTogglePause={togglePause}
        busy={busy}
      />

      <main className="main">
        <div className="main-inner">
          {!data ? (
            <Welcome onNew={() => setModal('new')} onDemo={() => void act(async () => { const p = await api<Project>('demo', {}); await reloadProjects(); await openProject(p.id); })} busy={busy} />
          ) : (
            <>
              <ProjectHeader
                data={data}
                latest={latest}
                active={active}
                geminiReady={config.gemini}
                busy={busy}
                onAnalyze={analyze}
                onAddSources={addSources}
                onStop={stop}
                goTo={setTab}
              />

              <nav className="tabs" role="tablist" aria-label="Project sections">
                {tabs.map((t, i) => (
                  <button
                    key={t.id} id={`tab-${t.id}`} role="tab" aria-selected={tab === t.id} aria-controls="tab-panel"
                    tabIndex={tab === t.id ? 0 : -1} className={`tab ${tab === t.id ? 'active' : ''}`} onClick={() => setTab(t.id)}
                    onKeyDown={event => {
                      // WAI-ARIA tabs pattern: arrows move between tabs, Home/End jump to the ends.
                      const next = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[event.key];
                      if (next === undefined) return;
                      event.preventDefault();
                      const target = tabs[(next + tabs.length) % tabs.length].id;
                      setTab(target);
                      document.getElementById(`tab-${target}`)?.focus();
                    }}
                  >
                    {t.label}{t.count !== undefined && <span className="tab-count">{t.count}</span>}
                  </button>
                ))}
              </nav>

              <div role="tabpanel" id="tab-panel" aria-labelledby={`tab-${tab}`} tabIndex={0}>
                {tab === 'results' && <ResultsTab run={latest} sources={data.sources} selected={viewer?.evidenceId ?? ''} onInspect={inspect} onOpenLibrary={() => setTab('library')} onOpenDeadline={d => setViewer({ sourceId: d.sourceId, evidenceId: d.id })} onView={source => setViewer({ sourceId: source.id })} onAddSources={addSources} onAnalyze={analyze} canAnalyze={config.gemini && !active && data.sources.some(s => s.status !== 'error')} />}
                {tab === 'sources' && <SourcesTab sources={data.sources} locked={Boolean(active)} busy={busy} onPick={addSources} onFiles={upload} onOpen={source => setViewer({ sourceId: source.id })} onDiscover={() => setModal('discover')} />}
                {tab === 'autopilot' && <div className="results-grid"><AutopilotPanel projectId={data.project.id} status={agent.status} watch={agent.watch} reload={agent.reload} onChanged={followAgent} /><ResearchSettings projectId={data.project.id} onChanged={message => push('success', message)} /></div>}
                {tab === 'library' && <LibraryTab projectId={data.project.id} refreshKey={`${latest?.id ?? ''}:${latest?.status ?? ''}`} />}
                {tab === 'activity' && <ActivityTab runs={data.runs} run={selectedRun} events={events} onSelect={setSelectedRunId} />}
              </div>
              {/* One file picker for the whole page, so "Add sources" works from any tab. */}
              <input ref={fileInput} type="file" multiple accept={ACCEPT} hidden onChange={event => upload(event.target.files)} />
            </>
          )}
          <footer className="page-foot"><span>EvidenceLens · Trace every claim. Understand the evidence.</span><span>Agentware 2026 · Research &amp; Study</span></footer>
        </div>
      </main>

      {viewerSource && <SourceViewer source={viewerSource} evidence={viewerEvidence} onClose={() => setViewer(null)} />}
      {modal === 'new' && <NewProjectDialog onClose={() => setModal(null)} onCreate={createProject} />}
      {modal === 'settings' && <SettingsDialog config={config} onClose={() => setModal(null)} onRefresh={async () => setConfig(await api<Config>('config'))} />}
      {modal === 'discover' && data && (
        <DiscoverDialog projectId={data.project.id} aktaReady={config.akta} locked={Boolean(active)} onClose={() => setModal(null)} onImported={async source => { await refresh(data.project.id); setModal(null); setTab('sources'); push('success', `Added “${source.name}” as a source.`); }} />
      )}
      <Toasts toasts={toasts} dismiss={dismiss} />
    </div>
  );
}

'use client';

import Link from 'next/link';
import { ArrowRight, Bot, FlaskConical, FolderPlus, Microscope, OctagonX, Play, Plus, Settings2, ShieldCheck, Upload, Sparkles, SearchCheck } from 'lucide-react';
import type { Project } from '@/lib/types';

export type AgentSummary = { paused: boolean; running: boolean; activeRuns: string[] } | null;

export function Sidebar({ projects, currentId, onOpen, onNew, onSettings, agent, onTogglePause, busy }: {
  projects: Project[];
  currentId?: string;
  onOpen: (id: string) => void;
  onNew: () => void;
  onSettings: () => void;
  agent: AgentSummary;
  onTogglePause: () => void;
  busy: boolean;
}) {
  return (
    <aside className="sidebar" aria-label="Projects and settings">
      <Link className="brand" href="/" aria-label="EvidenceLens home">
        <span className="brand-mark"><Microscope size={21} /></span>
        <span>Evidence<span className="lens">Lens</span></span>
      </Link>

      <button className="btn primary block" onClick={onNew}><Plus size={17} /> New project</button>

      <div className="sidebar-label">Your projects</div>
      <nav className="project-list" aria-label="Your projects">
        {projects.length ? projects.map(project => (
          <button
            key={project.id}
            className={`project-item ${project.id === currentId ? 'active' : ''}`}
            aria-current={project.id === currentId ? 'page' : undefined}
            onClick={() => onOpen(project.id)}
          >
            <strong>{project.title}</strong>
            <small>{project.question}</small>
          </button>
        )) : <p className="sidebar-empty">No projects yet. Create one to get started.</p>}
      </nav>

      <div className="sidebar-footer">
        <div className="agent-chip" aria-live="polite">
          <Bot size={18} color={agent?.paused ? 'var(--red)' : 'var(--cyan)'} />
          <div>
            <strong>{!agent ? 'Agent connecting…' : agent.paused ? 'Agent paused' : 'Agent ready'}</strong>
            <small>{agent?.activeRuns.length ? `${agent.activeRuns.length} run(s) active` : agent?.paused ? 'No automatic actions' : 'Watching enabled folders'}</small>
          </div>
          {agent && (agent.paused
            ? <button className="btn sm secondary" disabled={busy} onClick={onTogglePause} title="Let the agent act on watched folders again"><Play size={14} /> Resume</button>
            : <button className="btn sm danger" disabled={busy} onClick={onTogglePause} title="Kill switch: stop all automatic work and cancel active runs"><OctagonX size={14} /> Stop all</button>)}
        </div>
        <button className="btn ghost block" style={{ justifyContent: 'flex-start' }} onClick={onSettings}><Settings2 size={17} /> Settings & connections</button>
      </div>
    </aside>
  );
}

export function Welcome({ onNew, onDemo, busy }: { onNew: () => void; onDemo: () => void; busy: boolean }) {
  return (
    <>
      <section className="hero">
        <span className="badge cyan"><span className="dot" /> Research, made inspectable</span>
        <h1>Evidence<span className="lens">Lens</span></h1>
        <p>Ask a research question, add your sources, and get answers where every claim links to the exact passage behind it — with uncertainty and disagreement kept visible.</p>
        <div className="hero-actions">
          <button className="btn primary lg" onClick={onNew}><FolderPlus size={18} /> Create your first project</button>
          <button className="btn secondary lg" onClick={onDemo} disabled={busy}><FlaskConical size={18} /> Try a demo</button>
        </div>
        <div className="hero-flow" aria-hidden="true">
          <span>Claims</span><ArrowRight size={16} /><span>Source passages</span><ArrowRight size={16} /><span>Clearer conclusions</span>
        </div>
      </section>

      <div className="how-grid">
        <div className="card how-card"><span className="num">1</span><h3><Upload size={16} /> Add sources</h3><p>Upload notes, papers saved as text or HTML, reading lists, or transcripts. Or let the agent watch a folder for you.</p></div>
        <div className="card how-card"><span className="num">2</span><h3><Sparkles size={16} /> Analyze</h3><p>The agent extracts findings, checks every quotation against your files, and compares what the sources say.</p></div>
        <div className="card how-card"><span className="num">3</span><h3><SearchCheck size={16} /> Review the evidence</h3><p>Read a short answer, see a verdict for each claim, and click any citation to open the original passage.</p></div>
      </div>
      <p className="privacy-note"><ShieldCheck size={16} /> Your files stay on this computer. Live analysis sends the text of your sources to Gemini.</p>
    </>
  );
}

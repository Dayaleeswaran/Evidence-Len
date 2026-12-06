'use client';

import { Check, FlaskConical, LoaderCircle, Sparkles, Square, Upload, AlertTriangle } from 'lucide-react';
import type { Run, WorkspaceView } from '@/lib/types';
import { relativeTime } from './client';

export type TabId = 'results' | 'sources' | 'library' | 'autopilot' | 'activity';

/** Rough progress from the pipeline's stage text, so a long analysis never looks frozen. */
function progress(stage: string) {
  const reading = /Reading source (\d+) of (\d+)/.exec(stage);
  if (reading) return 10 + (60 * (Number(reading[1]) - 1)) / Number(reading[2]);
  if (/Looking for more evidence/.test(stage)) return 78;
  if (/Reading new source/.test(stage)) return 82;
  if (/Re-comparing/.test(stage)) return 86;
  if (/Comparing/.test(stage)) return 72;
  if (/synthesis/i.test(stage)) return 90;
  return 5;
}

export function ProjectHeader({ data, latest, active, geminiReady, busy, onAnalyze, onAddSources, onStop, goTo }: {
  data: WorkspaceView;
  latest?: Run;
  active?: Run;
  geminiReady: boolean;
  busy: boolean;
  onAnalyze: () => void;
  onAddSources: () => void;
  onStop: () => void;
  goTo: (tab: TabId) => void;
}) {
  const usable = data.sources.filter(s => s.status !== 'error').length;
  const finished = data.runs.find(r => r.status !== 'running');
  const blocker = !usable ? 'Add at least one source first.' : !geminiReady ? 'Add a Gemini API key in Settings to run live analysis.' : active ? 'An analysis is already running.' : '';

  const steps = [
    { done: usable > 0, current: usable === 0, title: 'Add sources', detail: usable ? `${usable} source${usable === 1 ? '' : 's'} ready` : 'Upload files or watch a folder', tab: 'sources' as TabId },
    { done: Boolean(finished), current: usable > 0 && !finished, title: 'Analyze', detail: active ? active.stage : finished ? `Last run ${relativeTime(finished.createdAt)}` : 'Check sources against your question', tab: 'activity' as TabId },
    { done: false, current: Boolean(finished), title: 'Review the evidence', detail: latest?.assessments.length ? `${latest.assessments.length} claim${latest.assessments.length === 1 ? '' : 's'} assessed` : 'Verdicts and citations appear here', tab: 'results' as TabId },
  ];

  return (
    <>
      <header className="project-header">
        <div>
          <span className="eyebrow">{data.project.title}</span>
          <h1>{data.project.question}</h1>
          <p className="meta">Created {new Date(data.project.createdAt).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })} · {data.sources.length} source{data.sources.length === 1 ? '' : 's'} · {data.runs.length} run{data.runs.length === 1 ? '' : 's'}</p>
        </div>
        <div className="header-actions">
          <button className="btn secondary" onClick={onAddSources} disabled={busy || Boolean(active)}><Upload size={16} /> Add sources</button>
          <button className="btn primary" onClick={onAnalyze} disabled={busy || Boolean(blocker)} title={blocker || 'Analyze every source against the question'}>
            {active ? <LoaderCircle size={16} className="spin" /> : <Sparkles size={16} />} {active ? 'Analyzing…' : 'Analyze sources'}
          </button>
        </div>
      </header>
      {blocker && !active && usable > 0 && <p className="muted" style={{ marginTop: 8, fontSize: 13 }}>{blocker}</p>}

      <ol className="stepper" aria-label="Progress">
        {steps.map((step, i) => (
          <li key={step.title} style={{ listStyle: 'none' }}>
            <button className={`step ${step.done ? 'done' : ''} ${step.current ? 'current' : ''}`} onClick={() => goTo(step.tab)}>
              <span className="step-num">{step.done ? <Check size={16} /> : i + 1}</span>
              <span><strong>{step.title}</strong><small>{step.detail}</small></span>
            </button>
          </li>
        ))}
      </ol>

      {active && (
        <div className="banner running" role="status">
          <LoaderCircle size={20} className="spin" />
          <div>
            <strong>{active.stage}</strong>
            <small>{active.trigger?.kind === 'watch-folder' ? `Started by the agent for ${active.trigger.files?.join(', ')}. ` : ''}You can keep working; results appear when the run finishes.</small>
            <div className="progress"><span style={{ width: `${progress(active.stage)}%` }} /></div>
          </div>
          <button className="btn danger sm" onClick={onStop} disabled={busy}><Square size={13} /> Stop run</button>
        </div>
      )}
      {latest?.mode === 'demo' && (
        <div className="banner demo"><FlaskConical size={18} /><div><strong>Synthetic demo.</strong> <span>These sources and verdicts are invented and no model was called. They show how the workspace works.</span></div></div>
      )}
      {latest?.error && !active && (
        <div className="banner error" role="alert"><AlertTriangle size={18} /><div><strong>The last run did not finish</strong><small>{latest.error}</small></div></div>
      )}
    </>
  );
}

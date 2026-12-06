'use client';

import { useState } from 'react';
import { AlertTriangle, ArrowRight, Check, Download, FileJson, FileText, GitCompareArrows, Info, LibraryBig, Microscope, Search, ShieldCheck, Sparkles, Upload } from 'lucide-react';
import { labels, type Assessment, type ClaimChange, type Deadline, type Evidence, type Run, type SourceView } from '@/lib/types';
import { LABELS, labelTone } from './client';
import { Badge, EmptyState } from './ui';
import { ResearchCard } from './research-panel';
import { DeadlinesCard } from './deadlines-card';

export function ResultsTab({ run, sources, selected, onInspect, onOpenDeadline, onView, onOpenLibrary, onAddSources, onAnalyze, canAnalyze }: {
  run?: Run;
  sources: SourceView[];
  selected: string;
  onInspect: (evidence: Evidence) => void;
  onView: (source: SourceView) => void;
  onOpenDeadline: (deadline: Deadline) => void;
  onOpenLibrary: () => void;
  onAddSources: () => void;
  onAnalyze: () => void;
  canAnalyze: boolean;
}) {
  const [filter, setFilter] = useState('');
  const [label, setLabel] = useState<string | null>(null);

  if (!run) {
    return sources.length ? (
      <div className="card"><EmptyState icon={<Sparkles size={26} />} title="Ready when you are" actions={<button className="btn primary" disabled={!canAnalyze} onClick={onAnalyze}><Sparkles size={16} /> Analyze sources</button>}>
        Your sources are in place. Run an analysis to get verdicts for each claim, an evidence brief, and clickable citations.
      </EmptyState></div>
    ) : (
      <div className="card"><EmptyState icon={<Upload size={26} />} title="Start by adding sources" actions={<button className="btn primary" onClick={onAddSources}><Upload size={16} /> Add sources</button>}>
        Upload the documents you want to check against your question, or turn on Autopilot to have the agent watch a folder.
      </EmptyState></div>
    );
  }
  if (run.status === 'running' && !run.assessments.length) {
    return <div className="card"><EmptyState icon={<Microscope size={26} />} title="Following the evidence…">Verdicts and the evidence brief will appear here as soon as this run finishes.</EmptyState></div>;
  }

  const counts = labels.map(l => [l, run.assessments.filter(a => a.label === l).length] as const).filter(([, n]) => n > 0);
  const shown = run.assessments.filter(a => (!label || a.label === label) && `${a.claim} ${a.rationale}`.toLowerCase().includes(filter.toLowerCase()));
  const number = (id: string) => run.evidence.findIndex(e => e.id === id) + 1;

  return (
    <div className="results-grid">
      {run.mode === 'live' && run.status !== 'running' && <ChangesCard run={run} onOpenLibrary={onOpenLibrary} />}
      {run.status !== 'running' && <DeadlinesCard run={run} sources={sources} onOpen={onOpenDeadline} />}
      {run.mode === 'live' && run.status !== 'running' && <ResearchCard research={run.research} sources={sources} onView={onView} />}

      <section className="card card-pad brief" aria-labelledby="brief-title">
        <div className="card-head">
          <h2 id="brief-title"><Sparkles size={17} color="var(--cyan)" /> Evidence brief</h2>
          <Badge tone={run.status === 'complete' ? 'green' : run.status === 'partial' ? 'amber' : 'slate'}>{run.status === 'complete' ? 'Complete' : run.status === 'partial' ? 'Completed with limitations' : run.status}</Badge>
        </div>
        {run.answer.length ? run.answer.map((sentence, i) => (
          <p key={i}>
            {sentence.text}
            {sentence.evidenceIds.map(id => {
              const evidence = run.evidence.find(e => e.id === id);
              return evidence ? <button key={id} className="cite" onClick={() => onInspect(evidence)} aria-label={`Inspect citation ${number(id)}`} title="Open the source passage">{number(id)}</button> : null;
            })}
          </p>
        )) : <p className="muted">No validated summary was produced for this run. The claim verdicts below are still available.</p>}
        <div className="coverage"><Info size={16} /><span>{run.coverage}</span></div>
      </section>

      <section aria-labelledby="claims-title">
        <div className="claims-toolbar">
          <h2 id="claims-title">Claims and verdicts ({run.assessments.length})</h2>
          <label className="search"><Search size={16} /><input value={filter} onChange={e => setFilter(e.target.value)} placeholder="Search claims" aria-label="Search claims" /></label>
        </div>
        {counts.length > 1 && (
          <div className="verdict-summary" role="group" aria-label="Filter by verdict" style={{ marginBottom: 12 }}>
            <button className={`btn sm ${label ? 'ghost' : 'secondary'}`} onClick={() => setLabel(null)}>All</button>
            {counts.map(([l, n]) => (
              <button key={l} className={`btn sm ${label === l ? 'secondary' : 'ghost'}`} onClick={() => setLabel(label === l ? null : l)} aria-pressed={label === l}>
                <Badge tone={labelTone(l)}>{n}</Badge> {l}
              </button>
            ))}
          </div>
        )}
        <div className="claim-list">
          {shown.map((assessment, i) => <ClaimCard key={assessment.id} index={i} assessment={assessment} run={run} sources={sources} selected={selected} onInspect={onInspect} />)}
          {!shown.length && <p className="muted">No claims match this view.</p>}
        </div>
      </section>

      <div className="card exports">
        <p><ShieldCheck size={16} color="var(--green)" /> Quotations are checked against your files. Whether they support a claim is the model&apos;s judgement — review it.</p>
        <div>
          <a className="btn secondary sm" href={`/api/runs/${run.id}/export?format=md`}><Download size={14} /> Report</a>
          <a className="btn ghost sm" href={`/api/runs/${run.id}/export?format=json`}><FileJson size={14} /> JSON</a>
        </div>
      </div>
    </div>
  );
}

function ClaimCard({ assessment, index, run, sources, selected, onInspect }: { assessment: Assessment; index: number; run: Run; sources: SourceView[]; selected: string; onInspect: (e: Evidence) => void }) {
  return (
    <article className="card claim-card">
      <div className="claim-head">
        <span className="claim-num">CLAIM {String(index + 1).padStart(2, '0')}</span>
        <span title={LABELS[assessment.label].help}><Badge tone={labelTone(assessment.label)}>{assessment.label}</Badge></span>
      </div>
      <h3>{assessment.claim}</h3>
      {assessment.rationale && <p className="rationale">{assessment.rationale}</p>}
      {assessment.evidenceIds.length > 0 && (
        <div className="quotes">
          {assessment.evidenceIds.map(id => {
            const evidence = run.evidence.find(e => e.id === id);
            if (!evidence) return null;
            const source = sources.find(s => s.id === evidence.sourceId);
            return (
              <button key={id} className={`quote-btn ${selected === id ? 'selected' : ''}`} onClick={() => onInspect(evidence)}>
                <div className="quote-meta"><span><FileText size={13} /> {source?.name ?? 'Source'} · line {evidence.line}</span><span>{evidence.relationship}</span></div>
                <blockquote>{evidence.excerpt}</blockquote>
                <div className="quote-foot"><span><Check size={13} /> Exact quote verified</span><span>Open in source <ArrowRight size={13} /></span></div>
              </button>
            );
          })}
        </div>
      )}
      {assessment.limitations.length > 0 && (
        <div className="limitations"><AlertTriangle size={16} /><p><strong>Keep in mind:</strong> {assessment.limitations.map(l => l.trim().replace(/[.;]$/, '')).join('; ')}.</p></div>
      )}
    </article>
  );
}

const CHANGE_LABEL: Record<ClaimChange['kind'], string> = { changed: 'Verdict changed', new: 'New claim', dropped: 'No longer assessed', unchanged: 'Unchanged' };

/** What changed since the previous run: the trigger, each verdict that moved, and library files written. */
export function ChangesCard({ run, onOpenLibrary }: { run: Run; onOpenLibrary: () => void }) {
  if (!run.diff) return null;
  const trigger = run.trigger ?? { kind: 'manual' as const };
  const moved = run.diff.changes.filter(c => c.kind !== 'unchanged');
  const unchanged = run.diff.changes.length - moved.length;
  return (
    <section className="card card-pad changes" aria-label="What changed">
      <div className="card-head">
        <h2><GitCompareArrows size={17} color="var(--cyan)" /> What changed</h2>
        <Badge tone="cyan">{trigger.kind === 'watch-folder' ? `Started by the agent: ${trigger.files?.join(', ')}` : trigger.kind === 'news-monitor' ? `News monitor: ${trigger.detail}` : 'Started manually'}</Badge>
      </div>
      <p className="changes-summary">{run.diff.summary}</p>
      {moved.length > 0 && (
        <ul className="change-list">
          {moved.map((change, i) => (
            <li key={i} className={`change ${change.kind}`}>
              <span className="change-kind">{CHANGE_LABEL[change.kind]}</span>
              <span>{change.claim}</span>
              <span className="change-labels">
                {change.from && <Badge tone={labelTone(change.from)}>{change.from}</Badge>}
                {change.from && change.to && <ArrowRight size={13} />}
                {change.to && <Badge tone={labelTone(change.to)}>{change.to}</Badge>}
              </span>
              {change.addedEvidenceIds.length > 0 && <small>{change.addedEvidenceIds.length} passage(s) from newly added sources</small>}
            </li>
          ))}
        </ul>
      )}
      {unchanged > 0 && <p className="muted" style={{ marginTop: 10, fontSize: 13.5 }}>{unchanged} verdict(s) unchanged.</p>}
      {run.outputs && run.outputs.length > 0 && (
        <button className="btn ghost sm" style={{ marginTop: 10, paddingLeft: 0 }} onClick={onOpenLibrary}>
          <LibraryBig size={15} /> Saved to your research library ({run.outputs.length} files) · Open library
        </button>
      )}
    </section>
  );
}

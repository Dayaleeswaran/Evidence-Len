'use client';

import { useEffect, useRef, useState } from 'react';
import { BookOpen, CheckCheck, Eye, FileJson, FileText, Globe, Radio, ShieldCheck, Upload, X } from 'lucide-react';
import type { Evidence, Source } from '@/lib/types';
import { Badge } from './ui';

const STATUS = {
  ready: { tone: 'green', text: 'Ready' },
  partial: { tone: 'amber', text: 'Partially recovered' },
  error: { tone: 'red', text: 'Could not read' },
} as const;

function originText(source: Source) {
  if (source.origin === 'agent research (OpenAlex)') return 'Found by the agent (paper abstract)';
  if (source.origin === 'agent research (akta.pro)') return 'Found by the agent (news summary)';
  if (source.origin === 'watch folder') return 'Filed by the agent';
  if (source.origin) return 'News summary (akta.pro)';
  return 'Uploaded';
}

export function SourcesTab({ sources, locked, busy, onPick, onFiles, onOpen, onDiscover }: {
  sources: Source[];
  locked: boolean;
  busy: boolean;
  onPick: () => void;
  onFiles: (files: FileList | null) => void;
  onOpen: (source: Source) => void;
  onDiscover: () => void;
}) {
  const [dragging, setDragging] = useState(false);
  return (
    <div>
      <button
        className={`dropzone ${dragging ? 'dragging' : ''}`}
        disabled={locked || busy}
        onClick={onPick}
        onDragOver={event => { event.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={event => { event.preventDefault(); setDragging(false); onFiles(event.dataTransfer.files); }}
      >
        <Upload size={30} />
        <strong>{locked ? 'Sources are locked while an analysis runs' : 'Drop files here or click to choose'}</strong>
        <span>Text (.txt), Markdown (.md), web pages (.html) and reading lists (.json)</span>
        <small>UTF-8 · up to 10 MB each · 10 sources per project</small>
      </button>

      <div className="source-tools">
        <h3>Sources in this project ({sources.length})</h3>
        <button className="btn ghost sm" onClick={onDiscover}><Radio size={14} /> Find news sources (akta.pro)</button>
      </div>

      {sources.length ? (
        <div className="source-list">
          {sources.map(source => {
            const status = STATUS[source.status];
            return (
              <article key={source.id} className="card source-row source-item">
                <span className="source-icon">{source.type === 'reading-list' ? <FileJson size={20} /> : source.type === 'html' ? <Globe size={20} /> : <FileText size={20} />}</span>
                <div style={{ minWidth: 0 }}>
                  <strong title={source.name}>{source.name}</strong>
                  <small>{source.type} · {source.text.split('\n').length} lines · {originText(source)}</small>
                </div>
                <div className="source-actions">
                  <Badge tone={status.tone}>{status.text}</Badge>
                  <button className="btn secondary sm" onClick={() => onOpen(source)} aria-label={`View ${source.name}`}><Eye size={14} /> View</button>
                </div>
                {source.issues.length > 0 && (
                  <details className="notices">
                    <summary>{source.issues.length} notice{source.issues.length === 1 ? '' : 's'} about this source</summary>
                    <ul>
                      {source.issues.map((issue, i) => (
                        <li key={i}><Badge tone="slate">{issue.kind}</Badge><p>{issue.location && <strong>{issue.location}: </strong>}{issue.message}</p></li>
                      ))}
                    </ul>
                  </details>
                )}
              </article>
            );
          })}
        </div>
      ) : (
        <p className="muted">No sources yet. Add files above, or turn on Autopilot to let the agent pick them up from a folder.</p>
      )}
      <p className="privacy-note"><ShieldCheck size={16} /> Files are read as plain text. Scripts are never run and remote content is never loaded.</p>
    </div>
  );
}

/** Slide-over viewer showing a source's stored text, with the cited passage highlighted and scrolled into view. */
/** A quoted span to highlight: an evidence passage or a deadline quote. */
export type Highlight = Pick<Evidence, 'id' | 'sourceId' | 'start' | 'end' | 'line'>;

export function SourceViewer({ source, evidence, onClose }: { source: Source; evidence?: Highlight; onClose: () => void }) {
  const mark = useRef<HTMLElement>(null);
  const highlight = evidence?.sourceId === source.id ? evidence : undefined;
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; }, [onClose]);
  // Scroll only when a different passage is opened, never on the workspace's background refreshes.
  useEffect(() => { mark.current?.scrollIntoView({ block: 'center' }); }, [highlight?.id]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') close.current(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className="drawer-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
      <aside className="drawer" role="dialog" aria-modal="true" aria-labelledby="viewer-title">
        <div className="drawer-head">
          <div style={{ minWidth: 0 }}>
            <span className="eyebrow">{originText(source)}</span>
            <h2 id="viewer-title">{source.name}</h2>
            <p>{source.text.split('\n').length} lines · {source.type}</p>
            {highlight && <span className="verified"><CheckCheck size={15} /> Exact quotation found at line {highlight.line}</span>}
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Close source viewer" autoFocus><X size={20} /></button>
        </div>
        <div className="source-text" tabIndex={0}>
          {highlight
            ? <>{source.text.slice(0, highlight.start)}<mark ref={mark}>{source.text.slice(highlight.start, highlight.end)}</mark>{source.text.slice(highlight.end)}</>
            : source.text || 'No usable text was extracted from this file.'}
        </div>
        <div className="drawer-foot"><BookOpen size={15} /><span>Stored text, read-only. HTML is never executed. SHA-256 {source.hash.slice(0, 16)}…</span></div>
      </aside>
    </div>
  );
}

'use client';

import { useEffect, useState } from 'react';
import { BookMarked, CalendarClock, CalendarPlus, Copy, Download, FileText, LibraryBig, NotebookPen, ScrollText } from 'lucide-react';
import { api, errorMessage, relativeTime } from './client';
import { Markdown } from './markdown';
import { EmptyState } from './ui';

type LibraryFile = { path: string; kind: 'overview' | 'deadlines' | 'calendar' | 'brief' | 'note'; title: string; bytes: number; modified: string };
type Listing = { folder: string; files: LibraryFile[] };

const SECTIONS: { title: string; kinds: LibraryFile['kind'][] }[] = [
  { title: 'Overview', kinds: ['overview'] },
  { title: 'Deadlines', kinds: ['deadlines', 'calendar'] },
  { title: 'Run briefs', kinds: ['brief'] },
  { title: 'Source notes', kinds: ['note'] },
];
const ICON = { overview: BookMarked, deadlines: CalendarClock, calendar: CalendarPlus, brief: ScrollText, note: NotebookPen };

/**
 * Everything the agent has filed for this project, readable in the app: the reading brief, deadlines,
 * a brief per run and a note per source, with downloads. The same files are on disk under library/.
 */
export function LibraryTab({ projectId, refreshKey }: { projectId: string; refreshKey: string }) {
  const [listing, setListing] = useState<Listing | null>(null);
  const [selected, setSelected] = useState('');
  const [content, setContent] = useState<{ path: string; text: string } | null>(null);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const base = `projects/${projectId}/library`;

  useEffect(() => {
    let live = true;
    api<Listing>(base)
      .then(result => {
        if (!live) return;
        setListing(result);
        setSelected(current => (result.files.some(f => f.path === current) ? current : result.files[0]?.path ?? ''));
      })
      .catch(e => { if (live) setError(errorMessage(e)); });
    return () => { live = false; };
  }, [base, refreshKey]);

  const file = listing?.files.find(f => f.path === selected);
  // Loaded text is keyed by path, so switching files never shows the previous file's content.
  const text = content && file && content.path === file.path ? content.text : '';
  useEffect(() => {
    if (!file || file.kind === 'calendar') return;
    let live = true;
    api<{ text: string }>(`${base}?file=${encodeURIComponent(file.path)}`)
      .then(result => { if (live) setContent({ path: file.path, text: result.text }); })
      .catch(e => { if (live) setError(errorMessage(e)); });
    return () => { live = false; };
  }, [base, file]);

  if (!listing) return <div className="card"><EmptyState icon={<LibraryBig size={26} />} title="Opening your library…" /></div>;
  if (!listing.files.length) {
    return <div className="card"><EmptyState icon={<LibraryBig size={26} />} title="Nothing filed yet">After each analysis the agent saves a reading brief, a note for every source and any deadlines here. Run an analysis to fill your library.</EmptyState></div>;
  }

  const download = (path: string) => `/api/${base}?file=${encodeURIComponent(path)}&download=1`;
  return (
    <div className="library-layout">
      <nav className="card library-list" aria-label="Library files">
        {SECTIONS.map(section => {
          const files = listing.files.filter(f => section.kinds.includes(f.kind));
          if (!files.length) return null;
          return (
            <div key={section.title}>
              <div className="sidebar-label">{section.title}</div>
              {files.map(f => {
                const Icon = ICON[f.kind];
                return (
                  <button key={f.path} className={`library-item ${f.path === selected ? 'active' : ''}`} aria-current={f.path === selected ? 'true' : undefined} onClick={() => setSelected(f.path)}>
                    <Icon size={16} />
                    <span><strong>{f.title}</strong><small>{relativeTime(f.modified)}</small></span>
                  </button>
                );
              })}
            </div>
          );
        })}
        <div className="library-folder">
          <small>Also saved on your computer:</small>
          <code>{listing.folder}</code>
          <button className="btn ghost sm" onClick={() => { void navigator.clipboard?.writeText(listing.folder); setCopied(true); setTimeout(() => setCopied(false), 1500); }}><Copy size={13} /> {copied ? 'Copied' : 'Copy path'}</button>
        </div>
      </nav>

      <section className="card card-pad library-view" aria-label={file?.title ?? 'Library file'}>
        {file && (
          <>
            <div className="card-head">
              <h3><FileText size={17} color="var(--cyan)" /> {file.title}</h3>
              <a className="btn secondary sm" href={download(file.path)}><Download size={14} /> Download</a>
            </div>
            {file.kind === 'calendar' ? (
              <EmptyState icon={<CalendarPlus size={26} />} title="Calendar file" actions={<a className="btn primary" href={download(file.path)}><CalendarPlus size={16} /> Add to my calendar (.ics)</a>}>
                Open this file to add the unambiguous deadlines to Outlook, Google Calendar or Apple Calendar. Conflicting deadlines are not included; see Deadlines.
              </EmptyState>
            ) : text ? <Markdown text={text} /> : <p className="muted">Loading…</p>}
          </>
        )}
        {error && <p className="autopilot-error" role="alert">{error}</p>}
      </section>
    </div>
  );
}

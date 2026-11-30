import { mkdirSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { reportMarkdown } from './export';
import { deadlinesIcs, deadlinesMarkdown } from './calendar';
import type { Project, Run, RunDiff, Source } from './types';

/**
 * The research library is the agent's visible output: plain Markdown files a user can open in any
 * editor or sync to a notes app. Every path is built by application code from IDs and slugs; no
 * model output or uploaded filename is ever used as a path segment unsanitized.
 */
export function libraryRoot() {
  return path.resolve(/* turbopackIgnore: true */ process.env.EVIDENCELENS_LIBRARY_DIR || 'library');
}

export function slug(value: string, fallback = 'item') {
  const cleaned = value
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50)
    .replace(/-+$/g, '');
  return cleaned || fallback;
}

export function projectFolderName(project: Project) {
  return `${slug(project.title, 'project')}-${project.id.slice(0, 8)}`;
}

export function contained(root: string, ...segments: string[]) {
  const target = path.resolve(root, ...segments);
  if (target !== root && !target.startsWith(root + path.sep)) throw new Error('Refusing to write outside the research library');
  return target;
}

/** Write via a temporary file and rename so readers never see a half-written note. */
function writeAtomic(file: string, content: string) {
  mkdirSync(path.dirname(file), { recursive: true });
  const temporary = `${file}.${process.pid}.tmp`;
  writeFileSync(temporary, content, 'utf8');
  renameSync(temporary, file);
}

const stamp = (iso: string) => iso.replace(/[-:]/g, '').replace(/\.\d+/, '').replace('T', '-').replace(/Z$/, '');

function triggerText(run: Run) {
  const trigger = run.trigger ?? { kind: 'manual' };
  if (trigger.kind === 'watch-folder') return `Watch folder: ${trigger.files?.join(', ') || 'new files'}`;
  if (trigger.kind === 'news-monitor') return `News monitor: ${trigger.detail || 'scheduled query'}`;
  return 'Manual run';
}

export function changesMarkdown(diff: RunDiff | undefined) {
  if (!diff) return '_No comparison recorded._';
  const lines = [diff.summary];
  for (const change of diff.changes) {
    if (change.kind === 'unchanged') continue;
    const evidence = change.addedEvidenceIds.length ? ` (${change.addedEvidenceIds.length} passage(s) from new sources)` : '';
    if (change.kind === 'changed') lines.push(`- **Changed:** ${change.claim} — ${change.from} → **${change.to}**${evidence}`);
    if (change.kind === 'new') lines.push(`- **New claim:** ${change.claim} — **${change.to}**${evidence}`);
    if (change.kind === 'dropped') lines.push(`- **No longer assessed:** ${change.claim} (was ${change.from})`);
  }
  return lines.join('\n');
}

function readingBrief(project: Project, runs: Run[], sources: Source[]) {
  const finished = runs.filter(r => r.mode === 'live' && (r.status === 'complete' || r.status === 'partial')).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const latest = finished[0];
  const cite = (run: Run, ids: string[]) => ids.map(id => `[E${run.evidence.findIndex(e => e.id === id) + 1}]`).join(' ');
  return [
    `# ${project.title}`,
    `**Question:** ${project.question}`,
    `_Maintained by EvidenceLens. Updated ${latest?.finishedAt ?? 'never'}. Preliminary appraisal of supplied sources; not a systematic review._`,
    '## Current verdicts',
    latest
      ? ['| Claim | Verdict |', '| --- | --- |', ...latest.assessments.map(a => `| ${a.claim.replace(/\|/g, '\\|')} | ${a.label} |`)].join('\n')
      : '_No finished analysis yet._',
    '## Current answer',
    latest?.answer.map(s => `${s.text} ${cite(latest, s.evidenceIds)}`).join('\n\n') || '_No validated synthesis yet._',
    '## Change log',
    finished.map(r => `### ${r.finishedAt} — ${triggerText(r)}\nRun \`${r.id}\` (${r.status}). Brief: \`briefs/${stamp(r.createdAt)}-${r.id.slice(0, 8)}.md\`\n\n${changesMarkdown(r.diff)}`).join('\n\n') || '_Nothing yet._',
    '## Deadlines',
    latest?.deadlineGroups?.length
      ? latest.deadlineGroups.map(g => `- **${g.subject}**: ${g.status === 'conflict' ? `CONFLICT (${g.dates.join(' / ')}); not resolved` : g.status === 'unclear' ? 'date unclear' : g.dates.join(' / ')}`).join('\n') + '\n\nDetails and quotes: `deadlines.md`. Unambiguous deadlines only: `deadlines.ics`.'
      : '_No dates or deadlines found in the sources._',
    '## Sources in this project',
    sources.map(s => `- ${s.name} (${s.status}${s.origin ? `, ${s.origin}` : ''}) → \`notes/${sourceNoteName(s)}\``).join('\n') || '_None._',
  ].join('\n\n') + '\n';
}

function sourceNoteName(source: Source) {
  return `${slug(source.name.replace(/\.[a-z]+$/i, ''), 'source')}-${source.id.slice(0, 8)}.md`;
}

/** A human title for a source: the paper or article title for sources the agent found, else the file name. */
export function sourceDisplayName(source: Source) {
  const lines = source.text.split('\n');
  const paper = lines[0]?.startsWith('# OpenAlex record: ') ? lines[0].slice('# OpenAlex record: '.length).trim() : '';
  const news = lines.find(line => line.startsWith('Title: '))?.slice(7).trim();
  if (paper) return `Paper: ${paper}`;
  if (source.name.startsWith('akta-news-') && news) return `News: ${news}`;
  return source.name;
}

function sourceNote(source: Source, run: Run) {
  const evidence = run.evidence.filter(e => e.sourceId === source.id);
  const verdicts = run.assessments.filter(a => a.evidenceIds.some(id => evidence.some(e => e.id === id)));
  return [
    `# ${sourceDisplayName(source)}`,
    `- File: ${source.name}\n- Type: ${source.type}\n- Status: ${source.status}\n- Origin: ${source.origin || 'uploaded'}\n- Added: ${source.createdAt}\n- SHA-256: \`${source.hash}\``,
    '## Validated passages',
    evidence.map(e => `> ${e.excerpt.replace(/\n/g, '\n> ')}\n\nLine ${e.line} · ${e.relationship} · ${e.claim}\n\nMethods: ${e.methods}${e.limitations.length ? `\n\nLimitations: ${e.limitations.join('; ')}` : ''}`).join('\n\n---\n\n') || '_No validated passages from this source in the latest run._',
    '## Verdicts citing this source',
    verdicts.map(a => `- ${a.claim}: **${a.label}**`).join('\n') || '_None._',
    '## Source notices',
    source.issues.map(i => `- ${i.kind}${i.location ? ` (${i.location})` : ''}: ${i.message}`).join('\n') || '_None._',
    `_Notes from run \`${run.id}\`. Quotations are exact stored spans; whether they support a claim is a model assessment._`,
  ].join('\n\n') + '\n';
}

/** Write the brief for `run`, refresh notes for its sources, and rebuild the project reading brief. Returns paths relative to the library root. */
export function writeLibrary(project: Project, run: Run, runs: Run[], sources: Source[]): string[] {
  const root = libraryRoot();
  const folder = projectFolderName(project);
  const included = sources.filter(s => run.sourceIds.includes(s.id));
  const written: string[] = [];
  const put = (relative: string, content: string) => {
    writeAtomic(contained(root, folder, relative), content);
    written.push(path.posix.join(folder, relative));
  };
  put(
    `briefs/${stamp(run.createdAt)}-${run.id.slice(0, 8)}.md`,
    `# What changed\n\n_${triggerText(run)}_\n\n${changesMarkdown(run.diff)}\n\n---\n\n${reportMarkdown(run, included, project.question)}\n`,
  );
  for (const source of included) put(`notes/${sourceNoteName(source)}`, sourceNote(source, run));
  const allRuns = runs.some(r => r.id === run.id) ? runs.map(r => (r.id === run.id ? run : r)) : [...runs, run];
  if (run.deadlines?.length) {
    put('deadlines.md', deadlinesMarkdown(run, sources));
    const ics = deadlinesIcs(run, sources);
    if (ics) put('deadlines.ics', ics);
  }
  put('reading-brief.md', readingBrief(project, allRuns, sources));
  return written;
}

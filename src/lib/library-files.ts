import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { contained, libraryRoot, projectFolderName } from './library';
import type { Project } from './types';

/**
 * Read-only access to the research library for the in-app Library tab. Only the file names the
 * library writer produces can be listed or read, and only inside the project's own folder.
 */

export type LibraryFileKind = 'overview' | 'deadlines' | 'calendar' | 'brief' | 'note';
export type LibraryFile = { path: string; kind: LibraryFileKind; title: string; bytes: number; modified: string };

const ALLOWED = /^(reading-brief\.md|deadlines\.md|deadlines\.ics|briefs\/[\w.-]+\.md|notes\/[\w.-]+\.md)$/;
const MAX_BYTES = 2 * 1024 * 1024;
const ORDER: Record<LibraryFileKind, number> = { overview: 0, deadlines: 1, calendar: 2, brief: 3, note: 4 };

function kindOf(relative: string): LibraryFileKind {
  if (relative === 'reading-brief.md') return 'overview';
  if (relative === 'deadlines.md') return 'deadlines';
  if (relative === 'deadlines.ics') return 'calendar';
  return relative.startsWith('briefs/') ? 'brief' : 'note';
}

function titleOf(kind: LibraryFileKind, relative: string, text: string) {
  if (kind === 'overview') return 'Reading brief';
  if (kind === 'deadlines') return 'Deadlines';
  if (kind === 'calendar') return 'Calendar file (.ics)';
  if (kind === 'brief') {
    const stamp = /(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})/.exec(relative);
    return stamp ? `Run brief · ${stamp[1]}-${stamp[2]}-${stamp[3]} ${stamp[4]}:${stamp[5]} UTC` : 'Run brief';
  }
  const heading = text.split('\n').find(line => line.startsWith('# '));
  return heading ? heading.slice(2).trim() : path.posix.basename(relative, '.md');
}

/** Absolute folder for a project's library, and its path relative to the app for display. */
export function libraryFolder(project: Project) {
  const folder = contained(libraryRoot(), projectFolderName(project));
  return { folder, display: path.relative(process.cwd(), folder) || folder };
}

export function listLibrary(project: Project): LibraryFile[] {
  const { folder } = libraryFolder(project);
  if (!existsSync(folder)) return [];
  const files: LibraryFile[] = [];
  const visit = (relativeDir: string) => {
    for (const entry of readdirSync(path.join(folder, relativeDir), { withFileTypes: true })) {
      const relative = relativeDir ? `${relativeDir}/${entry.name}` : entry.name;
      if (entry.isDirectory() && !relativeDir && (entry.name === 'briefs' || entry.name === 'notes')) visit(entry.name);
      else if (entry.isFile() && ALLOWED.test(relative)) {
        const full = path.join(folder, relative);
        const stat = statSync(full);
        const kind = kindOf(relative);
        const head = kind === 'note' && stat.size < MAX_BYTES ? readFileSync(full, 'utf8').slice(0, 400) : '';
        files.push({ path: relative, kind, title: titleOf(kind, relative, head), bytes: stat.size, modified: stat.mtime.toISOString() });
      }
    }
  };
  visit('');
  return files.sort((a, b) => ORDER[a.kind] - ORDER[b.kind] || (a.kind === 'brief' ? b.path.localeCompare(a.path) : a.title.localeCompare(b.title)));
}

export function readLibraryFile(project: Project, relative: string): { text: string; file: LibraryFile } {
  if (!ALLOWED.test(relative)) throw new Error('Library file not found');
  const file = listLibrary(project).find(f => f.path === relative);
  if (!file) throw new Error('Library file not found');
  if (file.bytes > MAX_BYTES) throw new Error('Library file is too large to show');
  const { folder } = libraryFolder(project);
  return { text: readFileSync(contained(folder, ...relative.split('/')), 'utf8'), file };
}

import { NextResponse, after, type NextRequest } from 'next/server';
import { z } from 'zod';
import { createProject, getWatch, listProjects, saveSource, sourceView, workspace, workspaceView } from '@/lib/db';
import { ingest, MAX_TEXT } from '@/lib/ingestion';
import { executeRun, newRun } from '@/lib/pipeline';
import { researchStatus, setResearchEnabled } from '@/lib/research-settings';
import { libraryFolder, listLibrary, readLibraryFile } from '@/lib/library-files';
import { configureWatch, deliverToInbox, MAX_SOURCES, scanProject } from '@/lib/watcher';
import { limitHosted } from '@/lib/rate-limit';
import { attachment, boundedBody, parseJson } from '../http';
import type { Route } from '../router';

/** One uploaded file of up to 10 MB plus the multipart envelope around it. */
const UPLOAD_LIMIT = 10 * 1024 * 1024 + 30_000;

const NewProject = z.object({ title: z.string().trim().min(1).max(150), question: z.string().trim().min(3).max(3000) });
const Toggle = z.object({ enabled: z.boolean() });

/** Loads a project that may still take sources: not mid-analysis and below the source limit. */
export function openForSources(id: string) {
  const data = workspace(id);
  if (data.runs.some(r => r.status === 'running')) throw new Error('Wait for analysis to finish or cancel it before adding sources');
  if (data.sources.length >= MAX_SOURCES) throw new Error(`A project supports up to ${MAX_SOURCES} sources`);
  return data;
}

export function extractedLength(sources: { text: string }[]) {
  return sources.reduce((total, source) => total + source.text.length, 0);
}

/** The `file` field of a bounded multipart upload. */
async function uploadedFile(request: NextRequest) {
  const body = await boundedBody(request, UPLOAD_LIMIT);
  const form = await new Response(body, { headers: { 'Content-Type': request.headers.get('content-type') || '' } }).formData();
  const file = form.get('file');
  if (!(file instanceof File)) throw new Error('Select a source file');
  return file;
}

export const projectRoutes: Route[] = [
  { method: 'GET', pattern: 'projects', handle: () => NextResponse.json(listProjects()) },

  {
    method: 'POST', pattern: 'projects', handle: async ({ request }) => {
      limitHosted('create-project', request.headers);
      const { title, question } = await parseJson(request, NewProject);
      return NextResponse.json(createProject(title, question), { status: 201 });
    },
  },

  { method: 'GET', pattern: 'projects/:id', handle: ({ params }) => NextResponse.json(workspaceView(workspace(params.id))) },

  {
    method: 'POST', pattern: 'projects/:id/sources', handle: async ({ request, params }) => {
      openForSources(params.id);
      limitHosted('add-source', request.headers);
      const file = await uploadedFile(request);
      const bytes = new Uint8Array(await file.arrayBuffer());
      const source = ingest(params.id, file.name, bytes);
      // Check again after the upload: another request may have changed the project meanwhile.
      const data = openForSources(params.id);
      if (extractedLength(data.sources) + source.text.length > MAX_TEXT) throw new Error('Project extracted-text budget is 120,000 characters. Create a smaller project.');
      if (data.sources.some(s => s.hash === source.hash)) throw new Error('This exact source is already in the project');
      saveSource(source, bytes);
      return NextResponse.json(sourceView(source), { status: 201 });
    },
  },

  {
    // Hands a file to the autonomous agent instead of adding it directly: it lands in the watch folder.
    method: 'POST', pattern: 'projects/:id/inbox', handle: async ({ request, params }) => {
      const data = workspace(params.id);
      if (data.sources.length >= MAX_SOURCES) throw new Error(`A project supports up to ${MAX_SOURCES} sources`);
      limitHosted('add-source', request.headers);
      const file = await uploadedFile(request);
      return NextResponse.json(deliverToInbox(params.id, file.name, new Uint8Array(await file.arrayBuffer())), { status: 202 });
    },
  },

  {
    method: 'POST', pattern: 'projects/:id/runs', handle: ({ request, params }) => {
      workspace(params.id);
      limitHosted('analysis', request.headers);
      const run = newRun(params.id);
      // Respond at once; the analysis continues after the response is sent.
      after(() => executeRun(run.id));
      return NextResponse.json(run, { status: 202 });
    },
  },

  {
    method: 'GET', pattern: 'projects/:id/research', handle: ({ params }) => {
      workspace(params.id);
      return NextResponse.json(researchStatus(params.id));
    },
  },
  {
    method: 'POST', pattern: 'projects/:id/research', handle: async ({ request, params }) => {
      const { enabled } = await parseJson(request, Toggle);
      return NextResponse.json(setResearchEnabled(params.id, enabled));
    },
  },

  {
    method: 'GET', pattern: 'projects/:id/watch', handle: ({ params }) => {
      workspace(params.id);
      return NextResponse.json(getWatch(params.id) ?? { projectId: params.id, enabled: false });
    },
  },
  {
    method: 'POST', pattern: 'projects/:id/watch', handle: async ({ request, params }) => {
      const { enabled } = await parseJson(request, Toggle);
      return NextResponse.json(configureWatch(params.id, enabled));
    },
  },
  {
    method: 'POST', pattern: 'projects/:id/scan', handle: ({ params }) => {
      const config = getWatch(params.id);
      if (!config?.enabled) throw new Error('Turn on the watch folder for this project first');
      return NextResponse.json(scanProject(config));
    },
  },

  {
    method: 'GET', pattern: 'projects/:id/library', handle: ({ params, query }) => {
      const { project } = workspace(params.id);
      const requested = query.get('file');
      if (!requested) return NextResponse.json({ folder: libraryFolder(project).display, files: listLibrary(project) });
      const { text, file } = readLibraryFile(project, requested);
      if (!query.get('download')) return NextResponse.json({ file, text });
      const name = file.path.split('/').pop()!.replace(/[^\w.-]/g, '_');
      return attachment(text, name, file.kind === 'calendar' ? 'text/calendar' : 'text/markdown');
    },
  },
];

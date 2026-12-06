import { NextRequest, NextResponse, after } from 'next/server';
import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { agentEvents, createProject, egressLedger, getRun, getWatch, listProjects, redact, saveSource, sourceView, trace, workspace, workspaceView } from '@/lib/db';
import { agentStatus, configureWatch, scanProject, setPaused } from '@/lib/watcher';
import { ingest, MAX_TEXT } from '@/lib/ingestion';
import { newRun, executeRun, cancelRun } from '@/lib/pipeline';
import { createDemo } from '@/lib/demo';
import { newsSnapshot, searchNews } from '@/lib/akta';
import { researchStatus, setResearchEnabled } from '@/lib/research-settings';
import { libraryFolder, listLibrary, readLibraryFile } from '@/lib/library-files';
import { reportMarkdown } from '@/lib/export';
import { deadlinesIcs } from '@/lib/calendar';
import { checkRequestOrigin } from '@/lib/hosting';
import { HttpError, limitHosted } from '@/lib/rate-limit';
import type { NewsItem } from '@/lib/types';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 800;
const globals = globalThis as unknown as { newsSearches?: Map<string, { projectId: string; time: number; query: string; items: NewsItem[] }> };
const searches: NonNullable<typeof globals.newsSearches> = globals.newsSearches ??= new Map();
function localOnly(request: NextRequest) {
  // Next.js may canonicalize nextUrl to localhost even when the browser used 127.0.0.1, so the
  // check reads the original Host header. Hosted mode also admits the deployment's own hostname.
  checkRequestOrigin(request.headers);
}
async function boundedBody(request: NextRequest, limit: number) {
  if (Number(request.headers.get('content-length')) > limit) throw new Error('Request exceeds the size limit');
  const reader = request.body?.getReader(); if (!reader) throw new Error('Missing request body');
  const pieces: Uint8Array[] = []; let length = 0;
  while (true) { const { value, done } = await reader.read(); if (done) break; length += value.byteLength; if (length > limit) { await reader.cancel(); throw new Error('Request exceeds the size limit'); } pieces.push(value); }
  return Buffer.concat(pieces);
}
async function jsonBody(request: NextRequest) { return JSON.parse((await boundedBody(request, 20_000)).toString('utf8')); }
function assertCanAdd(id: string) {
  const data = workspace(id);
  if (data.runs.some(r => r.status === 'running')) throw new Error('Wait for analysis to finish or cancel it before adding sources');
  if (data.sources.length >= 10) throw new Error('A project supports up to 10 sources'); return data;
}
async function handle(request: NextRequest) {
  try {
    localOnly(request);
    const [resource, id, action] = request.nextUrl.pathname.split('/').filter(Boolean).slice(1);
    if (request.method === 'GET') {
      if (resource === 'config') return NextResponse.json({ gemini: Boolean(process.env.GEMINI_API_KEY), akta: Boolean(process.env.AKTA_API_KEY), model: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite' });
      if (resource === 'egress') {
        const runId = request.nextUrl.searchParams.get('run') || undefined;
        const projectId = request.nextUrl.searchParams.get('project') || undefined;
        return NextResponse.json(egressLedger({ runId, projectId }));
      }
      if (resource === 'agent') {
        const project = request.nextUrl.searchParams.get('project') || undefined;
        return NextResponse.json({ ...agentStatus(), events: agentEvents(project, 60) });
      }
      if (resource === 'projects' && id && action === 'library') {
        const { project } = workspace(id);
        const file = request.nextUrl.searchParams.get('file');
        if (!file) return NextResponse.json({ folder: libraryFolder(project).display, files: listLibrary(project) });
        const { text, file: entry } = readLibraryFile(project, file);
        if (request.nextUrl.searchParams.get('download')) {
          const type = entry.kind === 'calendar' ? 'text/calendar' : 'text/markdown';
          const name = entry.path.split('/').pop()!.replace(/[^\w.-]/g, '_');
          return new NextResponse(text, { headers: { 'Content-Type': `${type}; charset=utf-8`, 'Content-Disposition': `attachment; filename="${name}"`, 'Cache-Control': 'no-store' } });
        }
        return NextResponse.json({ file: entry, text });
      }
      if (resource === 'projects' && id && action === 'research') { workspace(id); return NextResponse.json(researchStatus(id)); }
      if (resource === 'projects' && id && action === 'watch') { workspace(id); return NextResponse.json(getWatch(id) ?? { projectId: id, enabled: false }); }
      if (resource === 'projects') return NextResponse.json(id ? workspaceView(workspace(id)) : listProjects());
      if (resource === 'runs' && id) {
        const run = getRun(id); const { project, sources } = workspace(run.projectId); const included = sources.filter(s => run.sourceIds.includes(s.id));
        if (action === 'trace') return download(redact(trace(id)), `trace-${id}.json`);
        if (action === 'deadlines.ics') {
          const ics = deadlinesIcs(run, included);
          if (!ics) throw new Error('This run has no unambiguous deadlines to add to a calendar');
          return new NextResponse(ics, { headers: { 'Content-Type': 'text/calendar; charset=utf-8', 'Content-Disposition': `attachment; filename="evidencelens-deadlines-${id.slice(0, 8)}.ics"`, 'Cache-Control': 'no-store' } });
        }
        if (action === 'export') {
          if (request.nextUrl.searchParams.get('format') === 'md') return new NextResponse(reportMarkdown(run, included, project.question), { headers: { 'Content-Type': 'text/markdown; charset=utf-8', 'Content-Disposition': `attachment; filename="evidencelens-${id}.md"` } });
          return download(redact({ project, run, sources: included }), `evidencelens-${id}.json`);
        }
        return NextResponse.json({ run, events: trace(id) });
      }
    }
    if (request.method === 'POST') {
      if (resource === 'demo') { limitHosted('create-project', request.headers); return NextResponse.json(createDemo(), { status: 201 }); }
      if (resource === 'agent' && (id === 'pause' || id === 'resume')) return NextResponse.json(setPaused(id === 'pause'));
      if (resource === 'projects' && id && action === 'watch') {
        const { enabled } = z.object({ enabled: z.boolean() }).parse(await jsonBody(request));
        return NextResponse.json(configureWatch(id, enabled));
      }
      if (resource === 'projects' && id && action === 'research') {
        const { enabled } = z.object({ enabled: z.boolean() }).parse(await jsonBody(request));
        return NextResponse.json(setResearchEnabled(id, enabled));
      }
      if (resource === 'projects' && id && action === 'scan') {
        const config = getWatch(id);
        if (!config?.enabled) throw new Error('Turn on the watch folder for this project first');
        return NextResponse.json(scanProject(config));
      }
      if (resource === 'projects' && !id) {
        limitHosted('create-project', request.headers);
        const body = z.object({ title: z.string().trim().min(1).max(150), question: z.string().trim().min(3).max(3000) }).parse(await jsonBody(request)); return NextResponse.json(createProject(body.title, body.question), { status: 201 });
      }
      if (resource === 'projects' && id && action === 'sources') {
        assertCanAdd(id); limitHosted('add-source', request.headers); const body = await boundedBody(request, 10 * 1024 * 1024 + 30_000);
        const form = await new Response(body, { headers: { 'Content-Type': request.headers.get('content-type') || '' } }).formData();
        const file = form.get('file'); if (!(file instanceof File)) throw new Error('Select a source file');
        const bytes = new Uint8Array(await file.arrayBuffer()); const source = ingest(id, file.name, bytes);
        const data = assertCanAdd(id);
        if (data.sources.reduce((n, s) => n + s.text.length, 0) + source.text.length > MAX_TEXT) throw new Error('Project extracted-text budget is 120,000 characters. Create a smaller project.');
        if (data.sources.some(s => s.hash === source.hash)) throw new Error('This exact source is already in the project');
        saveSource(source, bytes); return NextResponse.json(sourceView(source), { status: 201 });
      }
      if (resource === 'projects' && id && action === 'runs') { workspace(id); limitHosted('analysis', request.headers); const run = newRun(id); after(() => executeRun(run.id)); return NextResponse.json(run, { status: 202 }); }
      if (resource === 'runs' && id && action === 'cancel') return NextResponse.json(cancelRun(id));
      if (resource === 'projects' && id && action === 'discover') {
        workspace(id);
        for (const [key, result] of searches) if (Date.now() - result.time > 600_000) searches.delete(key);
        if (searches.size >= 100) throw new Error('Discovery session limit reached. Try again after old results expire.');
        if ([...searches.values()].some(r => r.projectId === id && Date.now() - r.time < 5000)) throw new Error('Please wait a few seconds between news searches');
        limitHosted('news-search', request.headers);
        const { query } = z.object({ query: z.string().trim().min(3).max(300) }).parse(await jsonBody(request));
        const items = await searchNews(query, { projectId: id }); const searchId = randomUUID(); searches.set(searchId, { projectId: id, time: Date.now(), query, items }); return NextResponse.json({ searchId, items });
      }
      if (resource === 'projects' && id && action === 'import') {
        assertCanAdd(id); limitHosted('add-source', request.headers); const input = z.object({ searchId: z.string().uuid(), itemId: z.string().max(100) }).parse(await jsonBody(request));
        const data = assertCanAdd(id);
        const result = searches.get(input.searchId);
        if (!result || result.projectId !== id || Date.now() - result.time > 600_000) throw new Error('Search results expired; search again');
        const item = result.items.find(n => n.id === input.itemId); if (!item) throw new Error('News item not found');
        const { source, bytes } = newsSnapshot(id, item, new Date(result.time), 'user');
        if (data.sources.some(s => s.name === source.name)) throw new Error('This news item is already imported');
        if (data.sources.reduce((n, s) => n + s.text.length, 0) + source.text.length > MAX_TEXT) throw new Error('Project text budget exceeded');
        saveSource(source, bytes); return NextResponse.json(sourceView(source), { status: 201 });
      }
    }
    return NextResponse.json({ error: 'Endpoint not found' }, { status: 404 });
  } catch (error) {
    const message = error instanceof z.ZodError ? 'Invalid request. Check the required fields and supported limits.' : error instanceof Error ? error.message : 'Request failed';
    const status = error instanceof HttpError ? error.status : message.includes('not found') ? 404 : /size limit/.test(message) ? 413 : 400;
    return NextResponse.json({ error: redact(message) }, { status, headers: error instanceof HttpError ? error.headers : undefined });
  }
}
function download(value: unknown, name: string) { return new NextResponse(JSON.stringify(value, null, 2), { headers: { 'Content-Type': 'application/json; charset=utf-8', 'Content-Disposition': `attachment; filename="${name}"`, 'Cache-Control': 'no-store' } }); }
export const GET = handle;
export const POST = handle;

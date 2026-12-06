import { NextResponse } from 'next/server';
import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { saveSource, sourceView, workspace } from '@/lib/db';
import { newsSnapshot, searchNews } from '@/lib/akta';
import { MAX_TEXT } from '@/lib/ingestion';
import { limitHosted } from '@/lib/rate-limit';
import type { NewsItem } from '@/lib/types';
import { parseJson } from '../http';
import type { Route } from '../router';
import { extractedLength, openForSources } from './projects';

/** Search results stay importable for ten minutes. */
const RESULT_TTL_MS = 600_000;
const MAX_STORED_SEARCHES = 100;
const MIN_SEARCH_GAP_MS = 5_000;

type StoredSearch = { projectId: string; time: number; query: string; items: NewsItem[] };
// Kept on globalThis so results survive the dev server's module reloads.
const globals = globalThis as unknown as { newsSearches?: Map<string, StoredSearch> };
const searches = (globals.newsSearches ??= new Map<string, StoredSearch>());

const Search = z.object({ query: z.string().trim().min(3).max(300) });
const Import = z.object({ searchId: z.string().uuid(), itemId: z.string().max(100) });

/** akta.pro news discovery: search, then import a chosen result as a labelled secondary source. */
export const newsRoutes: Route[] = [
  {
    method: 'POST', pattern: 'projects/:id/discover', handle: async ({ request, params }) => {
      workspace(params.id);
      const now = Date.now();
      for (const [key, result] of searches) if (now - result.time > RESULT_TTL_MS) searches.delete(key);
      if (searches.size >= MAX_STORED_SEARCHES) throw new Error('Discovery session limit reached. Try again after old results expire.');
      if ([...searches.values()].some(r => r.projectId === params.id && now - r.time < MIN_SEARCH_GAP_MS)) throw new Error('Please wait a few seconds between news searches');
      limitHosted('news-search', request.headers);
      const { query } = await parseJson(request, Search);
      const items = await searchNews(query, { projectId: params.id });
      const searchId = randomUUID();
      searches.set(searchId, { projectId: params.id, time: Date.now(), query, items });
      return NextResponse.json({ searchId, items });
    },
  },

  {
    method: 'POST', pattern: 'projects/:id/import', handle: async ({ request, params }) => {
      openForSources(params.id);
      limitHosted('add-source', request.headers);
      const input = await parseJson(request, Import);
      const data = openForSources(params.id);
      const result = searches.get(input.searchId);
      if (!result || result.projectId !== params.id || Date.now() - result.time > RESULT_TTL_MS) throw new Error('Search results expired; search again');
      const item = result.items.find(n => n.id === input.itemId);
      if (!item) throw new Error('News item not found');
      const { source, bytes } = newsSnapshot(params.id, item, new Date(result.time), 'user');
      if (data.sources.some(s => s.name === source.name)) throw new Error('This news item is already imported');
      if (extractedLength(data.sources) + source.text.length > MAX_TEXT) throw new Error('Project text budget exceeded');
      saveSource(source, bytes);
      return NextResponse.json(sourceView(source), { status: 201 });
    },
  },
];

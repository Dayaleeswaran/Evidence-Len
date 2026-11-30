import { z } from 'zod';
import { guardedFetch } from './egress';
import { ingest } from './ingestion';
import type { Source } from './types';

/**
 * OpenAlex: an open index of scholarly works (no key required). The agent uses it to find papers on
 * its own. Only titles, metadata and abstracts are read; full texts and links are never fetched.
 */

export type PaperItem = {
  /** OpenAlex work ID, e.g. W2052127297. */
  id: string;
  title: string;
  year: number | null;
  type: string;
  venue: string;
  doi: string;
  citedBy: number;
  authors: string[];
  abstract: string;
};

const workSchema = z.object({
  id: z.string().max(200),
  doi: z.string().max(500).nullish(),
  title: z.string().max(3000).nullish(),
  publication_year: z.number().int().nullish(),
  type: z.string().max(100).nullish(),
  cited_by_count: z.number().int().nullish(),
  primary_location: z.object({ source: z.object({ display_name: z.string().max(1000).nullish() }).nullish() }).nullish(),
  authorships: z.array(z.object({ author: z.object({ display_name: z.string().max(500).nullish() }).nullish() })).max(500).nullish(),
  abstract_inverted_index: z.record(z.string(), z.array(z.number().int().min(0).max(20_000))).nullish(),
});
const responseSchema = z.object({ results: z.array(workSchema).max(25) });

/** OpenAlex stores abstracts as word -> positions. Rebuild the text; gaps stay out rather than being guessed. */
export function rebuildAbstract(index: Record<string, number[]> | null | undefined, maxChars = 6000) {
  if (!index) return '';
  const words: string[] = [];
  for (const [word, positions] of Object.entries(index)) for (const position of positions) words[position] = word;
  return words.filter(Boolean).join(' ').slice(0, maxChars);
}

export type PaperSearchContext = { projectId?: string; runId?: string; signal?: AbortSignal };

export async function searchPapers(query: string, context: PaperSearchContext = {}): Promise<PaperItem[]> {
  const url = new URL('https://api.openalex.org/works');
  url.searchParams.set('search', query);
  url.searchParams.set('filter', 'has_abstract:true');
  url.searchParams.set('per_page', '5');
  url.searchParams.set('select', 'id,doi,title,publication_year,type,cited_by_count,primary_location,authorships,abstract_inverted_index');
  const signal = context.signal ? AbortSignal.any([context.signal, AbortSignal.timeout(30_000)]) : AbortSignal.timeout(30_000);
  const response = await guardedFetch('openalex', url, { signal, cache: 'no-store' }, { purpose: 'openalex:agent-research', projectId: context.projectId, runId: context.runId });
  if (!response.ok) throw new Error(`OpenAlex returned HTTP ${response.status}.`);
  const payload = responseSchema.parse(await response.json());
  return payload.results.map(work => ({
    id: work.id.replace(/^https:\/\/openalex\.org\//, '').replace(/[^\w]/g, ''),
    title: work.title?.trim() || 'Untitled work',
    year: work.publication_year ?? null,
    type: work.type || 'work',
    venue: work.primary_location?.source?.display_name || 'Not reported',
    doi: work.doi || '',
    citedBy: work.cited_by_count ?? 0,
    authors: (work.authorships ?? []).map(a => a.author?.display_name).filter((n): n is string => Boolean(n)).slice(0, 6),
    abstract: rebuildAbstract(work.abstract_inverted_index),
  })).filter(item => item.abstract.length > 0);
}

export const PAPER_RESEARCH_ORIGIN = 'agent research (OpenAlex)';
export const paperSourceName = (item: PaperItem) => `openalex-${item.id}.md`;

/** A paper found by the agent, stored as an abstract-only source with its bibliographic metadata. */
export function paperSnapshot(projectId: string, item: PaperItem, retrievedAt: Date, query: string): { source: Source; bytes: Uint8Array } {
  const text = `# OpenAlex record: ${item.title}\nAuthors: ${item.authors.join(', ') || 'Not reported'}${item.authors.length === 6 ? ', et al.' : ''}\nYear: ${item.year ?? 'Not reported'}\nType: ${item.type}\nVenue: ${item.venue}\nDOI: ${item.doi || 'Not reported'}\nCited by: ${item.citedBy}\nOpenAlex ID: ${item.id}\nRetrieved: ${retrievedAt.toISOString()}\n\nAbstract (the authors' summary; the full paper was not fetched or inspected):\n${item.abstract}`;
  const bytes = new TextEncoder().encode(text);
  const source = ingest(projectId, paperSourceName(item), bytes);
  source.origin = PAPER_RESEARCH_ORIGIN;
  source.issues.push({ kind: 'abstract-only', message: `Paper abstract found by the agent's own search ("${query}"). Methods, full results and limitations in the full text were not inspected; the DOI was not followed.` });
  return { source, bytes };
}

import { z } from 'zod';
import { guardedFetch } from './egress';
import { ingest } from './ingestion';
import type { NewsItem, Source } from './types';

const newsSchema = z.object({ data: z.array(z.object({ id: z.union([z.number(), z.string()]), title: z.string().max(2000), url: z.string().max(4000), publisher: z.string().nullish(), published_date: z.string().nullish(), ai_summary: z.string().max(30000).nullish() })).max(10) });

export type SearchContext = { projectId?: string; runId?: string; signal?: AbortSignal; purpose?: string };

/** Search akta.pro news. Goes through the egress guard: a query carries no source data, so a canary or secret in it is blocked. */
export async function searchNews(query: string, context: SearchContext = {}): Promise<NewsItem[]> {
  if (!process.env.AKTA_API_KEY) throw new Error('Add AKTA_API_KEY to .env.local and restart to connect your akta.pro plan.');
  const url = new URL('https://api.akta.pro/api/v1/news/');
  url.searchParams.set('query', query);
  url.searchParams.set('limit', '5');
  const signal = context.signal ? AbortSignal.any([context.signal, AbortSignal.timeout(30_000)]) : AbortSignal.timeout(30_000);
  const response = await guardedFetch('akta', url, { headers: { 'x-api-key': process.env.AKTA_API_KEY }, signal, cache: 'no-store' }, { purpose: context.purpose ?? 'akta:news-search', projectId: context.projectId, runId: context.runId });
  if (!response.ok) throw new Error(`akta.pro returned HTTP ${response.status}. Check API entitlement, key, and credits.`);
  const payload = newsSchema.parse(await response.json());
  return payload.data.map(n => ({ id: String(n.id), title: n.title, url: /^https?:\/\//i.test(n.url) ? n.url : '', publisher: n.publisher || 'Not reported', published: n.published_date || 'Not reported', summary: n.ai_summary || '' }));
}

export const AGENT_RESEARCH_ORIGIN = 'agent research (akta.pro)';
export const USER_NEWS_ORIGIN = 'akta.pro News Signals API';

/** File name used for an imported news item; also how duplicates are recognised. */
export const newsSourceName = (item: NewsItem) => `akta-news-${item.id.replace(/[^\w-]/g, '')}.md`;

/**
 * Turn a news result into a provider-snapshot source. The text is the provider's summary only; the
 * original article is never fetched. Whether the user or the agent chose it is recorded on the source.
 */
export function newsSnapshot(projectId: string, item: NewsItem, retrievedAt: Date, initiatedBy: 'user' | 'agent', query?: string): { source: Source; bytes: Uint8Array } {
  const text = `# akta.pro provider snapshot\nTitle: ${item.title}\nPublisher: ${item.publisher}\nPublished: ${item.published}\nOriginal URL (not fetched): ${item.url}\nRetrieved: ${retrievedAt.toISOString()}\n\nProvider-generated summary (secondary account; original article not inspected):\n${item.summary || 'No summary supplied.'}`;
  const bytes = new TextEncoder().encode(text);
  const source = ingest(projectId, newsSourceName(item), bytes);
  source.origin = initiatedBy === 'agent' ? AGENT_RESEARCH_ORIGIN : USER_NEWS_ORIGIN;
  source.issues.push({
    kind: 'secondary-summary',
    message: initiatedBy === 'agent'
      ? `Provider-generated news summary found by the agent's own search${query ? ` ("${query}")` : ''}. No original article or research paper was fetched.`
      : 'Provider-generated news summary only. No original article or research paper was fetched. Search and import were explicitly initiated by the user.',
  });
  return { source, bytes };
}

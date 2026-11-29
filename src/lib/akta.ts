import { z } from 'zod';
import { guardedFetch } from './egress';
import type { NewsItem } from './types';
const newsSchema = z.object({ data: z.array(z.object({ id: z.union([z.number(), z.string()]), title: z.string().max(2000), url: z.string().max(4000), publisher: z.string().nullish(), published_date: z.string().nullish(), ai_summary: z.string().max(30000).nullish() })).max(10) });
export async function searchNews(query: string, projectId?: string): Promise<NewsItem[]> {
  if (!process.env.AKTA_API_KEY) throw new Error('Add AKTA_API_KEY to .env.local and restart to connect your akta.pro plan.');
  const url = new URL('https://api.akta.pro/api/v1/news/'); url.searchParams.set('query', query); url.searchParams.set('limit', '5');
  // A search query carries no source data, so any canary or secret in it blocks the request.
  const response = await guardedFetch('akta', url, { headers: { 'x-api-key': process.env.AKTA_API_KEY }, signal: AbortSignal.timeout(30_000), cache: 'no-store' }, { purpose: 'akta:news-search', projectId });
  if (!response.ok) throw new Error(`akta.pro returned HTTP ${response.status}. Check API entitlement, key, and credits.`);
  const payload = newsSchema.parse(await response.json());
  return payload.data.map(n => ({ id: String(n.id), title: n.title, url: /^https?:\/\//i.test(n.url) ? n.url : '', publisher: n.publisher || 'Not reported', published: n.published_date || 'Not reported', summary: n.ai_summary || '' }));
}

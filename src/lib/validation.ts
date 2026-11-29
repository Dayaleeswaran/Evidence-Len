import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { labels, type Evidence, type Source } from './types';
export const findingSchema = z.object({ claim: z.string().min(1).max(1200), chunkId: z.string(), excerpt: z.string().min(1).max(2500), relationship: z.enum(['supports', 'opposes', 'contextual']), limitations: z.array(z.string().max(1000)).max(10), methods: z.string().max(2500) });
export const extractionSchema = z.object({ findings: z.array(findingSchema).max(16), warnings: z.array(z.string().max(1000)).max(20) });
export const assessmentSchema = z.object({ assessments: z.array(z.object({ claim: z.string().min(1).max(1200), label: z.enum(labels), rationale: z.string().max(2000), evidenceIds: z.array(z.string()).max(40), limitations: z.array(z.string().max(1000)).max(15), previousId: z.string().max(100).nullish() })).max(12) });
export const synthesisSchema = z.object({ sentences: z.array(z.object({ text: z.string().min(1).max(1600), evidenceIds: z.array(z.string()).min(1).max(15) })).max(8) });
function whitespaceMap(text: string) {
  let normalized = ''; const starts: number[] = []; const ends: number[] = [];
  for (let i = 0; i < text.length;) {
    const start = i; let value = text[i++];
    if (/[ \t\r\n\f]/.test(value)) { while (i < text.length && /[ \t\r\n\f]/.test(text[i])) i++; value = ' '; }
    normalized += value; starts.push(start); ends.push(i);
  }
  return { normalized, starts, ends };
}
export function validateFinding(finding: z.infer<typeof findingSchema>, source: Source): Evidence {
  const chunk = source.chunks.find(c => c.id === finding.chunkId && c.sourceId === source.id);
  if (!chunk) throw new Error('Chunk does not belong to this source');
  let local = chunk.text.indexOf(finding.excerpt); let localEnd = local + finding.excerpt.length;
  let matchMethod: Evidence['matchMethod'] = 'exact';
  if (local < 0) {
    const map = whitespaceMap(chunk.text); const target = whitespaceMap(finding.excerpt).normalized.replace(/^ +| +$/g, '');
    const at = target ? map.normalized.indexOf(target) : -1;
    if (at < 0 || map.normalized.indexOf(target, at + 1) >= 0) throw new Error('Quotation is not an exact contiguous source span or an unambiguous whitespace-only match');
    local = map.starts[at]; localEnd = map.ends[at + target.length - 1]; matchMethod = 'whitespace-mapped';
  }
  const start = chunk.start + local; const end = chunk.start + localEnd; const storedExcerpt = source.text.slice(start, end);
  if (storedExcerpt !== chunk.text.slice(local, localEnd)) throw new Error('Canonical offset mismatch');
  return { ...finding, id: randomUUID(), sourceId: source.id, excerpt: storedExcerpt, start, end, line: source.text.slice(0, start).split('\n').length, citationStatus: 'validated', matchMethod };
}

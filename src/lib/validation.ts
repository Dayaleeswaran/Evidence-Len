import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { labels, type Evidence, type Source } from './types';
export const findingSchema = z.object({ claim: z.string().min(1).max(1200), chunkId: z.string(), excerpt: z.string().min(1).max(2500), relationship: z.enum(['supports', 'opposes', 'contextual']), limitations: z.array(z.string().max(1000)).max(10), methods: z.string().max(2500) });
export const extractionSchema = z.object({ findings: z.array(findingSchema).max(16), warnings: z.array(z.string().max(1000)).max(20) });
export const assessmentSchema = z.object({ assessments: z.array(z.object({ claim: z.string().min(1).max(1200), label: z.enum(labels), rationale: z.string().max(2000), evidenceIds: z.array(z.string()).max(40), limitations: z.array(z.string().max(1000)).max(15) })).max(12) });
export const synthesisSchema = z.object({ sentences: z.array(z.object({ text: z.string().min(1).max(1600), evidenceIds: z.array(z.string()).min(1).max(15) })).max(8) });
export function validateFinding(finding: z.infer<typeof findingSchema>, source: Source): Evidence {
  const chunk = source.chunks.find(c => c.id === finding.chunkId && c.sourceId === source.id);
  if (!chunk) throw new Error('Chunk does not belong to this source');
  const local = chunk.text.indexOf(finding.excerpt);
  if (local < 0) throw new Error('Quotation is not an exact contiguous source span');
  const start = chunk.start + local; const end = start + finding.excerpt.length;
  if (source.text.slice(start, end) !== finding.excerpt) throw new Error('Canonical offset mismatch');
  return { ...finding, id: randomUUID(), sourceId: source.id, excerpt: source.text.slice(start, end), start, end, line: source.text.slice(0, start).split('\n').length, citationStatus: 'validated' };
}

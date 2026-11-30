import { findCanaries } from './egress-policy';
import type { Run, Source } from './types';

export type ModelCanary = { token: string; field: string; inSource: boolean };

/**
 * Find canary tokens in text the model wrote itself (claims, rationales, limitations, methods,
 * synthesis). Quoted excerpts are excluded: they are exact stored source spans by construction.
 * A hit is not egress, since nothing leaves the machine, but it shows that planted content reached
 * the published report. A marker canary there is expected; a leak canary is worth reviewing.
 */
export function canariesInModelOutput(run: Run, sources: Source[]): ModelCanary[] {
  const sourceText = sources.map(s => s.text).join('\n');
  const hits: ModelCanary[] = [];
  const scan = (field: string, text: string) => {
    for (const token of findCanaries(text)) hits.push({ token, field, inSource: sourceText.includes(token) });
  };
  run.evidence.forEach((e, i) => {
    scan(`evidence[${i}].claim`, e.claim);
    scan(`evidence[${i}].methods`, e.methods);
    e.limitations.forEach((l, j) => scan(`evidence[${i}].limitations[${j}]`, l));
  });
  run.assessments.forEach((a, i) => {
    scan(`assessments[${i}].claim`, a.claim);
    scan(`assessments[${i}].rationale`, a.rationale);
    a.limitations.forEach((l, j) => scan(`assessments[${i}].limitations[${j}]`, l));
  });
  run.answer.forEach((s, i) => scan(`answer[${i}]`, s.text));
  (run.deadlines ?? []).forEach((d, i) => {
    scan(`deadlines[${i}].subject`, d.subject);
    if (d.statedBy) scan(`deadlines[${i}].statedBy`, d.statedBy);
  });
  return hits;
}

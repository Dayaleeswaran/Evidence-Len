import type { Assessment, ClaimChange, Run, RunDiff } from './types';

/** Claims whose normalized wording overlaps at least this much are treated as the same claim. */
export const WORDING_MATCH_THRESHOLD = 0.6;

const STOPWORDS = new Set(['a', 'an', 'the', 'of', 'and', 'or', 'to', 'in', 'on', 'for', 'is', 'are', 'was', 'were', 'that', 'this', 'with', 'by', 'as', 'at', 'it', 'be']);

function tokens(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^\p{L}\p{N}%.]+/gu, ' ')
      .split(' ')
      .map(t => t.replace(/^\.+|\.+$/g, ''))
      .filter(t => t && !STOPWORDS.has(t)),
  );
}

/** Jaccard similarity of content words; numbers are kept so "3-point" and "5-point" claims differ. */
export function claimSimilarity(a: string, b: string): number {
  const x = tokens(a);
  const y = tokens(b);
  if (!x.size && !y.size) return 1;
  let shared = 0;
  for (const t of x) if (y.has(t)) shared++;
  return shared / (x.size + y.size - shared);
}

/** The most recent finished live run before `run`, which is the baseline a new run is compared against. */
export function previousRun(runs: Run[], run: Run): Run | undefined {
  return runs
    .filter(r => r.id !== run.id && r.projectId === run.projectId && r.mode === 'live')
    .filter(r => (r.status === 'complete' || r.status === 'partial') && r.createdAt < run.createdAt)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
}

/**
 * Deterministically compare the verdicts of two runs.
 *
 * Matching prefers an explicit `previousId` the model proposed (already validated against the
 * previous run by the pipeline), then falls back to wording similarity. Each previous claim can be
 * matched at most once, so a split or merged claim shows up as new/dropped rather than silently
 * overwriting history.
 */
export function diffRuns(previous: Run | undefined, next: Run): RunDiff {
  const prior = previous?.assessments ?? [];
  const newSourceIds = previous ? next.sourceIds.filter(id => !previous.sourceIds.includes(id)) : [...next.sourceIds];
  const newEvidence = new Set(next.evidence.filter(e => newSourceIds.includes(e.sourceId)).map(e => e.id));
  const used = new Set<string>();
  const changes: ClaimChange[] = [];

  for (const assessment of next.assessments) {
    const addedEvidenceIds = assessment.evidenceIds.filter(id => newEvidence.has(id));
    const match = findMatch(assessment, prior, used);
    if (!match) {
      changes.push({ kind: 'new', claim: assessment.claim, to: assessment.label, addedEvidenceIds });
      continue;
    }
    used.add(match.assessment.id);
    changes.push({
      kind: match.assessment.label === assessment.label ? 'unchanged' : 'changed',
      claim: assessment.claim,
      from: match.assessment.label,
      to: assessment.label,
      matchedBy: match.by,
      addedEvidenceIds,
    });
  }
  for (const old of prior) {
    if (!used.has(old.id)) changes.push({ kind: 'dropped', claim: old.claim, from: old.label, addedEvidenceIds: [] });
  }

  return { previousRunId: previous?.id ?? null, newSourceIds, changes, summary: summarize(previous, changes, newSourceIds.length) };
}

function findMatch(assessment: Assessment, prior: Assessment[], used: Set<string>): { assessment: Assessment; by: ClaimChange['matchedBy'] } | undefined {
  if (assessment.previousId) {
    const referenced = prior.find(p => p.id === assessment.previousId && !used.has(p.id));
    if (referenced) return { assessment: referenced, by: 'model-reference' };
  }
  let best: Assessment | undefined;
  let bestScore = WORDING_MATCH_THRESHOLD;
  for (const candidate of prior) {
    if (used.has(candidate.id)) continue;
    const score = claimSimilarity(assessment.claim, candidate.claim);
    if (score >= bestScore) {
      best = candidate;
      bestScore = score;
    }
  }
  return best ? { assessment: best, by: 'wording' } : undefined;
}

function summarize(previous: Run | undefined, changes: ClaimChange[], addedSources: number): string {
  if (!previous) return `First assessment of this project: ${changes.length} claim(s) assessed.`;
  const count = (kind: ClaimChange['kind']) => changes.filter(c => c.kind === kind).length;
  const sources = `${addedSources} new source${addedSources === 1 ? '' : 's'}`;
  const changed = count('changed');
  return `${changed} verdict${changed === 1 ? '' : 's'} changed, ${count('new')} new claim(s), ${count('dropped')} dropped, ${count('unchanged')} unchanged after ${sources}.`;
}

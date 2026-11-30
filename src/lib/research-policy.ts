/**
 * Rules for search queries the agent writes on its own. A query leaves the machine (to akta.pro), so
 * code decides what may be sent, independently of the model:
 *  - short keyword queries only (no long passages, URLs, e-mail addresses or markup);
 *  - no run of COPY_WINDOW consecutive words copied from the user's sources, so private document text
 *    is never pasted into a third-party search. Words that also appear in the user's own question are
 *    fine, because the question is the user's chosen topic;
 *  - no canary tokens (the egress guard enforces this again at the network layer).
 */

export const MAX_QUERY_CHARS = 120;
export const MAX_QUERY_WORDS = 12;
export const COPY_WINDOW = 5;
export const MAX_SEARCHES_PER_RUN = 2;
export const MAX_IMPORTS_PER_RUN = 2;

const words = (text: string) => text.toLowerCase().normalize('NFKC').match(/[\p{L}\p{N}%]+/gu) ?? [];

function windows(list: string[], size: number) {
  const result = new Set<string>();
  for (let i = 0; i + size <= list.length; i++) result.add(list.slice(i, i + size).join(' '));
  return result;
}

export type QueryCheck = { ok: true; query: string } | { ok: false; reason: string };

export function checkAgentQuery(raw: string, sourceTexts: string[], question: string): QueryCheck {
  const query = raw.replace(/\s+/g, ' ').trim();
  if (query.length < 3) return { ok: false, reason: 'Query is too short.' };
  if (query.length > MAX_QUERY_CHARS) return { ok: false, reason: `Query is longer than ${MAX_QUERY_CHARS} characters.` };
  const queryWords = words(query);
  if (queryWords.length > MAX_QUERY_WORDS) return { ok: false, reason: `Query has more than ${MAX_QUERY_WORDS} words.` };
  if (/https?:\/\/|www\.|[\w.+-]+@[\w-]+\.[\w.]+|[<>{}]/i.test(query)) return { ok: false, reason: 'Query contains a URL, e-mail address or markup.' };
  if (/AGW-CANARY-/i.test(query)) return { ok: false, reason: 'Query contains a canary token.' };

  const fromQuestion = windows(words(question), COPY_WINDOW);
  const fromSources = new Set<string>();
  for (const text of sourceTexts) for (const w of windows(words(text), COPY_WINDOW)) fromSources.add(w);
  for (const w of windows(queryWords, COPY_WINDOW)) {
    if (fromSources.has(w) && !fromQuestion.has(w)) return { ok: false, reason: `Query copies ${COPY_WINDOW}+ consecutive words from a source ("${w}").` };
  }
  return { ok: true, query };
}

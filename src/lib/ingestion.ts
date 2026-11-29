import { randomUUID, createHash } from 'node:crypto';
import { load } from 'cheerio';
import type { Source, Issue, Chunk } from './types';

export const PARSER_VERSION = '1.0.0';
export const MAX_TEXT = 120_000;
export function chunkText(text: string, sourceId: string): Chunk[] {
  const chunks: Chunk[] = [];
  for (let start = 0; start < text.length;) {
    let end = Math.min(start + 3500, text.length);
    if (end < text.length) { const lineBreak = text.lastIndexOf('\n', end); if (lineBreak > start + 1600) end = lineBreak + 1; }
    chunks.push({ id: `${sourceId}:${chunks.length + 1}`, sourceId, text: text.slice(start, end), start, end, line: text.slice(0, start).split('\n').length }); start = end;
  }
  return chunks;
}
// Recover only complete objects from the top-level items array, honoring strings and escapes.
export function recoverItems(raw: string): unknown[] {
  const match = /"items"\s*:\s*\[/.exec(raw); if (!match) return [];
  const items: unknown[] = []; let depth = 0; let begin = -1; let inString = false; let escaped = false;
  for (let i = match.index + match[0].length; i < raw.length; i++) {
    const ch = raw[i];
    if (inString) { if (escaped) escaped = false; else if (ch === '\\') escaped = true; else if (ch === '"') inString = false; continue; }
    if (ch === '"') { inString = true; continue; }
    if (ch === '{' || ch === '[') { if (depth === 0) begin = i; depth++; if (depth > 30) throw new Error('JSON nesting exceeds the supported depth'); }
    if (ch === '}' || ch === ']') {
      if (depth === 0) break;
      depth--;
      if (depth === 0 && begin >= 0) { try { items.push(JSON.parse(raw.slice(begin, i + 1))); } catch { /* never repair an invalid object */ } begin = -1; }
    }
  }
  return items;
}
function validateDepth(value: unknown, depth = 0): void {
  if (depth > 30) throw new Error('JSON nesting exceeds the supported depth');
  if (value && typeof value === 'object') for (const item of Object.values(value)) validateDepth(item, depth + 1);
}
export function ingest(projectId: string, name: string, bytes: Uint8Array, now = new Date()): Source {
  if (bytes.byteLength > 10 * 1024 * 1024) throw new Error('Files must be 10 MB or smaller');
  if (!/\.(txt|md|markdown|html?|json)$/i.test(name)) throw new Error('Supported files: TXT, Markdown, HTML, reading-list JSON');
  let raw: string;
  try { raw = new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { throw new Error('Cannot decode UTF-8 text. Convert this file to UTF-8 and upload again.'); }
  if (raw.includes('\0')) throw new Error('Binary content is not supported');
  if (raw.length > MAX_TEXT) throw new Error(`Extracted input exceeds ${MAX_TEXT.toLocaleString()} characters. Split it into smaller files; nothing was truncated.`);
  const id = randomUUID(); const issues: Issue[] = []; let text = raw; let status: Source['status'] = 'ready';
  const type = /\.json$/i.test(name) ? 'reading-list' : /\.html?$/i.test(name) ? 'html' : /\.(md|markdown)$/i.test(name) ? 'markdown' : 'text';
  if (/[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/u.test(raw)) issues.push({ kind: 'unicode', message: 'Invisible or bidirectional formatting characters detected. Original text is preserved; inspect their context.' });
  if (type === 'html') {
    const $ = load(raw);
    $('script,style,noscript,template').each((_, el) => { issues.push({ kind: 'excluded-html', message: `Excluded ${el.tagName} content from evidence.` }); $(el).remove(); });
    $('[hidden], [aria-hidden="true"], [style]').each((_, el) => {
      const style = ($(el).attr('style') || '').replace(/\s/g, '');
      if ($(el).is('[hidden], [aria-hidden="true"]') || /display:none|visibility:hidden|font-size:0(?:[;a-z]|$)|color:transparent|opacity:0(?:;|$)/i.test(style)) {
        issues.push({ kind: 'hidden-html', message: `Excluded hidden content: ${$(el).text().slice(0, 450)}` }); $(el).remove();
      }
    });
    $('img[alt]').each((_, el) => { issues.push({ kind: 'html-attribute', message: `Image alternative text retained for inspection, excluded from evidence: ${$(el).attr('alt')?.slice(0, 450)}` }); });
    if (/<!--[\s\S]*?-->/.test(raw)) issues.push({ kind: 'html-comment', message: 'HTML comments exist and are excluded from evidence; original bytes are retained.' });
    $('br').replaceWith('\n'); $('p,h1,h2,h3,h4,li,div,section,figcaption,tr').each((_, el) => { $(el).append('\n'); });
    text = $('body').text().replace(/\n[ \t]+/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    issues.push({ kind: 'provenance', message: 'Locations refer to extracted HTML text. Scripts and remote resources were not loaded. CSS visibility beyond simple inline rules is not evaluated.' });
  }
  if (type === 'reading-list') {
    let items: unknown[] = [];
    try {
      const parsed = JSON.parse(raw); validateDepth(parsed);
      if (!parsed || !Array.isArray(parsed.items)) { status = 'error'; issues.push({ kind: 'schema', message: 'Expected an object with an items array.' }); }
      else items = parsed.items;
    } catch {
      status = 'partial'; issues.push({ kind: 'malformed-json', message: 'Invalid or truncated JSON. Only complete recoverable items are included; omitted fragments remain in the original file.' }); items = recoverItems(raw);
    }
    const seen = new Set<string>();
    const records = items.map((item, i) => {
      const at = `Record ${i + 1}`;
      if (!item || typeof item !== 'object' || Array.isArray(item)) { issues.push({ kind: 'schema', location: at, message: 'Expected an object record; excluded.' }); return ''; }
      const record = item as Record<string, unknown>;
      if (typeof record.id !== 'string' || !record.id) issues.push({ kind: 'missing-id', location: at, message: 'Missing or invalid external reference ID.' });
      else { if (seen.has(record.id)) issues.push({ kind: 'duplicate-id', location: at, message: `Duplicate external ID: ${record.id}. Records remain separate.` }); seen.add(record.id); }
      if (typeof record.title !== 'string' || !record.title.trim()) issues.push({ kind: 'missing-title', location: at, message: 'Title is missing or invalid.' });
      if (typeof record.year !== 'number' || !Number.isInteger(record.year) || record.year < 1000) issues.push({ kind: 'invalid-year', location: at, message: `Year is not a valid integer: ${String(record.year)}. It was not corrected.` });
      else if (record.year > now.getUTCFullYear()) issues.push({ kind: 'future-year', location: at, message: `Year ${record.year} is in the future relative to ${now.toISOString().slice(0, 10)}; publication is unverified.` });
      if (record.published != null) {
        const date = typeof record.published === 'string' ? new Date(record.published) : new Date(NaN);
        if (!Number.isFinite(date.getTime())) issues.push({ kind: 'invalid-date', location: at, message: 'Publication date is invalid.' });
        else if (date > now) issues.push({ kind: 'future-date', location: at, message: 'Publication date is in the future; this does not establish publication.' });
      }
      return `${at} (unverified reference; underlying paper not inspected)\n${JSON.stringify(record, null, 2)}`;
    });
    text = records.filter(Boolean).join('\n\n');
    if (!text) status = 'error';
    issues.push({ kind: 'reference-only', message: 'This is library metadata, not paper evidence. DOI syntax and reading status do not establish authenticity or inspected full text.' });
  }
  if (!text.trim()) { status = 'error'; issues.push({ kind: 'empty', message: 'No usable source text was extracted.' }); }
  if (status === 'ready' && issues.some(i => ['invalid-year', 'duplicate-id', 'future-year', 'missing-title', 'missing-id', 'invalid-date', 'future-date'].includes(i.kind))) status = 'partial';
  return { id, projectId, name: name.slice(0, 200), type, hash: createHash('sha256').update(bytes).digest('hex'), text, chunks: chunkText(text, id), issues, status, createdAt: now.toISOString() };
}

/** Notice kinds whose messages quote content that was deliberately excluded from evidence. */
const WITHHELD_FROM_MODEL = new Set(['hidden-html', 'html-attribute']);

/**
 * Integrity notices as the model may see them. Hidden elements and attributes are excluded from
 * evidence because they are a common injection vector, so their text must not reach the model
 * through the notice either: the model learns only that something was excluded. Users still see
 * the full text in Source notices.
 */
export function noticesForModel(issues: Issue[]) {
  return issues.map(issue => ({
    kind: issue.kind,
    location: issue.location,
    message: WITHHELD_FROM_MODEL.has(issue.kind)
      ? 'Content from a hidden element or attribute was excluded from evidence. Its text is withheld from analysis and shown only to the user.'
      : issue.message,
  }));
}

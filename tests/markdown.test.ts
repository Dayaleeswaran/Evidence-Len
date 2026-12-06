import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Markdown } from '../src/components/markdown';

const render = (text: string) => renderToStaticMarkup(createElement(Markdown, { text }));

test('library Markdown renders headings, lists, quotes, tables and inline styles', () => {
  const html = render('# Deadlines\n\n## literature review essay\n\n**CONFLICT**: 4 December · `2026-12-09`\n\n- stated by _TA_\n  > the portal closes\n\n> A quote\n\n| Claim | Verdict |\n| --- | --- |\n| Later starts \\| help | Mixed |\n\n---\n\nEnd.');
  // Library files render inside a card whose title is an h2, so the file's own headings start at h3.
  assert.match(html, /<h3>Deadlines<\/h3>/);
  assert.match(html, /<h4>literature review essay<\/h4>/);
  assert.match(html, /<strong>CONFLICT<\/strong>/);
  assert.match(html, /<code>2026-12-09<\/code>/);
  assert.match(html, /<li>stated by <em>TA<\/em>\nthe portal closes<\/li>/);
  assert.match(html, /<blockquote>A quote<\/blockquote>/);
  assert.match(html, /<th>Claim<\/th><th>Verdict<\/th>/);
  assert.match(html, /<td>Later starts \| help<\/td>/);
  assert.match(html, /<hr\/>/);
  assert.match(html, /<p>End.<\/p>/);
});

test('HTML and script in library text are shown as text, never as markup', () => {
  const html = render('# <img src=x onerror=alert(1)>\n\n<script>alert(1)</script>\n\n> <b>bold?</b>');
  assert.doesNotMatch(html, /<img|<script|<b>/);
  assert.match(html, /&lt;script&gt;/);
});

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { searchNews } from '../src/lib/akta';
const original = globalThis.fetch;
process.env.AKTA_API_KEY = 'dummy-akta-key';
after(() => { globalThis.fetch = original; });
test('news adapter sends only the explicit query to a fixed provider and labels provider fields', async () => {
  let calls = 0;
  globalThis.fetch = async (input, init) => {
    calls++; const url = new URL(String(input));
    assert.equal(url.origin, 'https://api.akta.pro'); assert.equal(url.pathname, '/api/v1/news/');
    assert.equal(url.searchParams.get('query'), 'education research tools'); assert.equal(url.searchParams.get('limit'), '5'); assert.equal(init?.redirect, 'error');
    return Response.json({ data: [{ id: 17, title: 'Reported study', url: 'javascript:alert(1)', publisher: null, published_date: null, ai_summary: 'Provider summary only.' }] });
  };
  const items = await searchNews('education research tools');
  assert.equal(calls, 1); assert.equal(items[0].url, ''); assert.equal(items[0].summary, 'Provider summary only.'); assert.equal(items[0].publisher, 'Not reported');
});
test('news API authentication errors stay explicit and produce no invented results', async () => {
  globalThis.fetch = async () => new Response('', { status: 401 });
  await assert.rejects(() => searchNews('test topic'), /HTTP 401/);
});

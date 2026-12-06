import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HttpError, RateLimiter, clientKey, limitHosted, LIMITS } from '../src/lib/rate-limit';
import { pageCsp, LOCKED_CSP } from '../src/lib/csp';

const rules = { ...LIMITS, analysis: { perClient: 2, total: 3 } };
const tooMany = (fn: () => void) => {
  try { fn(); } catch (error) { assert.ok(error instanceof HttpError); return error; }
  assert.fail('expected a 429');
};

test('each client gets its own hourly allowance, answered with 429 and Retry-After', () => {
  const limiter = new RateLimiter(rules, 60_000);
  limiter.take('analysis', 'a', 0);
  limiter.take('analysis', 'a', 1_000);
  const error = tooMany(() => limiter.take('analysis', 'a', 2_000));
  assert.equal(error.status, 429);
  assert.match(error.message, /Too many analyses from your connection/);
  assert.equal(error.headers['Retry-After'], '58');
  // Another client is unaffected, and the first one recovers once its oldest use leaves the window.
  limiter.take('analysis', 'b', 2_000);
  limiter.take('analysis', 'a', 60_001);
});

test('the whole deployment has a ceiling that many clients together cannot pass', () => {
  const limiter = new RateLimiter(rules, 60_000);
  limiter.take('analysis', 'a', 0);
  limiter.take('analysis', 'b', 0);
  limiter.take('analysis', 'c', 0);
  const error = tooMany(() => limiter.take('analysis', 'd', 0));
  assert.match(error.message, /on this demo/);
});

test('a refused request does not use up allowance, and actions are counted separately', () => {
  const limiter = new RateLimiter(rules, 60_000);
  limiter.take('analysis', 'a', 0);
  limiter.take('analysis', 'a', 0);
  for (let i = 0; i < 5; i++) tooMany(() => limiter.take('analysis', 'a', 10));
  limiter.take('analysis', 'b', 10);
  limiter.take('news-search', 'a', 10);
});

test('the client is the address the hosting proxy saw, not a forged earlier entry', () => {
  assert.equal(clientKey(new Headers({ 'x-forwarded-for': '6.6.6.6, 203.0.113.9' })), '203.0.113.9');
  assert.equal(clientKey(new Headers({ 'x-forwarded-for': '203.0.113.9' })), '203.0.113.9');
  assert.equal(clientKey(new Headers()), 'direct');
});

test('limits apply only to hosted deployments', () => {
  const limiter = new RateLimiter(rules, 60_000);
  for (let i = 0; i < 10; i++) limitHosted('analysis', new Headers(), {}, limiter);
  limitHosted('analysis', new Headers(), { EVIDENCELENS_HOSTED: '1' }, limiter);
  limitHosted('analysis', new Headers(), { EVIDENCELENS_HOSTED: '1' }, limiter);
  tooMany(() => limitHosted('analysis', new Headers(), { EVIDENCELENS_HOSTED: '1' }, limiter));
});

test('page scripts need the request nonce; no inline or eval in production', () => {
  const csp = pageCsp('abc123');
  const script = csp.split('; ').find(d => d.startsWith('script-src'))!;
  assert.equal(script, "script-src 'self' 'nonce-abc123' 'strict-dynamic'");
  assert.doesNotMatch(script, /unsafe-inline|unsafe-eval/);
  assert.match(csp, /frame-ancestors 'none'/);
  assert.match(csp, /object-src 'none'/);
  assert.doesNotMatch(csp, /upgrade-insecure-requests/);
  assert.match(pageCsp('n', { dev: true }), /'unsafe-eval'/);
  assert.match(pageCsp('n', { https: true }), /upgrade-insecure-requests/);
  assert.match(LOCKED_CSP, /^default-src 'none'/);
});

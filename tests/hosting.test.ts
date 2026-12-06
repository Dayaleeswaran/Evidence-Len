import { test } from 'node:test';
import assert from 'node:assert/strict';
import { accessDecision, checkRequestOrigin, hostedHostnames } from '../src/lib/hosting';

const local = {};
const hosted = { EVIDENCELENS_HOSTED: '1', RENDER_EXTERNAL_HOSTNAME: 'evidencelens.onrender.com', EVIDENCELENS_ACCESS_PASSWORD: 'judges-2026' };
const headers = (values: Record<string, string>) => new Headers(values);
const basic = (user: string, password: string) => `Basic ${Buffer.from(`${user}:${password}`).toString('base64')}`;

test('local mode accepts loopback only, exactly as before', () => {
  for (const host of ['localhost:3000', '127.0.0.1:3000', '[::1]:3000']) checkRequestOrigin(headers({ host }), local);
  checkRequestOrigin(headers({ host: '127.0.0.1:3000', origin: 'http://127.0.0.1:3000' }), local);
  assert.throws(() => checkRequestOrigin(headers({ host: 'evidencelens.onrender.com' }), local), /localhost requests only/);
  assert.throws(() => checkRequestOrigin(headers({ host: '127.0.0.1:3000', origin: 'https://untrusted.invalid' }), local), /Cross-origin/);
  assert.throws(() => checkRequestOrigin(headers({ host: '127.0.0.1:3000', 'sec-fetch-site': 'cross-site' }), local), /Cross-site/);
  assert.throws(() => checkRequestOrigin(headers({}), local), /Missing Host/);
  assert.throws(() => checkRequestOrigin(headers({ host: 'user:pw@127.0.0.1' }), local), /Invalid Host/);
});

test('a public hostname is only admitted when hosted mode is switched on', () => {
  assert.deepEqual(hostedHostnames(local), []);
  assert.deepEqual(hostedHostnames({ ...hosted, EVIDENCELENS_ALLOWED_HOSTS: ' Demo.Example.org ,' }), ['evidencelens.onrender.com', 'demo.example.org']);
  // Setting RENDER_EXTERNAL_HOSTNAME alone, without the explicit switch, must not open the app up.
  assert.deepEqual(hostedHostnames({ RENDER_EXTERNAL_HOSTNAME: 'evidencelens.onrender.com' }), []);
});

test('hosted mode admits its own HTTPS origin and still blocks other sites and DNS rebinding', () => {
  checkRequestOrigin(headers({ host: 'evidencelens.onrender.com', origin: 'https://evidencelens.onrender.com', 'x-forwarded-proto': 'https' }), hosted);
  checkRequestOrigin(headers({ host: 'evidencelens.onrender.com' }), hosted);
  checkRequestOrigin(headers({ host: '127.0.0.1:10000' }), hosted);
  assert.throws(() => checkRequestOrigin(headers({ host: 'attacker.example' }), hosted), /does not answer on that hostname/);
  assert.throws(() => checkRequestOrigin(headers({ host: 'evidencelens.onrender.com', origin: 'https://attacker.example' }), hosted), /Cross-origin/);
  assert.throws(() => checkRequestOrigin(headers({ host: 'evidencelens.onrender.com', origin: 'http://evidencelens.onrender.com' }), hosted), /Cross-origin/);
});

test('the access password gate is off locally and enforced when a hosted password is set', () => {
  assert.equal(accessDecision(null, local), 'allow');
  assert.equal(accessDecision(null, hosted), 'challenge');
  assert.equal(accessDecision(basic('judge', 'judges-2026'), hosted), 'allow');
  assert.equal(accessDecision(basic('', 'judges-2026'), hosted), 'allow');
  assert.equal(accessDecision(basic('judge', 'wrong-password'), hosted), 'challenge');
  assert.equal(accessDecision(basic('judge', 'judges-2026x'), hosted), 'challenge');
  assert.equal(accessDecision('Bearer judges-2026', hosted), 'challenge');
  assert.equal(accessDecision(`Basic ${Buffer.from('judges-2026').toString('base64')}`, hosted), 'challenge');
});

test('hosted mode without a password is open, and a too-short password refuses to serve', () => {
  const open = { EVIDENCELENS_HOSTED: '1', RENDER_EXTERNAL_HOSTNAME: 'evidencelens.onrender.com' };
  assert.equal(accessDecision(null, open), 'allow');
  assert.equal(accessDecision(null, { ...open, EVIDENCELENS_ACCESS_PASSWORD: '' }), 'allow');
  // An open demo still only answers on its own hostname and origin.
  assert.throws(() => checkRequestOrigin(headers({ host: 'attacker.example' }), open), /does not answer on that hostname/);
  assert.equal(accessDecision(basic('judge', 'short'), { ...hosted, EVIDENCELENS_ACCESS_PASSWORD: 'short' }), 'misconfigured');
});

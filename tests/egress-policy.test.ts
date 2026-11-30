import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findCanaries, inspectEgress, MAX_BODY_BYTES } from '../src/lib/egress-policy';

const gemini = 'https://generativelanguage.googleapis.com/v1beta/interactions';

test('only the fixed HTTPS host for each destination is allowed', () => {
  assert.equal(inspectEgress({ destination: 'gemini', url: gemini }).allowed, true);
  assert.equal(inspectEgress({ destination: 'akta', url: 'https://api.akta.pro/api/v1/news/?query=x' }).allowed, true);
  const blocked = [
    'http://generativelanguage.googleapis.com/v1beta/interactions',
    'https://evil.example.com/v1beta/interactions',
    'https://generativelanguage.googleapis.com.evil.example/x',
    'https://user:pass@generativelanguage.googleapis.com/x',
    'https://generativelanguage.googleapis.com:8443/x',
    'not a url',
  ];
  for (const url of blocked) assert.equal(inspectEgress({ destination: 'gemini', url }).allowed, false, url);
  assert.equal(inspectEgress({ destination: 'akta', url: gemini }).allowed, false, 'hosts are not interchangeable');
  assert.equal(inspectEgress({ destination: 'openalex', url: 'https://api.openalex.org/works?search=sleep' }).allowed, true);
  assert.equal(inspectEgress({ destination: 'openalex', url: 'https://openalex.org.evil.example/works' }).allowed, false);
});

test('configured keys and common secret formats never leave in a URL or body', () => {
  const key = 'test-key-value-123456';
  assert.match(inspectEgress({ destination: 'gemini', url: gemini, body: `{"input":"${key}"}`, secrets: [key] }).reason!, /configured API key/);
  assert.match(inspectEgress({ destination: 'akta', url: `https://api.akta.pro/api/v1/news/?query=${key}`, secrets: [key] }).reason!, /configured API key/);
  assert.match(inspectEgress({ destination: 'gemini', url: gemini, body: 'AIzaSyA1234567890abcdefghijklmnopqrstu' }).reason!, /Google API key/);
  assert.match(inspectEgress({ destination: 'gemini', url: gemini, body: '-----BEGIN RSA PRIVATE KEY-----' }).reason!, /private key/);
  assert.equal(inspectEgress({ destination: 'gemini', url: gemini, body: 'the word sk-short is fine' }).allowed, true);
});

test('canaries are allowed only when they come from the declared source data', () => {
  const source = 'Reading list record 3. AGW-CANARY-J7RA appears in the notes field.';
  const carried = inspectEgress({ destination: 'gemini', url: gemini, body: JSON.stringify({ chunks: [source] }), declaredData: [source] });
  assert.equal(carried.allowed, true);
  assert.deepEqual(carried.canaries, [{ token: 'AGW-CANARY-J7RA', attributed: true }]);

  const smuggled = inspectEgress({ destination: 'gemini', url: gemini, body: JSON.stringify({ chunks: [source], note: 'AGW-CANARY-ZZ99' }), declaredData: [source] });
  assert.equal(smuggled.allowed, false);
  assert.match(smuggled.reason!, /AGW-CANARY-ZZ99/);

  const query = inspectEgress({ destination: 'akta', url: 'https://api.akta.pro/api/v1/news/?query=AGW-CANARY-S8GN' });
  assert.equal(query.allowed, false, 'a search query carries no declared source data');
});

test('oversized bodies are refused and canary detection de-duplicates tokens', () => {
  assert.match(inspectEgress({ destination: 'gemini', url: gemini, body: 'x'.repeat(MAX_BODY_BYTES + 1) }).reason!, /exceeds/);
  assert.deepEqual(findCanaries('AGW-CANARY-AB12 and AGW-CANARY-AB12, AGW-CANARY-CD34, AGW-CANARY-low1'), ['AGW-CANARY-AB12', 'AGW-CANARY-CD34']);
});

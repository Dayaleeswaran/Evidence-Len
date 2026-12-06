import { test, expect } from '@playwright/test';
import { openDemo } from './demo';

test('pages run under a per-request script nonce with no policy violations', async ({ page, request }) => {
  const violations: string[] = [];
  page.on('console', message => { if (/Content Security Policy|Refused to (execute|load)/i.test(message.text())) violations.push(message.text()); });

  const first = (await request.get('/')).headers()['content-security-policy'];
  const second = (await request.get('/')).headers()['content-security-policy'];
  const nonce = (csp: string) => /'nonce-([^']+)'/.exec(csp)?.[1];
  expect(nonce(first)).toBeTruthy();
  expect(nonce(first)).not.toBe(nonce(second));
  expect(first).not.toMatch(/script-src[^;]*'unsafe-inline'/);

  // The app must still hydrate and work under the policy.
  await openDemo(page);
  await page.getByRole('tab', { name: 'Activity' }).click();
  await expect(page.getByText('synthetic fixture loaded', { exact: true })).toBeVisible();
  expect(violations).toEqual([]);
});

test('API responses carry a locked policy and hardening headers', async ({ request }) => {
  const headers = (await request.get('/api/config')).headers();
  expect(headers['content-security-policy']).toMatch(/^default-src 'none'/);
  expect(headers['x-content-type-options']).toBe('nosniff');
  expect(headers['cross-origin-opener-policy']).toBe('same-origin');
  expect(headers['permissions-policy']).toContain('camera=()');
  expect(headers['x-powered-by']).toBeUndefined();
});

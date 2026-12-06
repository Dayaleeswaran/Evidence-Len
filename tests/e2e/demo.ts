import { expect, type Page } from '@playwright/test';

/**
 * Creates a synthetic demo project through the API and opens it. It does not use the welcome screen's
 * "Try a demo" button: that screen only shows until the last project finishes loading, which in a
 * production build can happen before a test could click it.
 */
export async function openDemo(page: Page) {
  const created = await page.request.post('/api/demo', { headers: { origin: 'http://127.0.0.1:3000' } });
  expect(created.status()).toBe(201);
  const { id } = await created.json() as { id: string };
  // The workspace reopens the project remembered in localStorage.
  await page.addInitScript(project => { try { localStorage.setItem('evidencelens-project', project); } catch { /* ignore */ } }, id);
  const loaded = page.waitForResponse(r => new URL(r.url()).pathname === `/api/projects/${id}` && r.request().method() === 'GET');
  await page.goto('/');
  await loaded;
  await expect(page.getByText('Synthetic demo.', { exact: true })).toBeVisible({ timeout: 20000 });
  return id;
}

/**
 * Shows the first-run welcome screen regardless of existing local data, by answering the project list
 * with an empty array. Everything else, including creating and opening projects, uses the real API.
 */
export async function showWelcome(page: Page) {
  await page.route(url => url.pathname === '/api/projects', route => route.request().method() === 'GET' ? route.fulfill({ json: [] }) : route.fallback());
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Try a demo' })).toBeVisible();
}

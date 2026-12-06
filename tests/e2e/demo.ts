import { expect, type Page } from '@playwright/test';

/**
 * Creates the synthetic demo project and waits until that new project, not an older demo
 * restored at start-up, is loaded on screen.
 */
export async function openDemo(page: Page) {
  const loaded: string[] = [];
  page.on('response', response => { if (response.request().method() === 'GET') loaded.push(new URL(response.url()).pathname); });
  const created = page.waitForResponse(r => r.url().endsWith('/api/demo') && r.request().method() === 'POST');
  await page.getByRole('button', { name: 'Try a demo' }).click();
  const response = await created;
  expect(response.status()).toBe(201);
  const { id } = await response.json() as { id: string };
  await expect.poll(() => loaded.includes(`/api/projects/${id}`), { timeout: 20000 }).toBe(true);
  await expect(page.getByText('Synthetic demo.', { exact: true })).toBeVisible({ timeout: 20000 });
}

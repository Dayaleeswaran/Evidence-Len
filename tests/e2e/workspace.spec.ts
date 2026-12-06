import { test, expect } from '@playwright/test';
import { openDemo, showWelcome } from './demo';
test('the welcome screen creates and opens the synthetic demo', async ({ page }) => {
  await showWelcome(page);
  const created = page.waitForResponse(r => r.url().endsWith('/api/demo') && r.request().method() === 'POST');
  await page.getByRole('button', { name: 'Try a demo' }).click();
  const { id } = await (await created).json() as { id: string };
  await page.waitForResponse(r => new URL(r.url()).pathname === `/api/projects/${id}`);
  await expect(page.getByText('Synthetic demo.', { exact: true })).toBeVisible();
});
test('synthetic report has working citations and exports', async ({ page }) => {
  await openDemo(page);
  await page.getByRole('button', { name: 'Inspect citation 1', exact: true }).first().click();
  const viewer = page.getByRole('dialog', { name: /pilot-study/ });
  await expect(viewer.locator('.source-text mark')).toContainText('Mean examination scores changed from 68 to 69');
  await page.keyboard.press('Escape');
  await expect(viewer).toHaveCount(0);
  const download = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Report', exact: true }).click();
  expect((await download).suggestedFilename()).toMatch(/evidencelens-.*\.md$/);
  await page.getByRole('tab', { name: 'Activity' }).click();
  await expect(page.getByText('synthetic fixture loaded', { exact: true })).toBeVisible();
});
test('new project accepts UTF-8 source uploads', async ({ page }) => {
  await page.goto('/'); await page.getByRole('button', { name: 'New project', exact: true }).click();
  await page.getByLabel('Project title').fill('Browser verification');
  await page.getByLabel('Research question or claim').fill('What does the source report?');
  await page.getByRole('button', { name: 'Create research project' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.locator('input[type=file]').setInputFiles({ name: 'browser-source.md', mimeType: 'text/markdown', buffer: Buffer.from('# Study\nThis fictional study reports 14 participants.') });
  await expect(page.getByText('Added 1 source.')).toBeVisible();
  await expect(page.locator('.source-item').filter({ hasText: 'browser-source.md' })).toBeVisible();
  await page.getByRole('button', { name: 'View browser-source.md' }).click();
  await expect(page.locator('.source-text')).toContainText('14 participants');
  await page.getByRole('button', { name: 'Close source viewer' }).click();
  await page.reload();
  await page.getByRole('button', { name: 'View browser-source.md' }).click();
  await expect(page.locator('.source-text')).toContainText('14 participants');
});
test('API rejects foreign origins and keeps missing-provider failures explicit', async ({ request }) => {
  const denied = await request.post('/api/projects', { headers: { Origin: 'https://untrusted.invalid' }, data: { title: 'Blocked', question: 'Should this be created?' } });
  expect(denied.status()).toBe(400); expect((await denied.json()).error).toContain('Cross-origin');
  const settings = await (await request.get('/api/config')).json();
  if (!settings.gemini) {
    const project = await (await request.post('/api/projects', { data: { title: 'Missing provider check', question: 'Does the input support the claim?' } })).json();
    const response = await request.post(`/api/projects/${project.id}/runs`, { data: {} });
    expect(response.status()).toBe(400); expect((await response.json()).error).toContain('GEMINI_API_KEY');
  }
});
test('new project dialog offers example questions and closes with Escape', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'New project', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Start with a clear question' });
  await dialog.getByRole('button', { name: 'School start times' }).click();
  await expect(dialog.getByLabel('Research question or claim')).toHaveValue(/later school start times/i);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
});
test('the Library tab explains that nothing is filed before the first analysis', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'New project', exact: true }).click();
  await page.getByLabel('Project title').fill('Library check');
  await page.getByLabel('Research question or claim').fill('What does the library show before any run?');
  await page.getByRole('button', { name: 'Create research project' }).click();
  await page.getByRole('tab', { name: 'Library' }).click();
  await expect(page.getByText('Nothing filed yet')).toBeVisible();
});

import { test, expect } from '@playwright/test';

// The kill switch is stored with the app's data, so a pause left over from manual use would leak into
// these tests. Start each one from a running agent.
test.beforeEach(async ({ request }) => {
  const response = await request.post('/api/agent/resume', { headers: { origin: 'http://127.0.0.1:3000' } });
  expect(response.ok()).toBe(true);
  expect((await response.json()).paused).toBe(false);
});

test('autopilot turns on a watch folder and the kill switch pauses and resumes the agent', async ({ page, request }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'New project', exact: true }).click();
  await page.getByLabel('Project title').fill('Autopilot verification');
  await page.getByLabel('Research question or claim').fill('Does the agent watch this folder?');
  await page.getByRole('button', { name: 'Create research project' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await page.getByRole('tab', { name: 'Autopilot' }).click();
  const panel = page.getByRole('region', { name: 'Autonomous agent' });
  const feed = page.getByRole('list', { name: 'Agent decisions' });
  await expect(panel.getByText('Off', { exact: true })).toBeVisible();
  await panel.getByRole('button', { name: 'Watch a folder' }).click();
  await expect(panel.getByText('Watching', { exact: true })).toBeVisible();
  await expect(panel.locator('.watch-path code')).toContainText('autopilot-verification-');
  await expect(feed.getByText('Watch folder turned on').first()).toBeVisible();

  await panel.getByRole('button', { name: 'Kill switch' }).click();
  await expect(panel.getByText('Paused', { exact: true })).toBeVisible();
  await expect(feed.getByText('Kill switch: agent paused').first()).toBeVisible();
  await expect(page.getByText('Agent paused', { exact: true })).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Check now' })).toBeDisabled();
  expect((await (await request.get('/api/agent')).json()).paused).toBe(true);

  await panel.getByRole('button', { name: 'Resume agent' }).click();
  await expect(panel.getByText('Watching', { exact: true })).toBeVisible();
  await panel.getByRole('button', { name: 'Stop watching' }).click();
  await expect(panel.getByText('Off', { exact: true })).toBeVisible();
});

test('the sidebar kill switch stops and resumes the agent from any page', async ({ page }) => {
  await page.goto('/');
  const sidebar = page.getByRole('complementary', { name: 'Projects and settings' });
  await sidebar.getByRole('button', { name: 'Stop all' }).click();
  await expect(sidebar.getByText('Agent paused', { exact: true })).toBeVisible();
  await expect(page.getByText('Agent stopped. Active runs were cancelled.')).toBeVisible();
  await sidebar.getByRole('button', { name: 'Resume' }).click();
  await expect(sidebar.getByText('Agent ready', { exact: true })).toBeVisible();
});

test('agent research is off by default and can be switched on and off per project', async ({ page, request }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'New project', exact: true }).click();
  await page.getByLabel('Project title').fill('Research toggle');
  await page.getByLabel('Research question or claim').fill('Do later school start times improve achievement?');
  await page.getByRole('button', { name: 'Create research project' }).click();
  await page.getByRole('tab', { name: 'Autopilot' }).click();

  const card = page.getByRole('region', { name: 'Agent research' });
  const toggle = card.getByRole('switch');
  await expect(card.getByText('Off', { exact: true })).toBeVisible();
  await expect(toggle).toHaveAttribute('aria-checked', 'false');
  const projectId = (await (await request.get('/api/projects')).json())[0].id;
  if (!(await (await request.get(`/api/projects/${projectId}/research`)).json()).providerConfigured) {
    await expect(toggle).toBeDisabled();
    await expect(card.getByText(/Add AKTA_API_KEY/)).toBeVisible();
    return;
  }
  await toggle.click();
  await expect(card.getByText('On', { exact: true })).toBeVisible();
  await expect(page.getByText('Agent research turned on for this project.')).toBeVisible();
  expect((await (await request.get(`/api/projects/${projectId}/research`)).json()).enabled).toBe(true);
  await toggle.click();
  await expect(card.getByText('Off', { exact: true })).toBeVisible();
});

test('files sent from the browser reach the agent, which files them on its own', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'New project', exact: true }).click();
  await page.getByLabel('Project title').fill('Browser inbox');
  await page.getByLabel('Research question or claim').fill('Does the agent pick up files sent from the page?');
  await page.getByRole('button', { name: 'Create research project' }).click();
  await page.getByRole('tab', { name: 'Autopilot' }).click();

  const panel = page.getByRole('region', { name: 'Autonomous agent' });
  const feed = page.getByRole('list', { name: 'Agent decisions' });
  await panel.locator('input[type=file]').setInputFiles({ name: 'inbox note.md', mimeType: 'text/markdown', buffer: Buffer.from('# Note\nTwelve students took part.') });
  await expect(panel.getByRole('status')).toContainText('inbox_note.md sent to the agent');
  await expect(panel.getByText('Watching', { exact: true })).toBeVisible();
  await expect(feed.getByText('File received from the browser').first()).toBeVisible();
  // The agent, not the upload, adds the source: it appears once the loop has checked the folder.
  await expect(feed.getByText('New source filed').first()).toBeVisible({ timeout: 20_000 });
});

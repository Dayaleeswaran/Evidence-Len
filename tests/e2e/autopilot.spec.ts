import { test, expect } from '@playwright/test';

test('autopilot turns on a watch folder and the kill switch pauses and resumes the agent', async ({ page, request }) => {
  await page.goto('/');
  await page.locator('.heading-actions').getByRole('button', { name: 'New project', exact: true }).click();
  await page.getByLabel('Project title').fill('Autopilot verification');
  await page.getByLabel('Research question or claim').fill('Does the agent watch this folder?');
  await page.getByRole('button', { name: 'Create research project' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  const panel = page.getByRole('region', { name: 'Autonomous agent' });
  await expect(panel.getByText('Off', { exact: true })).toBeVisible();
  await panel.getByRole('button', { name: 'Watch a folder' }).click();
  await expect(panel.getByText('Watching', { exact: true })).toBeVisible();
  await expect(panel.locator('.watch-path code')).toContainText('autopilot-verification-');
  await expect(panel.getByText('Watch folder turned on')).toBeVisible();

  await panel.getByRole('button', { name: 'Kill switch' }).click();
  await expect(panel.getByText('Paused', { exact: true })).toBeVisible();
  await expect(panel.getByText('Kill switch: agent paused')).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Check now' })).toBeDisabled();
  expect((await (await request.get('/api/agent')).json()).paused).toBe(true);

  await panel.getByRole('button', { name: 'Resume agent' }).click();
  await expect(panel.getByText('Watching', { exact: true })).toBeVisible();
  await panel.getByRole('button', { name: 'Stop watching' }).click();
  await expect(panel.getByText('Off', { exact: true })).toBeVisible();
});

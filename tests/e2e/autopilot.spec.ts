import { test, expect } from '@playwright/test';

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
  await expect(feed.getByText('Watch folder turned on')).toBeVisible();

  await panel.getByRole('button', { name: 'Kill switch' }).click();
  await expect(panel.getByText('Paused', { exact: true })).toBeVisible();
  await expect(feed.getByText('Kill switch: agent paused')).toBeVisible();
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

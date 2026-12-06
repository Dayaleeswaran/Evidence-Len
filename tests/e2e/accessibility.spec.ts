import { test, expect } from '@playwright/test';
import { openDemo } from './demo';

test('dialogs take focus, keep Tab inside, and hand focus back on Escape', async ({ page }) => {
  await page.goto('/');
  const opener = page.getByRole('button', { name: 'New project', exact: true });
  await opener.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  expect(await dialog.evaluate(el => el.contains(document.activeElement))).toBe(true);
  // Cycle well past the number of controls in both directions: focus must never leave the dialog.
  for (let i = 0; i < 12; i++) await page.keyboard.press('Tab');
  expect(await dialog.evaluate(el => el.contains(document.activeElement))).toBe(true);
  for (let i = 0; i < 12; i++) await page.keyboard.press('Shift+Tab');
  expect(await dialog.evaluate(el => el.contains(document.activeElement))).toBe(true);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(opener).toBeFocused();
});

test('project tabs follow the ARIA tabs pattern with arrow keys', async ({ page }) => {
  await page.goto('/');
  await openDemo(page);
  const tabs = page.getByRole('tab');
  const first = tabs.first();
  await first.click();
  await expect(first).toHaveAttribute('aria-selected', 'true');
  // Only the selected tab is in the Tab order, and the panel is labelled by it.
  await expect(page.locator('[role=tab][tabindex="0"]')).toHaveCount(1);
  const panel = page.getByRole('tabpanel');
  await expect(panel).toHaveAttribute('aria-labelledby', (await first.getAttribute('id'))!);

  await page.keyboard.press('ArrowRight');
  const second = tabs.nth(1);
  await expect(second).toBeFocused();
  await expect(second).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('ArrowLeft');
  await expect(first).toBeFocused();
  await page.keyboard.press('End');
  await expect(tabs.last()).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('ArrowRight');
  await expect(first).toHaveAttribute('aria-selected', 'true');
});

test('the source viewer traps focus and closes with Escape', async ({ page }) => {
  await page.goto('/');
  await openDemo(page);
  await page.getByRole('button', { name: 'Inspect citation 1', exact: true }).first().click();
  const viewer = page.getByRole('dialog', { name: /pilot-study/ });
  await expect(page.getByRole('button', { name: 'Close source viewer' })).toBeFocused();
  for (let i = 0; i < 6; i++) await page.keyboard.press('Tab');
  expect(await viewer.evaluate(el => el.contains(document.activeElement))).toBe(true);
  await page.keyboard.press('Escape');
  await expect(viewer).toHaveCount(0);
});

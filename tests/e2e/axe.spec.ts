import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { openDemo, showWelcome } from './demo';

/** Runs an automated WCAG 2.1 A and AA audit of what is on screen and lists every violation found. */
async function audit(page: Page, view: string) {
  // Audit the resting state: a dialog measured mid fade-in reports false contrast failures. Endless
  // animations such as spinners never finish, so only finite ones are awaited.
  await page.waitForFunction(() => document.getAnimations().filter(a => a.effect?.getTiming().iterations !== Infinity).every(a => a.playState === 'finished'));
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice']).analyze();
  const report = violations.map(v => `${view}: [${v.impact}] ${v.id} - ${v.help}\n  ${v.nodes.slice(0, 5).map(n => n.target.join(' ')).join('\n  ')}`);
  expect(report, report.join('\n')).toEqual([]);
}

test('the welcome screen and new project dialog meet WCAG 2.1 AA', async ({ page }) => {
  await showWelcome(page);
  await audit(page, 'welcome');
  await page.getByRole('button', { name: 'New project', exact: true }).first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await audit(page, 'new project dialog');
});

test('every project tab meets WCAG 2.1 AA', async ({ page }) => {
  await openDemo(page);
  for (const name of ['Results', 'Sources', 'Autopilot', 'Library', 'Activity']) {
    const tab = page.getByRole('tab', { name: new RegExp(`^${name}`) });
    await tab.click();
    await expect(tab).toHaveAttribute('aria-selected', 'true');
    await page.waitForLoadState('networkidle');
    await audit(page, `${name} tab`);
  }
});

test('the source viewer and settings dialog meet WCAG 2.1 AA', async ({ page }) => {
  await openDemo(page);
  await page.getByRole('button', { name: 'Inspect citation 1', exact: true }).first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await audit(page, 'source viewer');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: /settings/i }).first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await audit(page, 'settings dialog');
});

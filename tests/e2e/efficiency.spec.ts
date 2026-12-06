import { test, expect, type Page } from '@playwright/test';
import { openDemo } from './demo';

async function setHidden(page: Page, hidden: boolean) {
  await page.evaluate(value => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => value });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
}

test('a hidden tab stops polling the server and refreshes as soon as it is shown again', async ({ page }) => {
  await openDemo(page);
  const polls: number[] = [];
  page.on('request', request => { if (new URL(request.url()).pathname === '/api/agent') polls.push(Date.now()); });

  // The agent panel normally polls every 3 seconds.
  await expect.poll(() => polls.length, { timeout: 8000 }).toBeGreaterThan(0);

  await setHidden(page, true);
  const hiddenAt = Date.now();
  await page.waitForTimeout(7000);
  expect(polls.filter(time => time > hiddenAt + 200)).toEqual([]);

  const shownAt = Date.now();
  await setHidden(page, false);
  await expect.poll(() => polls.filter(time => time >= shownAt).length, { timeout: 1500 }).toBeGreaterThan(0);
});

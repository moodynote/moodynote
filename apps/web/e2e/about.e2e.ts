import type { CDPSession, Locator } from '@playwright/test';
import { expect, ensureOnApp, test } from './support';

const PAST_CLOSE_DELAY_MS = 400;

const centreOf = async (locator: Locator) => {
  const box = await locator.boundingBox();
  if (box === null) throw new Error('not laid out');
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};

const tap = async (cdp: CDPSession, at: { x: number; y: number }) => {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
};

test.describe("a title's line", () => {
  test('shows under the pointer, is kept by a press, and comes to the keyboard', async ({
    page,
  }) => {
    await ensureOnApp(page);
    await page.goto('/account');
    const mark = page.getByRole('button', { name: 'About Password' });
    const line = page.getByRole('tooltip').filter({ hasText: 'signs out your other sessions' });
    await expect(mark).toBeVisible();
    await expect(line).toBeHidden();

    await mark.hover();
    await expect(line).toBeVisible();
    await line.hover();
    await page.waitForTimeout(PAST_CLOSE_DELAY_MS);
    await expect(line).toBeVisible();
    await page.mouse.move(5, 5);
    await expect(line).toBeHidden();

    await mark.hover();
    await expect(line).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(line).toBeHidden();
    await page.mouse.move(5, 5);

    await mark.click();
    await page.mouse.move(5, 5);
    await page.waitForTimeout(PAST_CLOSE_DELAY_MS);
    await expect(line).toBeVisible();
    await page.getByRole('heading', { level: 1, name: 'Profile' }).click();
    await expect(line).toBeHidden();

    await mark.focus();
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
    await expect(mark).toBeFocused();
    await expect(line).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(line).toBeHidden();
  });

  test.describe('under a finger', () => {
    test.skip(({ browserName }) => browserName !== 'chromium', 'touch is driven through Chromium');

    test('opens at a tap, whole on a phone, and goes at a tap elsewhere', async ({ page }) => {
      const phone = { width: 390, height: 844 };
      await page.setViewportSize(phone);
      await ensureOnApp(page);
      await page.goto('/account');
      const title = page.getByText('Password', { exact: true });
      const mark = page.getByRole('button', { name: 'About Password' });
      const line = page.getByRole('tooltip').filter({ hasText: 'signs out your other sessions' });
      await mark.evaluate((node) => node.scrollIntoView({ block: 'end' }));
      const cdp = await page.context().newCDPSession(page);

      await tap(cdp, await centreOf(mark));
      await expect(line).toBeVisible();
      await expect
        .poll(async () => {
          const box = await line.boundingBox();
          if (box === null) return false;
          const fitsAcross = box.x >= 0 && box.x + box.width <= phone.width;
          return fitsAcross && box.y >= 0 && box.y + box.height <= phone.height;
        })
        .toBe(true);

      await tap(cdp, await centreOf(line));
      await page.waitForTimeout(PAST_CLOSE_DELAY_MS);
      await expect(line).toBeVisible();

      await tap(cdp, await centreOf(title));
      await expect(line).toBeHidden();
    });
  });
});

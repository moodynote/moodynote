import type { Page } from '@playwright/test';
import { expect, openCanvas, test } from './support';

const readViewTransform = (page: Page) =>
  page.evaluate(() => {
    const cardLayer = [...document.querySelectorAll<HTMLElement>('.canvas-surface *')].find(
      (node) => node.style.transform.includes('scale('),
    );
    return cardLayer?.style.transform ?? 'none';
  });

test.describe('the chrome over the board', () => {
  test('a menu closed with a click leaves Space to the board, instead of opening again', async ({
    page,
  }) => {
    await openCanvas(page);
    const switcher = page.getByRole('button', { name: /^Workspace:/ });
    await switcher.click();
    await expect(page.getByRole('menu')).toBeVisible();

    const surface = await page.locator('.canvas-surface').boundingBox();
    if (surface === null) throw new Error('the canvas surface is not laid out');
    await page.mouse.click(surface.x + surface.width / 2, surface.y + surface.height - 60);
    await expect(page.getByRole('menu')).toHaveCount(0);

    await page.keyboard.down('Space');
    await page.keyboard.up('Space');
    await expect(page.getByRole('menu')).toHaveCount(0);
  });

  test('the wheel over a panel scrolls the panel, and leaves the board where it is', async ({
    page,
  }) => {
    await openCanvas(page);
    await page.getByRole('button', { name: 'History', exact: true }).click();
    const panel = page.getByRole('complementary', { name: 'History' });
    await expect(panel).toBeVisible();

    const before = await readViewTransform(page);
    const box = await panel.boundingBox();
    if (box === null) throw new Error('the panel is not laid out');
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.wheel(0, 400);
    await expect.poll(() => readViewTransform(page)).toBe(before);

    await page.getByRole('button', { name: 'History', exact: true }).click();
  });
});

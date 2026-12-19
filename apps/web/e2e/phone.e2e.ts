import type { Page } from '@playwright/test';
import { expect, openCanvas, test } from './support';

const PHONE = { width: 360, height: 740 };
const DESKTOP = { width: 1280, height: 720 };

const openOnPhone = async (page: Page) => {
  await openCanvas(page);
  await page.setViewportSize(PHONE);
};

const sheetOf = (page: Page, name: string) => page.getByRole('dialog', { name, exact: true });

test.describe('the board menu on a phone', () => {
  test.afterEach(async ({ page }) => {
    await page.setViewportSize(DESKTOP);
  });

  test('reaches what the bar has no room for', async ({ page }) => {
    await openOnPhone(page);
    const menu = sheetOf(page, 'Board menu');
    const openMenu = () => page.getByRole('button', { name: 'Board menu' }).click();

    await openMenu();
    const minimap = menu.getByRole('switch', { name: 'Minimap' });
    const wasShown = (await minimap.getAttribute('aria-checked')) === 'true';
    await minimap.click();
    await expect(minimap).toHaveAttribute('aria-checked', String(!wasShown));
    await minimap.click();
    await menu.getByRole('button', { name: 'Zoom in' }).click();
    await expect(menu.getByTitle('Back to 100%')).toHaveText('125%');
    await menu.getByTitle('Back to 100%').click();
    await expect(menu.getByTitle('Back to 100%')).toHaveText('100%');

    await menu.getByRole('button', { name: 'Export' }).click();
    await expect(menu.getByRole('button', { name: 'PNG' })).toBeVisible();
    await menu.getByRole('button', { name: 'Back' }).click();

    await menu.getByRole('button', { name: 'Share' }).click();
    await expect(menu).toBeHidden();
    await expect(sheetOf(page, 'Share')).toBeVisible();
    await page.keyboard.press('Escape');

    for (const name of ['History', 'Trash']) {
      await openMenu();
      await menu.getByRole('button', { name, exact: true }).click();
      await expect(menu).toBeHidden();
      await expect(page.getByRole('heading', { name, exact: true })).toBeInViewport({ ratio: 1 });
      await page.getByRole('button', { name: 'Close', exact: true }).click();
      await expect(page.getByRole('heading', { name, exact: true })).toBeHidden();
    }
  });
});

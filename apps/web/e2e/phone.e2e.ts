import type { Page } from '@playwright/test';
import { expect, openCanvas, test, waitUntilSaved } from './support';

const PHONE = { width: 360, height: 740 };
const DESKTOP = { width: 1280, height: 720 };

const openOnPhone = async (page: Page) => {
  await openCanvas(page);
  await page.setViewportSize(PHONE);
};

const pageWidth = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth);

const sheetOf = (page: Page, name: string) => page.getByRole('dialog', { name, exact: true });

const foot = (page: Page, name: string) => page.getByRole('group', { name, exact: true });

test.describe('the foot of the board on a phone', () => {
  test.afterEach(async ({ page }) => {
    await page.setViewportSize(DESKTOP);
  });

  test('keeps five tools in reach, and the others in a sheet', async ({ page }) => {
    await openOnPhone(page);
    const tools = foot(page, 'Tools');
    for (const name of ['Add note', 'Add image', 'Add board', 'Draw', 'Tools']) {
      await expect(tools.getByRole('button', { name, exact: true })).toBeInViewport({ ratio: 1 });
    }
    expect(await pageWidth(page)).toBeLessThanOrEqual(PHONE.width);

    await tools.getByRole('button', { name: 'Tools' }).click();
    const sheet = sheetOf(page, 'Tools');
    for (const name of ['Add link', 'Add file', 'Add frame', 'Add swatch', 'Stamp', 'Laser']) {
      await expect(sheet.getByRole('button', { name, exact: true })).toBeInViewport({ ratio: 1 });
    }
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();

    await tools.getByRole('button', { name: 'Tools' }).click();
    await sheet.getByRole('button', { name: 'Add swatch' }).click();
    await expect(sheet).toBeHidden();
    const swatch = page.locator('[data-element-type="color_swatch"]');
    await expect(swatch).toHaveCount(1);
    await page.keyboard.press('Delete');
    await expect(swatch).toHaveCount(0);
    await waitUntilSaved(page);
  });

  test('gives its place to the tool in hand, until it is put down', async ({ page }) => {
    await openOnPhone(page);
    const surface = page.locator('[data-tool]');
    await foot(page, 'Tools').getByRole('button', { name: 'Draw' }).click();
    const drawing = foot(page, 'Draw');
    for (const name of ['Pen', 'Marker', 'Highlighter', 'Eraser', 'Done']) {
      await expect(drawing.getByRole('button', { name })).toBeInViewport({ ratio: 1 });
    }
    await expect(foot(page, 'Tools')).toBeHidden();
    expect(await pageWidth(page)).toBeLessThanOrEqual(PHONE.width);

    await drawing.getByRole('button', { name: 'Marker' }).click();
    await expect(surface).toHaveAttribute('data-tool', 'marker');
    await drawing.getByRole('button', { name: 'Done' }).click();
    await expect(surface).toHaveAttribute('data-tool', 'select');
    await expect(foot(page, 'Tools')).toBeVisible();
  });
});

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

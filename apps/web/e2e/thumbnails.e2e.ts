import type { Page } from '@playwright/test';
import { expect, openCanvas, waitUntilSaved, test, typeInNote } from './support';

const TITLE_PREFIX = 'Pictured';

const removeSpecBoards = (page: Page): Promise<void> =>
  page.evaluate(async (prefix) => {
    const refreshed = await fetch('/api/auth/refresh', { method: 'POST' });
    if (!refreshed.ok) return;
    const { accessToken } = (await refreshed.json()) as { accessToken: string };
    const headers = { authorization: `Bearer ${accessToken}` };
    const workspaces = (await (await fetch('/api/workspaces', { headers })).json()) as {
      id: string;
      name: string;
    }[];
    const smoke = workspaces.find((workspace) => workspace.name === 'Smoke');
    if (smoke === undefined) return;
    const boards = (await (
      await fetch(`/api/boards?workspaceId=${smoke.id}`, { headers })
    ).json()) as { id: string; title: string }[];
    for (const board of boards.filter((entry) => entry.title.startsWith(prefix))) {
      await fetch(`/api/boards/${board.id}`, { method: 'DELETE', headers });
    }
  }, TITLE_PREFIX);

test.describe('a portal shows its board', () => {
  test.afterEach(async ({ page }) => removeSpecBoards(page));

  test('a board left changed is pictured on its portal, in the theme it is looked at in', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await openCanvas(page);
    const title = `${TITLE_PREFIX} ${String(Date.now())}`;
    await page.getByRole('button', { name: 'Add board' }).click();
    await page.getByLabel('Board title').fill(title);
    await page.getByRole('button', { name: 'Create', exact: true }).click();

    const portal = page.locator('[data-element-type="container"]').filter({ hasText: title });
    await expect(portal).toBeVisible();
    expect(
      await portal.evaluate((node) => [
        (node as HTMLElement).offsetWidth,
        (node as HTMLElement).offsetHeight,
      ]),
    ).toEqual([200, 150]);
    await expect(portal.locator('img')).toHaveCount(0);
    await waitUntilSaved(page);

    await portal.dblclick();
    await expect(page.getByText('Opening the board…')).toHaveCount(0);
    await page.getByRole('button', { name: 'Add note' }).click();
    await expect(page.locator('[contenteditable="true"]')).toBeFocused();
    await typeInNote(page, 'Seen from above');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await waitUntilSaved(page);

    await page
      .locator('header')
      .getByRole('navigation', { name: 'Path' })
      .getByRole('link', { name: 'Smoke' })
      .click();
    const picture = portal.locator('img');
    await expect(picture).toBeVisible({ timeout: 30_000 });
    await expect(picture).toHaveAttribute('src', /\/thumbnail\/light\?v=\d+/);

    await expect
      .poll(() => picture.evaluate((node: HTMLImageElement) => node.complete && node.naturalWidth))
      .toBe(400);
    const pixels = await picture.evaluate((node: HTMLImageElement) => {
      const canvas = document.createElement('canvas');
      canvas.width = node.naturalWidth;
      canvas.height = node.naturalHeight;
      const context = canvas.getContext('2d');
      if (context === null) throw new Error('no canvas');
      context.drawImage(node, 0, 0);
      const rgbaValues = context.getImageData(0, 0, canvas.width, canvas.height).data;
      let opaque = 0;
      let clear = 0;
      for (let alphaIndex = 3; alphaIndex < rgbaValues.length; alphaIndex += 4) {
        if (rgbaValues[alphaIndex] === 255) opaque += 1;
        else if (rgbaValues[alphaIndex] === 0) clear += 1;
      }
      return { height: canvas.height, opaque, clear };
    });
    expect(pixels.height).toBe(224);
    expect(pixels.opaque).toBeGreaterThan(5000);
    expect(pixels.clear).toBeGreaterThan(5000);

    await page.evaluate(() => {
      document.documentElement.dataset.theme = 'dark';
    });
    await expect(picture).toHaveAttribute('src', /\/thumbnail\/dark\?v=\d+/);
    await expect
      .poll(() => picture.evaluate((node: HTMLImageElement) => node.complete && node.naturalWidth))
      .toBe(400);
    await page.evaluate(() => {
      document.documentElement.dataset.theme = 'light';
    });
    await waitUntilSaved(page);
  });
});

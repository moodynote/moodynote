import type { Page } from '@playwright/test';
import { expect, openCanvas, test } from './support';

const openSwitcher = async (page: Page) => {
  await page.getByRole('button', { name: /^Workspace:/ }).click();
  const menu = page.getByRole('menu');
  await expect(menu).toBeVisible();
  return menu;
};

test.describe('favourites and recents', () => {
  test.afterEach(async ({ page }) => {
    await page.unrouteAll({ behavior: 'ignoreErrors' });
  });

  test('a workspace starred from its canvas stands first among the workspaces, said once', async ({
    page,
  }) => {
    await openCanvas(page);
    const star = page.getByRole('button', { name: 'Add to favourites' });
    const unstar = page.getByRole('button', { name: 'Remove from favourites' });
    await expect(star.or(unstar)).toBeVisible();
    if (await unstar.isVisible()) await unstar.click();
    await expect(star).toHaveAttribute('aria-pressed', 'false');

    await star.click();
    await expect(unstar).toHaveAttribute('aria-pressed', 'true');

    let menu = await openSwitcher(page);
    const firstWorkspace = menu
      .getByRole('group', { name: 'Workspaces' })
      .getByRole('menuitemradio')
      .first();
    await expect(firstWorkspace).toHaveAccessibleName(/^Smoke\b/);
    await expect(firstWorkspace).toBeChecked();
    await expect(firstWorkspace.getByRole('img', { name: 'Favourite' })).toBeVisible();
    await expect(menu.getByRole('menuitem', { name: /^Smoke$/ })).toHaveCount(0);
    await page.keyboard.press('Escape');

    await page.reload();
    await expect(unstar).toHaveAttribute('aria-pressed', 'true');
    await unstar.click();
    await expect(star).toHaveAttribute('aria-pressed', 'false');

    menu = await openSwitcher(page);
    await expect(menu.getByRole('menuitemradio', { name: /^Smoke\b/ })).toBeVisible();
    await expect(menu.getByRole('img', { name: 'Favourite' })).toHaveCount(0);
    await page.keyboard.press('Escape');
  });

  test('the switcher opens on the workspace one is in, and ends on the search', async ({
    page,
  }) => {
    await openCanvas(page);
    const menu = await openSwitcher(page);

    await expect(menu.getByRole('menuitem', { name: 'Workspace settings' })).toContainText(
      /(Owner|Editor|Viewer), \d+ (person|people)/,
    );

    await menu.getByRole('menuitem', { name: /^Find anything/ }).click();
    await expect(menu).toHaveCount(0);
    await expect(page.getByRole('combobox', { name: /^Search boards/ })).toBeFocused();
    await page.keyboard.press('Escape');
  });

  test('a board kept or opened last shows its picture and where it is, each board once', async ({
    page,
  }) => {
    await openCanvas(page);
    const workspaceId = /\/w\/([^/?#]+)/.exec(page.url())?.[1] ?? '';
    const board = (boardId: string, title: string, overrides: Record<string, unknown> = {}) => ({
      boardId,
      title,
      icon: null,
      iconColor: null,
      workspaceId,
      workspaceName: 'Smoke',
      isRoot: false,
      path: [],
      thumbnailVersion: null,
      openedAt: null,
      ...overrides,
    });
    const kept = board('00000000-0000-7000-8000-0000000000a1', 'Spring lookbook', {
      path: ['Moodboards'],
      thumbnailVersion: 4,
    });
    await page.route('**/api/me/shortcuts', (route) =>
      route.fulfill({
        json: {
          favoriteWorkspaceIds: [],
          favoriteBoards: [kept],
          recentBoards: [
            kept,
            board('00000000-0000-7000-8000-0000000000a0', 'Smoke', { isRoot: true }),
            board('00000000-0000-7000-8000-0000000000a2', 'Typefaces', {
              path: ['Studio', 'Print', 'Posters'],
            }),
          ],
        },
      }),
    );
    await page.route('**/api/assets/boards/*/thumbnail/*', (route) =>
      route.fulfill({
        contentType: 'image/svg+xml',
        body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 224"><rect x="60" y="40" width="150" height="110" fill="#d98a52"/></svg>',
      }),
    );
    // The shortcuts were fetched before these routes were set.
    await page.reload();
    await expect(page.getByRole('button', { name: 'Add note' })).toBeVisible();

    const menu = await openSwitcher(page);
    const favourite = menu.getByRole('group', { name: 'Favourites' }).getByRole('menuitem');
    await expect(favourite).toHaveCount(1);
    await expect(favourite).toHaveAccessibleName(/^Spring lookbook\s+Smoke \/ Moodboards$/);
    await expect(favourite.locator('img')).toHaveAttribute(
      'src',
      /\/thumbnail\/(light|dark)\?v=4$/,
    );
    await expect(favourite.locator('img')).toBeVisible();

    const recent = menu.getByRole('group', { name: 'Recent boards' }).getByRole('menuitem');
    await expect(recent).toHaveCount(1);
    await expect(recent).toHaveAccessibleName(/^Typefaces\s+Smoke \/ … \/ Posters$/);
    await expect(recent.locator('img')).toHaveCount(0);
    await page.keyboard.press('Escape');
  });
});

import type { Page } from '@playwright/test';
import { expect, ensureOnApp, openCanvas, waitUntilSaved, test, typeInNote } from './support';

const fakeUuid = (seed: number): string =>
  `00000000-0000-4000-8000-${String(seed).padStart(12, '0')}`;

const DAY_MS = 24 * 60 * 60_000;
const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
const ahead = (ms: number) => new Date(Date.now() + ms).toISOString();

const rowOf = (page: Page, title: string) => page.getByRole('listitem').filter({ hasText: title });

const readSmokeIds = (page: Page): Promise<{ workspaceId: string; selfId: string }> =>
  page.evaluate(async () => {
    const session = (await (await fetch('/api/auth/refresh', { method: 'POST' })).json()) as {
      accessToken: string;
      user: { id: string };
    };
    const headers = { authorization: `Bearer ${session.accessToken}` };
    const workspaces = (await (await fetch('/api/workspaces', { headers })).json()) as {
      id: string;
      name: string;
    }[];
    const smokeWorkspace = workspaces.find((workspace) => workspace.name === 'Smoke');
    if (smokeWorkspace === undefined) throw new Error('no smoke workspace');
    return { workspaceId: smokeWorkspace.id, selfId: session.user.id };
  });

const makeTrashedBoards = (
  page: Page,
  titles: string[],
): Promise<{ workspaceId: string; apiTellsWhoDeleted: boolean }> =>
  page.evaluate(async (boardTitles) => {
    const { accessToken } = (await (
      await fetch('/api/auth/refresh', { method: 'POST' })
    ).json()) as { accessToken: string };
    const headers = {
      authorization: `Bearer ${accessToken}`,
      'content-type': 'application/json',
    };
    const workspaces = (await (await fetch('/api/workspaces', { headers })).json()) as {
      id: string;
      name: string;
      rootBoardId: string;
    }[];
    const smokeWorkspace = workspaces.find((workspace) => workspace.name === 'Smoke');
    if (smokeWorkspace === undefined) throw new Error('no smoke workspace');
    for (const title of boardTitles) {
      const createdBoard = (await (
        await fetch('/api/boards', {
          method: 'POST',
          headers,
          body: JSON.stringify({ parentBoardId: smokeWorkspace.rootBoardId, title }),
        })
      ).json()) as { id: string };
      await fetch(`/api/boards/${createdBoard.id}`, { method: 'DELETE', headers });
    }
    const trashedBoards = (await (
      await fetch(`/api/workspaces/${smokeWorkspace.id}/trash/boards`, { headers })
    ).json()) as Record<string, unknown>[];
    return {
      workspaceId: smokeWorkspace.id,
      apiTellsWhoDeleted: trashedBoards.some((board) => 'deletedBy' in board),
    };
  }, titles);

const purgeBoards = (page: Page, workspaceId: string, titles: string[]): Promise<string[]> =>
  page.evaluate(
    async ({ workspace, names }) => {
      const { accessToken } = (await (
        await fetch('/api/auth/refresh', { method: 'POST' })
      ).json()) as { accessToken: string };
      const headers = { authorization: `Bearer ${accessToken}` };
      const trashUrl = `/api/workspaces/${workspace}/trash/boards`;
      type TitledBoard = { id: string; title: string };
      const liveBoards = (await (
        await fetch(`/api/boards?workspaceId=${workspace}`, { headers })
      ).json()) as TitledBoard[];
      const trashedBoards = (await (await fetch(trashUrl, { headers })).json()) as TitledBoard[];
      const outcomes: string[] = [];
      for (const name of names) {
        const liveBoard = liveBoards.find((board) => board.title === name);
        const trashedBoard = trashedBoards.find((board) => board.title === name);
        if (liveBoard !== undefined) {
          await fetch(`/api/boards/${liveBoard.id}`, { method: 'DELETE', headers });
        }
        const leftover = liveBoard ?? trashedBoard;
        if (leftover !== undefined)
          await fetch(`${trashUrl}/${leftover.id}`, { method: 'DELETE', headers });
        outcomes.push(
          liveBoard !== undefined ? 'back' : trashedBoard !== undefined ? 'in the trash' : 'gone',
        );
      }
      return outcomes;
    },
    { workspace: workspaceId, names: titles },
  );

const stubTrashedBoard = (
  seed: number,
  title: string,
  overrides: Record<string, unknown> = {},
) => ({
  id: fakeUuid(seed),
  title,
  icon: null,
  iconColor: null,
  path: [],
  thumbnailVersion: null,
  boardCount: 1,
  deletedBy: null,
  deletedAt: ago(1000),
  goesAt: ahead(30 * DAY_MS - 1000),
  ...overrides,
});

const PLAIN_THUMBNAIL_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 44">' +
  '<rect width="64" height="44" fill="#f7d774"/></svg>';

const stubTrash = async (page: Page, boards: { id: string }[]): Promise<string[]> => {
  const remainingBoards = [...boards];
  const purgedIds: string[] = [];
  await page.route('**/api/workspaces/*/trash/boards', (route) =>
    route.fulfill({ json: remainingBoards }),
  );
  await page.route('**/api/workspaces/*/trash/boards/*', async (route) => {
    if (route.request().method() !== 'DELETE') return route.fulfill({ status: 404, json: {} });
    const boardId = route.request().url().split('/').at(-1) ?? '';
    purgedIds.push(boardId);
    remainingBoards.splice(
      remainingBoards.findIndex((each) => each.id === boardId),
      1,
    );
    await route.fulfill({ status: 204 });
  });
  await page.route('**/api/assets/workspaces/*/trash/boards/*/thumbnail/*', (route) =>
    route.fulfill({
      body: PLAIN_THUMBNAIL_SVG,
      contentType: 'image/svg+xml',
    }),
  );
  return purgedIds;
};

const EARLIER_DATE_PATTERN = '[A-Z][a-z]{2} \\d{1,2}(, \\d{4})?';

const noteWith = (page: Page, text: string) =>
  page.locator('[data-element-id]').filter({ hasText: text });

test.describe('the trash', () => {
  test('brings a deleted note back onto its board, with its words', async ({ page }) => {
    test.setTimeout(90_000);
    const words = `Back from the trash ${String(Date.now())}`;
    await openCanvas(page);

    await page.getByRole('button', { name: 'Add note' }).click();
    await expect(page.locator('[contenteditable="true"]')).toBeFocused();
    await typeInNote(page, words);
    await page.keyboard.press('Escape');
    await waitUntilSaved(page);
    // A card reaches the trash only once the projection, which search reads, has stored it.
    const workspaceId = new URL(page.url()).pathname.split('/')[2] ?? '';
    await expect
      .poll(
        () =>
          page.evaluate(
            async ({ workspace, q }) => {
              const refreshed = await fetch('/api/auth/refresh', { method: 'POST' });
              if (!refreshed.ok) return `refresh answered ${String(refreshed.status)}`;
              const { accessToken } = (await refreshed.json()) as { accessToken: string };
              const searchResponse = await fetch(
                `/api/workspaces/${workspace}/search?q=${encodeURIComponent(q)}`,
                { headers: { authorization: `Bearer ${accessToken}` } },
              );
              const searchBody = await searchResponse.text();
              return searchBody.includes(q)
                ? 'found'
                : `search answered ${String(searchResponse.status)}: ${searchBody.slice(0, 300)}`;
            },
            { workspace: workspaceId, q: words },
          ),
        // Slow on purpose: each look refreshes the session.
        { timeout: 30_000, intervals: [2_000] },
      )
      .toBe('found');
    await page.keyboard.press('Delete');
    await expect(noteWith(page, words)).toHaveCount(0);
    await waitUntilSaved(page);

    // The deletion is projected only once the board is saved, so the panel is reopened until then.
    const panel = page.getByRole('complementary', { name: 'Trash' });
    const trashButton = page.getByRole('button', { name: 'Trash', exact: true });
    await expect(async () => {
      if (await panel.isVisible()) await trashButton.click();
      await trashButton.click();
      await expect(panel.getByText(words)).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 30_000 });

    await panel
      .getByRole('listitem')
      .filter({ hasText: words })
      .getByRole('button', { name: 'Restore' })
      .click();
    await expect(noteWith(page, words)).toBeVisible();
    await expect(panel.getByText(words)).toHaveCount(0);

    await page.getByRole('button', { name: 'Close' }).click();
    await noteWith(page, words).click({ position: { x: 20, y: 20 } });
    await expect(noteWith(page, words)).toHaveAttribute('data-selected', 'true');
    await page.keyboard.press('Delete');
    await expect(noteWith(page, words)).toHaveCount(0);
    await waitUntilSaved(page);
  });

  test("brings a deleted board back from the workspace's trash", async ({ page }) => {
    await ensureOnApp(page);
    const title = `Trashed ${String(Date.now())}`;
    const { workspaceId, apiTellsWhoDeleted } = await makeTrashedBoards(page, [title]);

    await page.goto(`/w/${workspaceId}/settings/trash`);
    const row = rowOf(page, title);
    if (apiTellsWhoDeleted) {
      await expect(row.getByText('Deleted You, today', { exact: true })).toBeVisible();
      await expect(row.getByText('Smoke', { exact: true })).toBeVisible();
    }
    await row.hover();
    await row.getByRole('button', { name: 'Restore' }).click();
    await expect(row).toHaveCount(0);

    expect(await purgeBoards(page, workspaceId, [title])).toEqual(['back']);
  });

  test('brings back the boards ticked, together', async ({ page }) => {
    await ensureOnApp(page);
    const stamp = String(Date.now());
    const titles = [`Ticked ${stamp} one`, `Ticked ${stamp} two`];
    const { workspaceId } = await makeTrashedBoards(page, titles);

    await page.goto(`/w/${workspaceId}/settings/trash`);
    for (const title of titles) {
      await page.getByRole('checkbox', { name: `Select ${title}` }).check();
    }
    const selectionBar = page.getByRole('toolbar', { name: 'Selection' });
    await expect(selectionBar).toContainText('2 selected');
    await expect(page.getByRole('status').filter({ hasText: '2 selected' })).toHaveCount(1);
    await selectionBar.getByRole('button', { name: 'Restore' }).click();
    for (const title of titles) await expect(rowOf(page, title)).toHaveCount(0);
    await expect(selectionBar).toHaveCount(0);

    expect(await purgeBoards(page, workspaceId, titles)).toEqual(['back', 'back']);
  });

  test('deletes a ticked board for good, after asking', async ({ page }) => {
    await ensureOnApp(page);
    const title = `Purged ${String(Date.now())}`;
    const { workspaceId } = await makeTrashedBoards(page, [title]);

    await page.goto(`/w/${workspaceId}/settings/trash`);
    await page.getByRole('checkbox', { name: `Select ${title}` }).check();
    await page
      .getByRole('toolbar', { name: 'Selection' })
      .getByRole('button', { name: 'Delete forever' })
      .click();
    await page
      .getByRole('alertdialog', { name: `Delete "${title}" forever?` })
      .getByRole('button', { name: 'Delete forever' })
      .click();
    await expect(rowOf(page, title)).toHaveCount(0);
    await expect(page.getByRole('toolbar', { name: 'Selection' })).toHaveCount(0);

    expect(await purgeBoards(page, workspaceId, [title])).toEqual(['gone']);
  });
});

test.describe("the rows of a workspace's trash", () => {
  test.afterEach(async ({ page }) => {
    await page.unrouteAll({ behavior: 'ignoreErrors' });
  });

  test('say who deleted a board, where it was and how long it has left', async ({ page }) => {
    await ensureOnApp(page);
    const { workspaceId, selfId } = await readSmokeIds(page);
    await stubTrash(page, [
      stubTrashedBoard(1, 'Character sheet', {
        path: ['Moodboards'],
        thumbnailVersion: 3,
        boardCount: 3,
        deletedBy: { id: fakeUuid(901), name: 'Ines' },
      }),
      stubTrashedBoard(2, 'Sprint board', {
        path: ['Moodboards', 'Spring', 'Week 12'],
        deletedBy: { id: selfId, name: 'Whoever reads' },
        deletedAt: ago(25 * DAY_MS),
        goesAt: ahead(5 * DAY_MS - 1000),
      }),
      stubTrashedBoard(3, 'Palette tests', { deletedAt: ago(31 * DAY_MS), goesAt: ago(1000) }),
    ]);
    await page.goto(`/w/${workspaceId}/settings/trash`);

    const sheet = rowOf(page, 'Character sheet');
    await expect(sheet.getByText('3 boards')).toBeVisible();
    await expect(sheet.getByText('Smoke / Moodboards', { exact: true })).toBeVisible();
    await expect(sheet.getByText('Deleted Ines, today', { exact: true })).toBeVisible();
    await expect(sheet.getByText('Goes in 30 days', { exact: true })).not.toHaveClass(
      /text-danger/,
    );
    await expect(sheet.locator('img')).toHaveAttribute(
      'src',
      new RegExp(
        `/workspaces/${workspaceId}/trash/boards/${fakeUuid(1)}/thumbnail/(light|dark)\\?v=3$`,
      ),
    );

    const sprint = rowOf(page, 'Sprint board');
    await expect(sprint.getByText('Smoke / … / Week 12', { exact: true })).toBeVisible();
    await expect(
      sprint.getByText(new RegExp(`^Deleted You, ${EARLIER_DATE_PATTERN}$`)),
    ).toBeVisible();
    await expect(sprint.getByText('Goes in 5 days', { exact: true })).toHaveClass(/text-danger/);
    await expect(sprint.locator('img')).toHaveCount(0);

    const palette = rowOf(page, 'Palette tests');
    await expect(palette.getByText(new RegExp(`^Deleted ${EARLIER_DATE_PATTERN}$`))).toBeVisible();
    await expect(palette.getByText('Goes within the hour', { exact: true })).toHaveClass(
      /text-danger/,
    );
  });

  test('on a phone say it all under the name', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await ensureOnApp(page);
    const { workspaceId } = await readSmokeIds(page);
    await stubTrash(page, [
      stubTrashedBoard(1, 'Character sheet', { deletedBy: { id: fakeUuid(901), name: 'Ines' } }),
    ]);
    await page.goto(`/w/${workspaceId}/settings/trash`);

    const sheet = rowOf(page, 'Character sheet');
    await expect(sheet.getByText('Ines, today · in 30 days', { exact: true })).toBeVisible();
    await expect(sheet.getByText('Deleted Ines, today', { exact: true })).toBeHidden();
    await expect(sheet.getByText('Goes in 30 days', { exact: true })).toBeHidden();
  });

  test('all go when the trash is emptied, whatever the list is narrowed to', async ({ page }) => {
    await ensureOnApp(page);
    const { workspaceId } = await readSmokeIds(page);
    const purgedIds = await stubTrash(page, [
      stubTrashedBoard(1, 'Character sheet'),
      stubTrashedBoard(2, 'Sprint board'),
      stubTrashedBoard(3, 'Palette tests'),
    ]);
    await page.goto(`/w/${workspaceId}/settings/trash`);

    const rows = page.getByRole('list', { name: 'Trash' }).getByRole('listitem');
    await expect(rows).toHaveCount(3);
    await page.getByRole('searchbox', { name: 'Find' }).fill('sprint');
    await expect(rows).toHaveCount(1);
    await page.getByRole('searchbox', { name: 'Find' }).fill('nothing of the kind');
    await expect(page.getByText('Nothing found')).toBeVisible();

    await page.getByRole('button', { name: 'Empty trash' }).click();
    await page
      .getByRole('alertdialog', { name: 'Delete 3 boards forever?' })
      .getByRole('button', { name: 'Empty trash' })
      .click();
    await expect(page.getByText('Trash is empty')).toBeVisible();
    expect(purgedIds).toEqual([fakeUuid(1), fakeUuid(2), fakeUuid(3)]);
  });

  test('leave deleting for good to an owner', async ({ page }) => {
    await ensureOnApp(page);
    const { workspaceId } = await readSmokeIds(page);
    await stubTrash(page, [stubTrashedBoard(1, 'Character sheet')]);
    await page.route('**/api/workspaces', async (route) => {
      if (route.request().method() !== 'GET') return route.continue();
      const response = await route.fetch();
      const workspaces = (await response.json()) as { id: string; role: string }[];
      await route.fulfill({
        response,
        json: workspaces.map((workspace) =>
          workspace.id === workspaceId ? { ...workspace, role: 'editor' } : workspace,
        ),
      });
    });
    await page.goto(`/w/${workspaceId}/settings/trash`);

    const sheet = rowOf(page, 'Character sheet');
    await expect(sheet).toBeVisible();
    await expect(page.getByRole('button', { name: 'Empty trash' })).toHaveCount(0);
    await page.getByRole('checkbox', { name: 'Select Character sheet' }).check();
    const selectionBar = page.getByRole('toolbar', { name: 'Selection' });
    await expect(selectionBar.getByRole('button', { name: 'Restore' })).toBeVisible();
    await expect(selectionBar.getByRole('button', { name: 'Delete forever' })).toHaveCount(0);
    await sheet.getByRole('button', { name: 'Actions for Character sheet' }).click();
    await expect(page.getByRole('menuitem')).toHaveText(['Restore']);
  });
});

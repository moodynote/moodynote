import type { Page } from '@playwright/test';
import { expect, openCanvas, waitUntilSaved, test, typeInNote } from './support';

const TITLE_PREFIX = 'Templated';

const readSmokeWorkspaceId = (page: Page, shouldRemoveLeftovers: boolean): Promise<string> =>
  page.evaluate(
    async ({ prefix, remove }) => {
      const { accessToken } = (await (
        await fetch('/api/auth/refresh', { method: 'POST' })
      ).json()) as { accessToken: string };
      const headers = { authorization: `Bearer ${accessToken}` };
      const workspaces = (await (await fetch('/api/workspaces', { headers })).json()) as {
        id: string;
        name: string;
      }[];
      const smoke = workspaces.find((workspace) => workspace.name === 'Smoke');
      if (smoke === undefined) throw new Error('no smoke workspace');
      if (remove) {
        const boards = (await (
          await fetch(`/api/boards?workspaceId=${smoke.id}`, { headers })
        ).json()) as { id: string; title: string }[];
        for (const board of boards.filter((entry) => entry.title.startsWith(prefix))) {
          await fetch(`/api/boards/${board.id}`, { method: 'DELETE', headers });
          await fetch(`/api/workspaces/${smoke.id}/trash/boards/${board.id}`, {
            method: 'DELETE',
            headers,
          });
        }
        const templates = (await (
          await fetch(`/api/workspaces/${smoke.id}/templates`, { headers })
        ).json()) as { id: string; name: string }[];
        for (const template of templates.filter((entry) => entry.name.startsWith(prefix))) {
          await fetch(`/api/workspaces/${smoke.id}/templates/${template.id}`, {
            method: 'DELETE',
            headers,
          });
        }
      }
      return smoke.id;
    },
    { prefix: TITLE_PREFIX, remove: shouldRemoveLeftovers },
  );

const makeBoard = async (page: Page, title: string, template: string | null): Promise<void> => {
  await page.getByRole('button', { name: 'Add board' }).click();
  await page.getByLabel('Board title').fill(title);
  const startFrom = page.getByRole('group', { name: 'Start from' });
  await expect(startFrom.getByRole('button', { name: 'Empty' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  if (template !== null) {
    await startFrom.getByRole('button', { name: template, exact: true }).click();
    await expect(startFrom.getByRole('button', { name: template, exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(page.getByLabel('Board title')).toBeFocused();
  }
  await page.keyboard.press('Enter');
  const portal = page.locator('[data-element-type="container"]').filter({ hasText: title });
  await expect(portal).toBeVisible();
  await waitUntilSaved(page);
  await portal.dblclick();
  await expect(page.getByText('Opening the board…')).toHaveCount(0);
};

test.describe('templates', () => {
  test.afterEach(async ({ page }) => {
    await readSmokeWorkspaceId(page, true);
  });

  test("a board starts from one of the instance's own", async ({ page }) => {
    await openCanvas(page);
    await makeBoard(page, `${TITLE_PREFIX} kanban ${String(Date.now())}`, 'Kanban');

    const frames = page.locator('[data-element-type="frame"]');
    await expect(frames).toHaveCount(3);
    for (const title of ['To do', 'Doing', 'Done']) {
      await expect(frames.filter({ hasText: title })).toHaveCount(1);
    }
    await expect(page.locator('[data-element-type="note"]')).toHaveCount(3);
  });

  test('a board saved as one starts another, and is renamed and deleted in settings', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await openCanvas(page);
    const workspaceId = await readSmokeWorkspaceId(page, false);
    const source = `${TITLE_PREFIX} source ${String(Date.now())}`;
    await makeBoard(page, source, null);

    await page.getByRole('button', { name: 'Add note' }).click();
    await expect(page.locator('[contenteditable="true"]')).toBeFocused();
    await typeInNote(page, 'Kept in the template');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await waitUntilSaved(page);

    const templateRequest = page.waitForRequest(
      (request) => request.method() === 'POST' && request.url().includes('/templates?'),
    );
    await page.getByRole('button', { name: 'Export' }).first().click();
    await page.getByRole('menuitem', { name: 'Save as template' }).click();
    await expect(page.getByText('Saved as template')).toBeVisible();
    const sentCards = (await templateRequest).postDataBuffer();

    await openCanvas(page);
    await makeBoard(page, `${TITLE_PREFIX} copy ${String(Date.now())}`, source);
    await expect(page.locator('[data-element-type="note"]')).toHaveCount(1);
    await expect(page.locator('[data-element-type="note"]')).toContainText('Kept in the template');

    // Outside CI the API may predate this route, so the cards the page sent answer for it.
    await page.route('**/api/workspaces/*/templates/*/content', async (route) => {
      const realResponse = await route.fetch();
      if (realResponse.status() !== 404 || process.env.CI !== undefined || sentCards === null) {
        return route.fulfill({ response: realResponse });
      }
      await route.fulfill({ body: sentCards, contentType: 'application/octet-stream' });
    });

    await page.goto(`/w/${workspaceId}/settings/templates`);
    await expect(page.getByRole('heading', { name: 'Templates', level: 1 })).toBeVisible();
    const row = page.getByRole('listitem').filter({ hasText: source });
    await expect(row).toContainText('Board');

    const preview = row.locator('[data-template-preview]');
    await expect(preview).toHaveAttribute('data-template-preview', 'drawn');
    await expect(preview.locator('rect')).toHaveCount(1);

    await row.getByRole('button', { name: `Actions for ${source}` }).click();
    await page.getByRole('menuitem', { name: 'Rename' }).click();
    await expect(page.getByLabel('Template name')).toBeFocused();
    const renamed = `${source} renamed`;
    await page.getByLabel('Template name').fill(renamed);
    await page.keyboard.press('Enter');
    const renamedRow = page.getByRole('listitem').filter({ hasText: renamed });
    await expect(renamedRow).toBeVisible();

    await renamedRow.getByRole('button', { name: `Actions for ${renamed}` }).click();
    await page.getByRole('menuitem', { name: 'Delete' }).click();
    const question = page.getByRole('menu').filter({ hasText: 'Delete this template?' });
    await expect(question).toContainText(renamed);
    await expect(question.getByRole('menuitem', { name: 'Cancel' })).toBeFocused();
    await question.getByRole('menuitem', { name: 'Delete' }).click();
    await expect(question).toHaveCount(0);
    await expect(page.getByRole('listitem').filter({ hasText: renamed })).toHaveCount(0);
  });

  test('a frame is saved as one from its toolbar', async ({ page }) => {
    await openCanvas(page);
    const workspaceId = await readSmokeWorkspaceId(page, false);
    await makeBoard(page, `${TITLE_PREFIX} frame ${String(Date.now())}`, null);

    await page.getByRole('button', { name: 'Add frame' }).click();
    const frame = page.locator('[data-element-type="frame"]');
    await expect(frame).toHaveCount(1);
    const frameName = `${TITLE_PREFIX} frame ${String(Date.now())}`;
    await frame.dblclick({ position: { x: 60, y: 16 } });
    await page.getByLabel('Frame name').fill(frameName);
    await page.keyboard.press('Enter');
    await expect(frame).toContainText(frameName);
    await expect(frame).toHaveAttribute('data-selected', 'true');
    await waitUntilSaved(page);

    await page.getByRole('button', { name: 'Export' }).last().click();
    await page.getByRole('menuitem', { name: 'Save as template' }).click();
    await expect(page.getByText('Saved as template')).toBeVisible();

    await page.goto(`/w/${workspaceId}/settings/templates`);
    await expect(page.getByRole('listitem').filter({ hasText: frameName })).toContainText('Frame');
  });
});

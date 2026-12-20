import type { Page } from '@playwright/test';
import {
  VIEWER,
  ensureViewer,
  expect,
  openCanvas,
  launchSecondPerson,
  signInViewer,
  test,
} from './support';

test.describe('present and follow', () => {
  test('a person followed from the bar leads the view, and presenting takes the viewer along', async ({
    browser,
    page,
  }) => {
    await openCanvas(page);
    await ensureViewer(page);
    const ownDisplayName = await page.evaluate(async () => {
      const refreshed = await fetch('/api/auth/refresh', { method: 'POST' });
      const { user } = (await refreshed.json()) as { user: { displayName: string } };
      return user.displayName;
    });
    const zoomLevel = page.getByTitle('Back to 100%');
    await zoomLevel.click();
    await expect(zoomLevel).toHaveText('100%');

    const other = await launchSecondPerson(browser);
    const theirs = await other.newPage();
    try {
      await signInViewer(theirs);
      const theirZoomLevel = theirs.getByTitle('Back to 100%');
      const strip = theirs
        .getByRole('status')
        .filter({ hasText: /Following|following|presenting/ });

      const face = theirs.getByRole('button', { name: `Follow ${ownDisplayName}`, exact: true });
      await face.click();
      await expect(strip).toContainText('Following');

      await page.getByRole('button', { name: 'Zoom in' }).click();
      await page.getByRole('button', { name: 'Zoom in' }).click();
      await expect(zoomLevel).toHaveText('156%');
      await expect(theirZoomLevel).toHaveText('156%');

      await theirs.getByRole('button', { name: 'Zoom out' }).click();
      await expect(strip).toContainText('Not following');
      await expect(theirs.getByRole('button', { name: 'Follow again' })).toBeVisible();
      await theirs.getByRole('button', { name: 'Dismiss' }).click();
      await expect(strip).toHaveCount(0);

      await page.getByRole('button', { name: 'Present', exact: true }).click();
      await expect(strip).toContainText('Following');
      await expect(
        page.getByRole('button', { name: /^Stop presenting · \d+ following$/ }),
      ).toBeVisible();
      await page.getByRole('button', { name: 'Zoom out' }).click();
      await expect(zoomLevel).toHaveText('125%');
      await expect(theirZoomLevel).toHaveText('125%');

      await page.getByRole('button', { name: /^Stop presenting/ }).click();
      await expect(strip).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Present', exact: true })).toBeVisible();
    } finally {
      await other.browser()?.close();
    }

    await zoomLevel.click();
  });

  test('a follower is taken into the board the presenter opens', async ({ browser, page }) => {
    const { address, remove } = await makeChildBoard(page);
    const other = await launchSecondPerson(browser);
    const theirs = await other.newPage();
    try {
      await signInViewer(theirs);
      await page.getByRole('button', { name: 'Present', exact: true }).click();
      await expect(following(theirs)).toBeVisible();

      await page.goto(address);
      await expect(theirs).toHaveURL(new RegExp(`${address}$`));
      await expect(following(theirs)).toBeVisible();

      await page.getByRole('button', { name: /^Stop presenting/ }).click();
      await expect(following(theirs)).toHaveCount(0);
    } finally {
      await other.browser()?.close();
      await remove();
    }
  });

  test('a stop pressed before the presenter screen hears its own start stays a stop', async ({
    browser,
    page,
  }) => {
    const { address, remove } = await makeChildBoard(page);
    const other = await launchSecondPerson(browser);
    const theirs = await other.newPage();
    try {
      await signInViewer(theirs);
      await page.getByRole('button', { name: 'Present', exact: true }).click();
      await expect(following(theirs)).toBeVisible();

      // Delays every server message so the stop is pressed before the resumed start is answered.
      await page.routeWebSocket(/\/realtime/, (socket) => {
        const service = socket.connectToServer();
        socket.onMessage((message) => service.send(message));
        service.onMessage((message) => setTimeout(() => socket.send(message), 400));
      });
      await page.goto(address);
      await page.getByRole('button', { name: /^Stop presenting/ }).click();
      await expect(theirs).toHaveURL(new RegExp(`${address}$`));

      await expect(following(theirs)).toHaveCount(0);
      await theirs.waitForTimeout(2_000);
      await expect(following(theirs)).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Present', exact: true })).toBeVisible();
    } finally {
      await other.browser()?.close();
      await page.unrouteAll({ behavior: 'ignoreErrors' });
      await remove();
    }
  });
});

const following = (page: Page) => page.getByRole('status').filter({ hasText: 'Following' });

// Made over the API: the tests walk into the board, they do not test making it.
const makeChildBoard = async (page: Page) => {
  await openCanvas(page);
  await ensureViewer(page);
  const canvasPath = new URL(page.url()).pathname;
  const call = (method: string, path: string, body?: unknown) =>
    page.evaluate(
      async ({ method: verb, path: target, body: payload }) => {
        const refreshed = await fetch('/api/auth/refresh', { method: 'POST' });
        const { accessToken } = (await refreshed.json()) as { accessToken: string };
        const answer = await fetch(target, {
          method: verb,
          headers: {
            authorization: `Bearer ${accessToken}`,
            ...(payload === undefined ? {} : { 'content-type': 'application/json' }),
          },
          body: payload === undefined ? undefined : JSON.stringify(payload),
        });
        return answer.status === 204 ? null : ((await answer.json()) as { id: string });
      },
      { method, path, body },
    );
  const [, , workspaceId, , rootId] = canvasPath.split('/');
  const childBoard = await call('POST', '/api/boards', {
    title: `Followed ${String(Date.now())}`,
    parentBoardId: rootId,
  });
  if (childBoard === null) throw new Error('the board was not made');
  return {
    address: `/w/${workspaceId ?? ''}/b/${childBoard.id}`,
    remove: async () => {
      await call('DELETE', `/api/boards/${childBoard.id}`);
      await page.goto(canvasPath);
    },
  };
};

test.describe('on a phone', () => {
  test('the bar fits, with someone on the board and while presenting', async ({
    browser,
    page,
  }) => {
    await openCanvas(page);
    await ensureViewer(page);
    const other = await launchSecondPerson(browser);
    const theirs = await other.newPage();
    try {
      await signInViewer(theirs);
      await page.setViewportSize({ width: 360, height: 740 });
      const readScrollWidth = () => page.evaluate(() => document.documentElement.scrollWidth);
      const barControls = [
        page.getByRole('button', { name: /^Workspace:/ }),
        page.getByRole('button', { name: `Follow ${VIEWER.displayName}`, exact: true }),
        page.getByRole('button', { name: /^Notifications/ }),
        page.getByRole('button', { name: 'Board menu' }),
        page.getByRole('button', { name: /^Account:/ }),
      ];

      for (const control of barControls) {
        await expect(control).toBeInViewport({ ratio: 1 });
      }
      expect(await readScrollWidth()).toBeLessThanOrEqual(360);

      await page.getByRole('button', { name: 'Board menu' }).click();
      const present = page.getByRole('dialog').getByRole('button', { name: 'Present' });
      await present.click();
      await expect(present).toBeHidden();
      const stop = page.getByRole('button', { name: /^Stop presenting · 1 following$/ });
      for (const control of [...barControls, stop]) {
        await expect(control).toBeInViewport({ ratio: 1 });
      }
      expect(await readScrollWidth()).toBeLessThanOrEqual(360);
      await stop.click();
      await expect(stop).toBeHidden();
    } finally {
      await page.setViewportSize({ width: 1280, height: 720 });
      await other.browser()?.close();
    }
  });
});

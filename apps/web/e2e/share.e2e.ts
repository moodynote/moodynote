import type { Browser, Page } from '@playwright/test';
import { expect, ensureOnApp, openCanvas, waitUntilSaved, test, typeInNote } from './support';

const revokeAllSmokeLinks = async (page: Page): Promise<void> => {
  await ensureOnApp(page);
  await page.evaluate(async () => {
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
    const links = (await (
      await fetch(`/api/workspaces/${smoke.id}/shares`, { headers })
    ).json()) as { id: string; boardId: string }[];
    for (const link of links) {
      await fetch(`/api/boards/${link.boardId}/shares/${link.id}`, { method: 'DELETE', headers });
    }
  });
};

const openSignedOut = async (browser: Browser, address: string) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(address);
  return { page, close: () => context.close() };
};

const makeLink = async (page: Page, password: string | null): Promise<string> => {
  const panel = page.getByRole('dialog', { name: 'Share' });
  if (!(await panel.isVisible())) await page.getByRole('button', { name: 'Share' }).click();
  const linkCountBefore = await panel.locator('[data-share-address]').count();
  if (password !== null) await panel.getByLabel('Password').fill(password);
  await panel.getByRole('button', { name: 'Create link' }).click();
  await expect(panel.locator('[data-share-address]')).toHaveCount(linkCountBefore + 1);
  // The links are listed newest first.
  const address = await panel
    .locator('[data-share-address]')
    .first()
    .getAttribute('data-share-address');
  if (address === null) throw new Error('the link has no address');
  return address;
};

test.describe('a shared board', () => {
  test.afterEach(async ({ page }) => revokeAllSmokeLinks(page));

  test('is seen without an account, behind its password when it has one, until revoked', async ({
    page,
    browser,
  }) => {
    test.setTimeout(120_000);
    await openCanvas(page);
    await page.getByRole('button', { name: 'Add note' }).click();
    await expect(page.locator('[contenteditable="true"]')).toBeFocused();
    await typeInNote(page, 'Shown to a client');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await waitUntilSaved(page);

    const openAddress = await makeLink(page, null);
    const lockedAddress = await makeLink(page, 'opensesame');

    // The shared board is read as stored, which lags the last edit by a few seconds.
    const client = await openSignedOut(browser, openAddress);
    try {
      await expect(async () => {
        await client.page.reload();
        await expect(client.page.getByText('Shown to a client')).toBeVisible({ timeout: 3000 });
      }).toPass({ timeout: 45_000 });
      await expect(client.page.getByRole('heading', { level: 1 })).toHaveText('Smoke');
      await client.page.locator('[data-element-type="note"]').dblclick();
      await expect(client.page.locator('[contenteditable="true"]')).toHaveCount(0);
    } finally {
      await client.close();
    }

    const guest = await openSignedOut(browser, lockedAddress);
    try {
      const passwordField = guest.page.getByLabel('Password');
      await passwordField.fill('wrong');
      await guest.page.getByRole('button', { name: 'Open' }).click();
      await expect(guest.page.getByText('Wrong password.')).toBeVisible();
      await passwordField.fill('opensesame');
      await guest.page.getByRole('button', { name: 'Open' }).click();
      await expect(guest.page.getByText('Shown to a client')).toBeVisible();
    } finally {
      await guest.close();
    }

    const workspaceId = /\/w\/([^/]+)/.exec(page.url())?.[1];
    await page.goto(`/w/${workspaceId ?? ''}/settings/shares`);
    const rows = page.getByRole('list', { name: 'Live links' }).getByRole('listitem');
    await expect(rows).toHaveCount(2);
    await expect(rows.first().getByText(/^Made You, /)).toBeVisible();
    await rows
      .filter({ hasText: 'Password' })
      .getByRole('button', { name: /^Actions for / })
      .click();
    await page.getByRole('menuitem', { name: 'Revoke' }).click();
    await expect(rows).toHaveCount(1);

    await page.evaluate(() => {
      const copied: string[] = [];
      Object.assign(window, { copied });
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { writeText: (text: string) => Promise.resolve(copied.push(text)) },
      });
    });
    await rows.hover();
    await rows.getByRole('button', { name: 'Copy link' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Copied' })).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as { copied: string[] }).copied)).toEqual([
      openAddress,
    ]);

    const revokedVisit = await openSignedOut(browser, lockedAddress);
    try {
      await expect(revokedVisit.page.getByText("This link doesn't work")).toBeVisible();
    } finally {
      await revokedVisit.close();
    }
  });
});

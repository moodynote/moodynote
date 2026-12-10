import type { Page } from '@playwright/test';
import { expect, ensureOnApp, test } from './support';

const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const DAY_MS = 24 * 60 * 60_000;

const ROW_DATE_PATTERN = '[A-Z][a-z]{2} \\d{1,2}(, \\d{4})?';

const fetchSmokeWorkspaceId = (page: Page): Promise<string> =>
  page.evaluate(async () => {
    const { accessToken } = (await (
      await fetch('/api/auth/refresh', { method: 'POST' })
    ).json()) as {
      accessToken: string;
    };
    const workspaces = (await (
      await fetch('/api/workspaces', { headers: { authorization: `Bearer ${accessToken}` } })
    ).json()) as { id: string; name: string }[];
    const smoke = workspaces.find((workspace) => workspace.name === 'Smoke');
    if (smoke === undefined) throw new Error('no smoke workspace');
    return smoke.id;
  });

const account = (n: number, displayName: string, overrides: Record<string, unknown> = {}) => ({
  id: id(n),
  email: `${displayName.toLowerCase()}@example.com`,
  displayName,
  globalRole: 'member',
  isActive: true,
  hasPassword: true,
  avatarUrl: null,
  deletionDueAt: null,
  createdAt: '2026-10-01T10:00:00.000Z',
  ...overrides,
});

const stubUsers = (page: Page): Promise<void> =>
  page.route('**/api/users?search=*', async (route) => {
    if (route.request().method() !== 'GET') return route.continue();
    await route.fulfill({
      json: {
        total: 3,
        users: [
          account(1, 'Ada'),
          account(2, 'Tobia', { isActive: false }),
          account(3, 'Livia', { isActive: false, deletionDueAt: '2027-01-08T10:00:00.000Z' }),
        ],
      },
    });
  });

test.describe('lists', () => {
  test.afterEach(async ({ page }) => {
    await page.unrouteAll({ behavior: 'ignoreErrors' });
  });

  test('an account says its status, and what can be done to it waits behind one mark', async ({
    page,
  }) => {
    await ensureOnApp(page);
    await stubUsers(page);
    await page.goto('/admin/users');

    const row = (name: string) => page.getByRole('listitem').filter({ hasText: name });
    const actions = (name: string) =>
      row(name).getByRole('button', { name: `Actions for ${name}` });

    await expect(row('Ada').getByText('Status Active')).toBeVisible();
    await expect(row('Ada').getByRole('button', { name: 'Role: Member' })).toBeVisible();
    await actions('Ada').click();
    await expect(page.getByRole('menuitem')).toHaveText(['Deactivate', 'Set password', 'Delete']);
    await page.keyboard.press('Escape');

    await expect(row('Tobia').getByText('Status Deactivated')).toBeVisible();
    await actions('Tobia').click();
    await expect(page.getByRole('menuitem')).toHaveText(['Activate', 'Set password', 'Delete']);
    await page.keyboard.press('Escape');

    await expect(row('Livia').getByText(/^Status Leaves /)).toBeVisible();
    await actions('Livia').click();
    await expect(page.getByRole('menuitem')).toHaveText(['Restore', 'Set password', 'Delete now']);

    await page.getByRole('menuitem', { name: 'Set password' }).click();
    await expect(row('Livia').getByLabel('New password')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.getByLabel('New password')).toHaveCount(0);
  });

  test('on a phone the status stands under the address', async ({ page }) => {
    await ensureOnApp(page);
    await stubUsers(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/admin/users');

    const shut = page.getByRole('listitem').filter({ hasText: 'Tobia' });
    await expect(shut.getByText('Deactivated', { exact: true })).toBeVisible();
    await expect(shut.getByText('Status Deactivated')).toBeHidden();
    const usual = page.getByRole('listitem').filter({ hasText: 'Ada' });
    await expect(usual.getByText('Active', { exact: true })).toHaveCount(0);
    await expect(usual.getByRole('button', { name: 'Role: Member' })).toBeVisible();
  });

  test('a role that comes through a group is words, with nothing to remove', async ({ page }) => {
    await ensureOnApp(page);
    const workspaceId = await fetchSmokeWorkspaceId(page);
    await page.route('**/api/workspaces/*/members', async (route) => {
      if (route.request().method() !== 'GET') return route.continue();
      await route.fulfill({
        json: [
          {
            userId: id(1),
            displayName: 'Ada',
            email: 'ada@example.com',
            avatarUrl: null,
            role: 'editor',
            directRole: 'viewer',
            viaGroups: [{ groupId: id(30), groupName: 'Designers', role: 'editor' }],
          },
          {
            userId: id(2),
            displayName: 'Tobia',
            email: 'tobia@example.com',
            avatarUrl: null,
            role: 'commenter',
            directRole: null,
            viaGroups: [{ groupId: id(31), groupName: 'Clients', role: 'commenter' }],
          },
        ],
      });
    });
    await page.goto(`/w/${workspaceId}/settings/people`);

    const direct = page.getByRole('listitem').filter({ hasText: 'ada@example.com' });
    await expect(direct.getByRole('button', { name: 'Role: Viewer' })).toBeVisible();
    await expect(direct).toContainText('Also via Designers');

    const inherited = page.getByRole('listitem').filter({ hasText: 'tobia@example.com' });
    await expect(inherited).toContainText('via Clients');
    await expect(inherited.getByText('Role: Commenter')).toBeAttached();
    await expect(inherited.getByRole('button', { name: /^Role:/ })).toHaveCount(0);
    await inherited.getByRole('button', { name: 'Actions for Tobia' }).click();
    await expect(page.getByRole('menuitem')).toHaveText(['Copy email']);
  });
  test('a webhook says whether it is sending, and one that paused itself says why', async ({
    page,
  }) => {
    await ensureOnApp(page);
    const workspaceId = await fetchSmokeWorkspaceId(page);
    const hook = (n: number, name: string, overrides: Record<string, unknown> = {}) => ({
      id: id(n),
      name,
      host: 'hooks.example.com',
      format: 'json',
      events: ['board.updated'],
      state: 'active',
      lastError: null,
      lastDeliveredAt: null,
      createdAt: '2026-10-01T10:00:00.000Z',
      ...overrides,
    });
    await page.route('**/api/workspaces/*/webhooks', async (route) => {
      if (route.request().method() !== 'GET') return route.continue();
      await route.fulfill({
        json: [
          hook(1, 'Design feed', { lastDeliveredAt: new Date().toISOString() }),
          hook(2, 'Team chat', { state: 'paused' }),
          hook(3, 'Archive', { state: 'failing', lastError: 'The address answered 500' }),
        ],
      });
    });
    await page.goto(`/w/${workspaceId}/settings/webhooks`);

    const row = (name: string) => page.getByRole('listitem').filter({ hasText: name });
    const actions = (name: string) =>
      row(name).getByRole('button', { name: `Actions for ${name}` });

    await expect(row('Design feed').getByText('Status Active')).toBeVisible();
    await expect(row('Design feed').getByText(/^Last sent Today, \d/)).toBeVisible();
    await actions('Design feed').click();
    await expect(page.getByRole('menuitem')).toHaveText(['Send test', 'Pause', 'Remove']);
    await page.keyboard.press('Escape');

    await expect(row('Team chat').getByText('Status Paused')).toBeVisible();
    await expect(row('Archive').getByText('Status Failing')).toBeVisible();
    await expect(row('Archive')).toContainText('Paused after failing: The address answered 500');
    await actions('Archive').click();
    await expect(page.getByRole('menuitem')).toHaveText(['Send test', 'Resume', 'Remove']);
    await page.keyboard.press('Escape');

    await page.setViewportSize({ width: 390, height: 844 });
    await expect(row('Archive').getByText('Status Failing')).toBeHidden();
    await expect(row('Archive').getByText(/^Paused after failing/)).toBeVisible();
    await expect(row('Team chat').getByText('Paused', { exact: true })).toBeVisible();
    await expect(row('Design feed').getByText(/^Last sent today, \d/)).toBeVisible();
  });

  test('a link says who made it and until when, and only who may revoke it can', async ({
    page,
  }) => {
    await ensureOnApp(page);
    const workspaceId = await fetchSmokeWorkspaceId(page);
    const link = (n: number, boardTitle: string, overrides: Record<string, unknown> = {}) => ({
      id: id(n),
      boardId: id(100 + n),
      token: String(n).repeat(43),
      hasPassword: false,
      expiresAt: null,
      createdBy: { id: id(40), name: 'Ines' },
      createdAt: new Date(Date.now() - 6 * DAY_MS).toISOString(),
      revocable: true,
      boardTitle,
      ...overrides,
    });
    await page.route('**/api/workspaces/*/shares', async (route) => {
      if (route.request().method() !== 'GET') return route.continue();
      await route.fulfill({
        json: [
          link(1, 'Spring campaign', {
            hasPassword: true,
            expiresAt: new Date(Date.now() + 9 * DAY_MS).toISOString(),
            revocable: false,
          }),
          link(2, 'Logo sketches', { createdBy: null }),
        ],
      });
    });
    await page.goto(`/w/${workspaceId}/settings/shares`);

    const locked = page.getByRole('listitem').filter({ hasText: 'Spring campaign' });
    await expect(locked.getByText('Password', { exact: true })).toBeVisible();
    await expect(locked.getByText(new RegExp(`^Made Ines, ${ROW_DATE_PATTERN}$`))).toBeVisible();
    await expect(locked.getByText(new RegExp(`^Expires ${ROW_DATE_PATTERN}$`))).toBeVisible();
    await locked.getByRole('button', { name: 'Actions for Spring campaign' }).click();
    await expect(page.getByRole('menuitem')).toHaveText(['Copy link']);
    await page.keyboard.press('Escape');

    const open = page.getByRole('listitem').filter({ hasText: 'Logo sketches' });
    await expect(open.getByText(new RegExp(`^Made ${ROW_DATE_PATTERN}$`))).toBeVisible();
    await expect(open.getByText(/^Expires/)).toHaveCount(0);
    await open.getByRole('button', { name: 'Actions for Logo sketches' }).click();
    await expect(page.getByRole('menuitem')).toHaveText(['Copy link', 'Revoke']);
    await page.keyboard.press('Escape');

    await page.setViewportSize({ width: 390, height: 844 });
    await expect(
      locked.getByText(new RegExp(`^Ines, ${ROW_DATE_PATTERN} · Until ${ROW_DATE_PATTERN}$`)),
    ).toBeVisible();
    await expect(locked.getByText(/^Made /)).toBeHidden();
  });

  test('a key says what it may do and when it last did', async ({ page }) => {
    await ensureOnApp(page);
    const key = (n: number, name: string, overrides: Record<string, unknown> = {}) => ({
      id: id(n),
      name,
      scope: 'read',
      start: 'mnk_a81f',
      lastUsedAt: null,
      createdAt: '2026-10-01T10:00:00.000Z',
      ...overrides,
    });
    await page.route('**/api/auth/me/api-keys', async (route) => {
      if (route.request().method() !== 'GET') return route.continue();
      await route.fulfill({
        json: [
          key(1, 'Backup script', { lastUsedAt: new Date().toISOString() }),
          key(2, 'Importer', { scope: 'write' }),
        ],
      });
    });
    await page.goto('/account/keys');

    const used = page.getByRole('listitem').filter({ hasText: 'Backup script' });
    await expect(used).toContainText('mnk_a81f…');
    await expect(used.getByText('May Read', { exact: true })).toBeVisible();
    await expect(used.getByText('Last used Today', { exact: true })).toBeVisible();
    const spare = page.getByRole('listitem').filter({ hasText: 'Importer' });
    await expect(spare.getByText('May Read and write')).toBeVisible();
    await expect(spare.getByText('Last used Never')).toBeVisible();

    await page.setViewportSize({ width: 390, height: 844 });
    await expect(used.getByText('Read · Last used today')).toBeVisible();
    await expect(spare.getByText('Read and write · Never used')).toBeVisible();
    await expect(spare.getByText('Last used Never')).toBeHidden();
  });

  test("a group's members open under its row, the caret in the field; Escape shuts them", async ({
    page,
  }) => {
    await ensureOnApp(page);
    await page.route('**/api/groups', async (route) => {
      if (route.request().method() !== 'GET') return route.continue();
      await route.fulfill({
        json: [
          {
            id: id(50),
            name: 'Designers',
            description: 'Everyone who draws',
            memberCount: 2,
            createdAt: '2026-10-01T10:00:00.000Z',
          },
        ],
      });
    });
    await page.route('**/api/groups/*/members', async (route) => {
      if (route.request().method() !== 'GET') return route.continue();
      await route.fulfill({
        json: ['Ada', 'Tobia'].map((displayName, index) => ({
          userId: id(60 + index),
          displayName,
          email: `${displayName.toLowerCase()}@example.com`,
          avatarUrl: null,
          addedAt: '2026-10-02T10:00:00.000Z',
        })),
      });
    });
    await page.goto('/admin/groups');

    const group = page.getByRole('listitem').filter({ hasText: 'Designers' });
    await expect(group.getByText('Members 2')).toBeVisible();
    await page.getByRole('button', { name: 'Actions for Designers' }).click();
    await expect(page.getByRole('menuitem')).toHaveText(['Members', 'Delete']);
    await page.getByRole('menuitem', { name: 'Members' }).click();

    const field = page.getByLabel('Add to this group');
    await expect(field).toBeFocused();
    const members = page.getByRole('list', { name: 'Members of Designers' }).getByRole('listitem');
    await expect(members).toHaveCount(2);
    await members.last().getByRole('button', { name: 'Actions for Tobia' }).click();
    await expect(page.getByRole('menuitem')).toHaveText(['Copy email', 'Remove from Designers']);
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(group.getByRole('alert')).toHaveText('Fill this in.');
    await expect(field).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(field).toHaveCount(0);
    await expect(group.getByRole('button', { name: 'Members' })).toBeFocused();
  });
});

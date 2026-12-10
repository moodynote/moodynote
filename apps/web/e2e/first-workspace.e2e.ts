import type { Page } from '@playwright/test';
import { expect, test } from './support';

const WORKSPACE_NAME_PREFIX = 'First run';

const LINK = `https://moodynote.example.com/invite/${'a'.repeat(43)}`;

const removeWorkspace = (page: Page, id: string): Promise<void> =>
  page.evaluate(async (workspaceId) => {
    const refreshed = await fetch('/api/auth/refresh', { method: 'POST' });
    if (!refreshed.ok) return;
    const { accessToken } = (await refreshed.json()) as { accessToken: string };
    await fetch(`/api/workspaces/${workspaceId}`, {
      method: 'DELETE',
      headers: { authorization: `Bearer ${accessToken}` },
    });
  }, id);

test.describe('the first workspace', () => {
  test.afterEach(async ({ page }) => {
    await page.unrouteAll({ behavior: 'ignoreErrors' });
  });

  test('starts its board from a template, and invites people with a role each', async ({
    page,
  }) => {
    await page.route('**/api/instance/settings', async (route) => {
      const response = await route.fetch();
      const realSettings = (await response.json()) as Record<string, unknown>;
      await route.fulfill({ response, json: { ...realSettings, setupStep: 'workspace' } });
    });
    const sentInvites: { email: string; globalRole: string; workspace: unknown }[] = [];
    await page.route('**/api/invites', async (route) => {
      if (route.request().method() !== 'POST') return route.fallback();
      const body = route.request().postDataJSON() as (typeof sentInvites)[number];
      sentInvites.push(body);
      return route.fulfill({
        status: 201,
        json: {
          invite: {
            id: crypto.randomUUID(),
            email: body.email,
            globalRole: body.globalRole,
            invitedBy: 'Ada',
            workspace: { ...(body.workspace as object), name: 'Made here' },
            expiresAt: new Date(Date.now() + 7 * 86_400_000).toISOString(),
          },
          link: LINK,
          delivery: body.email.startsWith('mira') ? 'unavailable' : 'sent',
        },
      });
    });

    await page.goto('/workspaces/new');
    await expect(page.getByText('5 / 6')).toBeVisible();
    await page.getByLabel('Workspace name').fill(`${WORKSPACE_NAME_PREFIX} ${String(Date.now())}`);
    await page.getByRole('radio', { name: 'Kanban' }).check();

    const inviteField = page.getByLabel('Invite', { exact: true });
    await inviteField.fill('Mira@Example.com');
    await inviteField.press('Enter');
    await page.getByLabel('Role for mira@example.com').selectOption('viewer');
    await inviteField.fill('not an address');
    await inviteField.press('Enter');
    await expect(page.getByText('Enter a valid email address.')).toBeVisible();
    await inviteField.fill('jon@example.com');

    const created = page.waitForResponse(
      (response) =>
        response.url().endsWith('/api/workspaces') && response.request().method() === 'POST',
    );
    await page.getByRole('button', { name: 'Create workspace' }).click();
    const workspace = (await (await created).json()) as { id: string };

    try {
      await expect(page.getByRole('heading', { name: 'Invite links' })).toBeVisible();
      const rows = page.getByRole('listitem');
      await expect(rows.filter({ hasText: 'mira@example.com' }).getByRole('button')).toHaveText(
        'Copy link',
      );
      await expect(rows.filter({ hasText: 'jon@example.com' })).toContainText('Sent');
      expect([...sentInvites].sort((a, b) => a.email.localeCompare(b.email))).toEqual([
        {
          email: 'jon@example.com',
          globalRole: 'member',
          workspace: { id: workspace.id, role: 'editor' },
        },
        {
          email: 'mira@example.com',
          globalRole: 'member',
          workspace: { id: workspace.id, role: 'viewer' },
        },
      ]);

      await page.getByRole('button', { name: 'Continue' }).click();
      const frames = page.locator('[data-element-type="frame"]');
      await expect(frames).toHaveCount(3);
      for (const title of ['To do', 'Doing', 'Done']) {
        await expect(frames.filter({ hasText: title })).toHaveCount(1);
      }
    } finally {
      await removeWorkspace(page, workspace.id);
    }
  });

  test('an invite into a workspace says which, among the accounts', async ({ page }) => {
    await page.route('**/api/invites', async (route) => {
      if (route.request().method() !== 'GET') return route.fallback();
      return route.fulfill({
        json: {
          invites: [
            {
              id: crypto.randomUUID(),
              email: 'mira@example.com',
              globalRole: 'member',
              invitedBy: 'Ada',
              workspace: { id: crypto.randomUUID(), role: 'editor', name: 'Concept art' },
              expiresAt: new Date(Date.now() + 7 * 86_400_000).toISOString(),
            },
          ],
        },
      });
    });

    await page.goto('/admin/users');
    await expect(page.getByText(/Concept art as Editor/)).toBeVisible();
  });
});

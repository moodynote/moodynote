import type { Page } from '@playwright/test';
import { expect, ensureOnApp, test } from './support';

const NAME_PREFIX = 'e2e hook';

const readSmokeWorkspaceId = (page: Page, shouldRemoveLeftovers: boolean) =>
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
        const hooks = (await (
          await fetch(`/api/workspaces/${smoke.id}/webhooks`, { headers })
        ).json()) as { id: string; name: string }[];
        for (const hook of hooks.filter((each) => each.name.startsWith(prefix))) {
          await fetch(`/api/workspaces/${smoke.id}/webhooks/${hook.id}`, {
            method: 'DELETE',
            headers,
          });
        }
      }
      return smoke.id;
    },
    { prefix: NAME_PREFIX, remove: shouldRemoveLeftovers },
  );

test.describe('webhooks', () => {
  test.afterEach(async ({ page }) => {
    await readSmokeWorkspaceId(page, true);
  });

  test('an owner adds one, tests it, pauses it and removes it', async ({ page }) => {
    await ensureOnApp(page);
    const workspaceId = await readSmokeWorkspaceId(page, false);
    const hookName = `${NAME_PREFIX} ${String(Date.now())}`;
    const origin = new URL(page.url()).origin;

    await page.goto(`/w/${workspaceId}/settings/webhooks`);
    await expect(page.getByRole('heading', { name: 'Webhooks', level: 1 })).toBeVisible();

    // The first press opens the form, the second is the form's own button.
    await page.getByRole('button', { name: 'Add webhook' }).click();
    await page.getByLabel('Name').fill(hookName);
    await page.getByLabel('Format').selectOption('json');
    await page.getByLabel('Address').fill(`${origin}/e2e-hook`);
    await page.getByRole('button', { name: 'Add webhook' }).click();

    const secretSlip = page.getByRole('status').filter({ hasText: 'Signing secret' });
    await expect(secretSlip.locator('code')).toHaveText(/^[A-Za-z0-9_-]{43}$/);
    await secretSlip.getByRole('button', { name: 'Close' }).click();
    const row = page.getByRole('listitem').filter({ hasText: hookName });
    await expect(row).toContainText(new URL(origin).host);
    await expect(row).toContainText('Board updated, Comment written, Someone mentioned');
    await expect(row.getByText('Status Active')).toBeVisible();

    const actionsButton = row.getByRole('button', { name: `Actions for ${hookName}` });
    await actionsButton.click();
    await page.getByRole('menuitem', { name: 'Send test' }).click();
    await expect(row.getByRole('status')).toContainText('public internet');

    await actionsButton.click();
    await page.getByRole('menuitem', { name: 'Pause' }).click();
    await expect(row.getByText('Status Paused')).toBeVisible();
    await actionsButton.click();
    await page.getByRole('menuitem', { name: 'Resume' }).click();
    await expect(row.getByText('Status Active')).toBeVisible();

    await actionsButton.click();
    await page.getByRole('menuitem', { name: 'Remove' }).click();
    await page
      .getByRole('menu')
      .filter({ hasText: 'Remove this webhook?' })
      .getByRole('menuitem', { name: 'Remove' })
      .click();
    await expect(row).toHaveCount(0);
  });
});

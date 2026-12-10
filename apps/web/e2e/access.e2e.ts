import type { Page } from '@playwright/test';
import { ACCOUNT, expect, openCanvas, test } from './support';

const groupName = `Smoke group ${Date.now()}`;

const openWorkspaceSettings = async (
  page: Page,
  view: 'General' | 'People' | 'Groups' = 'General',
): Promise<void> => {
  await page.getByRole('button', { name: /^Workspace:/ }).click();
  await page.getByRole('menuitem', { name: 'Workspace settings' }).click();
  if (view !== 'General') {
    await page
      .getByRole('navigation', { name: 'Settings' })
      .getByRole('list')
      .getByRole('link', { name: new RegExp(`^${view}`) })
      .click();
  }
  await expect(page.getByRole('heading', { level: 1, name: view })).toBeVisible();
};

test.describe('workspace access', () => {
  test('shows the creator as the workspace owner', async ({ page }) => {
    await openCanvas(page);
    await openWorkspaceSettings(page, 'People');

    const ownRow = page.getByRole('listitem').filter({ hasText: ACCOUNT.email });
    await expect(ownRow).toBeVisible();

    const role = ownRow.getByRole('button', { name: 'Role: Owner' });
    await role.click();
    await expect(page.getByRole('menuitemradio', { name: 'Owner' })).toBeChecked();
    await page.keyboard.press('Escape');

    await page.evaluate(() => {
      const copied: string[] = [];
      Object.assign(window, { copied });
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { writeText: (text: string) => Promise.resolve(copied.push(text)) },
      });
    });
    await ownRow.getByRole('button', { name: /^Actions for / }).click();
    await expect(page.getByRole('menuitem', { name: 'Remove from Smoke' })).toBeVisible();
    await page.getByRole('menuitem', { name: 'Copy email' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Copied' })).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as { copied: string[] }).copied)).toEqual([
      ACCOUNT.email.toLowerCase(),
    ]);
  });

  test('grants a group access to the workspace and takes it back', async ({ page }) => {
    await openCanvas(page);

    await page.goto('/admin/groups');
    await page.getByLabel('Group name').fill(groupName);
    await page.getByRole('button', { name: 'Create group' }).click();

    const group = page.getByRole('listitem').filter({ hasText: groupName });
    await expect(group).toBeVisible();

    await page.goto('/');
    await openWorkspaceSettings(page, 'Groups');

    await page.getByLabel('Add a group').selectOption({ label: groupName });
    await page.getByRole('button', { name: 'Add', exact: true }).last().click();

    const granted = page.getByRole('listitem').filter({ hasText: groupName });
    await expect(granted).toBeVisible();
    await granted.getByRole('button', { name: 'Role: Editor' }).click();
    await page.getByRole('menuitemradio', { name: 'Viewer' }).click();
    await expect(granted.getByRole('button', { name: 'Role: Viewer' })).toBeVisible();

    await granted.getByRole('button', { name: `Actions for ${groupName}` }).click();
    await page.getByRole('menuitem', { name: 'Revoke' }).click();
    await expect(page.getByText('No group reaches this workspace yet.')).toBeVisible();

    await page.goto('/admin/groups');

    await group.hover();
    await group.getByRole('button', { name: 'Members' }).click();
    await page.getByLabel('Add to this group').fill(ACCOUNT.email);
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    const member = page
      .getByRole('list', { name: `Members of ${groupName}` })
      .getByRole('listitem');
    await expect(member).toContainText(ACCOUNT.email.toLowerCase());
    await member.getByRole('button', { name: /^Actions for / }).click();
    await page.getByRole('menuitem', { name: `Remove from ${groupName}` }).click();
    await expect(page.getByText('Nobody in this group yet')).toBeVisible();

    await group.getByRole('button', { name: `Actions for ${groupName}` }).click();
    await page.getByRole('menuitem', { name: 'Delete' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();
    // The open modal hides the rows from the accessibility tree, so they are counted once it closes.
    await expect(page.getByRole('alertdialog')).toHaveCount(0);
    await expect(page.getByRole('listitem').filter({ hasText: groupName })).toHaveCount(0);
  });

  test('creates a workspace and deletes it from its own settings', async ({ page }) => {
    await openCanvas(page);
    const switcher = page.getByRole('button', { name: /^Workspace:/ });

    await switcher.click();
    const leftover = page.getByRole('menuitemradio', { name: /^Doomed\b/ });
    if ((await leftover.count()) > 0) {
      await leftover.first().click();
      await expect(switcher).toHaveAttribute('aria-label', 'Workspace: Doomed');
    } else {
      await page.keyboard.press('Escape');
    }

    if ((await switcher.getAttribute('aria-label')) !== 'Workspace: Doomed') {
      await switcher.click();
      await page.getByRole('menuitem', { name: /^New workspace/ }).click();
      await page.getByLabel('Workspace name').fill('Doomed');
      await page.getByRole('button', { name: 'Create workspace' }).click();
      await expect(switcher).toHaveAttribute('aria-label', 'Workspace: Doomed');
    }

    await openWorkspaceSettings(page);
    await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Doomed');

    await page.getByRole('button', { name: 'Delete workspace…' }).click();
    const dialog = page.getByRole('alertdialog');
    await expect(dialog.getByText(/This deletes the workspace and its 1 board\./)).toBeVisible();
    await dialog.getByRole('button', { name: 'Delete workspace', exact: true }).click();
    await expect(page.getByRole('alertdialog')).toHaveCount(0);

    await expect(page.getByRole('button', { name: 'Add note' })).toBeVisible();
    await switcher.click();
    await expect(page.getByRole('menuitemradio', { name: /^Doomed\b/ })).toHaveCount(0);
    await page.keyboard.press('Escape');

    // The other tests of the suite expect the Smoke workspace to be the current one.
    if ((await switcher.getAttribute('aria-label')) !== 'Workspace: Smoke') {
      await switcher.click();
      await page
        .getByRole('menuitemradio', { name: /^Smoke\b/ })
        .first()
        .click();
      await expect(switcher).toHaveAttribute('aria-label', 'Workspace: Smoke');
    }
  });
});

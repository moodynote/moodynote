import type { Page } from '@playwright/test';
import { expect, test } from './support';

const deleteAccount = async (page: Page, email: string): Promise<void> => {
  const failure = await page.evaluate(async (address) => {
    const refreshed = await fetch('/api/auth/refresh', { method: 'POST' });
    if (!refreshed.ok) return `the refresh answered ${String(refreshed.status)}`;
    const { accessToken } = (await refreshed.json()) as { accessToken: string };
    const headers = { authorization: `Bearer ${accessToken}` };
    const found = await fetch(`/api/users?search=${encodeURIComponent(address)}`, { headers });
    const { users } = (await found.json()) as { users: { id: string; email: string }[] };
    const account = users.find((user) => user.email === address);
    if (account === undefined) return 'the account is not there';
    const removed = await fetch(`/api/users/${account.id}?now=true`, { method: 'DELETE', headers });
    return removed.ok ? null : `deleting the account answered ${String(removed.status)}`;
  }, email);
  if (failure !== null) throw new Error(failure);
};

const revokeWaitingInvite = async (page: Page, email: string): Promise<void> => {
  const failure = await page.evaluate(async (address) => {
    const refreshed = await fetch('/api/auth/refresh', { method: 'POST' });
    if (!refreshed.ok) return `the refresh answered ${String(refreshed.status)}`;
    const { accessToken } = (await refreshed.json()) as { accessToken: string };
    const headers = { authorization: `Bearer ${accessToken}` };
    const listed = await fetch('/api/invites', { headers });
    const { invites } = (await listed.json()) as { invites: { id: string; email: string }[] };
    const waiting = invites.find((invite) => invite.email === address);
    if (waiting === undefined) return null;
    const revoked = await fetch(`/api/invites/${waiting.id}`, { method: 'DELETE', headers });
    return revoked.ok ? null : `revoking the invite answered ${String(revoked.status)}`;
  }, email);
  if (failure !== null) throw new Error(failure);
};

const sendInvite = async (page: Page, email: string): Promise<string> => {
  await page.goto('/admin/users');
  await page.getByRole('button', { name: 'Invite', exact: true }).click();
  await page.getByLabel('Email').fill(email);
  await page.getByRole('button', { name: 'Send invite' }).click();
  await expect(
    page.getByRole('status').filter({ hasText: /Invite sent to|Email is not set up/ }),
  ).toBeVisible();
  const link = await page.getByLabel('Invite link').inputValue();
  await page.getByRole('button', { name: 'Close' }).click();
  // The link's host is where the API places the app, which may not be the app under test.
  return new URL(link).pathname;
};

test.describe('invites', () => {
  test('an administrator invites an address, and the link makes the account', async ({
    page,
    browser,
  }) => {
    const email = `invite-${String(Date.now())}@moodynote.test`;
    let isAccountCreated = false;
    try {
      const path = await sendInvite(page, email);

      const row = page.getByRole('listitem').filter({ hasText: email });
      await expect(row).toContainText(/Invited by .+/);
      await expect(row.getByText('Status Expires in 7 days')).toBeVisible();

      const elsewhere = await browser.newContext();
      try {
        const other = await elsewhere.newPage();
        await other.goto(path);
        await expect(other.getByText(/invited you\.$/)).toBeVisible();
        await expect(other.getByLabel('Email')).toHaveValue(email);
        await other.getByLabel('Display name').fill('Newcomer');
        await other.getByLabel('Password', { exact: true }).fill('an-invited-passphrase');
        await other.getByRole('button', { name: 'Create account' }).click();

        await expect(other.getByRole('heading', { name: 'You', exact: true })).toBeVisible();
        await expect(other.getByLabel('Display name')).toHaveValue('Newcomer');
        await other.getByRole('button', { name: 'Continue' }).click();
        await other.locator('[data-practice]').getByRole('button', { name: 'Skip' }).click();

        await expect(other.getByText('Nothing to open yet')).toBeVisible();
        isAccountCreated = true;
        await expect(other).not.toHaveURL(/\/invite\//);

        await other.keyboard.press('Control+k');
        await expect(other.getByRole('combobox', { name: 'Search actions' })).toBeFocused();
        await expect(other.locator('[data-command="go-account"]')).toBeVisible();
        await expect(other.locator('[data-command="go-workspace"]')).toHaveCount(0);
        await other.keyboard.press('Escape');
      } finally {
        await elsewhere.close();
      }

      const later = await browser.newContext();
      try {
        const again = await later.newPage();
        await again.goto(path);
        await expect(again.getByText('You already have an account')).toBeVisible();
      } finally {
        await later.close();
      }

      await page.reload();
      await page.getByLabel('Find').fill(email);
      const account = page.getByRole('listitem').filter({ hasText: email });
      await expect(account).toContainText('Newcomer');
      await expect(account).not.toContainText('Invited by');
    } finally {
      if (isAccountCreated) await deleteAccount(page, email);
      else await revokeWaitingInvite(page, email);
    }
  });

  test('a revoked invite no longer works', async ({ page, browser }) => {
    const email = `revoked-${String(Date.now())}@moodynote.test`;
    try {
      const path = await sendInvite(page, email);

      await page
        .getByRole('listitem')
        .filter({ hasText: email })
        .getByRole('button', { name: `Actions for ${email}` })
        .click();
      await page.getByRole('menuitem', { name: 'Revoke' }).click();
      await expect(page.getByRole('listitem').filter({ hasText: email })).toHaveCount(0);

      const elsewhere = await browser.newContext();
      try {
        const other = await elsewhere.newPage();
        await other.goto(path);
        await expect(other.getByText('This invite no longer works')).toBeVisible();
      } finally {
        await elsewhere.close();
      }
    } finally {
      await revokeWaitingInvite(page, email);
    }
  });
});

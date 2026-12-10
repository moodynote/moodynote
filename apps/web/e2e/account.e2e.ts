import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { expect, ensureOnApp, getPastTheWayIn, test } from './support';

const PASSWORD = 'a-leaving-passphrase-long-enough';

const makeAccount = async (page: Page, email: string): Promise<void> => {
  const failure = await page.evaluate(
    async ({ address, password }) => {
      const refreshed = await fetch('/api/auth/refresh', { method: 'POST' });
      if (!refreshed.ok) return `the refresh answered ${String(refreshed.status)}`;
      const { accessToken } = (await refreshed.json()) as { accessToken: string };
      const made = await fetch('/api/users', {
        method: 'POST',
        headers: { authorization: `Bearer ${accessToken}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          email: address,
          password,
          displayName: 'Leaving',
          globalRole: 'member',
        }),
      });
      return made.ok ? null : `making the account answered ${String(made.status)}`;
    },
    { address: email, password: PASSWORD },
  );
  if (failure !== null) throw new Error(failure);
};

let createdEmail: string | null = null;
// A hook still runs after a timeout; without now=true a deleted account waits a month.
test.afterEach(async ({ page }) => {
  if (createdEmail === null) return;
  const address = createdEmail;
  createdEmail = null;
  await ensureOnApp(page);
  await page.evaluate(async (email) => {
    const refreshed = await fetch('/api/auth/refresh', { method: 'POST' });
    if (!refreshed.ok) return;
    const { accessToken } = (await refreshed.json()) as { accessToken: string };
    const headers = { authorization: `Bearer ${accessToken}` };
    const found = await fetch(`/api/users?search=${encodeURIComponent(email)}`, { headers });
    const { users } = (await found.json()) as { users: { id: string; email: string }[] };
    const account = users.find((user) => user.email === email);
    if (account !== undefined) {
      await fetch(`/api/users/${account.id}?now=true`, { method: 'DELETE', headers });
    }
  }, address);
});

test.describe('your account', () => {
  test('downloads your data, then deletes you and lets you in no more', async ({
    page,
    browser,
  }) => {
    test.setTimeout(90_000);
    const email = `leaving-${String(Date.now())}@moodynote.test`;
    await ensureOnApp(page);
    await makeAccount(page, email);
    createdEmail = email;

    const elsewhere = await browser.newContext();
    try {
      const leaving = await elsewhere.newPage();
      await leaving.goto('/');
      await leaving.getByLabel('Email').fill(email);
      await leaving.getByLabel('Password', { exact: true }).fill(PASSWORD);
      await leaving.getByRole('button', { name: 'Sign in' }).click();
      await getPastTheWayIn(leaving, leaving.getByRole('button', { name: /^Account:/ }));

      await leaving.goto('/account/data');
      const download = leaving.waitForEvent('download');
      await leaving.getByRole('button', { name: 'Download' }).click();
      const saved = await download;
      expect(saved.suggestedFilename()).toMatch(/^moodynote-data-\d{4}-\d{2}-\d{2}\.zip$/);
      const zip = await readFile(await saved.path());
      expect(zip.subarray(0, 4).toString('latin1')).toBe('PK\u0003\u0004');
      expect(zip.toString('utf8')).toContain('profile.json');
      expect(zip.toString('utf8')).toContain(email);

      await leaving.getByLabel('Password', { exact: true }).fill(PASSWORD);
      await leaving.getByRole('button', { name: 'Delete account', exact: true }).click();
      const question = leaving.getByRole('alertdialog', { name: 'Delete your account?' });
      await question.getByRole('button', { name: 'Delete account' }).click();

      await expect(leaving.getByLabel('Email')).toBeVisible();
      await leaving.getByLabel('Email').fill(email);
      await leaving.getByLabel('Password', { exact: true }).fill(PASSWORD);
      await leaving.getByRole('button', { name: 'Sign in' }).click();
      await expect(leaving.getByRole('alert')).toBeVisible();
    } finally {
      await elsewhere.close();
    }
  });
});

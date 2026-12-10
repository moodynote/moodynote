import type { Page } from '@playwright/test';
import { expect, ensureOnApp, test } from './support';

const PASSWORD = 'a-newcomer-passphrase-long-enough';

let createdAccountEmail: string | null = null;

const administerAccount = (page: Page, accountAction: 'make' | 'remove', email: string) =>
  page.evaluate(
    async ({ action, address, password }) => {
      const refreshed = await fetch('/api/auth/refresh', { method: 'POST' });
      if (!refreshed.ok) return `the refresh answered ${String(refreshed.status)}`;
      const { accessToken } = (await refreshed.json()) as { accessToken: string };
      const headers = {
        authorization: `Bearer ${accessToken}`,
        'content-type': 'application/json',
      };
      if (action === 'make') {
        const createResponse = await fetch('/api/users', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            email: address,
            password,
            displayName: 'Newcomer',
            globalRole: 'member',
          }),
        });
        return createResponse.ok
          ? null
          : `making the account answered ${String(createResponse.status)}`;
      }
      const searchResponse = await fetch(`/api/users?search=${encodeURIComponent(address)}`, {
        headers,
      });
      const { users } = (await searchResponse.json()) as {
        users: { id: string; email: string }[];
      };
      const account = users.find((user) => user.email === address);
      if (account !== undefined) {
        await fetch(`/api/users/${account.id}?now=true`, { method: 'DELETE', headers });
      }
      return null;
    },
    { action: accountAction, address: email, password: PASSWORD },
  );

test.afterEach(async ({ page }) => {
  await page.unrouteAll({ behavior: 'ignoreErrors' });
  if (createdAccountEmail === null) return;
  const address = createdAccountEmail;
  createdAccountEmail = null;
  await ensureOnApp(page);
  await administerAccount(page, 'remove', address);
});

test.describe('you', () => {
  test('a new account chooses its name and colour once, at its first sign-in', async ({
    page,
    browser,
  }) => {
    const email = `newcomer-${String(Date.now())}@moodynote.test`;
    await ensureOnApp(page);
    const failure = await administerAccount(page, 'make', email);
    if (failure !== null) throw new Error(failure);
    createdAccountEmail = email;

    const newcomerContext = await browser.newContext();
    try {
      const newcomerPage = await newcomerContext.newPage();
      await newcomerPage.goto('/');
      await newcomerPage.getByLabel('Email').fill(email);
      await newcomerPage.getByLabel('Password', { exact: true }).fill(PASSWORD);
      await newcomerPage.getByRole('button', { name: 'Sign in' }).click();

      await expect(newcomerPage.getByRole('heading', { name: 'You', exact: true })).toBeVisible();
      await expect(newcomerPage.getByText('6 / 6')).toHaveCount(0);
      const displayNameField = newcomerPage.getByLabel('Display name');
      await expect(displayNameField).toHaveValue('Newcomer');

      await displayNameField.fill('Ada Lovelace');
      await newcomerPage.getByRole('radio', { name: 'Blue' }).check();
      await newcomerPage.getByRole('button', { name: 'Continue' }).click();
      await newcomerPage.locator('[data-practice]').getByRole('button', { name: 'Skip' }).click();
      await expect(newcomerPage.getByText('Nothing to open yet')).toBeVisible();

      await newcomerPage.reload();
      await expect(newcomerPage.getByText('Nothing to open yet')).toBeVisible();
      await expect(newcomerPage.getByRole('heading', { name: 'You', exact: true })).toHaveCount(0);
      const newcomerUser = await newcomerPage.evaluate(async () => {
        const refreshed = await fetch('/api/auth/refresh', { method: 'POST' });
        return ((await refreshed.json()) as { user: unknown }).user;
      });
      expect(newcomerUser).toMatchObject({
        displayName: 'Ada Lovelace',
        handColor: 'blue',
        welcomed: true,
      });
    } finally {
      await newcomerContext.close();
    }
  });

  test("is the first run's last step, after the first workspace", async ({ page }) => {
    // The welcome is faked and caught, so the run's own account keeps its name and colour.
    let user: Record<string, unknown> = {};
    let sentWelcome: unknown = null;
    await page.route('**/api/auth/refresh', async (route) => {
      if (sentWelcome !== null) return route.fallback();
      const response = await route.fetch();
      const realSession = (await response.json()) as { user: Record<string, unknown> };
      user = realSession.user;
      return route.fulfill({
        response,
        json: { ...realSession, user: { ...user, welcomed: false } },
      });
    });
    await page.route('**/api/instance/settings', async (route) => {
      const response = await route.fetch();
      const realSettings = (await response.json()) as Record<string, unknown>;
      await route.fulfill({ response, json: { ...realSettings, setupStep: 'you' } });
    });
    await page.route('**/api/auth/me/welcome', async (route) => {
      sentWelcome = route.request().postDataJSON();
      await route.fulfill({ json: { ...user, welcomed: true } });
    });

    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'You', exact: true })).toBeVisible();
    await expect(page.getByText('6 / 6')).toBeVisible();
    await page.getByLabel('Display name').fill('Ada');
    await page.getByRole('radio', { name: 'Plum' }).check();
    await page.getByRole('button', { name: 'Continue' }).click();

    await expect(page.getByRole('button', { name: 'Add note' })).toBeVisible();
    expect(sentWelcome).toEqual({ displayName: 'Ada', handColor: 'plum' });
  });
});

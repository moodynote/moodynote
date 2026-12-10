import type { Page } from '@playwright/test';
import { expect, ensureOnApp, test } from './support';

const FAKE_PROVIDER = 'e2e provider';

const oidcSection = (page: Page) => page.locator('form').filter({ hasText: 'Client secret' });

// Answers the name of a provider that is not this test's, which is left in place; null otherwise.
const removeFakeProvider = async (page: Page): Promise<string | null> => {
  await ensureOnApp(page);
  return page.evaluate(async (fakeProviderName) => {
    const refreshed = await fetch('/api/auth/refresh', { method: 'POST' });
    if (!refreshed.ok) return null;
    const { accessToken } = (await refreshed.json()) as { accessToken: string };
    const authorization = `Bearer ${accessToken}`;
    const settingsResponse = await fetch('/api/instance/oidc', { headers: { authorization } });
    const { settings } = (await settingsResponse.json()) as {
      settings: { providerName: string } | null;
    };
    if (settings === null) return null;
    if (settings.providerName !== fakeProviderName) return settings.providerName;
    await fetch('/api/instance/oidc', { method: 'DELETE', headers: { authorization } });
    return null;
  }, FAKE_PROVIDER);
};

test.describe('OIDC', () => {
  test.afterEach(async ({ page }) => {
    await removeFakeProvider(page);
  });

  test('an administrator sets up a provider, checks it and removes it, never switching it on', async ({
    page,
  }) => {
    test.skip((await removeFakeProvider(page)) !== null, 'this instance has a provider of its own');

    await page.goto('/admin/sign-in');
    const section = oidcSection(page);
    await expect(section.getByLabel('Redirect URL', { exact: true })).toHaveValue(
      /\/api\/auth\/oidc\/callback$/,
    );
    await expect(section.getByLabel('Sign in through the provider')).not.toBeChecked();
    await expect(section.getByLabel('Scopes')).toHaveCount(0);

    await section.getByLabel('Provider name', { exact: true }).fill(FAKE_PROVIDER);
    await expect(
      section.getByText(`The sign-in button reads "Sign in with your ${FAKE_PROVIDER} account".`),
    ).toBeVisible();
    await section.getByLabel('Issuer URL', { exact: true }).fill('https://oidc.invalid');
    await section.getByLabel('Client ID').fill('moodynote-e2e');

    await section.getByRole('button', { name: 'Save' }).click();
    await expect(section.getByText('Fill this in.')).toBeVisible();

    await section.getByLabel('Client secret').fill('not-a-real-secret');
    await section.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('main').locator('header').getByRole('status')).toHaveText('Saved');
    await expect(section.getByLabel('Client secret')).toHaveValue('');
    await expect(section.getByLabel('Client secret')).toHaveAttribute('placeholder', 'Saved');

    await section.getByRole('button', { name: 'Check' }).click();
    await expect(section.getByRole('status').filter({ hasText: 'oidc.invalid' })).toBeVisible({
      timeout: 20_000,
    });

    const capabilities = await page.evaluate(async () => {
      const response = await fetch('/api/auth/capabilities');
      return (await response.json()) as { oidcEnabled: boolean };
    });
    expect(capabilities.oidcEnabled).toBe(false);

    await section.getByRole('button', { name: 'Remove' }).click();
    await expect(section.getByRole('button', { name: 'Remove' })).toHaveCount(0);
    await expect(section.getByLabel('Provider name', { exact: true })).toHaveValue('');
  });

  test('with a provider on, the sign-in page offers it first and a password behind a link', async ({
    browser,
  }) => {
    const signedOutContext = await browser.newContext();
    try {
      const page = await signedOutContext.newPage();
      // Faked for this page alone, so the instance's own settings never change.
      await page.route('**/api/auth/capabilities', async (route) => {
        const response = await route.fetch();
        const realCapabilities = (await response.json()) as Record<string, unknown>;
        const json = { ...realCapabilities, oidcEnabled: true, oidcProviderName: FAKE_PROVIDER };
        await route.fulfill({ response, json });
      });

      await page.goto('/');
      await expect(
        page.getByRole('link', { name: `Sign in with your ${FAKE_PROVIDER} account` }),
      ).toBeVisible();
      await expect(page.getByLabel('Email')).toHaveCount(0);

      await page.getByRole('button', { name: 'Use a password instead' }).click();
      await expect(page.getByLabel('Email')).toBeFocused();
      await expect(page.getByText('or with a password')).toBeVisible();

      await page.goto('/login?oidc=unavailable');
      await expect(page.getByText(`${FAKE_PROVIDER} could not sign you in.`)).toBeVisible();
      await expect(page.getByLabel('Email')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Use a password instead' })).toHaveCount(0);
    } finally {
      await signedOutContext.close();
    }
  });
});

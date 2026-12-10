import type { Page } from '@playwright/test';
import { expect, test } from './support';

// Setup answers are caught and answered here, so the instance's own settings never change.
const fakeSetupStep = async (
  page: Page,
  initialState: { step: string | null; postponed: boolean },
) => {
  let currentState = initialState;
  let realSettings: Record<string, unknown> = {};
  let accessAnswer: Record<string, unknown> = {};
  const composeSettings = () => ({
    ...realSettings,
    ...accessAnswer,
    setupStep: currentState.step,
    emailPostponed: currentState.postponed,
  });

  await page.route('**/api/instance/settings', async (route) => {
    const response = await route.fetch();
    realSettings = (await response.json()) as Record<string, unknown>;
    await route.fulfill({ response, json: composeSettings() });
  });

  const sentAnswers: { access: unknown[]; email: unknown[] } = { access: [], email: [] };
  await page.route('**/api/instance/setup/access', async (route) => {
    const body = route.request().postDataJSON() as Record<string, unknown>;
    sentAnswers.access.push(body);
    accessAnswer = body;
    currentState = { ...currentState, step: 'email' };
    await route.fulfill({ json: composeSettings() });
  });
  await page.route('**/api/instance/setup/email', async (route) => {
    const body = route.request().postDataJSON() as { postponed: boolean };
    sentAnswers.email.push(body);
    currentState = { step: 'workspace', postponed: body.postponed };
    await route.fulfill({ json: composeSettings() });
  });
  return sentAnswers;
};

test.describe('the first run', () => {
  test.afterEach(async ({ page }) => {
    await page.unrouteAll({ behavior: 'ignoreErrors' });
  });

  test('holds an administrator on who gets in, then on email, until Later', async ({ page }) => {
    const sentAnswers = await fakeSetupStep(page, { step: 'access', postponed: false });
    await page.route('**/api/instance/oidc/check', (route) =>
      route.fulfill({ json: { found: true, detail: 'Found https://id.example.com' } }),
    );

    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Who gets in' })).toBeVisible();
    await expect(page.getByText('3 / 6')).toBeVisible();
    await expect(page.getByRole('radio', { name: 'Invite only' })).toBeChecked();

    await page.getByRole('radio', { name: 'OpenID Connect' }).check();
    const continueButton = page.getByRole('button', { name: 'Continue' });
    await expect(continueButton).toBeDisabled();
    await page.getByLabel('Issuer URL').fill('https://id.example.com');
    await page.getByRole('button', { name: 'Check' }).click();
    await expect(page.getByText('The provider answered.')).toBeVisible();
    await expect(continueButton).toBeEnabled();

    await page.getByRole('radio', { name: 'None' }).check();
    await page.getByRole('radio', { name: 'Anyone can sign up' }).check();
    await continueButton.click();

    await expect(page.getByRole('heading', { name: 'Email' })).toBeVisible();
    await expect(page.getByText('4 / 6')).toBeVisible();
    expect(sentAnswers.access).toEqual([{ registrationEnabled: true, oidcEnabled: false }]);
    await expect(page.getByRole('button', { name: 'Continue' })).toBeDisabled();

    await page.getByRole('button', { name: 'Back' }).click();
    await expect(page.getByRole('heading', { name: 'Who gets in' })).toBeVisible();
    await expect(page.getByRole('radio', { name: 'Anyone can sign up' })).toBeChecked();
    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(page.getByRole('heading', { name: 'Email' })).toBeVisible();

    await page.getByRole('button', { name: 'Later' }).click();
    await expect(page.getByRole('button', { name: /^Account:/ })).toBeVisible();
    expect(sentAnswers.email).toEqual([{ postponed: true }]);
  });

  test('marks Email in the administration while it is postponed', async ({ page }) => {
    await fakeSetupStep(page, { step: null, postponed: true });
    await page.goto('/admin/general');

    const menu = page.getByRole('navigation', { name: 'Settings' });
    await expect(
      menu.getByRole('link', { name: /^Email/ }).getByRole('img', { name: 'Not set up' }),
    ).toBeVisible();

    await page.goto('/account');
    await expect(menu.getByRole('link', { name: /^Email/ })).toHaveCount(0);
    await expect(
      menu.getByRole('link', { name: /^Instance/ }).getByRole('img', { name: 'Not set up' }),
    ).toBeVisible();
  });
});

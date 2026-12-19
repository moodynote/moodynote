import type { Locator, Page } from '@playwright/test';
import { expect, ensureOnApp, test } from './support';

const SETTLED_MS = 400;

const readSmokeWorkspaceId = async (page: Page): Promise<string> => {
  await page.goto('/');
  await page.waitForURL(/\/w\/[^/]+/);
  return /\/w\/([^/]+)/.exec(page.url())?.[1] ?? '';
};

const menuOf = (page: Page): Locator => page.getByRole('navigation', { name: 'Settings' });

const scopesOf = (page: Page): Locator => menuOf(page).getByRole('group', { name: 'Settings for' });

const pageTitle = (page: Page, name: string): Locator =>
  page.getByRole('heading', { level: 1, name, exact: true });

const saveStatusOf = (page: Page): Locator =>
  page.getByRole('main').locator('header').getByRole('status');

const countPaletteRows = async (page: Page): Promise<number> => {
  const palettes = page.getByRole('radiogroup', { name: 'Palette' }).getByRole('radio');
  await expect(palettes).toHaveCount(6);
  const tops = await palettes.evaluateAll((cards) =>
    cards.map((card) => Math.round(card.getBoundingClientRect().top)),
  );
  return new Set(tops).size;
};

test.describe('the settings pages', () => {
  test.afterEach(async ({ page }) => {
    await page.unrouteAll({ behavior: 'ignoreErrors' });
  });

  test('open at their top, however far down the last one was left', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 500 });
    await ensureOnApp(page);
    await page.goto('/account');
    await page.getByRole('button', { name: 'Change password' }).scrollIntoViewIfNeeded();
    await expect(page.getByRole('heading', { level: 1, name: 'Profile' })).not.toBeInViewport();

    await page.getByRole('link', { name: 'Preferences' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Preferences' })).toBeInViewport();
  });

  test('keep a phone where its reader has it, as the workspace reaches the menu', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await ensureOnApp(page);

    let releaseWorkspaces = (): void => undefined;
    const scrolled = new Promise<void>((resolve) => {
      releaseWorkspaces = resolve;
    });
    await page.route('**/api/workspaces', async (route) => {
      await scrolled;
      await route.fallback();
    });
    await page.goto('/account');
    const changePasswordButton = page.getByRole('button', { name: 'Change password' });
    await changePasswordButton.scrollIntoViewIfNeeded();
    await expect(changePasswordButton).toBeInViewport();
    const topBefore = (await changePasswordButton.boundingBox())?.y;
    releaseWorkspaces();
    await expect(scopesOf(page).getByRole('link', { name: 'Smoke' })).toBeAttached();
    await page.waitForTimeout(SETTLED_MS);
    expect((await changePasswordButton.boundingBox())?.y).toBe(topBefore);
  });

  test('give the account three pages: who you are, your keys, your data', async ({ page }) => {
    await ensureOnApp(page);
    await page.getByRole('button', { name: /^Account:/ }).click();
    await page.getByRole('menuitem', { name: 'Profile' }).click();
    await expect(pageTitle(page, 'Profile')).toBeVisible();
    const pages = menuOf(page).getByRole('list');
    const main = page.getByRole('main');
    const sections = main.getByRole('heading', { level: 2 });
    await expect(main.getByRole('group', { name: 'Picture' })).toBeVisible();
    await expect(main.getByRole('radiogroup', { name: 'Colour on boards' })).toBeVisible();
    await expect(main.getByLabel('Display name')).toBeVisible();
    await expect(main.getByRole('group', { name: 'First and last name' })).toBeVisible();
    await expect(main.getByText('An administrator changes it.')).toBeVisible();
    await expect(main.getByRole('button', { name: 'Change password' })).toBeVisible();
    await expect(sections).toHaveCount(0);

    await pages.getByRole('link', { name: 'API keys' }).click();
    await expect(page).toHaveURL(/\/account\/keys$/);
    await expect(pageTitle(page, 'API keys')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Make key' })).toBeVisible();
    await expect(pages.getByRole('link', { name: 'API keys' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expect(pages.getByRole('link', { name: 'Profile' })).not.toHaveAttribute('aria-current');

    await pages.getByRole('link', { name: 'Data' }).click();
    await expect(page).toHaveURL(/\/account\/data$/);
    await expect(pageTitle(page, 'Data')).toBeVisible();
    await expect(main.getByRole('button', { name: 'Download' })).toBeVisible();
    await expect(main.getByRole('group', { name: 'Delete account' })).toBeVisible();
    await expect(sections).toHaveCount(0);

    await page.goto(`/w/${await readSmokeWorkspaceId(page)}/settings`);
    await expect(pageTitle(page, 'General')).toBeVisible();
    await page.keyboard.press('Control+k');
    await page.getByRole('combobox', { name: 'Search boards, cards and actions' }).fill('token');
    await expect(page.locator('[data-command="go-api-keys"]')).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await page.keyboard.press('Enter');
    await expect(pageTitle(page, 'API keys')).toBeVisible();
  });
});

test.describe("a setting's row", () => {
  test('offers Save once a field differs, and says Saved beside the title', async ({ page }) => {
    await ensureOnApp(page);
    await page.goto('/account');
    const saveStatus = saveStatusOf(page);
    const firstName = page.getByLabel('First name');
    const lastName = page.getByLabel('Last name', { exact: true });
    const saveButton = page
      .locator('form')
      .filter({ has: firstName })
      .getByRole('button', { name: 'Save' });
    const savedNames = { first: await firstName.inputValue(), last: await lastName.inputValue() };

    await expect(saveButton).toBeHidden();
    await firstName.fill(`${savedNames.first}x`);
    await expect(saveButton).toBeVisible();
    await firstName.press('Escape');
    await expect(firstName).toHaveValue(savedNames.first);
    await expect(saveButton).toBeHidden();

    const runSuffix = String(Date.now()).slice(-5);
    await firstName.fill(`Ada ${runSuffix}`);
    await lastName.fill(`Lovelace ${runSuffix}`);
    await lastName.press('Enter');
    await expect(saveStatus).toHaveText('Saved');
    await expect(saveButton).toBeHidden();
    await page.reload();
    await expect(firstName).toHaveValue(`Ada ${runSuffix}`);
    await expect(lastName).toHaveValue(`Lovelace ${runSuffix}`);

    await firstName.fill(savedNames.first);
    await lastName.fill(savedNames.last);
    await lastName.press('Tab');
    await expect(saveButton).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(saveStatus).toHaveText('Saved');
    await expect(firstName).toBeFocused();
    await expect(saveButton).toBeHidden();
  });

  test('stops a name left empty, and opens the password only when asked', async ({ page }) => {
    await ensureOnApp(page);
    await page.goto('/account');
    const displayName = page.getByLabel('Display name');
    const savedDisplayName = await displayName.inputValue();

    await displayName.fill('');
    await page
      .locator('form')
      .filter({ has: displayName })
      .getByRole('button', { name: 'Save' })
      .click();
    await expect(page.getByText('Fill this in.')).toBeVisible();
    await expect(displayName).toBeFocused();
    await displayName.press('Escape');
    await expect(displayName).toHaveValue(savedDisplayName);
    await expect(page.getByText('Fill this in.')).toHaveCount(0);

    const changePasswordButton = page.getByRole('button', { name: 'Change password' });
    await expect(page.getByLabel('Current password')).toHaveCount(0);
    await changePasswordButton.click();
    await expect(page.getByLabel('Current password')).toBeFocused();
    await expect(page.getByLabel('New password', { exact: true })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByLabel('Current password')).toHaveCount(0);
    await expect(changePasswordButton).toBeFocused();
  });

  test('saves a choice as it is made, and says so beside the title', async ({ page }) => {
    await ensureOnApp(page);
    await page.goto('/settings');
    const saveStatus = saveStatusOf(page);
    const theme = page.getByRole('group', { name: 'Theme' });
    const system = theme.getByRole('button', { name: 'System' });
    await expect(saveStatus).toBeEmpty();
    await theme.getByRole('button', { name: 'Dark' }).click();
    await expect(saveStatus).toHaveText('Saved');
    await system.click();
    await expect(system).toHaveAttribute('aria-pressed', 'true');
  });

  test('stops a number not whole or out of its range before it is sent', async ({ page }) => {
    await ensureOnApp(page);
    let settingsPatchCount = 0;
    page.on('request', (request) => {
      if (request.method() === 'PATCH' && request.url().endsWith('/instance/settings'))
        settingsPatchCount += 1;
    });
    await page.goto('/admin/general');
    const uploadLimit = page.getByLabel('Image upload limit', { exact: true });
    const savedUploadLimit = await uploadLimit.inputValue();

    // In megabytes, as the row shows them; the API counts bytes.
    await uploadLimit.fill('0');
    await uploadLimit.press('Enter');
    await expect(page.getByText('At least 1.')).toBeVisible();
    await expect(uploadLimit).toBeFocused();
    await uploadLimit.fill('26');
    await expect(page.getByText('At most 25.')).toBeVisible();
    await uploadLimit.fill('2.5');
    await expect(page.getByText('Check this value.')).toBeVisible();
    await uploadLimit.press('Escape');
    await expect(uploadLimit).toHaveValue(savedUploadLimit);
    await expect(page.getByText('Check this value.')).toHaveCount(0);

    const instanceName = page.getByLabel('Instance name', { exact: true });
    await instanceName.fill('');
    await instanceName.press('Enter');
    await expect(page.getByText('Fill this in.')).toBeVisible();
    await instanceName.press('Escape');
    await expect(instanceName).not.toHaveValue('');
    expect(settingsPatchCount).toBe(0);
  });
});

test.describe('the settings menu', () => {
  test.afterEach(async ({ page }) => {
    await page.unrouteAll({ behavior: 'ignoreErrors' });
  });

  test('lists one scope at a time, under a switch between them', async ({ page }) => {
    await ensureOnApp(page);
    await page.goto('/account');
    const scopes = scopesOf(page);
    const pages = menuOf(page).getByRole('list').getByRole('link');

    await expect(scopes.getByRole('link')).toHaveText(['You', 'Smoke', 'Instance']);
    await expect(scopes.getByRole('link', { name: 'You' })).toHaveAttribute('aria-current', 'true');
    await expect(pages).toHaveText(['Profile', 'Preferences', 'API keys', 'Data']);
    await expect(pages.first()).toHaveAttribute('aria-current', 'page');

    await scopes.getByRole('link', { name: 'Smoke' }).click();
    await expect(pageTitle(page, 'General')).toBeVisible();
    await expect(scopes.getByRole('link', { name: 'Smoke' })).toHaveAttribute(
      'aria-current',
      'true',
    );
    await expect(scopes.getByRole('link', { name: 'You' })).not.toHaveAttribute('aria-current');
    await expect(pages).toHaveText([
      'General',
      /^People/,
      /^Groups/,
      'Shared links',
      'Trash',
      'Templates',
      'Webhooks',
    ]);

    await scopes.getByRole('link', { name: 'Instance' }).click();
    await expect(pageTitle(page, 'Users')).toBeVisible();
    await expect(pages).toHaveText([
      'Users',
      'Groups',
      'General',
      'Sign-in',
      'Email',
      'History',
      'Trash',
      'Audit log',
    ]);
  });

  test('opens a scope on the page last read in it', async ({ page }) => {
    await ensureOnApp(page);
    await page.goto('/admin/users');
    const scopes = scopesOf(page);
    const pages = menuOf(page).getByRole('list');

    await pages.getByRole('link', { name: 'Email' }).click();
    await expect(pageTitle(page, 'Email')).toBeVisible();
    await scopes.getByRole('link', { name: 'You' }).click();
    await expect(pageTitle(page, 'Profile')).toBeVisible();
    await pages.getByRole('link', { name: 'Preferences' }).click();
    await expect(pageTitle(page, 'Preferences')).toBeVisible();

    await scopes.getByRole('link', { name: 'Instance' }).click();
    await expect(pageTitle(page, 'Email')).toBeVisible();
    await scopes.getByRole('link', { name: 'You' }).click();
    await expect(pageTitle(page, 'Preferences')).toBeVisible();
    await scopes.getByRole('link', { name: 'You' }).click();
    await expect(pageTitle(page, 'Preferences')).toBeVisible();
  });

  test('on a phone keeps the pages in a menu under the switch', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await ensureOnApp(page);
    await page.goto('/account');
    const menu = menuOf(page);

    await expect(menu.getByRole('list')).toBeHidden();
    await menu.getByRole('button', { name: 'Page: Profile' }).click();
    await expect(page.getByRole('menuitem')).toHaveText([
      'Profile',
      'Preferences',
      'API keys',
      'Data',
    ]);
    await page.getByRole('menuitem', { name: 'Preferences' }).click();
    await expect(pageTitle(page, 'Preferences')).toBeVisible();
    await expect(menu.getByRole('button', { name: 'Page: Preferences' })).toBeVisible();

    await scopesOf(page).getByRole('link', { name: 'Instance' }).click();
    await menu.getByRole('button', { name: 'Page: Users' }).click();
    await page.getByRole('menuitem', { name: 'Audit log' }).click();
    await expect(pageTitle(page, 'Audit log')).toBeVisible();
    await expect(menu.getByRole('button', { name: 'Page: Audit log' })).toBeVisible();

    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      390,
    );
  });

  test('shows the instance to an administrator, and of a workspace what the role opens', async ({
    page,
  }) => {
    await ensureOnApp(page);
    await page.route('**/api/auth/refresh', async (route) => {
      const response = await route.fetch();
      const session = (await response.json()) as { user: Record<string, unknown> };
      await route.fulfill({
        response,
        json: { ...session, user: { ...session.user, globalRole: 'member' } },
      });
    });
    let hasNoWorkspaces = false;
    await page.route('**/api/workspaces', async (route) => {
      if (route.request().method() !== 'GET') return route.fallback();
      const response = await route.fetch();
      const allWorkspaces = (await response.json()) as { name: string }[];
      await route.fulfill({
        response,
        json: hasNoWorkspaces
          ? []
          : allWorkspaces
              .filter((workspace) => workspace.name === 'Smoke')
              .map((workspace) => ({ ...workspace, role: 'viewer' })),
      });
    });

    await page.goto('/account');
    const scopes = scopesOf(page);
    await expect(scopes.getByRole('link')).toHaveText(['You', 'Smoke']);
    await scopes.getByRole('link', { name: 'Smoke' }).click();
    await expect(menuOf(page).getByRole('list').getByRole('link')).toHaveText([
      'General',
      /^People/,
      /^Groups/,
      'Shared links',
      'Trash',
    ]);

    hasNoWorkspaces = true;
    await page.goto('/account');
    await expect(menuOf(page).getByRole('list').getByRole('link')).toHaveText([
      'Profile',
      'Preferences',
      'API keys',
      'Data',
    ]);
    await expect(scopes).toHaveCount(0);
  });
});

test.describe('the settings forms', () => {
  test.afterEach(async ({ page }) => {
    await page.unrouteAll({ behavior: 'ignoreErrors' });
  });

  test('a button pressed too early says what is missing', async ({ page }) => {
    await ensureOnApp(page);
    const workspaceId = await readSmokeWorkspaceId(page);

    await page.goto(`/w/${workspaceId}/settings/people`);
    const addSomeoneField = page.getByLabel('Add someone');
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'Fill this in.' })).toBeVisible();
    await expect(addSomeoneField).toBeFocused();
    await expect(addSomeoneField).toHaveAttribute('aria-invalid', 'true');
    await addSomeoneField.fill('a');
    await expect(page.getByText('Fill this in.')).toHaveCount(0);

    await page.goto('/account/keys');
    const keys = page.getByRole('main');
    await keys.getByRole('button', { name: 'Make key' }).click();
    await expect(keys.getByRole('alert')).toHaveText('Fill this in.');
    await expect(keys.getByLabel('Name')).toBeFocused();

    await page.goto('/account/data');
    const deleteAccountGroup = page.getByRole('group', { name: 'Delete account' });
    await deleteAccountGroup.getByRole('button', { name: 'Delete account', exact: true }).click();
    await expect(deleteAccountGroup.getByText('Fill this in.')).toBeVisible();
    await expect(deleteAccountGroup.getByLabel('Password')).toBeFocused();
    await expect(page.getByText('Delete your account?')).toHaveCount(0);

    await page.goto(`/w/${workspaceId}/settings/webhooks`);
    // The first press opens the form, the second is the form's own button.
    await page.getByRole('button', { name: 'Add webhook' }).click();
    await page.getByRole('button', { name: 'Add webhook' }).click();
    await expect(page.getByText('Fill this in.')).toHaveCount(2);
    await expect(page.getByLabel('Name')).toBeFocused();

    await page.goto('/admin/groups');
    await page.getByRole('button', { name: 'Create group' }).click();
    await expect(page.getByRole('alert')).toHaveText('Fill this in.');
    await expect(page.getByLabel('Group name')).toBeFocused();
  });

  test('a workspace has a Save once its name is another', async ({ page }) => {
    await ensureOnApp(page);
    await page.goto(`/w/${await readSmokeWorkspaceId(page)}/settings`);
    const workspaceName = page.getByLabel('Name', { exact: true });
    const saveButton = page.getByRole('button', { name: 'Save' });
    await expect(workspaceName).toHaveValue('Smoke');
    await expect(saveButton).toBeHidden();

    await workspaceName.fill('Smoke, another');
    await expect(saveButton).toBeVisible();

    await workspaceName.fill('');
    await saveButton.click();
    await expect(page.getByText('Fill this in.')).toBeVisible();
    await expect(workspaceName).toBeFocused();

    await workspaceName.press('Escape');
    await expect(workspaceName).toHaveValue('Smoke');
    await expect(page.getByText('Fill this in.')).toHaveCount(0);
    await expect(saveButton).toBeHidden();
  });

  test('six palettes stand in a row, three and three on a phone', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await ensureOnApp(page);
    await page.goto('/settings');
    expect(await countPaletteRows(page)).toBe(1);

    await page.setViewportSize({ width: 390, height: 844 });
    await expect.poll(() => countPaletteRows(page)).toBe(2);
  });

  test('a number stands in a field its own width, its unit beside it', async ({ page }) => {
    await ensureOnApp(page);
    await page.goto('/admin/history');
    const pauseField = page.getByLabel('Version after a pause of', { exact: true });
    await expect(pauseField).toBeVisible();
    const fieldBox = await pauseField.boundingBox();
    const unitBox = await page.getByText('minutes', { exact: true }).first().boundingBox();
    expect(fieldBox?.width).toBeLessThan(140);
    expect(unitBox?.x).toBeGreaterThan((fieldBox?.x ?? 0) + (fieldBox?.width ?? 0));
    await expect(pauseField).toHaveAccessibleDescription('minutes');
  });

  test('an empty list says so where its first row would stand', async ({ page }) => {
    await ensureOnApp(page);
    const workspaceId = await readSmokeWorkspaceId(page);
    await page.route('**/api/**/webhooks', (route) =>
      route.request().method() === 'GET' ? route.fulfill({ json: [] }) : route.fallback(),
    );
    await page.goto(`/w/${workspaceId}/settings/webhooks`);
    const emptySlipBox = await page.getByText('No webhooks').boundingBox();
    const titleBox = await page.getByRole('heading', { level: 1, name: 'Webhooks' }).boundingBox();
    // The slip is drawn slightly askew, so its corner sits a few pixels off the title's edge.
    expect(Math.abs((emptySlipBox?.x ?? 0) - (titleBox?.x ?? 100))).toBeLessThan(4);
  });
});

import type { Page } from '@playwright/test';
import { expect, ensureOnApp, test } from './support';

const DEFAULT_HISTORY = { restMinutes: 5, busyMinutes: 30, keepAllHours: 24, keepDailyDays: 30 };

const restoreDefaultHistory = async (page: Page): Promise<void> => {
  await ensureOnApp(page);
  await page.evaluate(async (history) => {
    const refreshed = await fetch('/api/auth/refresh', { method: 'POST' });
    if (!refreshed.ok) return;
    const { accessToken } = (await refreshed.json()) as { accessToken: string };
    await fetch('/api/instance/settings', {
      method: 'PATCH',
      headers: { authorization: `Bearer ${accessToken}`, 'content-type': 'application/json' },
      body: JSON.stringify({ history }),
    });
  }, DEFAULT_HISTORY);
};

test.describe('the history settings', () => {
  test.afterEach(async ({ page }) => restoreDefaultHistory(page));

  test('an administrator sets when boards get a version and how long they are kept', async ({
    page,
  }) => {
    await page.goto('/admin/history');
    const saveStatus = page.getByRole('main').locator('header').getByRole('status');
    const save = page.getByRole('button', { name: 'Save' });
    const restField = page.getByLabel('Version after a pause of', { exact: true });
    await expect(restField).toHaveValue(String(DEFAULT_HISTORY.restMinutes));

    await restField.fill('0');
    await save.click();
    await expect(page.getByText('At least 1.')).toBeVisible();
    await expect(saveStatus).toBeEmpty();

    await restField.fill('10');
    await save.click();
    await expect(saveStatus).toHaveText('Saved');
    await expect(save).toBeHidden();
    const rows = [
      ['Version while working, every', '120'],
      ['Keep every version for', '48'],
      ['Keep one a day for', '0'],
    ] as const;
    for (const [name, value] of rows) {
      const field = page.getByLabel(name, { exact: true });
      await field.fill(value);
      await field.press('Enter');
      await expect(save).toBeHidden();
    }

    await page.reload();
    await expect(restField).toHaveValue('10');
    await expect(page.getByLabel('Version while working, every', { exact: true })).toHaveValue(
      '120',
    );
    await expect(page.getByLabel('Keep every version for', { exact: true })).toHaveValue('48');
    await expect(page.getByLabel('Keep one a day for', { exact: true })).toHaveValue('0');
  });

  test('a number says its default, and goes back to it once saved', async ({ page }) => {
    await page.goto('/admin/history');
    const save = page.getByRole('button', { name: 'Save' });
    const field = page.getByLabel('Keep every version for', { exact: true });
    const reset = page.getByRole('button', { name: 'Reset Keep every version for' });
    await expect(field).toHaveValue('24');
    await expect(page.getByText('Default: 24 hours')).toBeVisible();
    await expect(reset).toHaveCount(0);

    await field.fill('48');
    await field.press('Enter');
    await expect(save).toBeHidden();
    await page.reload();
    await expect(field).toHaveValue('48');

    await reset.focus();
    await page.keyboard.press('Enter');
    await expect(field).toHaveValue('24');
    await expect(field).toBeFocused();
    await expect(reset).toHaveCount(0);
    await save.click();
    await expect(save).toBeHidden();
    await page.reload();
    await expect(field).toHaveValue('24');
  });
});

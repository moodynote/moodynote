import type { Page } from '@playwright/test';
import { expect, test } from './support';

const FAKE_SERVER = 'smtp.invalid';

const emailSection = (page: Page) => page.locator('form').filter({ hasText: 'From address' });

const removeButton = (page: Page) => emailSection(page).getByRole('button', { name: 'Remove' });

const removeFakeServer = async (page: Page) => {
  await page.goto('/admin/email');
  const server = page.getByLabel('Server', { exact: true });
  await expect(server).toBeVisible();
  if ((await server.inputValue()) !== FAKE_SERVER) return;
  await removeButton(page).click();
  await expect(removeButton(page)).toHaveCount(0);
};

test.describe('email', () => {
  test('an admin sets up the mail server, tries it, and removes it', async ({ page }) => {
    await removeFakeServer(page);
    const save = emailSection(page).getByRole('button', { name: 'Save' });
    await expect(save).toBeVisible();
    test.skip(await removeButton(page).isVisible(), 'this instance has a mail server of its own');
    await expect(page.getByRole('button', { name: 'Send test' })).toBeVisible();

    try {
      await page.getByLabel('Server', { exact: true }).fill(FAKE_SERVER);
      await page.getByLabel('Port', { exact: true }).fill('587');
      await page.getByLabel('Username', { exact: true }).fill('mailer');
      await page.getByLabel('Password', { exact: true }).fill('not-a-real-password');
      await page.getByLabel('From address', { exact: true }).fill('moody@example.com');
      await save.click();
      await expect(removeButton(page)).toBeVisible();
      await expect(page.getByRole('main').locator('header').getByRole('status')).toHaveText(
        'Saved',
      );
      await expect(page.getByLabel('Password', { exact: true })).toHaveValue('');
      await expect(page.getByLabel('Password', { exact: true })).toHaveAttribute(
        'placeholder',
        'Saved',
      );

      const refusal = page.getByRole('status').filter({ hasText: /smtp\.invalid|ENOTFOUND/ });
      await page.getByLabel('From address', { exact: true }).fill('studio@example.com');
      await page.getByRole('button', { name: 'Send test' }).click();
      await expect(refusal).toBeVisible({ timeout: 20_000 });
      await page.reload();
      await expect(page.getByLabel('From address', { exact: true })).toHaveValue(
        'studio@example.com',
      );

      let saveCount = 0;
      page.on('request', (request) => {
        if (request.method() === 'PUT' && request.url().endsWith('/instance/smtp')) saveCount += 1;
      });
      await page.getByRole('button', { name: 'Send test' }).click();
      await expect(refusal).toBeVisible({ timeout: 20_000 });
      expect(saveCount).toBe(0);

      await page.goto('/settings');
      await expect(page.getByRole('combobox', { name: 'Mentions by email' })).toBeEnabled();

      await page.goto('/admin/email');
      await removeButton(page).click();
      await expect(removeButton(page)).toHaveCount(0);
      await page.goto('/settings');
      const mentions = page.getByRole('combobox', { name: 'Mentions by email' });
      await expect(mentions).toBeDisabled();
      const notice = page.getByText('Email is not set up.');
      await expect(notice).toBeVisible();
      expect((await notice.boundingBox())?.y).toBeLessThan((await mentions.boundingBox())?.y ?? 0);
    } finally {
      await removeFakeServer(page);
    }
  });
});

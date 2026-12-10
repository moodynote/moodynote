import type { Page } from '@playwright/test';
import { expect, openCanvas, waitUntilSaved, test } from './support';

const note = (page: Page, text: string) =>
  page.locator('[data-element-type="note"]').filter({ hasText: text });

// Headless Chromium needs extra permissions for the system clipboard; a DataTransfer stands in.
const copy = (page: Page) =>
  page.evaluate(() => {
    const dataTransfer = new DataTransfer();
    const event = new ClipboardEvent('copy', { clipboardData: dataTransfer });
    Object.defineProperty(event, 'clipboardData', { value: dataTransfer });
    window.dispatchEvent(event);
    (window as unknown as { copied: DataTransfer }).copied = dataTransfer;
  });

const paste = (page: Page) =>
  page.evaluate(() => {
    const dataTransfer = (window as unknown as { copied: DataTransfer }).copied;
    const event = new ClipboardEvent('paste', { clipboardData: dataTransfer });
    Object.defineProperty(event, 'clipboardData', { value: dataTransfer });
    window.dispatchEvent(event);
  });

const deleteVersion = async (page: Page, label: string) => {
  await page
    .getByRole('complementary', { name: 'History' })
    .getByRole('listitem')
    .filter({ hasText: label })
    .first()
    .getByRole('button', { name: 'Delete version' })
    .click();
  const question = page.getByRole('menu').filter({ hasText: 'Delete this version?' });
  await expect(question).toContainText(label);
  await question.getByRole('menuitem', { name: 'Delete' }).click();
  await expect(question).toHaveCount(0);
};

const addNote = async (page: Page, text: string) => {
  await page.getByRole('button', { name: 'Add note' }).click();
  const editor = page.locator('[contenteditable="true"]');
  await expect(editor).toBeFocused();
  await page.keyboard.type(text);
  await expect(editor).toHaveText(text);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
};

test.describe('history', () => {
  test('a version is looked at in place, and put back in one step', async ({ page }) => {
    await openCanvas(page);
    const kept = `Kept ${String(Date.now())}`;
    const later = `Later ${String(Date.now())}`;
    const firstVersionName = `First ${String(Date.now())}`;
    const versionName = `Before ${String(Date.now())}`;

    await addNote(page, kept);
    await page.getByRole('button', { name: 'History' }).click();
    const panel = page.getByRole('complementary', { name: 'History' });
    await panel.getByLabel('Name', { exact: true }).fill(firstVersionName);
    await panel.getByRole('button', { name: 'Save version' }).click();
    await expect(panel.getByRole('listitem').filter({ hasText: firstVersionName })).toBeVisible();

    await panel
      .getByRole('listitem')
      .filter({ hasText: firstVersionName })
      .getByRole('button', { name: 'Rename version' })
      .click();
    await panel.getByRole('textbox', { name: 'Name' }).last().fill(versionName);
    await panel.getByRole('button', { name: 'Save', exact: true }).click();
    const saved = panel
      .getByRole('region', { name: 'Saved' })
      .getByRole('listitem')
      .filter({ hasText: versionName });
    await expect(saved).toBeVisible();
    await expect(panel.getByRole('listitem').filter({ hasText: firstVersionName })).toHaveCount(0);

    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.press('Delete');
    await addNote(page, later);
    await expect(note(page, kept)).toHaveCount(0);

    await saved.getByRole('button').first().click();
    const banner = page.getByRole('status').filter({ hasText: 'Version of' });
    await expect(banner).toBeVisible();
    await expect(note(page, kept)).toBeVisible();
    await expect(note(page, later)).toHaveCount(0);
    await page.getByRole('button', { name: 'Back to now' }).click();
    await expect(banner).toHaveCount(0);
    await expect(note(page, later)).toBeVisible();
    await expect(note(page, kept)).toHaveCount(0);

    await saved.getByRole('button').first().click();
    await page.getByRole('button', { name: 'Restore' }).click();
    await expect(banner).toHaveCount(0);
    await expect(note(page, kept)).toBeVisible();
    await expect(note(page, later)).toHaveCount(0);
    await expect(
      panel.getByRole('listitem').filter({ hasText: 'Before restoring' }).first(),
    ).toBeVisible();
    await page.keyboard.press('ControlOrMeta+z');
    await expect(note(page, later)).toBeVisible();
    await expect(note(page, kept)).toHaveCount(0);

    for (const label of [versionName, 'Before restoring']) await deleteVersion(page, label);
    await expect(panel.getByRole('listitem').filter({ hasText: versionName })).toHaveCount(0);
    await panel.getByRole('button', { name: 'Close' }).click();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.press('Delete');
    await expect(page.locator('[data-element-id]')).toHaveCount(0);
    await waitUntilSaved(page);
  });

  test('a card lost since is copied out of a version onto the board', async ({ page }) => {
    await openCanvas(page);
    const lost = `Lost ${String(Date.now())}`;
    const versionName = `With it ${String(Date.now())}`;

    await addNote(page, lost);
    await page.getByRole('button', { name: 'History' }).click();
    const panel = page.getByRole('complementary', { name: 'History' });
    await panel.getByLabel('Name', { exact: true }).fill(versionName);
    await panel.getByRole('button', { name: 'Save version' }).click();
    const saved = panel.getByRole('listitem').filter({ hasText: versionName });
    await expect(saved).toBeVisible();

    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.press('Delete');
    await expect(note(page, lost)).toHaveCount(0);

    await saved.getByRole('button').first().click();
    await note(page, lost).click();
    await copy(page);
    await page.getByRole('button', { name: 'Back to now' }).click();
    await expect(note(page, lost)).toHaveCount(0);
    await paste(page);
    await expect(note(page, lost)).toBeVisible();

    await deleteVersion(page, versionName);
    await panel.getByRole('button', { name: 'Close' }).click();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.press('Delete');
    await expect(page.locator('[data-element-id]')).toHaveCount(0);
    await waitUntilSaved(page);
  });
});

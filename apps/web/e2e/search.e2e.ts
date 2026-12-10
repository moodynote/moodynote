import { expect, openCanvas, waitUntilSaved, test, typeInNote } from './support';

test.describe('search', () => {
  test('a tagged card is found by a word and by its tag, and leads back to itself', async ({
    page,
  }) => {
    // Search reads a projection written a few seconds after the board is stored.
    test.setTimeout(90_000);
    const stamp = String(Date.now());
    const word = `zephyr${stamp}`;
    const tag = `mood${stamp}`;
    await openCanvas(page);

    await page.getByRole('button', { name: 'Add note' }).click();
    await expect(page.locator('[contenteditable="true"]')).toBeFocused();
    await typeInNote(page, `Wind ${word}`);
    await page.keyboard.press('Escape');
    const note = page.locator('[data-element-id]').filter({ hasText: word });

    await page.getByRole('button', { name: 'Tags', exact: true }).click();
    const tagField = page.getByRole('textbox', { name: 'Add tag' });
    await tagField.fill(tag);
    await tagField.press('Enter');
    const noteId = await note.getAttribute('data-element-id');
    await expect(page.locator(`[data-element-tags="${noteId ?? ''}"]`)).toHaveText(tag);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await waitUntilSaved(page);

    await page.keyboard.press('Control+k');
    const searchField = page.getByRole('combobox', { name: 'Search boards, cards and actions' });
    await expect(searchField).toBeFocused();
    const searchResult = page.locator(`[data-search-card="${noteId ?? ''}"]`);
    await expect
      .poll(
        async () => {
          // Emptied long enough for the search to drop the words, so the next fill asks again.
          await searchField.fill('');
          await page.waitForTimeout(400);
          await searchField.fill(word.slice(0, 12));
          await page.waitForTimeout(800);
          return searchResult.count();
        },
        { timeout: 40_000, intervals: [1500] },
      )
      .toBe(1);
    await expect(searchResult).toContainText(tag);

    await page.keyboard.press('Escape');
    await page.keyboard.press('Control+k');
    await searchField.fill('');
    await page
      .getByRole('group', { name: 'Filter by tag' })
      .getByRole('button', { name: tag, exact: true })
      .click();
    await expect(searchResult).toBeVisible();

    await page.keyboard.press('Escape');
    await page.mouse.click(10, 300);
    await page.keyboard.press('Control+k');
    await searchField.fill(word.slice(0, 12));
    await searchResult.click();
    await expect(note).toHaveAttribute('data-selected', 'true');

    await page.keyboard.press('Delete');
    await expect(note).toHaveCount(0);
    await waitUntilSaved(page);
  });
});

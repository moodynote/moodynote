import { expect, openCanvas, waitUntilSaved, test, typeInNote } from './support';

test.describe('commands', () => {
  test('the palette runs what the board offers, and the keys do the same', async ({ page }) => {
    await openCanvas(page);
    // Listened for from the start: a listener added beside the key press can miss it.
    let choosersOpened = 0;
    page.on('filechooser', () => {
      choosersOpened += 1;
    });
    const surface = page.locator('.canvas-surface');
    const field = page.getByRole('combobox', { name: 'Search boards, cards and actions' });
    const zoomLevel = page.getByRole('button', { name: /^\d+%$/ });

    await page.keyboard.press('Control+k');
    await expect(field).toBeFocused();
    const addNote = page
      .getByRole('group', { name: 'Add', exact: true })
      .locator('[data-command="add-note"]');
    await expect(addNote).toHaveAttribute('aria-selected', 'true');

    await field.fill('pen');
    await expect(page.locator('[data-command="tool-pen"]')).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await page.keyboard.press('Enter');
    await expect(field).toHaveCount(0);
    await expect(surface).toHaveAttribute('data-tool', 'pen');
    await page.keyboard.press('Escape');
    await expect(surface).toHaveAttribute('data-tool', 'select');

    await page.keyboard.press('Control+k');
    await field.fill('back to 100');
    await page.keyboard.press('Enter');
    await expect(zoomLevel).toHaveText('100%');
    await page.keyboard.press('Control+k');
    await field.fill('zoom');
    await page.keyboard.press('ArrowDown');
    await expect(page.locator('[data-command="zoom-out"]')).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await page.keyboard.press('Enter');
    await expect(zoomLevel).toHaveText('80%');

    await page.keyboard.press('Control+0');
    await expect(zoomLevel).toHaveText('100%');
    await page.keyboard.press('Control+Minus');
    await expect(zoomLevel).toHaveText('80%');
    await page.keyboard.press('Control+Equal');
    await expect(zoomLevel).toHaveText('100%');

    const frames = page.locator('[data-element-type="frame"]');
    const framesBefore = await frames.count();
    await page.keyboard.press('f');
    await expect(frames).toHaveCount(framesBefore + 1);
    await page.keyboard.press('Delete');
    await expect(frames).toHaveCount(framesBefore);

    const swatches = page.locator('[data-element-type="color_swatch"]');
    const swatchesBefore = await swatches.count();
    await page.keyboard.press('w');
    await expect(swatches).toHaveCount(swatchesBefore + 1);
    await page.keyboard.press('Delete');
    await expect(swatches).toHaveCount(swatchesBefore);

    for (const [key, label] of [
      ['b', 'Board title'],
      ['u', 'Link address'],
    ] as const) {
      await page.keyboard.press(key);
      const draft = page.getByRole('textbox', { name: label });
      await expect(draft).toBeFocused();
      await expect(draft).toHaveValue('');
      await page.keyboard.press('Escape');
      await expect(draft).toHaveCount(0);
    }

    for (const [index, key] of ['i', 'a'].entries()) {
      await page.keyboard.press(key);
      await expect.poll(() => choosersOpened).toBe(index + 1);
    }

    await page.keyboard.press('n');
    await expect(page.locator('[contenteditable="true"]')).toBeFocused();
    await typeInNote(page, 'Keyed in');
    await page.keyboard.press('Escape');
    const note = page.locator('[data-element-id]').filter({ hasText: 'Keyed in' });
    await expect(note).toHaveAttribute('data-selected', 'true');
    await page.keyboard.press('Control+Equal');
    await expect(zoomLevel).toHaveText('125%');
    await page.keyboard.press('Shift+Digit1');
    await expect(zoomLevel).toHaveText('100%');
    await page.keyboard.press('Delete');
    await expect(note).toHaveCount(0);

    const draw = page.getByRole('button', { name: 'Draw' });
    for (const [key, title] of [
      ['m', 'Marker · M'],
      ['p', 'Pen · P'],
    ] as const) {
      await page.keyboard.press(key);
      await page.keyboard.press('Escape');
      await expect(draw).toHaveAttribute('aria-pressed', 'false');
      await expect(draw).toHaveAttribute('title', title);
      await expect(draw.getByText(key.toUpperCase(), { exact: true })).toBeVisible();
    }

    const shortcutList = page.getByRole('dialog', { name: 'Keyboard shortcuts' });
    await page.keyboard.press('?');
    await expect(shortcutList).toBeVisible();
    await expect(shortcutList.getByText('Move the view')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(shortcutList).toHaveCount(0);
    await page.keyboard.press('Control+k');
    await field.fill('keyboard');
    await page.keyboard.press('Enter');
    await expect(shortcutList).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(shortcutList).toHaveCount(0);
    await waitUntilSaved(page);
  });

  test('the palette answers on a page of no workspace, in the one the bar names', async ({
    page,
  }) => {
    await openCanvas(page);
    const boardUrl = page.url();
    const boardId = boardUrl.split('/b/')[1] ?? '';
    await page.goto('/account');
    await expect(page.getByRole('button', { name: 'Workspace: Smoke' })).toBeVisible();
    const field = page.getByRole('combobox', { name: 'Search boards, cards and actions' });

    await page.keyboard.press('Control+k');
    await expect(field).toBeFocused();
    await expect(
      page
        .getByRole('group', { name: 'Go to', exact: true })
        .locator('[data-command="go-workspace"]'),
    ).toBeVisible();
    await field.fill('token');
    await expect(page.locator('[data-command="go-api-keys"]')).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/account\/keys$/);
    await expect(field).toHaveCount(0);

    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await field.fill('Smoke');
    await page.locator(`[data-search-board="${boardId}"]`).click();
    await expect(page).toHaveURL(boardUrl);
    await expect(page.getByRole('button', { name: 'Add note' })).toBeVisible();

    await page.goto('/settings');
    await page.getByRole('button', { name: 'Workspace: Smoke' }).click();
    await page.getByRole('menuitem', { name: /^Find anything/ }).click();
    await expect(field).toBeFocused();
    await field.fill('members');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(new RegExp(`${boardUrl.split('/b/')[0] ?? ''}/settings$`));
  });
});

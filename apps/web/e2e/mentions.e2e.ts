import { ensureViewer, expect, openCanvas, waitUntilSaved, test, VIEWER } from './support';

test.describe('mentions', () => {
  test('a comment mentions a person and a board, and a note opens the board it names', async ({
    page,
  }) => {
    const title = `Mentioned ${String(Date.now())}`;
    await openCanvas(page);
    await ensureViewer(page);
    const surface = await page.locator('.canvas-surface').boundingBox();
    if (surface === null) throw new Error('the canvas surface is not laid out');

    await page.getByRole('button', { name: 'Add board' }).click();
    await page.getByLabel('Board title').fill(title);
    await page.getByRole('button', { name: 'Create', exact: true }).click();
    const portal = page.locator('[data-element-type="container"]');
    await expect(portal).toBeVisible();
    await waitUntilSaved(page);

    await page.getByRole('button', { name: 'Add note' }).hover();
    await page.mouse.down();
    await page.mouse.move(surface.x + surface.width * 0.3, surface.y + surface.height * 0.45, {
      steps: 10,
    });
    await page.mouse.up();
    const noteText = page.locator('[contenteditable="true"]');
    await expect(noteText).toBeFocused();

    await page.keyboard.type('See #');
    const boardPicker = page.getByRole('listbox', { name: 'Boards in this workspace' });
    await expect(boardPicker).toBeVisible();
    await page.keyboard.type(title.slice(0, 12));
    await expect(boardPicker.getByRole('option', { name: title })).toBeVisible();
    await boardPicker.getByRole('option', { name: title }).click();
    await expect(boardPicker).toHaveCount(0);
    const note = page.locator('[data-element-type="note"]');
    await expect(note.locator('[data-mention="#"]')).toHaveText(`#${title}`);
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: 'Comment', exact: true }).click();
    const panel = page.getByRole('dialog', { name: 'Comments' });
    const commentField = panel.getByLabel('Add a comment…');
    await commentField.click();
    // The run's own account is also called Smoke, so the first word alone matches two people.
    await page.keyboard.type('Ask @smoke vi');
    const peoplePicker = page.getByRole('listbox', { name: 'People in this workspace' });
    await expect(peoplePicker.getByRole('option')).toHaveCount(1);
    await expect(peoplePicker.getByRole('option', { name: VIEWER.displayName })).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(peoplePicker).toHaveCount(0);
    await page.keyboard.type('about #');
    await expect(page.getByRole('listbox', { name: 'Boards in this workspace' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('listbox')).toHaveCount(0);
    await expect(panel).toBeVisible();
    await page.keyboard.press('Control+Enter');

    const sentComment = panel.locator('[data-comment]').first();
    const person = sentComment.locator('[data-mention="@"]');
    await expect(person).toHaveText(`@${VIEWER.displayName}`);
    await expect(sentComment).toContainText('about #');

    await person.click();
    const personCard = page.getByRole('dialog', { name: VIEWER.displayName });
    await expect(personCard).toContainText('Viewer');
    await page.keyboard.press('Escape');
    await expect(personCard).toHaveCount(0);
    await expect(panel).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(panel).toHaveCount(0);
    // Clicked by coordinates: a closed note's text takes no pointer events.
    const mentionBox = await note.locator('[data-mention="#"]').boundingBox();
    if (mentionBox === null) throw new Error('the mention is not laid out');
    await page.mouse.click(
      mentionBox.x + mentionBox.width / 2,
      mentionBox.y + mentionBox.height / 2,
    );
    await expect(page.locator('header nav').getByText(title)).toBeVisible();

    await page.locator('header nav').getByRole('link', { name: 'Smoke' }).click();
    await expect(portal).toBeVisible();
    await portal.click({ position: { x: 40, y: 40 } });
    await page.getByRole('button', { name: 'Delete board…' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete board' }).click();
    await expect(portal).toHaveCount(0);
    await note.click({ position: { x: 10, y: 10 } });
    await page.keyboard.press('Delete');
    await expect(note).toHaveCount(0);
    await waitUntilSaved(page);
  });
});

import {
  ensureViewer,
  expect,
  openCanvas,
  launchSecondPerson,
  waitUntilSaved,
  signInViewer,
  test,
  typeInNote,
  VIEWER,
} from './support';

test.describe('the bell', () => {
  test('a mention rings the bell of the one mentioned, and leads to the card', async ({
    browser,
    page,
  }) => {
    const words = `Bell ${String(Date.now())}`;
    await openCanvas(page);
    await ensureViewer(page);
    const surface = await page.locator('.canvas-surface').boundingBox();
    if (surface === null) throw new Error('the canvas surface is not laid out');
    await page.getByRole('button', { name: 'Add note' }).hover();
    await page.mouse.down();
    await page.mouse.move(surface.x + surface.width * 0.3, surface.y + surface.height * 0.4, {
      steps: 10,
    });
    await page.mouse.up();
    await expect(page.locator('[contenteditable="true"]')).toBeFocused();
    await typeInNote(page, 'Rings');
    await page.keyboard.press('Escape');

    const viewerContext = await launchSecondPerson(browser);
    const viewerPage = await viewerContext.newPage();
    try {
      await signInViewer(viewerPage);
      const bell = viewerPage.getByRole('button', { name: /^Notifications/ });
      await expect(bell).toBeVisible();
      await bell.click();
      await viewerPage.keyboard.press('Escape');
      await expect(bell).toHaveAccessibleName('Notifications');

      await page.getByRole('button', { name: 'Comment', exact: true }).click();
      const panel = page.getByRole('dialog', { name: 'Comments' });
      await panel.getByLabel('Add a comment…').click();
      await page.keyboard.type(`${words} @smoke vi`);
      await expect(page.getByRole('option', { name: VIEWER.displayName })).toBeVisible();
      await page.keyboard.press('Enter');
      await page.keyboard.press('Control+Enter');
      await expect(panel.locator('[data-comment]')).toHaveCount(1);
      await expect(bell).toHaveAccessibleName('Notifications, 1 new', { timeout: 15_000 });

      await bell.click();
      const notification = viewerPage.getByRole('menuitem').filter({ hasText: words });
      await expect(notification).toContainText('mentioned you in a comment');
      await expect(notification.getByLabel('New')).toBeVisible();
      await notification.click();
      const viewerPanel = viewerPage.getByRole('dialog', { name: 'Comments' });
      await expect(viewerPanel.getByText(words)).toBeVisible();
      await expect(bell).toHaveAccessibleName('Notifications');
      await expect(viewerPage).not.toHaveURL(/focus=/);

      await viewerPage.keyboard.press('Escape');
      await expect(viewerPanel).toHaveCount(0);
      await panel.getByLabel('Add a comment…').click();
      await page.keyboard.type(`${words} again @smoke vi`);
      await expect(page.getByRole('option', { name: VIEWER.displayName })).toBeVisible();
      await page.keyboard.press('Enter');
      await page.keyboard.press('Control+Enter');
      await expect(panel.locator('[data-comment]')).toHaveCount(2);
      await expect(bell).toHaveAccessibleName('Notifications, 1 new', { timeout: 15_000 });

      await bell.click();
      const firstNotification = viewerPage
        .getByRole('menuitem')
        .filter({ hasText: words, hasNotText: 'again' });
      await firstNotification.hover();
      await firstNotification.getByRole('button', { name: 'Remove' }).click();
      await expect(firstNotification).toHaveCount(0);
      await expect(viewerPage.getByRole('menu')).toBeVisible();
      await viewerPage.getByRole('menuitem', { name: 'Clear all' }).click();
      await bell.click();
      await expect(viewerPage.getByRole('menu')).toContainText('No notifications');
      await viewerPage.keyboard.press('Escape');
    } finally {
      await viewerContext.browser()?.close();
    }

    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: 'Comments' })).toHaveCount(0);
    // A press on a note already selected opens its text, so the note is let go first.
    await page.keyboard.press('Escape');
    await page.locator('[data-element-type="note"]').click({ position: { x: 10, y: 10 } });
    await page.keyboard.press('Delete');
    await expect(page.locator('[data-element-type="note"]')).toHaveCount(0);
    await waitUntilSaved(page);
  });
});

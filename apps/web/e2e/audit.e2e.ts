import { expect, ensureOnApp, openCanvas, test } from './support';

const ADA = '00000000-0000-4000-8000-0000000000a1';
const INES = '00000000-0000-4000-8000-0000000000a2';
const STUDIO = '00000000-0000-4000-8000-0000000000b1';
const GROUP = '00000000-0000-4000-8000-0000000000d1';

const noonDaysAgo = (daysBack: number): string => {
  const at = new Date();
  at.setDate(at.getDate() - daysBack);
  at.setHours(12, 0, 0, 0);
  return at.toISOString();
};

test.describe('the audit log', () => {
  test.afterEach(async ({ page }) => {
    await page.unrouteAll({ behavior: 'ignoreErrors' });
  });

  test.describe('of what was just done', () => {
    // The second test reads the public link the first one makes.
    test.describe.configure({ mode: 'serial' });

    test('is read by an administrator, narrowed to a kind and to a person', async ({ page }) => {
      test.setTimeout(90_000);
      await openCanvas(page);
      await page.getByRole('button', { name: 'Share' }).click();
      const panel = page.getByRole('dialog', { name: 'Share' });
      await panel.getByRole('button', { name: 'Create link' }).click();
      await expect(panel.locator('[data-share-address]')).toHaveCount(1);
      await panel.getByRole('button', { name: 'Revoke' }).click();
      await expect(panel.locator('[data-share-address]')).toHaveCount(0);

      await page.goto('/admin/audit');
      const log = page.getByRole('group', { name: 'Audit log' });
      await expect(log.getByText('Public link revoked').first()).toBeVisible();
      await expect(log.getByRole('heading').first()).toHaveText('Today');

      await page.getByLabel('Kind').selectOption({ label: 'Public link made' });
      await expect(log.getByText('Public link made').first()).toBeVisible();
      await expect(log.getByText('Public link revoked')).toHaveCount(0);

      const row = log.getByRole('listitem').first();
      const name = await row.getByRole('button').textContent();
      await row.getByRole('button').click();
      const chip = page.getByRole('button', { name: `Only ${name ?? ''}` });
      await expect(chip).toBeVisible();
      await chip.click();
      await expect(chip).toHaveCount(0);

      await expect(page.getByLabel('Kept for', { exact: true })).toHaveValue(/^\d+$/);
    });

    test('names the board a public link was made to', async ({ page }) => {
      await ensureOnApp(page);
      const answered = page.waitForResponse(
        (response) => response.url().includes('/api/admin/audit') && response.ok(),
      );
      await page.goto('/admin/audit');
      const answer = (await (await answered).json()) as { names?: unknown };
      test.skip(
        process.env.CI === undefined && answer.names === undefined,
        'the API this run borrows names nothing yet',
      );

      await page.getByLabel('Kind').selectOption({ label: 'Public link made' });
      const row = page.getByRole('group', { name: 'Audit log' }).getByRole('listitem').first();
      await expect(row.getByRole('term').first()).toHaveText('Board');
      await expect(row.getByRole('definition').first()).not.toHaveText(/^(Deleted)?$/);
    });
  });

  test('heads its events with their day, and reads an id as the name it points at', async ({
    page,
  }) => {
    await ensureOnApp(page);
    const event = (id: number, parts: object) => ({
      id: `00000000-0000-4000-8000-${String(id).padStart(12, '0')}`,
      actor: { id: ADA, name: 'Ada Bianchi' },
      targetType: null,
      targetId: null,
      metadata: {},
      ipAddress: '203.0.113.7',
      ...parts,
    });
    await page.route('**/api/admin/audit*', (route) =>
      route.fulfill({
        json: {
          events: [
            event(1, {
              action: 'workspace.member_added',
              targetType: 'workspace',
              targetId: STUDIO,
              metadata: { userId: INES, role: 'editor' },
              createdAt: noonDaysAgo(0),
            }),
            event(2, {
              action: 'workspace.group_removed',
              targetType: 'workspace',
              targetId: STUDIO,
              metadata: { groupId: GROUP },
              createdAt: noonDaysAgo(1),
            }),
            event(3, {
              action: 'user.deleted',
              targetType: 'user',
              targetId: INES,
              metadata: { goes: '2027-01-08T12:00:00.000Z' },
              createdAt: noonDaysAgo(1),
            }),
            event(4, { action: 'auth.signed_in', createdAt: noonDaysAgo(40) }),
          ],
          names: { [INES]: 'Ines Marchetti', [STUDIO]: 'Studio' },
          next: null,
        },
      }),
    );
    await page.goto('/admin/audit');
    const log = page.getByRole('group', { name: 'Audit log' });

    await expect(log.getByRole('heading')).toHaveCount(3);
    await expect(log.getByRole('heading').nth(0)).toHaveText('Today');
    await expect(log.getByRole('heading').nth(1)).toHaveText('Yesterday');
    await expect(log.getByRole('heading').nth(2)).toHaveText(/^\w+, \w+ \d+/);
    const yesterday = log.getByRole('list', { name: 'Yesterday' }).getByRole('listitem');
    await expect(yesterday).toHaveCount(2);
    await expect(yesterday.first().locator('time')).toHaveText(/^\d{1,2}:\d{2}( [AP]M)?$/);

    const added = log.getByRole('list', { name: 'Today' }).getByRole('listitem');
    await expect(added.getByRole('definition')).toHaveText(['Studio', 'Ines Marchetti', 'Editor']);
    await expect(yesterday.first().getByRole('definition')).toHaveText(['Studio', 'Deleted']);
    await expect(yesterday.nth(1).getByRole('definition')).toHaveText([
      'Ines Marchetti',
      'Jan 8, 2027',
    ]);
    await expect(log).not.toContainText('00000000-');
  });
});

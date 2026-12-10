import type { Locator, Page } from '@playwright/test';
import { expect, test } from './support';

const fakeNotPracticed = async (page: Page): Promise<{ sent: () => number }> => {
  let user: Record<string, unknown> = {};
  let practicedRequestCount = 0;
  await page.route('**/api/auth/refresh', async (route) => {
    if (practicedRequestCount > 0) return route.fallback();
    const response = await route.fetch();
    const realSession = (await response.json()) as { user: Record<string, unknown> };
    user = realSession.user;
    return route.fulfill({
      response,
      json: { ...realSession, user: { ...user, practiced: false } },
    });
  });
  await page.route('**/api/auth/me/practiced', async (route) => {
    practicedRequestCount += 1;
    await route.fulfill({ json: { ...user, practiced: true } });
  });
  return { sent: () => practicedRequestCount };
};

const dragAndHold = async (page: Page, card: Locator, to: { x: number; y: number }) => {
  const box = await card.boundingBox();
  if (box === null) throw new Error('the card is not on the wall');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 12 });
};

const centreOf = async (locator: Locator) => {
  const box = await locator.boundingBox();
  if (box === null) throw new Error('not on the wall');
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};

test.describe('the practice wall', () => {
  test.afterEach(async ({ page }) => {
    await page.unrouteAll({ behavior: 'ignoreErrors' });
  });

  test('teaches the board with the hands, one task at a time, and keeps only that it was done', async ({
    page,
  }) => {
    const practicedRequests = await fakeNotPracticed(page);
    await page.goto('/');

    const wall = page.locator('[data-practice]');
    const heading = wall.getByRole('heading', { level: 1 });
    const steps = wall.getByRole('list', { name: 'Steps' });
    await expect(heading).toHaveText('Move a photo.');

    const glacier = wall.getByRole('button', { name: 'Glacier' });
    const from = await centreOf(glacier);
    await dragAndHold(page, glacier, { x: from.x + 120, y: from.y + 40 });
    await page.mouse.up();
    await expect(heading).toHaveText('Frame the warm ones.');
    await expect(steps.getByRole('listitem').first()).toHaveAttribute('data-done', '');

    const frame = wall.getByRole('group', { name: 'Warm' });
    await dragAndHold(
      page,
      wall.getByRole('button', { name: 'Sunset over the sea' }),
      await centreOf(frame),
    );
    await expect(frame).toHaveAttribute('data-target', '');
    await page.mouse.up();
    await expect(heading).toHaveText('Open the small board.');

    const portal = wall.getByRole('button', { name: 'Small board' });
    await portal.click();
    await portal.click();
    await expect(wall.getByRole('navigation').getByText('Small board')).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expect(heading).toHaveText('Ready.');
    await expect(wall.getByRole('button', { name: 'Skip' })).toHaveCount(0);
    expect(practicedRequests.sent()).toBe(0);

    await wall.getByRole('button', { name: 'Done' }).click();
    await expect(page.getByRole('button', { name: 'Add note' })).toBeVisible();
    expect(practicedRequests.sent()).toBe(1);
  });

  test('is skipped at any moment', async ({ page }) => {
    const practicedRequests = await fakeNotPracticed(page);
    await page.goto('/');
    await page.locator('[data-practice]').getByRole('button', { name: 'Skip' }).click();
    await expect(page.getByRole('button', { name: 'Add note' })).toBeVisible();
    expect(practicedRequests.sent()).toBe(1);
  });

  test('opens again from the account menu, and leaves nothing behind', async ({ page }) => {
    let practicedRequestCount = 0;
    await page.route('**/api/auth/me/practiced', async (route) => {
      practicedRequestCount += 1;
      await route.abort();
    });
    await page.goto('/');
    await expect(page.getByRole('button', { name: 'Add note' })).toBeVisible();

    await page.getByRole('button', { name: /^Account:/ }).click();
    await page.getByRole('menuitem', { name: 'Practice' }).click();
    const wall = page.locator('[data-practice]');
    await expect(wall.getByRole('heading', { level: 1 })).toHaveText('Move a photo.');
    await expect(page).toHaveURL(/\/practice$/);

    await wall.getByRole('button', { name: 'Skip' }).click();
    await expect(page.getByRole('button', { name: 'Add note' })).toBeVisible();
    expect(practicedRequestCount).toBe(0);
  });
});

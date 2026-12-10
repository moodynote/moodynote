import { expect, openCanvas, waitUntilSaved, test } from './support';

test.describe('motion', () => {
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.addInitScript(() => {
      // eslint-disable-next-line @typescript-eslint/unbound-method -- called on the element below
      const originalAnimate = Element.prototype.animate;
      Element.prototype.animate = function stretched(frames, options) {
        return originalAnimate.call(
          this,
          frames,
          typeof options === 'object' ? { ...options, duration: 1500 } : 1500,
        );
      };
    });
    await openCanvas(page);
    await page.addStyleTag({
      content: '*, *::before, *::after { animation-duration: 1500ms !important; }',
    });
  });

  test('a panel leaves before it is gone', async ({ page }) => {
    await page.getByRole('button', { name: 'History' }).click();
    const panel = page.locator('aside[aria-label="History"]');
    await expect(panel).toBeVisible();

    await page.getByRole('button', { name: 'History' }).click();
    await expect(page.locator('[data-state="closed"]').filter({ has: panel })).toHaveCount(1);
    await expect(panel).toHaveCount(1);
    // Read once, not polled: the panel must lose its role while it is still on the page.
    expect(await page.getByRole('complementary', { name: 'History' }).count()).toBe(0);
    await expect(panel).toHaveCount(1);

    await expect(panel).toHaveCount(0);
  });

  test('a menu leaves before it is gone', async ({ page }) => {
    await page.getByRole('button', { name: /^Workspace:/ }).click();
    const menu = page.locator('[role="menu"]');
    await expect(menu).toHaveAttribute('data-state', 'open');

    await page.keyboard.press('Escape');
    await expect(menu).toHaveAttribute('data-state', 'closed');

    await expect(menu).toHaveCount(0);
  });

  test('a card springs in, is ringed when selected, and a copy of it plays its way out', async ({
    page,
  }) => {
    await page.getByRole('button', { name: 'Add note' }).click();
    const note = page.locator('[data-element-type="note"]');
    await expect(note).toHaveCount(1);
    await expect
      .poll(() =>
        note.evaluate((card) =>
          card
            .getAnimations()
            .some(
              (animation) =>
                animation.effect instanceof KeyframeEffect && animation.effect.composite === 'add',
            ),
        ),
      )
      .toBe(true);

    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await note.click();
    await expect
      .poll(() =>
        note.evaluate((card) =>
          card
            .getAnimations()
            .some(
              (animation) =>
                animation instanceof CSSAnimation && animation.animationName === 'ring-in',
            ),
        ),
      )
      .toBe(true);
    await page.keyboard.press('Delete');
    await expect(note).toHaveCount(0);
    const exitCopy = page.locator('.canvas-surface [aria-hidden="true"][inert]');
    await expect(exitCopy).toHaveCount(1);
    await expect(exitCopy).toHaveCount(0);
    await waitUntilSaved(page);
  });
});

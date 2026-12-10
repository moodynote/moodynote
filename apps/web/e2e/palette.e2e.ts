import type { Page } from '@playwright/test';
import { expect, ensureOnApp, test } from './support';

// Null gives the account back to the default palette.
const choosePalette = async (page: Page, palette: string | null): Promise<void> => {
  const failure = await page.evaluate(async (value) => {
    const refreshed = await fetch('/api/auth/refresh', { method: 'POST' });
    if (!refreshed.ok) return `the refresh answered ${String(refreshed.status)}`;
    const { accessToken } = (await refreshed.json()) as { accessToken: string };
    const saved = await fetch('/api/auth/me', {
      method: 'PATCH',
      headers: { authorization: `Bearer ${accessToken}`, 'content-type': 'application/json' },
      body: JSON.stringify({ palette: value }),
    });
    return saved.ok ? null : `saving the palette answered ${String(saved.status)}`;
  }, palette);
  if (failure !== null) throw new Error(failure);
};

const readWornPalette = (page: Page) =>
  page.evaluate(() => ({
    palette: document.documentElement.dataset.palette,
    accent: getComputedStyle(document.documentElement).getPropertyValue('--color-accent').trim(),
  }));

const readTabIconSvg = (page: Page) =>
  page.evaluate(() =>
    decodeURIComponent(
      document.querySelector<HTMLLinkElement>('link[rel="icon"][type="image/svg+xml"]')?.href ?? '',
    ),
  );

test.describe('the palette', () => {
  test.afterEach(async ({ page }) => {
    await ensureOnApp(page);
    await choosePalette(page, null);
    await page.evaluate(() => localStorage.removeItem('moodynote.theme'));
  });

  test('is chosen in Preferences, worn at once, and kept by the account', async ({ page }) => {
    await page.goto('/settings');
    const choices = page.getByRole('radiogroup', { name: 'Palette' });
    await expect(choices.getByRole('radio')).toHaveCount(6);
    await expect(choices.getByRole('radio', { name: 'Graphite' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    expect(await readWornPalette(page)).toEqual({ palette: 'graphite', accent: '#0e6a62' });

    await choices.getByRole('radio', { name: 'Slate' }).click();
    await expect(choices.getByRole('radio', { name: 'Slate' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    expect(await readWornPalette(page)).toEqual({ palette: 'slate', accent: '#2a5bd7' });

    await page.evaluate(() => localStorage.removeItem('moodynote.palette'));
    await page.reload();
    await expect(choices.getByRole('radio', { name: 'Slate' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    expect((await readWornPalette(page)).palette).toBe('slate');
  });

  test("paints the corner of the tab's icon, in either theme", async ({ page }) => {
    await page.goto('/settings');
    await expect.poll(() => readTabIconSvg(page)).toContain('fill="#0e6a62"');

    await page
      .getByRole('radiogroup', { name: 'Palette' })
      .getByRole('radio', { name: 'Slate' })
      .click();
    await expect.poll(() => readTabIconSvg(page)).toContain('fill="#2a5bd7"');

    await page.getByRole('group', { name: 'Theme' }).getByRole('button', { name: 'Dark' }).click();
    await expect.poll(() => readTabIconSvg(page)).toContain('fill="#7ea4ff"');
  });

  test('is High contrast for whoever has not chosen and whose system asks for more', async ({
    page,
  }) => {
    await page.emulateMedia({ contrast: 'more' });
    await page.goto('/settings');
    await expect(
      page
        .getByRole('radiogroup', { name: 'Palette' })
        .getByRole('radio', { name: 'High contrast' }),
    ).toHaveAttribute('aria-checked', 'true');
    expect((await readWornPalette(page)).palette).toBe('contrast');
  });

  test('is the default on the screens before a session', async ({ browser, baseURL }) => {
    const context = await browser.newContext({ ...(baseURL === undefined ? {} : { baseURL }) });
    const page = await context.newPage();
    try {
      await page.goto('/');
      await expect(page.getByRole('button', { name: /sign in/i })).toBeVisible();
      expect((await readWornPalette(page)).palette).toBe('graphite');
    } finally {
      await context.close();
    }
  });
});

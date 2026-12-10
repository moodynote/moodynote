import { expect, test } from './support';

test('shows every icon in groups, and finds one by name or by group', async ({ page }) => {
  await page.goto('/workspaces/new');
  await page.getByRole('button', { name: 'Workspace icon' }).click();

  const panel = page.getByRole('dialog', { name: 'Icon' });
  const grid = panel.locator('[data-icon-grid]');
  const rail = panel.getByRole('navigation', { name: 'Groups' });
  await expect(grid.getByRole('group', { name: 'People' })).toBeVisible();
  await expect(rail.getByRole('button', { name: 'People' })).toHaveAttribute(
    'aria-current',
    'true',
  );

  await grid.evaluate((element) => element.scrollBy(0, element.scrollHeight));
  const otherGroup = rail.getByRole('button', { name: 'Other' });
  await expect(otherGroup).toHaveAttribute('aria-current', 'true');
  await expect(otherGroup).toBeInViewport();

  await rail.getByRole('button', { name: 'Arrows' }).click();
  await expect(grid.getByRole('button', { name: 'ArrowUpRight', exact: true })).toBeInViewport();
  await expect(rail.getByRole('button', { name: 'Arrows' })).toHaveAttribute(
    'aria-current',
    'true',
  );

  const search = panel.getByLabel('Search icons');
  await search.fill('arrow up right');
  await expect(grid.getByRole('button', { name: 'ArrowUpRight', exact: true })).toBeVisible();
  await expect(grid.getByRole('button', { name: 'ArrowDown', exact: true })).toHaveCount(0);
  await search.fill('music');
  await expect(grid.getByRole('group', { name: 'Music and film' })).toBeVisible();
  await search.fill('zzzz');
  await expect(panel.getByText('No icon matches that.')).toBeVisible();

  await rail.getByRole('button', { name: 'All', exact: true }).click();
  await expect(search).toHaveValue('');
  await expect(grid.getByRole('group', { name: 'People' })).toBeInViewport();

  await search.fill('rocket');
  await grid.getByRole('button', { name: 'Rocket', exact: true }).click();
  await expect(panel).toHaveCount(0);

  await page.getByRole('button', { name: 'Workspace icon' }).click();
  const rocket = grid.getByRole('button', { name: 'Rocket', exact: true });
  await expect(rocket).toBeInViewport();
  await expect(rocket).toHaveAttribute('aria-pressed', 'true');
});

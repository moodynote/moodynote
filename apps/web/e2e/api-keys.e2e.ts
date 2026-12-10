import { expect, ensureOnApp, test } from './support';

test('an API key made on its page reads, changes nothing, and stops once revoked', async ({
  page,
}) => {
  await ensureOnApp(page);
  await page.goto('/account/keys');
  const name = `e2e key ${String(Date.now())}`;
  const keys = page.getByRole('main');

  await keys.getByLabel('Name').fill(name);
  await keys.getByRole('button', { name: 'Make key' }).click();
  const secret = (await keys.locator('code').textContent()) ?? '';
  expect(secret).toMatch(/^mnk_[A-Za-z0-9_-]{43}$/);

  const call = (method: string, path: string) =>
    page.evaluate(
      async ({ key, verb, address }) =>
        (
          await fetch(address, {
            method: verb,
            headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
            body: verb === 'GET' ? undefined : JSON.stringify({ name: 'Nope' }),
          })
        ).status,
      { key: secret, verb: method, address: path },
    );

  expect(await call('GET', '/api/workspaces')).toBe(200);
  expect(await call('POST', '/api/workspaces')).toBe(403);

  await keys.getByRole('button', { name: 'Close' }).click();
  const row = keys.getByRole('listitem').filter({ hasText: name });
  await expect(row.getByText('May Read')).toBeVisible();
  await row.getByRole('button', { name: `Actions for ${name}` }).click();
  await page.getByRole('menuitem', { name: 'Revoke' }).click();
  const question = page.getByRole('menu').filter({ hasText: 'Revoke this key?' });
  // While the menu closes the page is hidden from roles, so the row looks gone before the key is.
  const revoked = page.waitForResponse(
    (response) =>
      response.request().method() === 'DELETE' && response.url().includes('/auth/me/api-keys/'),
  );
  await question.getByRole('menuitem', { name: 'Revoke' }).click();
  expect((await revoked).ok()).toBe(true);
  await expect(row).toHaveCount(0);
  expect(await call('GET', '/api/workspaces')).toBe(401);
});

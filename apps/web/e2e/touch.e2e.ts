import type { CDPSession, Locator, Page } from '@playwright/test';
import { expect, openCanvas, waitUntilSaved, test, typeInNote } from './support';

type ScreenPoint = { x: number; y: number };

const REST_MS = 700;
const STILL_MS = 100;

const sendTouch = (
  cdp: CDPSession,
  type: 'touchStart' | 'touchMove' | 'touchEnd',
  points: ScreenPoint[],
) =>
  cdp.send('Input.dispatchTouchEvent', {
    type,
    touchPoints: points.map((point, id) => ({ x: point.x, y: point.y, id })),
  });

const slide = async (
  cdp: CDPSession,
  page: Page,
  from: ScreenPoint,
  to: ScreenPoint,
  restMs = 0,
) => {
  await sendTouch(cdp, 'touchStart', [from]);
  if (restMs > 0) await page.waitForTimeout(restMs);
  for (let step = 1; step <= 10; step += 1) {
    await sendTouch(cdp, 'touchMove', [
      { x: from.x + ((to.x - from.x) * step) / 10, y: from.y + ((to.y - from.y) * step) / 10 },
    ]);
  }
  // Chromium swallows the tap that follows a finger lifted in full swing.
  await page.waitForTimeout(STILL_MS);
  await sendTouch(cdp, 'touchMove', [to]);
  await sendTouch(cdp, 'touchEnd', []);
};

const tap = async (cdp: CDPSession, point: ScreenPoint) => {
  await sendTouch(cdp, 'touchStart', [point]);
  await sendTouch(cdp, 'touchEnd', []);
};

const readView = (page: Page) =>
  page.locator('[data-board-world]').evaluate((node) => {
    const matrix = new DOMMatrixReadOnly(getComputedStyle(node).transform);
    return { x: matrix.e, y: matrix.f, scale: matrix.a };
  });

const centreOf = async (locator: Locator): Promise<ScreenPoint> => {
  const box = await locator.boundingBox();
  if (box === null) throw new Error('not laid out');
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};

const addNote = async (page: Page, text: string) => {
  await page.getByRole('button', { name: 'Add note' }).click();
  await expect(page.locator('[contenteditable="true"]')).toBeFocused();
  await typeInNote(page, text);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  const note = page.locator('[data-element-type="note"]').filter({ hasText: text });
  await expect(note).toHaveAttribute('data-selected', 'false');
  return note;
};

test.describe('a finger on the board', () => {
  test.use({ hasTouch: true });
  // Touches go through the Chrome DevTools Protocol, which only Chromium speaks.
  test.skip(({ browserName }) => browserName !== 'chromium', 'touch is driven through Chromium');

  test('moves the view with one finger, and zooms with two', async ({ page }) => {
    await openCanvas(page);
    const cdp = await page.context().newCDPSession(page);
    const surface = await page.locator('.canvas-surface').boundingBox();
    if (surface === null) throw new Error('the canvas surface is not laid out');
    const surfaceCentre = { x: surface.x + surface.width / 2, y: surface.y + surface.height / 2 };

    const viewBefore = await readView(page);
    await slide(cdp, page, surfaceCentre, { x: surfaceCentre.x + 120, y: surfaceCentre.y + 60 });
    await expect.poll(async () => (await readView(page)).x - viewBefore.x).toBeCloseTo(120, 0);
    expect((await readView(page)).y - viewBefore.y).toBeCloseTo(60, 0);
    expect((await readView(page)).scale).toBe(viewBefore.scale);

    await sendTouch(cdp, 'touchStart', [
      { x: surfaceCentre.x - 50, y: surfaceCentre.y },
      { x: surfaceCentre.x + 50, y: surfaceCentre.y },
    ]);
    for (let step = 1; step <= 10; step += 1) {
      await sendTouch(cdp, 'touchMove', [
        { x: surfaceCentre.x - 50 - 5 * step, y: surfaceCentre.y },
        { x: surfaceCentre.x + 50 + 5 * step, y: surfaceCentre.y },
      ]);
    }
    await sendTouch(cdp, 'touchEnd', []);
    await expect
      .poll(async () => (await readView(page)).scale / viewBefore.scale)
      .toBeCloseTo(2, 1);
    await expect(page.getByTitle('Back to 100%')).toHaveText('200%');
    await page.getByTitle('Back to 100%').click();
  });

  test('drags a card out of the toolbar, and slides the toolbar sideways', async ({ page }) => {
    await openCanvas(page);
    await page.setViewportSize({ width: 660, height: 900 });
    const cdp = await page.context().newCDPSession(page);

    const stampTile = page.getByRole('button', { name: 'Stamp' });
    await expect(stampTile).not.toBeInViewport({ ratio: 1 });
    const imageTile = await centreOf(page.getByRole('button', { name: 'Add image' }));
    await slide(cdp, page, imageTile, { x: imageTile.x - 180, y: imageTile.y });
    await expect(stampTile).toBeInViewport({ ratio: 1 });

    const swatchTile = page.getByRole('button', { name: 'Add swatch' });
    const swatches = page.locator('[data-element-type="color_swatch"]');
    await expect(swatches).toHaveCount(0);
    const swatchCentre = await centreOf(swatchTile);
    await slide(cdp, page, swatchCentre, { x: swatchCentre.x - 220, y: swatchCentre.y - 200 });
    await expect(swatches).toHaveCount(1);
    await expect(swatches).toHaveAttribute('data-selected', 'true');
    await page.keyboard.press('Delete');
    await expect(swatches).toHaveCount(0);

    const shakyTap = await centreOf(swatchTile);
    await slide(cdp, page, shakyTap, { x: shakyTap.x + 5, y: shakyTap.y + 3 });
    await expect(swatches).toHaveCount(1);
    await page.keyboard.press('Delete');
    await expect(swatches).toHaveCount(0);
    await page.setViewportSize({ width: 1280, height: 720 });
    await waitUntilSaved(page);
  });

  test('drags a card out of the foot of a phone, and out of its sheet', async ({ page }) => {
    await openCanvas(page);
    await page.setViewportSize({ width: 390, height: 700 });
    const cdp = await page.context().newCDPSession(page);
    const tools = page.getByRole('group', { name: 'Tools', exact: true });
    const sheet = page.getByRole('dialog', { name: 'Tools', exact: true });

    const noteTile = await centreOf(tools.getByRole('button', { name: 'Add note' }));
    await slide(cdp, page, noteTile, { x: 200, y: 240 });
    const note = page.locator('[data-element-type="note"][data-selected="true"]');
    await expect(note).toHaveCount(1);
    await expect(page.locator('[contenteditable="true"]')).toBeFocused();
    await page.keyboard.press('Escape');
    await page.keyboard.press('Delete');
    await expect(note).toHaveCount(0);

    await tools.getByRole('button', { name: 'Tools' }).click();
    const swatchTile = await centreOf(sheet.getByRole('button', { name: 'Add swatch' }));
    await slide(cdp, page, swatchTile, { x: 200, y: 240 });
    await expect(sheet).toBeHidden();
    const swatch = page.locator('[data-element-type="color_swatch"]');
    await expect(swatch).toHaveCount(1);
    await page.keyboard.press('Delete');
    await expect(swatch).toHaveCount(0);
    await page.setViewportSize({ width: 1280, height: 720 });
    await waitUntilSaved(page);
  });

  test('drags a stamp out of its panel, rotates it and resizes it', async ({ page }) => {
    await openCanvas(page);
    const cdp = await page.context().newCDPSession(page);
    const surface = await page.locator('.canvas-surface').boundingBox();
    if (surface === null) throw new Error('the canvas surface is not laid out');

    await page.getByRole('button', { name: 'Stamp' }).click();
    const love = page.getByRole('group', { name: 'Stamps' }).getByRole('button', {
      name: 'Love',
    });
    await slide(cdp, page, await centreOf(love), { x: surface.x + 300, y: surface.y + 200 });
    const sticker = page.locator('[data-element-type="sticker"]');
    await expect(sticker).toHaveCount(1);
    await expect(sticker).toHaveAttribute('data-selected', 'true');

    const handle = page.getByRole('slider', { name: 'Rotate' });
    const middle = await centreOf(sticker);
    const grip = await centreOf(handle);
    await slide(cdp, page, grip, {
      x: middle.x - (grip.y - middle.y),
      y: middle.y + (grip.x - middle.x),
    });
    await expect(handle).toHaveAttribute('aria-valuenow', '90');

    const upright = await sticker.boundingBox();
    const corner = await centreOf(page.getByRole('button', { name: 'Resize' }));
    await slide(cdp, page, corner, { x: corner.x - 60, y: corner.y + 60 });
    await expect
      .poll(async () => ((await sticker.boundingBox())?.height ?? 0) - (upright?.height ?? 0))
      .toBeCloseTo(60, 0);

    await page.keyboard.press('Delete');
    await expect(sticker).toHaveCount(0);
    await waitUntilSaved(page);
  });

  test('crosses a card not selected, selects it with a tap, and then moves it', async ({
    page,
  }) => {
    await openCanvas(page);
    const cdp = await page.context().newCDPSession(page);
    const note = await addNote(page, `Touched ${String(Date.now())}`);

    const viewBefore = await readView(page);
    const noteCentreBefore = await centreOf(note);
    await slide(cdp, page, noteCentreBefore, {
      x: noteCentreBefore.x + 100,
      y: noteCentreBefore.y,
    });
    await expect.poll(async () => (await readView(page)).x - viewBefore.x).toBeCloseTo(100, 0);
    await expect(note).toHaveAttribute('data-selected', 'false');

    await tap(cdp, await centreOf(note));
    await expect(note).toHaveAttribute('data-selected', 'true');
    const viewWhileSelected = await readView(page);
    const noteCentre = await centreOf(note);
    await slide(cdp, page, noteCentre, { x: noteCentre.x + 80, y: noteCentre.y + 40 });
    await expect.poll(async () => (await centreOf(note)).x - noteCentre.x).toBeCloseTo(80, 0);
    expect((await centreOf(note)).y - noteCentre.y).toBeCloseTo(40, 0);
    expect(await readView(page)).toEqual(viewWhileSelected);

    const surface = await page.locator('.canvas-surface').boundingBox();
    if (surface === null) throw new Error('the canvas surface is not laid out');
    await tap(cdp, { x: surface.x + 40, y: surface.y + 80 });
    await expect(note).toHaveAttribute('data-selected', 'false');

    await note.click();
    await page.keyboard.press('Delete');
    await waitUntilSaved(page);
  });

  test('picks a card up with a rest, and starts a rectangle with one', async ({ page }) => {
    await openCanvas(page);
    const cdp = await page.context().newCDPSession(page);
    const note = await addNote(page, `Rested ${String(Date.now())}`);

    const viewBefore = await readView(page);
    const noteCentre = await centreOf(note);
    await slide(cdp, page, noteCentre, { x: noteCentre.x + 90, y: noteCentre.y }, REST_MS);
    await expect.poll(async () => (await centreOf(note)).x - noteCentre.x).toBeCloseTo(90, 0);
    expect(await readView(page)).toEqual(viewBefore);
    await expect(note).toHaveAttribute('data-selected', 'true');

    const noteBox = await note.boundingBox();
    if (noteBox === null) throw new Error('the note is not laid out');
    await tap(cdp, { x: noteBox.x - 60, y: noteBox.y + noteBox.height + 60 });
    await expect(note).toHaveAttribute('data-selected', 'false');
    await slide(
      cdp,
      page,
      { x: noteBox.x - 30, y: noteBox.y - 30 },
      { x: noteBox.x + noteBox.width + 30, y: noteBox.y + noteBox.height + 30 },
      REST_MS,
    );
    await expect(note).toHaveAttribute('data-selected', 'true');
    expect(await readView(page)).toEqual(viewBefore);

    await page.keyboard.press('Delete');
    await waitUntilSaved(page);
  });
});

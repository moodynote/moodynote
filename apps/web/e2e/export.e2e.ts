import { readFile } from 'node:fs/promises';
import type { Download, Page } from '@playwright/test';
import { expect, openCanvas, waitUntilSaved, test, typeInNote } from './support';

const EXPORT_PIXEL_RATIO = 2;
const BOARD_EXPORT_PADDING = 96;
const FRAME_EXPORT_PADDING = 48;

const pngSize = (bytes: Buffer) => ({
  width: bytes.readUInt32BE(16),
  height: bytes.readUInt32BE(20),
});

const bytesOf = async (download: Download): Promise<Buffer> => {
  const path = await download.path();
  return readFile(path);
};

const exportAs = async (
  page: Page,
  trigger: ReturnType<Page['getByRole']>,
  format: 'PNG' | 'PDF',
) => {
  const saved = page.waitForEvent('download');
  await trigger.click();
  await page.getByRole('menuitem', { name: format }).click();
  return saved;
};

const colorsAt = (page: Page, png: Buffer, points: [number, number][]) =>
  page.evaluate(
    async ({ data, at }) => {
      const picture = new Image();
      picture.src = `data:image/png;base64,${data}`;
      await picture.decode();
      const canvas = document.createElement('canvas');
      canvas.width = picture.naturalWidth;
      canvas.height = picture.naturalHeight;
      const context = canvas.getContext('2d');
      if (context === null) throw new Error('no canvas');
      context.drawImage(picture, 0, 0);
      return at.map(([x, y]) =>
        Array.from(
          context.getImageData(Math.floor(x * canvas.width), Math.floor(y * canvas.height), 1, 1)
            .data,
        ).slice(0, 3),
      );
    },
    { data: png.toString('base64'), at: points },
  );

const hasInkWithin = (
  page: Page,
  png: Buffer,
  box: { x: number; y: number; width: number; height: number },
) =>
  page.evaluate(
    async ({ data, area }) => {
      const picture = new Image();
      picture.src = `data:image/png;base64,${data}`;
      await picture.decode();
      const canvas = document.createElement('canvas');
      canvas.width = picture.naturalWidth;
      canvas.height = picture.naturalHeight;
      const context = canvas.getContext('2d');
      if (context === null) throw new Error('no canvas');
      context.drawImage(picture, 0, 0);
      const pixels = context.getImageData(area.x, area.y, area.width, area.height).data;
      for (let index = 0; index < pixels.length; index += 4) {
        const luminance =
          0.2126 * pixels[index]! + 0.7152 * pixels[index + 1]! + 0.0722 * pixels[index + 2]!;
        if (luminance < 90) return true;
      }
      return false;
    },
    { data: png.toString('base64'), area: box },
  );

const countPixelsNear = (
  page: Page,
  png: Buffer,
  color: [number, number, number],
  tolerance: number,
) =>
  page.evaluate(
    async ({ data, rgb, within }) => {
      const picture = new Image();
      picture.src = `data:image/png;base64,${data}`;
      await picture.decode();
      const canvas = document.createElement('canvas');
      canvas.width = picture.naturalWidth;
      canvas.height = picture.naturalHeight;
      const context = canvas.getContext('2d');
      if (context === null) throw new Error('no canvas');
      context.drawImage(picture, 0, 0);
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
      let count = 0;
      const box = { left: canvas.width, top: canvas.height, right: -1, bottom: -1 };
      for (let index = 0; index < pixels.length; index += 4) {
        if (
          Math.abs(pixels[index]! - rgb[0]) <= within &&
          Math.abs(pixels[index + 1]! - rgb[1]) <= within &&
          Math.abs(pixels[index + 2]! - rgb[2]) <= within
        ) {
          count += 1;
          const x = (index / 4) % canvas.width;
          const y = Math.floor(index / 4 / canvas.width);
          box.left = Math.min(box.left, x);
          box.top = Math.min(box.top, y);
          box.right = Math.max(box.right, x);
          box.bottom = Math.max(box.bottom, y);
        }
      }
      return { count, box, size: [canvas.width, canvas.height] };
    },
    { data: png.toString('base64'), rgb: color, within: tolerance },
  );

const clearBoard = async (page: Page) => {
  await openCanvas(page);
  const cards = page.locator('[data-element-id]');
  if ((await cards.count()) === 0) return;
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('Delete');
  await expect(cards).toHaveCount(0);
  await waitUntilSaved(page);
};

test.describe('export', () => {
  test.beforeEach(async ({ page }) => clearBoard(page));
  test.afterEach(async ({ page }) => clearBoard(page));

  test('a board is saved as a picture of itself, and as a PDF a reader opens', async ({ page }) => {
    test.setTimeout(90_000);
    await openCanvas(page);
    const exportButton = page.getByRole('button', { name: 'Export' });

    await page.getByRole('button', { name: 'Add note' }).click();
    await expect(page.locator('[contenteditable="true"]')).toBeFocused();
    await typeInNote(page, 'Exported as it is drawn');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    const note = page.locator('[data-element-type="note"]');
    const size = await note.evaluate((node) => ({
      width: (node as HTMLElement).offsetWidth,
      height: (node as HTMLElement).offsetHeight,
    }));
    await waitUntilSaved(page);

    const png = await bytesOf(await exportAs(page, exportButton, 'PNG'));
    expect(png.subarray(1, 4).toString('latin1')).toBe('PNG');
    await expect(exportButton).toHaveAccessibleName('Export');
    await expect(page.getByText('Export ready')).toBeVisible();
    expect(pngSize(png)).toEqual({
      width: (size.width + BOARD_EXPORT_PADDING) * EXPORT_PIXEL_RATIO,
      height: (size.height + BOARD_EXPORT_PADDING) * EXPORT_PIXEL_RATIO,
    });

    const [corner, middle] = await colorsAt(page, png, [
      [0.02, 0.02],
      [0.5, 0.7],
    ]);
    expect(middle).not.toEqual(corner);
    expect(
      await hasInkWithin(page, png, {
        x: 96,
        y: 96,
        width: size.width * 2,
        height: size.height * 2,
      }),
    ).toBe(true);

    const pdf = await bytesOf(await exportAs(page, exportButton, 'PDF'));
    const text = pdf.toString('latin1');
    expect(text.startsWith('%PDF-1.4')).toBe(true);
    expect(text).toContain('/Count 1');
    expect(text).toContain(
      `/MediaBox [0 0 ${String((size.width + BOARD_EXPORT_PADDING) * 0.75)} ${String((size.height + BOARD_EXPORT_PADDING) * 0.75)}]`,
    );

    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Add file' }).click();
    await (
      await chooser
    ).setFiles({ name: 'export.pdf', mimeType: 'application/pdf', buffer: pdf });
    await expect(page.locator('[data-element-type="file"] img')).toBeVisible({ timeout: 30_000 });
    await waitUntilSaved(page);
  });

  test('a picture on the board is in the export', async ({ page }) => {
    test.setTimeout(90_000);
    await openCanvas(page);
    const teal: [number, number, number] = [42, 157, 143];
    const tealBase64 = await page.evaluate((rgb) => {
      const canvas = document.createElement('canvas');
      canvas.width = 400;
      canvas.height = 300;
      const context = canvas.getContext('2d');
      if (context === null) throw new Error('no canvas');
      context.fillStyle = `rgb(${rgb.join(',')})`;
      context.fillRect(0, 0, 400, 300);
      return canvas.toDataURL('image/png').split(',')[1] ?? '';
    }, teal);
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Add image' }).click();
    await (
      await chooser
    ).setFiles({
      name: 'teal.png',
      mimeType: 'image/png',
      buffer: Buffer.from(tealBase64, 'base64'),
    });
    await expect(page.locator('[data-element-type="image"] img')).toBeVisible({ timeout: 30_000 });
    await waitUntilSaved(page);

    const png = await bytesOf(
      await exportAs(page, page.getByRole('button', { name: 'Export' }), 'PNG'),
    );
    // The card shows the picture at 360 by 270, exported at twice that size.
    const found = await countPixelsNear(page, png, teal, 24);
    expect(
      found.count,
      `the photograph's pixels in the export: ${JSON.stringify(found)}`,
    ).toBeGreaterThan(720 * 540 * 0.6);
  });

  test('a browser that will not read the picture back says so', async ({ page }) => {
    await page.addInitScript(() => {
      CanvasRenderingContext2D.prototype.getImageData = () => {
        throw new DOMException(
          'The canvas has been tainted by cross-origin data.',
          'SecurityError',
        );
      };
    });
    await openCanvas(page);
    await page.getByRole('button', { name: 'Export' }).click();
    await expect(page.getByText('Not available in this browser')).toBeVisible();
    await expect(page.getByRole('menuitem', { name: 'PNG' })).toHaveCount(0);
    await page.keyboard.press('Escape');
  });

  test('an export that fails says so, and is tried again from there', async ({ page }) => {
    await page.addInitScript(() => {
      const host = window as unknown as { refuse: boolean };
      host.refuse = true;
      const originalToBlob = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'toBlob')
        ?.value as (
        this: HTMLCanvasElement,
        ...args: Parameters<HTMLCanvasElement['toBlob']>
      ) => void;
      HTMLCanvasElement.prototype.toBlob = function (callback, ...rest) {
        if (host.refuse) callback(null);
        else originalToBlob.call(this, callback, ...rest);
      };
    });
    await openCanvas(page);
    await page.getByRole('button', { name: 'Export' }).click();
    await page.getByRole('menuitem', { name: 'PNG' }).click();
    await expect(page.getByText('Export failed')).toBeVisible();

    await page.evaluate(() => {
      (window as unknown as { refuse: boolean }).refuse = false;
    });
    const saved = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Try again' }).click();
    expect((await saved).suggestedFilename()).toMatch(/\.png$/);
    await expect(page.getByText('Export ready')).toBeVisible();
  });

  test('a frame is saved alone, from its toolbar', async ({ page }) => {
    await openCanvas(page);

    await page.getByRole('button', { name: 'Add frame' }).click();
    const frame = page.locator('[data-element-type="frame"]');
    await expect(frame).toHaveCount(1);
    const size = await frame.evaluate((node) => ({
      width: (node as HTMLElement).offsetWidth,
      height: (node as HTMLElement).offsetHeight,
    }));
    await frame.click({ position: { x: size.width / 2, y: size.height - 20 } });
    await expect(frame).toHaveAttribute('data-selected', 'true');
    await waitUntilSaved(page);

    const png = await bytesOf(
      await exportAs(page, page.getByRole('button', { name: 'Export' }).last(), 'PNG'),
    );
    expect(pngSize(png)).toEqual({
      width: (size.width + FRAME_EXPORT_PADDING) * EXPORT_PIXEL_RATIO,
      height: (size.height + FRAME_EXPORT_PADDING) * EXPORT_PIXEL_RATIO,
    });
  });

  test('a workspace is saved as a zip of every board, drawn without being open', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await openCanvas(page);
    await page.getByRole('button', { name: 'Add note' }).click();
    await expect(page.locator('[contenteditable="true"]')).toBeFocused();
    await typeInNote(page, 'Drawn out of sight');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await waitUntilSaved(page);

    const workspaceId = /\/w\/([^/]+)/.exec(page.url())?.[1];
    if (workspaceId === undefined) throw new Error('not in a workspace');
    await page.goto(`/w/${workspaceId}/settings`);

    // The export reads boards as stored, and the realtime service stores a few seconds after an edit.
    await expect(async () => {
      const saved = page.waitForEvent('download');
      await page.getByRole('button', { name: 'Export workspace' }).click();
      const download = await saved;
      expect(download.suggestedFilename()).toMatch(/\.zip$/);

      const files = unzip(await bytesOf(download));
      const names = [...files.keys()];
      expect(names.filter((name) => name.endsWith('.png')).length).toBeGreaterThan(0);
      for (const name of names.filter((entry) => entry.endsWith('.png'))) {
        expect(names).toContain(name.replace(/\.png$/, '.pdf'));
      }
      const root = names.find((name) => name.endsWith('.png') && !name.includes('/'));
      if (root === undefined) throw new Error(`no board at the top of ${names.join(', ')}`);
      const png = files.get(root);
      const pdf = files.get(root.replace(/\.png$/, '.pdf'));
      if (png === undefined || pdf === undefined) throw new Error('the root board is missing');
      expect(pdf.subarray(0, 8).toString('latin1')).toBe('%PDF-1.4');

      const { width, height } = pngSize(png);
      expect(await hasInkWithin(page, png, { x: 0, y: 0, width, height })).toBe(true);
    }).toPass({ timeout: 45_000 });
  });
});

// Reads only a zip stored without compression, as the export writes it.
const unzip = (zip: Buffer): Map<string, Buffer> => {
  const endRecordOffset = zip.length - 22;
  expect(zip.readUInt32LE(endRecordOffset)).toBe(0x06054b50);
  const count = zip.readUInt16LE(endRecordOffset + 10);
  let entryOffset = zip.readUInt32LE(endRecordOffset + 16);
  const files = new Map<string, Buffer>();
  for (let index = 0; index < count; index += 1) {
    const size = zip.readUInt32LE(entryOffset + 24);
    const nameLength = zip.readUInt16LE(entryOffset + 28);
    const localHeaderOffset = zip.readUInt32LE(entryOffset + 42);
    const name = zip.subarray(entryOffset + 46, entryOffset + 46 + nameLength).toString('utf8');
    const start = localHeaderOffset + 30 + zip.readUInt16LE(localHeaderOffset + 26);
    files.set(name, zip.subarray(start, start + size));
    entryOffset += 46 + nameLength;
  }
  return files;
};

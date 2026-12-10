import { readFile } from 'node:fs/promises';

import { expect, openCanvas, waitUntilSaved, test } from './support';

test.describe('video', () => {
  test('a YouTube address is a cover until played, in the card or large', async ({ page }) => {
    const playerRequests: string[] = [];
    await page.route('https://www.youtube-nocookie.com/**', async (route) => {
      playerRequests.push(route.request().url());
      await route.fulfill({ contentType: 'text/html', body: '<p>The player</p>' });
    });
    await openCanvas(page);
    const surfaceBox = await page.locator('.canvas-surface').boundingBox();
    if (surfaceBox === null) throw new Error('the canvas surface is not laid out');
    await page.mouse.move(
      surfaceBox.x + surfaceBox.width * 0.5,
      surfaceBox.y + surfaceBox.height * 0.45,
    );

    await page.evaluate(() => {
      const transfer = new DataTransfer();
      transfer.setData('text/plain', 'https://youtu.be/aqz-KE-bpKQ');
      const paste = new ClipboardEvent('paste', { clipboardData: transfer });
      Object.defineProperty(paste, 'clipboardData', { value: transfer });
      window.dispatchEvent(paste);
    });

    const video = page.locator('[data-element-type="video"]');
    await expect(video).toHaveCount(1);
    await expect(page.locator('[data-element-type="link"]')).toHaveCount(0);
    await expect(video.locator('img')).toBeVisible({ timeout: 15_000 });
    expect(playerRequests).toEqual([]);

    await video.getByRole('button', { name: 'Play' }).click();
    await expect(video.locator('iframe')).toHaveAttribute(
      'src',
      /^https:\/\/www\.youtube-nocookie\.com\/embed\/aqz-KE-bpKQ/,
    );

    await video.getByRole('button', { name: 'Enlarge' }).click();
    const overlay = page.locator('[data-video-overlay]');
    await expect(overlay.locator('iframe')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(overlay).toHaveCount(0);
    await expect(video).toHaveAttribute('data-selected', 'true');
    // Pressed on its title: the rest of the card is the player's iframe, which takes the press.
    const cardBox = await video.boundingBox();
    if (cardBox === null) throw new Error('the card is not laid out');
    const titlePosition = { x: 20, y: cardBox.height - 10 };
    await video.dblclick({ position: titlePosition });
    await expect(overlay).toBeVisible();
    await page.getByRole('button', { name: 'Close' }).click();
    await expect(overlay).toHaveCount(0);

    await video.click({ position: titlePosition });
    await page.keyboard.press('Delete');
    await expect(video).toHaveCount(0);
    await waitUntilSaved(page);
  });

  test('an uploaded video is converted, then plays in its card and large', async ({ page }) => {
    test.setTimeout(150_000);
    await openCanvas(page);

    const fileChooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Add image' }).click();
    await (await fileChooser).setFiles('e2e/fixtures/clip.webm');

    const video = page.locator('[data-element-type="video"]');
    await expect(video).toHaveCount(1);
    // The worker converts the upload with ffmpeg before it can play.
    await expect(video.locator('[data-video-status]')).toHaveAttribute(
      'data-video-status',
      'ready',
      {
        timeout: 120_000,
      },
    );
    await expect(video.locator('img')).toBeVisible();

    await video.getByRole('button', { name: 'Play' }).click();
    const player = video.locator('video');
    await expect
      .poll(() => player.evaluate((element: HTMLVideoElement) => element.readyState), {
        timeout: 20_000,
      })
      .toBeGreaterThanOrEqual(2);
    expect(await player.evaluate((element: HTMLVideoElement) => element.duration)).toBeGreaterThan(
      1,
    );

    await video.getByRole('button', { name: 'Enlarge' }).click();
    await expect(page.locator('[data-video-overlay] video')).toBeVisible();
    await page.keyboard.press('Escape');

    await page.keyboard.press('Escape');
    await page.keyboard.press('Control+a');
    await page.keyboard.press('Delete');
    await expect(video).toHaveCount(0);
    await waitUntilSaved(page);
  });

  test('a picture and a video chosen together land side by side, and leave on one undo', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await openCanvas(page);
    const stillBase64 = await page.evaluate(() => {
      const canvas = document.createElement('canvas');
      canvas.width = 300;
      canvas.height = 200;
      const context = canvas.getContext('2d');
      if (context === null) throw new Error('no canvas');
      context.fillStyle = '#2f6f8f';
      context.fillRect(0, 0, 300, 200);
      return canvas.toDataURL('image/png').split(',')[1] ?? '';
    });

    const fileChooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Add image' }).click();
    await (
      await fileChooser
    ).setFiles([
      { name: 'still.png', mimeType: 'image/png', buffer: Buffer.from(stillBase64, 'base64') },
      {
        name: 'clip.webm',
        mimeType: 'video/webm',
        buffer: await readFile('e2e/fixtures/clip.webm'),
      },
    ]);

    const image = page.locator('[data-element-type="image"]');
    const video = page.locator('[data-element-type="video"]');
    await expect(image).toHaveAttribute('data-selected', 'true');
    await expect(video).toHaveAttribute('data-selected', 'true');

    const imageBox = await image.boundingBox();
    const videoBox = await video.boundingBox();
    if (imageBox === null || videoBox === null) throw new Error('the batch is not laid out');
    expect(videoBox.x).toBeGreaterThan(imageBox.x + imageBox.width);
    expect(Math.abs(videoBox.y - imageBox.y)).toBeLessThan(4);

    await expect(image.locator('img')).toBeVisible();
    await expect(video.locator('[data-video-status]')).not.toHaveAttribute(
      'data-video-status',
      'uploading',
      { timeout: 60_000 },
    );

    await page.keyboard.press('Control+z');
    await expect(page.locator('[data-element-id]')).toHaveCount(0);
    await waitUntilSaved(page);
  });
});

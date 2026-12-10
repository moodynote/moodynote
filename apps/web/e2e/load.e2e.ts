import type { Page } from '@playwright/test';
import { expect, openCanvas, test } from './support';

test.skip(process.env.E2E_LOAD === undefined, 'run by hand with E2E_LOAD=1');

const PLACED_NOTES = 64;
const DOUBLINGS = 3;
const COLUMNS = 8;
const NOTE_SPACING_PX = { x: 300, y: 260 };
const FRAME_MS = 16;

const callApi = (page: Page, method: string, path: string, body?: unknown) =>
  page.evaluate(
    async ({ method: verb, path: target, body: payload }) => {
      const refreshed = await fetch('/api/auth/refresh', { method: 'POST' });
      const { accessToken } = (await refreshed.json()) as { accessToken: string };
      const answer = await fetch(target, {
        method: verb,
        headers: {
          authorization: `Bearer ${accessToken}`,
          ...(payload === undefined ? {} : { 'content-type': 'application/json' }),
        },
        body: payload === undefined ? undefined : JSON.stringify(payload),
      });
      return answer.status === 204 ? null : ((await answer.json()) as { id: string });
    },
    { method, path, body },
  );

const frameGapsDuring = async (page: Page, act: () => Promise<void>): Promise<number[]> => {
  // Each timing has its own number, so a frame still pending from an earlier one stops there.
  await page.evaluate(() => {
    const host = window as unknown as {
      loadFrames: number[];
      loadTiming: number;
      loadLong: unknown[];
      loadObserver?: PerformanceObserver;
    };
    const timing = (host.loadTiming ?? 0) + 1;
    host.loadFrames = [];
    host.loadTiming = timing;
    host.loadLong = [];
    host.loadObserver?.disconnect();
    host.loadObserver = new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as unknown as {
        duration: number;
        startTime: number;
        renderStart: number;
        styleAndLayoutStart: number;
        scripts: { invoker: string; sourceFunctionName: string; duration: number }[];
      }[]) {
        if (entry.duration < 100) continue;
        host.loadLong.push({
          duration: Math.round(entry.duration),
          beforeRender: Math.round(entry.renderStart - entry.startTime),
          render: Math.round(entry.styleAndLayoutStart - entry.renderStart),
          styleAndLayout: Math.round(entry.startTime + entry.duration - entry.styleAndLayoutStart),
          scripts: entry.scripts.map(
            (script) =>
              `${script.invoker} ${script.sourceFunctionName} ${String(Math.round(script.duration))}`,
          ),
        });
      }
    });
    host.loadObserver.observe({ type: 'long-animation-frame', buffered: false });
    const tick = (time: number) => {
      if (host.loadTiming !== timing) return;
      host.loadFrames.push(time);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await act();
  const { gaps, long: longFrames } = await page.evaluate(() => {
    const host = window as unknown as {
      loadFrames: number[];
      loadTiming: number;
      loadLong: unknown[];
    };
    host.loadTiming += 1;
    return {
      gaps: host.loadFrames.slice(1).map((time, index) => time - (host.loadFrames[index] ?? time)),
      long: host.loadLong,
    };
  });
  if (longFrames.length > 0) console.log(JSON.stringify(longFrames));
  return gaps;
};

const summarize = (gaps: number[]) => {
  const sorted = [...gaps].sort((a, b) => a - b);
  const percentile = (share: number) =>
    Math.round(sorted[Math.min(sorted.length - 1, Math.floor(share * sorted.length))] ?? 0);
  return {
    frames: gaps.length,
    p50: percentile(0.5),
    p95: percentile(0.95),
    max: Math.round(sorted.at(-1) ?? 0),
    over50: gaps.filter((gap) => gap > 50).length,
  };
};

const pan = async (page: Page) => {
  const box = await page.locator('.canvas-surface').boundingBox();
  if (box === null) throw new Error('no canvas');
  const from = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await page.mouse.move(from.x, from.y);
  await page.mouse.down({ button: 'middle' });
  for (let step = 1; step <= 60; step += 1) {
    const swing = step <= 30 ? step : 60 - step;
    await page.mouse.move(from.x - swing * 12, from.y - swing * 6);
    await page.waitForTimeout(FRAME_MS);
  }
  await page.mouse.up({ button: 'middle' });
};

const zoom = async (page: Page) => {
  const box = await page.locator('.canvas-surface').boundingBox();
  if (box === null) throw new Error('no canvas');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.keyboard.down('Control');
  for (let step = 0; step < 40; step += 1) {
    await page.mouse.wheel(0, step < 20 ? -40 : 40);
    await page.waitForTimeout(FRAME_MS);
  }
  await page.keyboard.up('Control');
};

let createdBoardId: string | null = null;

test.afterEach(async ({ page }) => {
  if (createdBoardId === null) return;
  await callApi(page, 'DELETE', `/api/boards/${createdBoardId}`);
  createdBoardId = null;
});

test('a board of 512 notes opens, pans and zooms', async ({ page }) => {
  test.setTimeout(600_000);
  await openCanvas(page);
  const [, , workspaceId, , rootId] = new URL(page.url()).pathname.split('/');
  const board = await callApi(page, 'POST', '/api/boards', {
    title: `Load ${String(Date.now())}`,
    parentBoardId: rootId,
  });
  if (board === null) throw new Error('the board was not made');
  createdBoardId = board.id;
  await page.goto(`/w/${workspaceId ?? ''}/b/${board.id}`);
  await expect(page.getByRole('button', { name: 'Add note' })).toBeVisible();
  await expect(page.getByText('Opening the board…')).toHaveCount(0);

  const surface = page.locator('.canvas-surface');
  const box = await surface.boundingBox();
  if (box === null) throw new Error('no canvas');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  for (let index = 0; index < PLACED_NOTES; index += 1) {
    await page.keyboard.press('n');
    await expect
      .poll(() => page.evaluate(() => document.activeElement?.getAttribute('contenteditable')))
      .toBe('true');
    await page.keyboard.type(`Reference ${String(index + 1)}: a mood, a colour, a texture`);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    const endOfRow = (index + 1) % COLUMNS === 0;
    await page.mouse.wheel(
      endOfRow ? -NOTE_SPACING_PX.x * (COLUMNS - 1) : NOTE_SPACING_PX.x,
      endOfRow ? NOTE_SPACING_PX.y : 0,
    );
    await page.waitForTimeout(50);
  }
  const notes = page.locator('[data-element-type="note"]');
  await expect(notes).toHaveCount(PLACED_NOTES);
  for (let doubling = 0; doubling < DOUBLINGS; doubling += 1) {
    await page.keyboard.press('Control+a');
    await page.keyboard.press('Control+d');
    await expect(notes).toHaveCount(PLACED_NOTES * 2 ** (doubling + 1));
  }
  await page.keyboard.press('Escape');
  await expect(surface).toHaveAttribute('data-saving', 'false', { timeout: 30_000 });

  const total = PLACED_NOTES * 2 ** DOUBLINGS;
  const started = Date.now();
  await page.reload();
  await expect(notes).toHaveCount(total, { timeout: 60_000 });
  await expect(page.getByText('Opening the board…')).toHaveCount(0);
  const opened = Date.now() - started;
  const weight = await page.evaluate(() => ({
    nodes: document.getElementsByTagName('*').length,
    heapMb: Math.round(
      ((performance as unknown as { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize ??
        0) / 1_048_576,
    ),
  }));

  const measured: Record<string, unknown> = { notes: total, openedMs: opened, ...weight };
  measured.afterOpen_x1 = summarize(await frameGapsDuring(page, () => page.waitForTimeout(3000)));
  measured.editors = await page.evaluate(
    () => document.querySelectorAll('[contenteditable]').length,
  );
  // CPU throttling goes through the DevTools protocol, which only Chromium speaks.
  const cdp = await page.context().newCDPSession(page);
  for (const rate of [1, 4]) {
    await cdp.send('Emulation.setCPUThrottlingRate', { rate });
    await page.keyboard.press('Shift+Digit1');
    await page.waitForTimeout(500);
    measured[`panAll_x${String(rate)}`] = summarize(await frameGapsDuring(page, () => pan(page)));
    measured[`zoomAll_x${String(rate)}`] = summarize(await frameGapsDuring(page, () => zoom(page)));
    await page.keyboard.press('Control+0');
    await page.waitForTimeout(500);
    measured[`pan100_x${String(rate)}`] = summarize(await frameGapsDuring(page, () => pan(page)));
  }
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });

  console.log(JSON.stringify(measured, null, 2));
  await test.info().attach('load', {
    body: JSON.stringify(measured, null, 2),
    contentType: 'application/json',
  });
});

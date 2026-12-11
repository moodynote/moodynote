import type { Locator, Page } from '@playwright/test';
import { HAND_COLORS } from '@moodynote/shared-types';
import {
  ensureViewer,
  expect,
  ensureOnApp,
  openCanvas,
  launchSecondPerson,
  waitUntilSaved,
  signIn,
  signInViewer,
  test,
  typeInNote,
  VIEWER,
  watchFor,
} from './support';

const SHARED = 'Seen from both sides';
const DISCUSSED = 'Talked about';
const OPENED_ELSEWHERE = 'Open on the other screen';

const setViewerRole = (page: Page, role: 'commenter' | 'viewer'): Promise<string | null> =>
  page.evaluate(
    async ({ email, role: wanted }) => {
      const refreshed = await fetch('/api/auth/refresh', { method: 'POST' });
      if (!refreshed.ok) return `the refresh answered ${String(refreshed.status)}`;
      const { accessToken } = (await refreshed.json()) as { accessToken: string };
      const headers = {
        authorization: `Bearer ${accessToken}`,
        'content-type': 'application/json',
      };
      const workspaces = (await (await fetch('/api/workspaces', { headers })).json()) as {
        id: string;
        name: string;
      }[];
      const smoke = workspaces.find((workspace) => workspace.name === 'Smoke');
      if (smoke === undefined) return 'the smoke workspace is not in the list';
      const answer = await fetch(`/api/workspaces/${smoke.id}/members`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ email, role: wanted }),
      });
      return answer.ok ? null : `the role answered ${String(answer.status)}`;
    },
    { email: VIEWER.email, role },
  );

const removeViewer = (page: Page): Promise<string | null> =>
  page.evaluate(async (email) => {
    const refreshed = await fetch('/api/auth/refresh', { method: 'POST' });
    if (!refreshed.ok) return `the refresh answered ${String(refreshed.status)}`;
    const { accessToken } = (await refreshed.json()) as { accessToken: string };
    const headers = { authorization: `Bearer ${accessToken}` };
    const workspaces = (await (await fetch('/api/workspaces', { headers })).json()) as {
      id: string;
      name: string;
    }[];
    const smoke = workspaces.find((workspace) => workspace.name === 'Smoke');
    if (smoke === undefined) return 'the smoke workspace is not in the list';
    const members = (await (
      await fetch(`/api/workspaces/${smoke.id}/members`, { headers })
    ).json()) as { userId: string; email: string }[];
    const viewer = members.find((member) => member.email === email);
    if (viewer === undefined) return 'the viewer is not a member';
    const removed = await fetch(`/api/workspaces/${smoke.id}/members/${viewer.userId}`, {
      method: 'DELETE',
      headers,
    });
    return removed.ok ? null : `removing the viewer answered ${String(removed.status)}`;
  }, VIEWER.email);

const noteWith = (page: Page, text: string): Locator =>
  page.locator('[data-element-type="note"]').filter({ hasText: text });

const boxOf = async (locator: Locator) => {
  const box = await locator.boundingBox();
  if (box === null) throw new Error('the note is not laid out');
  return box;
};

// Firefox and WebKit rewrite translate(0px, 0px) as translate(0px), so the matrix is read.
const readTransform = (node: Element) => {
  const matrix = new DOMMatrixReadOnly(getComputedStyle(node).transform);
  return { x: matrix.e, y: matrix.f, scale: matrix.a };
};

// A remote move is drawn as a glide, so a place read on the way is not where the card lands.
const arrivesAt = async (card: Locator, there: Locator): Promise<void> => {
  const aim = await there.evaluate(readTransform);
  await expect
    .poll(
      async () => {
        const at = await card.evaluate(readTransform);
        return Math.max(Math.abs(at.x - aim.x), Math.abs(at.y - aim.y));
      },
      { timeout: 5_000 },
    )
    .toBeLessThan(0.5);
};

const nameOf = async (page: Page): Promise<string> =>
  (
    (await page.getByRole('button', { name: /^Account:/ }).getAttribute('aria-label')) ?? ''
  ).replace(/^Account: /, '');

const pressMiddle = async (page: Page): Promise<{ x: number; y: number }> => {
  const surface = await page.locator('.canvas-surface').boundingBox();
  if (surface === null) throw new Error('the canvas surface is not laid out');
  const at = { x: surface.x + surface.width * 0.5, y: surface.y + surface.height * 0.4 };
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  return at;
};

// Keeps moving: a trail held still fades in under half a second, before the other screen is read.
const pointUntil = async (
  page: Page,
  at: { x: number; y: number },
  trail: Locator,
): Promise<string> => {
  const found = { paint: '', swing: 0 };
  await expect
    .poll(
      async () => {
        found.swing += 1;
        const side = found.swing % 2 === 0 ? 80 : -80;
        await page.mouse.move(at.x + side, at.y + 10 * (found.swing % 3), { steps: 6 });
        found.paint = await trail.evaluateAll(
          (nodes) => nodes[0]?.getAttribute('data-color') ?? '',
        );
        return found.paint;
      },
      { intervals: [100], timeout: 10_000 },
    )
    .not.toBe('');
  return found.paint;
};

const RENAMED_WORKSPACE = 'Smoke, renamed';

// Over the API: the settings form's Save waits for the form to know the rename it is asked to undo.
const restoreWorkspaceName = async (page: Page): Promise<void> => {
  await ensureOnApp(page);
  const failure = await page.evaluate(
    async ({ from, to }) => {
      const refreshed = await fetch('/api/auth/refresh', { method: 'POST' });
      if (!refreshed.ok) return `the refresh answered ${String(refreshed.status)}`;
      const { accessToken } = (await refreshed.json()) as { accessToken: string };
      const headers = {
        authorization: `Bearer ${accessToken}`,
        'content-type': 'application/json',
      };
      const listed = await fetch('/api/workspaces', { headers });
      const workspaces = (await listed.json()) as { id: string; name: string }[];
      const renamedWorkspace = workspaces.find((workspace) => workspace.name === from);
      if (renamedWorkspace === undefined) return null;
      const named = await fetch(`/api/workspaces/${renamedWorkspace.id}`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ name: to }),
      });
      return named.ok ? null : `naming the workspace back answered ${String(named.status)}`;
    },
    { from: RENAMED_WORKSPACE, to: 'Smoke' },
  );
  if (failure !== null) throw new Error(failure);
};

test.describe('two browsers on one board', () => {
  test('an edit reaches the other browser, and a card in one hand waits for it', async ({
    browser,
    page,
  }) => {
    await openCanvas(page);
    const surface = await page.locator('.canvas-surface').boundingBox();
    if (surface === null) throw new Error('the canvas surface is not laid out');

    await page.getByRole('button', { name: 'Add note' }).hover();
    await page.mouse.down();
    await page.mouse.move(surface.x + surface.width * 0.4, surface.y + surface.height * 0.4, {
      steps: 10,
    });
    await page.mouse.up();
    await expect(page.locator('[contenteditable="true"]')).toBeFocused();
    await typeInNote(page, SHARED);
    await page.keyboard.press('Escape');
    await waitUntilSaved(page);

    const other = await launchSecondPerson(browser);
    const theirs = await other.newPage();
    try {
      await signIn(theirs, { wipe: false });
      await openCanvas(theirs);
      await expect(noteWith(theirs, SHARED)).toBeVisible();

      // A press alone holds nothing, so the hand moves a little and the other browser waits for it.
      const mine = await boxOf(noteWith(page, SHARED));
      await page.mouse.move(mine.x + 30, mine.y + 30);
      await page.mouse.down();
      await page.mouse.move(mine.x + 42, mine.y + 30, { steps: 3 });

      const held = noteWith(theirs, SHARED);
      await expect(held).toHaveAttribute('data-held', 'true');
      const name = (
        (await theirs.getByRole('button', { name: /^Account:/ }).getAttribute('aria-label')) ?? ''
      ).replace(/^Account: /, '');
      expect(name).not.toBe('');
      await expect(held).toHaveAttribute('data-held-by', name);
      await expect(theirs.locator('[data-hand-tag]')).toHaveText(name);
      const inched = await boxOf(noteWith(page, SHARED));
      expect(inched.x).toBeGreaterThan(mine.x + 6);
      await arrivesAt(held, noteWith(page, SHARED));
      const before = await boxOf(held);
      await theirs.mouse.move(before.x + 30, before.y + 30);
      await theirs.mouse.down();
      await theirs.mouse.move(before.x + 180, before.y + 140, { steps: 8 });
      await theirs.mouse.up();
      const after = await boxOf(held);
      expect(Math.abs(after.x - before.x)).toBeLessThan(2);
      expect(Math.abs(after.y - before.y)).toBeLessThan(2);

      await page.mouse.move(mine.x + 200, mine.y + 160, { steps: 8 });
      await page.mouse.up();
      await expect(held).toHaveAttribute('data-held', 'false');
      await expect(theirs.locator('[data-hand-tag]')).toHaveCount(0);
      const put = await boxOf(noteWith(page, SHARED));
      expect(put.x - before.x).toBeGreaterThan(100);
      await arrivesAt(held, noteWith(page, SHARED));

      const taken = await boxOf(held);
      await theirs.mouse.move(taken.x + 30, taken.y + 30);
      await theirs.mouse.down();
      await theirs.mouse.move(taken.x - 120, taken.y + 30, { steps: 8 });
      await theirs.mouse.up();
      await waitUntilSaved(theirs);
      await expect
        .poll(async () => (await boxOf(noteWith(page, SHARED))).x - taken.x, { timeout: 5_000 })
        .toBeLessThan(-100);

      await expect(noteWith(page, SHARED)).toHaveAttribute('data-chosen-by', name);
      await theirs.keyboard.press('Escape');
      await expect
        .poll(() => noteWith(page, SHARED).getAttribute('data-chosen-by'), { timeout: 5_000 })
        .toBeNull();
    } finally {
      await other.browser()?.close();
    }

    await page.keyboard.press('Escape');
    await noteWith(page, SHARED).click();
    await page.keyboard.press('Delete');
    await expect(noteWith(page, SHARED)).toHaveCount(0);
    await waitUntilSaved(page);
  });

  test('Delete leaves a chosen card that another browser has since opened', async ({
    browser,
    page,
  }) => {
    await openCanvas(page);
    const surface = await page.locator('.canvas-surface').boundingBox();
    if (surface === null) throw new Error('the canvas surface is not laid out');

    await page.getByRole('button', { name: 'Add note' }).hover();
    await page.mouse.down();
    await page.mouse.move(surface.x + surface.width * 0.4, surface.y + surface.height * 0.4, {
      steps: 10,
    });
    await page.mouse.up();
    await expect(page.locator('[contenteditable="true"]')).toBeFocused();
    await typeInNote(page, OPENED_ELSEWHERE);
    await page.keyboard.press('Escape');
    await waitUntilSaved(page);

    const mine = noteWith(page, OPENED_ELSEWHERE);
    const other = await launchSecondPerson(browser);
    const theirs = await other.newPage();
    try {
      await signIn(theirs, { wipe: false });
      await openCanvas(theirs);
      await expect(noteWith(theirs, OPENED_ELSEWHERE)).toBeVisible();

      // Chosen before the other browser opens it: nothing on this screen changes but the hold.
      // Let go of first, because a click on a card already chosen opens it for typing.
      await page.keyboard.press('Escape');
      await mine.click({ position: { x: 30, y: 30 } });
      await expect(page.locator('[contenteditable="true"]')).toHaveCount(0);
      await noteWith(theirs, OPENED_ELSEWHERE).dblclick({ position: { x: 30, y: 30 } });
      await expect(theirs.locator('[contenteditable="true"]')).toBeFocused();
      await expect(mine).toHaveAttribute('data-held', 'true');

      await page.keyboard.press('Delete');

      // The way back takes longer than a removal would take to show on either screen.
      await theirs.keyboard.press('Escape');
      await expect(mine).toHaveAttribute('data-held', 'false');
      await expect(noteWith(theirs, OPENED_ELSEWHERE)).toHaveCount(1);
    } finally {
      await other.browser()?.close();
    }

    await page.keyboard.press('Escape');
    await mine.click({ position: { x: 30, y: 30 } });
    await page.keyboard.press('Delete');
    await expect(mine).toHaveCount(0);
    await waitUntilSaved(page);
  });

  test('a connector end re-aimed while another browser watches comes back on one undo', async ({
    browser,
    page,
  }) => {
    await openCanvas(page);
    const surface = await page.locator('.canvas-surface').boundingBox();
    if (surface === null) throw new Error('the canvas surface is not laid out');

    const dropNote = async (text: string, at: { x: number; y: number }) => {
      await page.getByRole('button', { name: 'Add note' }).hover();
      await page.mouse.down();
      await page.mouse.move(at.x, at.y, { steps: 8 });
      await page.mouse.up();
      await expect(page.locator('[contenteditable="true"]')).toBeFocused();
      await typeInNote(page, text);
      await page.keyboard.press('Escape');
    };
    const from = { x: surface.x + 200, y: surface.y + 160 };
    const to = { x: surface.x + 560, y: surface.y + 160 };
    const third = { x: surface.x + 560, y: surface.y + 440 };
    await dropNote('Start', from);
    await dropNote('First end', to);
    await dropNote('Second end', third);

    await page.getByRole('button', { name: 'Connector' }).click();
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 12 });
    await page.mouse.up();
    await page.keyboard.press('Escape');
    const arrow = page.locator('[data-element-type="arrow"]');
    await expect(arrow).toHaveCount(1);
    const idOf = async (text: string) =>
      (await noteWith(page, text).getAttribute('data-element-id')) ?? '';
    const first = await idOf('First end');
    const second = await idOf('Second end');
    await waitUntilSaved(page);

    const other = await launchSecondPerson(browser);
    const theirs = await other.newPage();
    try {
      await signIn(theirs, { wipe: false });
      await openCanvas(theirs);
      await expect(theirs.locator('[data-element-type="arrow"]')).toHaveCount(1);

      await page.mouse.click((from.x + to.x) / 2, from.y);
      await expect(arrow).toHaveAttribute('data-selected', 'true');
      const handles = page.locator('circle.pointer-events-auto');
      await expect(handles).toHaveCount(2);
      const grip = await handles.nth(1).boundingBox();
      const box = await noteWith(page, 'Second end').boundingBox();
      if (grip === null || box === null) throw new Error('not laid out');

      await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
      await page.mouse.down();
      await page.mouse.move(box.x - 40, box.y + box.height / 2, { steps: 10 });
      await page.mouse.move(box.x, box.y + box.height / 2, { steps: 10 });
      await expect(theirs.locator('[data-element-type="arrow"]')).toHaveAttribute(
        'data-target',
        second,
      );
      await page.mouse.up();
      await expect(arrow).toHaveAttribute('data-target', second);
      await waitUntilSaved(page);

      await page.keyboard.press('ControlOrMeta+z');
      await expect(arrow).toHaveAttribute('data-target', first);
      await expect(theirs.locator('[data-element-type="arrow"]')).toHaveAttribute(
        'data-target',
        first,
      );
    } finally {
      await other.browser()?.close();
    }

    await page.keyboard.press('Escape');
    for (const text of ['Start', 'First end', 'Second end']) {
      await noteWith(page, text).click({ position: { x: 40, y: 40 } });
      await page.keyboard.press('Delete');
      await expect(noteWith(page, text)).toHaveCount(0);
    }
    await expect(arrow).toHaveCount(0);
    await waitUntilSaved(page);
  });

  test('a pointer moving over the board is seen on the other browser, and leaves with it', async ({
    browser,
    page,
  }) => {
    await openCanvas(page);
    const surface = await page.locator('.canvas-surface').boundingBox();
    if (surface === null) throw new Error('the canvas surface is not laid out');

    const other = await launchSecondPerson(browser);
    const theirs = await other.newPage();
    try {
      await signIn(theirs, { wipe: false });
      await openCanvas(theirs);
      const name = (
        (await theirs.getByRole('button', { name: /^Account:/ }).getAttribute('aria-label')) ?? ''
      ).replace(/^Account: /, '');
      const cursor = theirs.locator(`[data-cursor="${name}"]`);

      await expect(cursor).toHaveCount(0);
      const at = { x: surface.x + surface.width * 0.3, y: surface.y + surface.height * 0.5 };
      await page.mouse.move(at.x, at.y, { steps: 5 });
      await expect(cursor).toHaveCount(1);
      await expect(cursor).toHaveText(name);
      const first = await cursor.boundingBox();
      if (first === null) throw new Error('the cursor is not laid out');

      await page.mouse.move(at.x + 200, at.y, { steps: 5 });
      await expect
        .poll(async () => ((await cursor.boundingBox())?.x ?? 0) - first.x, { timeout: 5_000 })
        .toBeGreaterThan(150);

      await page.mouse.move(at.x, Math.max(1, surface.y / 2), { steps: 5 });
      await expect(cursor).toHaveCount(0);
    } finally {
      await other.browser()?.close();
    }
  });

  test('a pointer holding the board stays on the point it holds, and a wheel moves it on', async ({
    browser,
    page,
  }) => {
    await openCanvas(page);
    const surface = await page.locator('.canvas-surface').boundingBox();
    if (surface === null) throw new Error('the canvas surface is not laid out');

    const other = await launchSecondPerson(browser);
    const theirs = await other.newPage();
    try {
      await signIn(theirs, { wipe: false });
      await openCanvas(theirs);
      const name = (
        (await theirs.getByRole('button', { name: /^Account:/ }).getAttribute('aria-label')) ?? ''
      ).replace(/^Account: /, '');
      const cursor = theirs.locator(`[data-cursor="${name}"]`);
      const readCursorPoint = () => cursor.evaluate(readTransform);
      const boardPointAt = async (x: number, y: number) => {
        // Read again each time: a face joining the bar can move the canvas down.
        const here = await page.locator('.canvas-surface').boundingBox();
        if (here === null) throw new Error('the canvas surface is not laid out');
        const view = await page.locator('[data-board-world]').evaluate(readTransform);
        return {
          x: (x - here.x - view.x) / view.scale,
          y: (y - here.y - view.y) / view.scale,
        };
      };
      // Polled: a hand of the same account that left the board a moment ago can linger there.
      const drawnAt = async (want: { x: number; y: number }) => {
        await expect
          .poll(
            async () => {
              const seen = await readCursorPoint();
              return Math.abs(seen.x - want.x) <= 1 && Math.abs(seen.y - want.y) <= 1
                ? 'there'
                : `drawn at ${String(seen.x)},${String(seen.y)}, expected ${String(want.x)},${String(want.y)}`;
            },
            { timeout: 5_000 },
          )
          .toBe('there');
      };

      const at = { x: surface.x + surface.width * 0.4, y: surface.y + surface.height * 0.5 };
      await page.mouse.move(at.x, at.y, { steps: 5 });
      const held = await boardPointAt(at.x, at.y);
      await drawnAt(held);

      await page.keyboard.down('Space');
      await page.mouse.down();
      await page.mouse.move(at.x + 200, at.y + 80, { steps: 10 });
      await expect(cursor.locator('[data-grab]')).toHaveCount(1);
      await drawnAt(held);
      expect(await boardPointAt(at.x + 200, at.y + 80)).toEqual(held);
      await page.mouse.up();
      await page.keyboard.up('Space');
      await expect(cursor.locator('[data-grab]')).toHaveCount(0);

      await page.mouse.wheel(0, 150);
      await expect
        .poll(async () => (await boardPointAt(at.x + 200, at.y + 80)).y - held.y)
        .toBeGreaterThan(100);
      await drawnAt(await boardPointAt(at.x + 200, at.y + 80));
    } finally {
      await other.browser()?.close();
    }
  });

  test('a card dragged on another screen glides between the places it is told', async ({
    browser,
    page,
  }) => {
    await openCanvas(page);
    const text = `Glides ${String(Date.now())}`;
    await page.getByRole('button', { name: 'Add note' }).click();
    await expect(page.locator('[contenteditable="true"]')).toBeFocused();
    await typeInNote(page, text);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');

    const other = await launchSecondPerson(browser);
    const theirs = await other.newPage();
    try {
      await signIn(theirs, { wipe: false });
      await openCanvas(theirs);
      const theirNote = noteWith(theirs, text);
      await expect(theirNote).toBeVisible();
      const name = await nameOf(page);

      await theirs.evaluate(
        ({ text: wanted, name: hand }) => {
          const recorder = window as unknown as {
            seen: { card: number; offset: number | null; at: number }[];
            stop: boolean;
          };
          recorder.seen = [];
          recorder.stop = false;
          const tick = () => {
            const card = [...document.querySelectorAll('[data-element-type="note"]')].find((node) =>
              node.textContent?.includes(wanted),
            );
            const pointer = document.querySelector(`[data-cursor="${hand}"]`);
            const box = card?.getBoundingClientRect();
            const tip = pointer?.getBoundingClientRect();
            if (box !== undefined) {
              recorder.seen.push({
                card: box.x,
                offset: tip === undefined ? null : tip.x - box.x,
                at: performance.now(),
              });
            }
            if (!recorder.stop) requestAnimationFrame(tick);
          };
          requestAnimationFrame(tick);
        },
        { text, name },
      );

      const from = await boxOf(noteWith(page, text));
      await page.mouse.move(from.x + 20, from.y + 20);
      await page.keyboard.down('Alt');
      await page.mouse.down();
      const moves = 12;
      for (let step = 1; step <= moves; step += 1) {
        await page.mouse.move(from.x + 20 + 25 * step, from.y + 20);
        await page.waitForTimeout(100);
      }
      await page.mouse.up();
      await page.keyboard.up('Alt');
      await theirs.waitForTimeout(500);

      const seen = await theirs.evaluate(() => {
        const recorder = window as unknown as {
          seen: { card: number; offset: number | null; at: number }[];
          stop: boolean;
        };
        recorder.stop = true;
        return recorder.seen;
      });
      const places = new Set(seen.map((sample) => Math.round(sample.card))).size;
      const frames = seen.filter(
        (sample) => sample.at >= (seen[0]?.at ?? 0) && sample.at <= (seen.at(-1)?.at ?? 0),
      ).length;
      const first = seen.findIndex((sample) => sample.card !== seen[0]?.card);
      const last = seen.findLastIndex((sample, index) => sample.card !== seen[index - 1]?.card);
      // From the second step: the first lands before the other screen knows the card is held.
      const secondStep = (seen[first]?.at ?? 0) + 150;
      const offsets = seen
        .slice(first, last + 1)
        .filter((sample) => sample.at >= secondStep)
        .map((sample) => sample.offset)
        .filter((offset): offset is number => offset !== null);
      test.info().annotations.push({
        type: 'glide',
        description: `${String(places)} places in ${String(frames)} frames for ${String(moves)} moves; pointer off the card by ${String(Math.round(Math.min(...offsets)))} to ${String(Math.round(Math.max(...offsets)))} px`,
      });

      // Removed before the verdict: a skip or a failure would leave the card for the next tests.
      await noteWith(page, text).click();
      await page.keyboard.press('Delete');
      await waitUntilSaved(page);

      test.skip(frames < moves * 6, `the watching window drew only ${String(frames)} frames`);
      expect(places).toBeGreaterThan(moves * 2);
      expect(Math.max(...offsets) - Math.min(...offsets)).toBeLessThan(10);
    } finally {
      await other.browser()?.close();
    }
  });

  test('a connector being dragged out is seen on the other browser before it lands', async ({
    browser,
    page,
  }) => {
    await openCanvas(page);
    const surface = await page.locator('.canvas-surface').boundingBox();
    if (surface === null) throw new Error('the canvas surface is not laid out');

    const from = { x: surface.x + 240, y: surface.y + 200 };
    await page.getByRole('button', { name: 'Add note' }).hover();
    await page.mouse.down();
    await page.mouse.move(from.x, from.y, { steps: 8 });
    await page.mouse.up();
    await expect(page.locator('[contenteditable="true"]')).toBeFocused();
    await typeInNote(page, 'Drawn from here');
    await page.keyboard.press('Escape');
    await waitUntilSaved(page);
    const arrow = page.locator('[data-element-type="arrow"]');

    const other = await launchSecondPerson(browser);
    const theirs = await other.newPage();
    try {
      await signIn(theirs, { wipe: false });
      await openCanvas(theirs);
      await expect(noteWith(theirs, 'Drawn from here')).toBeVisible();
      const name = (
        (await theirs.getByRole('button', { name: /^Account:/ }).getAttribute('aria-label')) ?? ''
      ).replace(/^Account: /, '');
      const draft = theirs.locator(`[data-draft="${name}"]`);
      await expect(draft).toHaveCount(0);

      await page.getByRole('button', { name: 'Connector' }).click();
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      await page.mouse.move(from.x + 320, from.y + 180, { steps: 10 });
      await expect(draft).toHaveCount(1);
      await expect(arrow).toHaveCount(0);

      await page.mouse.up();
      await expect(draft).toHaveCount(0);
      await expect(arrow).toHaveCount(1);
      await expect(theirs.locator('[data-element-type="arrow"]')).toHaveCount(1);
    } finally {
      await other.browser()?.close();
    }

    await page.keyboard.press('Escape');
    await noteWith(page, 'Drawn from here').click({ position: { x: 40, y: 40 } });
    await page.keyboard.press('Delete');
    await expect(noteWith(page, 'Drawn from here')).toHaveCount(0);
    await expect(arrow).toHaveCount(0);
    await waitUntilSaved(page);
  });

  test('two people asking for one colour never wear it both', async ({ browser, page }) => {
    const chooseColor = async (on: Page, swatch: string): Promise<string> => {
      await on.goto('/account');
      const before =
        (await on.getByRole('radio', { checked: true }).getAttribute('aria-label')) ?? swatch;
      const option = on.getByRole('radio', { name: swatch, exact: true });
      await option.click();
      await expect(option).toHaveAttribute('aria-checked', 'true');
      return before;
    };
    const nameOf = async (on: Page) =>
      (
        (await on.getByRole('button', { name: /^Account:/ }).getAttribute('aria-label')) ?? ''
      ).replace(/^Account: /, '');
    const pointAt = async (on: Page) => {
      const surface = await on.locator('.canvas-surface').boundingBox();
      if (surface === null) throw new Error('the canvas surface is not laid out');
      await on.mouse.move(surface.x + 300, surface.y + 300);
      await on.mouse.move(surface.x + 360, surface.y + 320, { steps: 5 });
    };

    await openCanvas(page);
    await ensureViewer(page);
    const previousOwnerColor = await chooseColor(page, 'Sky');
    await openCanvas(page);

    const other = await launchSecondPerson(browser);
    const theirs = await other.newPage();
    let previousViewerColor: string | null = null;
    try {
      await signInViewer(theirs);
      previousViewerColor = await chooseColor(theirs, 'Sky');
      await theirs.goto('/');
      await expect(theirs.getByText('View only')).toBeVisible();
      await expect(theirs.getByText('Opening the board…')).toHaveCount(0);

      // Read at once: a resting pointer leaves the other screen after a few seconds.
      await pointAt(theirs);
      const viewerHand = page.locator(`[data-cursor="${await nameOf(theirs)}"]`);
      await expect(viewerHand).toHaveAttribute('data-color', /.+/);
      const viewerPaint = await viewerHand.getAttribute('data-color');
      await pointAt(page);
      const ownerHand = theirs.locator(`[data-cursor="${await nameOf(page)}"]`);
      await expect(ownerHand).toHaveAttribute('data-color', /.+/);
      const ownerPaint = await ownerHand.getAttribute('data-color');

      const worn = [viewerPaint, ownerPaint];
      expect(worn[0]).not.toBe(worn[1]);
      expect(worn.every((paint) => HAND_COLORS.some((entry) => entry.hex === paint))).toBe(true);
    } finally {
      if (previousViewerColor !== null) await chooseColor(theirs, previousViewerColor);
      await other.browser()?.close();
      await chooseColor(page, previousOwnerColor);
    }
  });

  test('a board made on another screen is not taken for a deleted one', async ({
    browser,
    page,
  }) => {
    await openCanvas(page);

    const other = await launchSecondPerson(browser);
    const theirs = await other.newPage();
    try {
      const wasDeletedShown = await watchFor(theirs, 'This board was deleted');
      await signIn(theirs, { wipe: false });
      await openCanvas(theirs);
      const relisted = theirs.waitForResponse((response) =>
        response.url().includes('/api/boards?workspaceId='),
      );

      await page.getByRole('button', { name: 'Add board' }).click();
      await page.getByLabel('Board title').fill('Made over here');
      await page.getByRole('button', { name: 'Create', exact: true }).click();
      await expect(page.locator('[data-element-type="container"]')).toBeVisible();

      const portal = theirs.locator('[data-element-type="container"]');
      await expect(portal).toContainText('Made over here');
      await relisted;
      await expect(portal).toContainText('Made over here');
      expect(await wasDeletedShown()).toBe(false);
    } finally {
      await other.browser()?.close();
    }

    const portal = page.locator('[data-element-type="container"]');
    await portal.click({ position: { x: 40, y: 40 } });
    await page.getByRole('button', { name: 'Delete board…' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete board' }).click();
    await expect(portal).toHaveCount(0);
    await waitUntilSaved(page);
  });

  test('a board renamed on one screen is renamed on the other without a reload', async ({
    browser,
    page,
  }) => {
    await openCanvas(page);
    await page.getByRole('button', { name: 'Add board' }).click();
    await page.getByLabel('Board title').fill('Named over here');
    await page.getByRole('button', { name: 'Create', exact: true }).click();
    const mine = page.locator('[data-element-type="container"]');
    await expect(mine).toContainText('Named over here');
    await waitUntilSaved(page);

    const other = await launchSecondPerson(browser);
    const theirs = await other.newPage();
    try {
      await signIn(theirs, { wipe: false });
      await openCanvas(theirs);
      const portal = theirs.locator('[data-element-type="container"]');
      await expect(portal).toContainText('Named over here');
      let reloaded = false;
      theirs.on('framenavigated', (frame) => {
        if (frame === theirs.mainFrame()) reloaded = true;
      });

      await mine.click({ position: { x: 40, y: 40 } });
      await page.getByRole('button', { name: 'Rename', exact: true }).click();
      await page.getByLabel('Board title').fill('Renamed from afar');
      await page.getByRole('button', { name: 'Save', exact: true }).click();
      await expect(mine).toContainText('Renamed from afar');

      await expect(portal).toContainText('Renamed from afar');
      expect(reloaded).toBe(false);
    } finally {
      await other.browser()?.close();
    }

    await page.keyboard.press('Escape');
    await mine.click({ position: { x: 40, y: 40 } });
    await page.getByRole('button', { name: 'Delete board…' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete board' }).click();
    await expect(mine).toHaveCount(0);
    await waitUntilSaved(page);
  });

  test('a board deleted on one screen says so on the screen inside it', async ({
    browser,
    page,
  }) => {
    await openCanvas(page);
    await page.getByRole('button', { name: 'Add board' }).click();
    await page.getByLabel('Board title').fill('Deleted from afar');
    await page.getByRole('button', { name: 'Create', exact: true }).click();
    const mine = page.locator('[data-element-type="container"]');
    await expect(mine).toContainText('Deleted from afar');
    await waitUntilSaved(page);

    const other = await launchSecondPerson(browser);
    const theirs = await other.newPage();
    try {
      await signIn(theirs, { wipe: false });
      await openCanvas(theirs);
      const portal = theirs.locator('[data-element-type="container"]');
      await portal.click({ position: { x: 40, y: 40 } });
      await portal.click({ position: { x: 40, y: 40 } });
      await expect(theirs.locator('header nav')).toContainText('Deleted from afar');
      await expect(theirs.getByText('Opening the board…')).toHaveCount(0);

      await mine.click({ position: { x: 40, y: 40 } });
      await page.getByRole('button', { name: 'Delete board…' }).click();
      await page.getByRole('alertdialog').getByRole('button', { name: 'Delete board' }).click();
      await expect(mine).toHaveCount(0);

      await expect(
        theirs.getByRole('heading', { name: 'This board has been deleted' }),
      ).toBeVisible();
      await theirs.getByRole('link', { name: 'Go to the workspace' }).click();
      await expect(theirs.getByRole('button', { name: 'Add note' })).toBeVisible();
    } finally {
      await other.browser()?.close();
    }
    await waitUntilSaved(page);
  });

  test.describe('a workspace renamed', () => {
    // Playwright runs this hook after a timeout, where the test's own finally does not run.
    test.afterEach(async ({ page }) => {
      await restoreWorkspaceName(page);
    });

    test('a workspace renamed in its settings is renamed on the other screen', async ({
      browser,
      page,
    }) => {
      await openCanvas(page);
      const settings = new URL(page.url()).pathname.replace(/\/b\/[^/]+$/, '/settings');
      const nameField = page.getByLabel('Name', { exact: true });
      const save = page
        .locator('form')
        .filter({ has: nameField })
        .getByRole('button', { name: 'Save' });

      const other = await launchSecondPerson(browser);
      const theirs = await other.newPage();
      try {
        await signIn(theirs, { wipe: false });
        await openCanvas(theirs);
        const switcher = theirs.getByRole('button', { name: /^Workspace:/ });
        await expect(switcher).toHaveAttribute('aria-label', 'Workspace: Smoke');
        let reloaded = false;
        theirs.on('framenavigated', (frame) => {
          if (frame === theirs.mainFrame()) reloaded = true;
        });

        await page.goto(settings);
        await nameField.fill(RENAMED_WORKSPACE);
        await save.click();

        await expect(switcher).toHaveAttribute('aria-label', `Workspace: ${RENAMED_WORKSPACE}`);
        expect(reloaded).toBe(false);
      } finally {
        await other.browser()?.close();
      }
    });
  });

  test('a comment on a card is read, answered, resolved and reopened across two screens', async ({
    browser,
    page,
  }) => {
    await openCanvas(page);
    await ensureViewer(page);
    const surface = await page.locator('.canvas-surface').boundingBox();
    if (surface === null) throw new Error('the canvas surface is not laid out');

    await page.getByRole('button', { name: 'Add note' }).hover();
    await page.mouse.down();
    await page.mouse.move(surface.x + surface.width * 0.3, surface.y + surface.height * 0.4, {
      steps: 10,
    });
    await page.mouse.up();
    await expect(page.locator('[contenteditable="true"]')).toBeFocused();
    await page.keyboard.type(DISCUSSED);
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: 'Comment', exact: true }).click();
    const panel = page.getByRole('dialog', { name: 'Comments' });
    await panel.getByLabel('Add a comment…').fill('Too dark?');
    await panel.getByRole('button', { name: 'Comment', exact: true }).click();
    await expect(panel.getByText('Too dark?')).toBeVisible();
    await expect(page.getByRole('button', { name: '1 comment' })).toBeVisible();

    const mine = panel.locator('[data-comment]').first();
    await mine.getByRole('button', { name: 'Comment actions' }).click();
    await page.getByRole('menuitem', { name: 'Edit' }).click();
    await expect(panel.getByLabel('Edit your comment')).toBeFocused();
    await page.keyboard.type(' Maybe.');
    await panel.getByRole('button', { name: 'Save' }).click();
    await expect(mine.getByText('Too dark? Maybe.')).toBeVisible();

    const other = await launchSecondPerson(browser);
    const theirs = await other.newPage();
    try {
      await signInViewer(theirs);

      await theirs.getByRole('button', { name: '1 comment' }).click();
      const theirPanel = theirs.getByRole('dialog', { name: 'Comments' });
      await expect(theirPanel.getByText('Too dark?')).toBeVisible();
      await expect(theirPanel.getByRole('button', { name: 'Reply' })).toHaveCount(0);

      expect(await setViewerRole(page, 'commenter')).toBeNull();
      await expect(theirPanel.getByRole('button', { name: 'Reply' })).toBeVisible({
        timeout: 15_000,
      });
      await expect(theirPanel.getByRole('button', { name: 'Resolve' })).toHaveCount(0);
      await theirPanel.getByRole('button', { name: 'Reply' }).click();
      await expect(theirPanel.getByLabel('Reply…')).toBeFocused();
      await theirs.keyboard.type('Lighter then');
      await theirPanel.getByRole('button', { name: 'Reply', exact: true }).click();

      await expect(panel.getByText('Lighter then')).toBeVisible();
      await expect(page.getByRole('button', { name: '2 comments' })).toBeVisible();

      await panel.getByRole('button', { name: 'Resolve' }).click();
      await expect(page.getByRole('button', { name: /^\d+ comments?$/ })).toHaveCount(0);
      await expect(theirs.getByRole('button', { name: /^\d+ comments?$/ })).toHaveCount(0);
      await expect(
        theirPanel.getByRole('button', { name: 'Show 1 resolved thread' }),
      ).toBeVisible();

      await panel.getByRole('button', { name: 'Show 1 resolved thread' }).click();
      await panel.getByRole('button', { name: 'Reopen' }).click();
      await expect(theirs.getByRole('button', { name: '2 comments' })).toBeVisible();
    } finally {
      await other.browser()?.close();
      await ensureViewer(page);
    }

    const first = panel.locator('[data-comment]').first();
    await first.getByRole('button', { name: 'Comment actions' }).click();
    await page.getByRole('menuitem', { name: 'Delete' }).click();
    await expect(first.getByText('Delete it and its replies?')).toBeVisible();
    await first.getByRole('button', { name: 'Delete' }).click();
    await expect(page.getByRole('button', { name: /^\d+ comments?$/ })).toHaveCount(0);

    await page.keyboard.press('Escape');
    await expect(panel).toHaveCount(0);
    await page.keyboard.press('Delete');
    await expect(noteWith(page, DISCUSSED)).toHaveCount(0);
    await waitUntilSaved(page);
  });

  test('someone removed from the workspace is told so, and shown the way out', async ({
    browser,
    page,
  }) => {
    await openCanvas(page);
    await ensureViewer(page);

    const other = await launchSecondPerson(browser);
    const theirs = await other.newPage();
    try {
      await signInViewer(theirs);
      await expect(theirs.getByText('View only')).toBeVisible();

      expect(await removeViewer(page)).toBeNull();

      await expect(
        theirs.getByRole('heading', { name: 'You no longer have access to this workspace' }),
      ).toBeVisible();
      await expect(theirs.getByText('You do not have permission to do that.')).toHaveCount(0);
      await expect(theirs.getByRole('link', { name: 'Go to my workspaces' })).toBeVisible();
    } finally {
      await other.browser()?.close();
      await ensureViewer(page);
    }
  });

  test('a viewer looks around the board, and nothing it does is a change', async ({
    browser,
    page,
  }) => {
    await openCanvas(page);
    const surface = await page.locator('.canvas-surface').boundingBox();
    if (surface === null) throw new Error('the canvas surface is not laid out');

    await page.getByRole('button', { name: 'Add note' }).hover();
    await page.mouse.down();
    await page.mouse.move(surface.x + 300, surface.y + 240, { steps: 8 });
    await page.mouse.up();
    await expect(page.locator('[contenteditable="true"]')).toBeFocused();
    await typeInNote(page, 'Only to be looked at');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await waitUntilSaved(page);
    await ensureViewer(page);
    const mine = noteWith(page, 'Only to be looked at');
    const placed = await boxOf(mine);

    const other = await launchSecondPerson(browser);
    const theirs = await other.newPage();
    try {
      await signInViewer(theirs);
      const name = (
        (await theirs.getByRole('button', { name: /^Account:/ }).getAttribute('aria-label')) ?? ''
      ).replace(/^Account: /, '');
      const note = noteWith(theirs, 'Only to be looked at');
      await expect(note).toBeVisible();

      await expect(theirs.getByText('View only')).toBeVisible();
      await expect(theirs.getByRole('button', { name: 'Add note' })).toHaveCount(0);
      await expect(theirs.getByRole('button', { name: 'Grid' })).toHaveCount(0);
      await expect(theirs.getByRole('button', { name: 'Zoom to fit' })).toBeVisible();

      const before = await boxOf(note);
      await theirs.mouse.move(before.x + 40, before.y + 40);
      await theirs.mouse.down();
      await theirs.mouse.move(before.x + 200, before.y + 140, { steps: 10 });
      await theirs.mouse.up();
      await expect(note).toHaveAttribute('data-selected', 'true');
      expect(await boxOf(note)).toEqual(before);
      await expect(theirs.getByRole('button', { name: 'To front' })).toHaveCount(0);

      await expect(mine).toHaveAttribute('data-chosen-by', name);

      await note.click({ position: { x: 40, y: 40 } });
      await expect(theirs.locator('[contenteditable="true"]')).toHaveCount(0);
      await theirs.keyboard.press('Delete');
      await expect(note).toHaveCount(1);

      let asked = false;
      theirs.on('dialog', (dialog) => {
        asked = true;
        // A dialog left open would hang the navigation instead of failing the assertion.
        void dialog.accept();
      });
      await theirs.goto('about:blank');
      expect(asked).toBe(false);
    } finally {
      await other.browser()?.close();
    }

    expect(await boxOf(mine)).toEqual(placed);
    await mine.click({ position: { x: 40, y: 40 } });
    await page.keyboard.press('Delete');
    await expect(mine).toHaveCount(0);
    await waitUntilSaved(page);
  });

  test('a laser is seen on the other screen, a viewer can point too, and it leaves nothing', async ({
    browser,
    page,
  }) => {
    await openCanvas(page);
    await ensureViewer(page);
    await openCanvas(page);
    const elements = page.locator('[data-element-type]');
    const before = await elements.count();
    const undo = page.getByRole('button', { name: 'Undo' });
    const couldUndo = await undo.isEnabled();
    const owner = await nameOf(page);

    const other = await launchSecondPerson(browser);
    const theirs = await other.newPage();
    try {
      await signInViewer(theirs);
      await expect(theirs.getByText('View only')).toBeVisible();
      const viewer = await nameOf(theirs);

      await page.keyboard.press('k');
      await expect(page.locator('.canvas-surface')).toHaveAttribute('data-tool', 'laser');
      const ownersTrail = theirs.locator(`[data-laser="${owner}"]`);
      const at = await pressMiddle(page);
      const ownersPaint = await pointUntil(page, at, ownersTrail);
      await expect(theirs.locator(`[data-cursor="${owner}"]`)).toHaveAttribute(
        'data-color',
        ownersPaint,
      );
      expect(await pointUntil(page, at, page.locator(`[data-laser="${owner}"]`))).toBe(ownersPaint);

      await page.mouse.up();
      await expect(ownersTrail).toHaveCount(0);
      await expect(page.locator(`[data-laser="${owner}"]`)).toHaveCount(0);
      await expect(elements).toHaveCount(before);
      expect(await undo.isEnabled()).toBe(couldUndo);

      await expect(theirs.getByRole('button', { name: 'Draw' })).toHaveCount(0);
      await theirs.getByRole('button', { name: 'Laser' }).click();
      const viewersTrail = page.locator(`[data-laser="${viewer}"]`);
      const viewersPaint = await pointUntil(theirs, await pressMiddle(theirs), viewersTrail);
      await expect(page.locator(`[data-cursor="${viewer}"]`)).toHaveAttribute(
        'data-color',
        viewersPaint,
      );
      await theirs.mouse.up();
      await expect(viewersTrail).toHaveCount(0);
      await expect(elements).toHaveCount(before);
    } finally {
      await other.browser()?.close();
    }
  });
});

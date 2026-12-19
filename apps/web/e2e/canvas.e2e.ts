import type { Locator, Page } from '@playwright/test';
import { expect, openCanvas, waitUntilSaved, test, typeInNote, watchFor } from './support';

const CLICKED = 'Placed by clicking';
const DRAGGED = 'Placed by dragging';
const UNDONE = 'Retractable';
const LEFT = 'Caught on the left';
const RIGHT = 'Caught on the right';
const PANNED = 'Stays put while the board moves';
const ROTATED = 'Turned on its side';
const PAUSED = 'Dragged with a pause in it';
const ABOVE = 'The higher of the two';
const BELOW = 'The lower of the two';
const HELD = 'Dragged at the edge';
const LINKED_FROM = 'Where the connector starts';
const LINKED_TO = 'Where the connector ends';
const REAIMED_TO = 'Where the connector is sent instead';
const PADLOCKED = 'Held in place';
const EMBOLDENED = 'Made bold from the bubble';
const PAIRED_A = 'Locked as a pair';
const PAIRED_B = 'Locked alongside';
const TINTED = 'Painted off the palette';
const BURIED = 'Sent under the rest';
const COVERING = 'Left on top';
const CROWDED =
  'This note holds several lines of text, enough that a card of the default size cannot show all of it at once without growing to fit what was typed into it.';

// The wrapper, because the text itself takes no pointer events.
const noteWith = (page: Page, text: string): Locator =>
  page.locator('[data-element-id]').filter({ hasText: text });

// A connector end resting on a card's middle takes a press aimed at the middle.
const OFF_CENTRE = { x: 40, y: 40 };

// The editor chunk loads lazily, so a new note drops keystrokes until it has focus.
const waitForCaretInNote = async (page: Page): Promise<void> => {
  await expect(page.locator('[contenteditable="true"]')).toBeFocused();
};

const surfaceBox = async (
  page: Page,
): Promise<{ x: number; y: number; width: number; height: number }> => {
  const box = await page.locator('.canvas-surface').boundingBox();
  if (box === null) throw new Error('the canvas surface is not laid out');
  return box;
};

const dropNote = async (page: Page, text: string, at: { x: number; y: number }): Promise<void> => {
  await page.getByRole('button', { name: 'Add note' }).hover();
  await page.mouse.down();
  await page.mouse.move(at.x, at.y, { steps: 12 });
  await page.mouse.up();

  await waitForCaretInNote(page);
  await typeInNote(page, text);
  await page.keyboard.press('Escape');

  const box = await noteWith(page, text).boundingBox();
  if (box === null) throw new Error('the note is not laid out');
  expect(Math.abs(box.x + box.width / 2 - at.x)).toBeLessThan(24);
  expect(Math.abs(box.y + box.height / 2 - at.y)).toBeLessThan(24);
};

// The cross-reference offsets are counted out so poppler reads the file.
const onePagePdf = (): Buffer => {
  const text = 'BT /F1 64 Tf 72 700 Td (Moodynote) Tj ET';
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${String(text.length)} >>\nstream\n${text}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let body = '%PDF-1.4\n';
  const offsets: number[] = [];
  objects.forEach((object, index) => {
    offsets.push(body.length);
    body += `${String(index + 1)} 0 obj\n${object}\nendobj\n`;
  });
  const xrefOffset = body.length;
  body += `xref\n0 ${String(objects.length + 1)}\n0000000000 65535 f \n`;
  body += offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('');
  body += `trailer\n<< /Size ${String(objects.length + 1)} /Root 1 0 R >>\nstartxref\n${String(xrefOffset)}\n%%EOF\n`;
  return Buffer.from(body, 'latin1');
};

const GROUP_OF: Record<string, string> = {
  Pen: 'Draw',
  Marker: 'Draw',
  Highlighter: 'Draw',
  Eraser: 'Draw',
  Rectangle: 'Shape',
  Ellipse: 'Shape',
  Line: 'Shape',
};

const takeTool = async (page: Page, name: string): Promise<void> => {
  const choice = page.getByRole('button', { name, exact: true });
  if ((await choice.count()) === 0) {
    await page.getByRole('button', { name: GROUP_OF[name] ?? name, exact: true }).click();
  }
  await choice.click();
};

const idOf = async (page: Page, text: string): Promise<string> => {
  const id = await noteWith(page, text).getAttribute('data-element-id');
  if (id === null) throw new Error('the note carries no id');
  return id;
};

test.describe('the canvas', () => {
  test('places a note from the toolbar button', async ({ page }) => {
    await openCanvas(page);

    await page.getByRole('button', { name: 'Add note' }).click();

    await waitForCaretInNote(page);
    await page.keyboard.type(CLICKED);
    await expect(noteWith(page, CLICKED)).toBeVisible();

    await page.keyboard.press('Escape');
    await page.keyboard.press('Delete');
    await expect(noteWith(page, CLICKED)).toHaveCount(0);
    await waitUntilSaved(page);
  });

  test('zooms from the pill, reads the level, and comes back to 100%', async ({ page }) => {
    await openCanvas(page);

    await expect(page.getByTitle('Back to 100%')).toHaveText('100%');

    await page.getByRole('button', { name: 'Zoom in' }).click();
    await page.getByRole('button', { name: 'Zoom in' }).click();
    await expect(page.getByTitle('Back to 100%')).toHaveText('156%');

    await page.getByRole('button', { name: 'Zoom out' }).click();
    await expect(page.getByTitle('Back to 100%')).toHaveText('125%');

    await page.getByTitle('Back to 100%').click();
    await expect(page.getByTitle('Back to 100%')).toHaveText('100%');
  });

  test('zoom to fit brings a note back into view', async ({ page }) => {
    await openCanvas(page);
    const box = await surfaceBox(page);

    await dropNote(page, 'Found again by fitting', {
      x: box.x + box.width * 0.3,
      y: box.y + box.height * 0.4,
    });

    for (let presses = 0; presses < 4; presses += 1) {
      await page.getByRole('button', { name: 'Zoom in' }).click();
    }

    await page.getByRole('button', { name: 'Zoom to fit' }).click();
    await expect(page.getByTitle('Back to 100%')).toHaveText('100%');
    await expect(noteWith(page, 'Found again by fitting')).toBeInViewport();

    // A click on the selected note would open its text, so it is deselected first.
    await page.keyboard.press('Escape');
    await noteWith(page, 'Found again by fitting').click();
    await page.keyboard.press('Delete');
    await expect(noteWith(page, 'Found again by fitting')).toHaveCount(0);
    await waitUntilSaved(page);
  });

  test('snaps placements and drags to the dot grid once the board asks for it', async ({
    page,
  }) => {
    await openCanvas(page);
    const box = await surfaceBox(page);

    await page.getByRole('button', { name: 'Grid' }).click();
    await page.getByRole('menuitemcheckbox', { name: 'Snap to grid' }).click();

    const offGrid = { x: box.x + box.width * 0.4 + 7, y: box.y + box.height * 0.35 + 11 };
    await dropNote(page, 'Snapped into place', offGrid);

    const distanceFromGridCrossing = (value: number): number => {
      const rest = ((value % 24) + 24) % 24;
      return Math.min(rest, 24 - rest);
    };

    const note = noteWith(page, 'Snapped into place');
    const placed = await note.boundingBox();
    if (placed === null) throw new Error('the note is not laid out');
    expect(distanceFromGridCrossing(placed.x - box.x)).toBeLessThan(3);
    expect(distanceFromGridCrossing(placed.y - box.y)).toBeLessThan(3);

    const grip = { x: placed.x + 40, y: placed.y + 40 };
    await page.mouse.move(grip.x, grip.y);
    await page.mouse.down();
    await page.mouse.move(grip.x + 37, grip.y + 31, { steps: 8 });
    await page.mouse.up();

    const moved = await note.boundingBox();
    if (moved === null) throw new Error('the note is not laid out');
    expect(distanceFromGridCrossing(moved.x - box.x)).toBeLessThan(3);
    expect(distanceFromGridCrossing(moved.y - box.y)).toBeLessThan(3);

    await page.keyboard.press('Delete');
    await expect(note).toHaveCount(0);
    await page.getByRole('button', { name: 'Grid' }).click();
    await page.getByRole('menuitemcheckbox', { name: 'Snap to grid' }).click();
    await waitUntilSaved(page);
  });

  test('cascades a second click-placement instead of burying the first', async ({ page }) => {
    await openCanvas(page);

    await page.getByRole('button', { name: 'Add note' }).click();
    await waitForCaretInNote(page);
    await typeInNote(page, 'Placed first');
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: 'Add note' }).click();
    await waitForCaretInNote(page);
    await typeInNote(page, 'Placed second');
    await page.keyboard.press('Escape');

    const first = await noteWith(page, 'Placed first').boundingBox();
    const second = await noteWith(page, 'Placed second').boundingBox();
    if (first === null || second === null) throw new Error('a note is not laid out');

    expect(Math.abs(second.x - first.x - 24)).toBeLessThan(4);
    expect(Math.abs(second.y - first.y - 24)).toBeLessThan(4);

    await page.keyboard.press('Delete');
    await noteWith(page, 'Placed first').click();
    await page.keyboard.press('Delete');
    await expect(page.locator('[data-element-id]')).toHaveCount(0);
    await waitUntilSaved(page);
  });

  test('pastes a passage of prose as a note under the pointer', async ({ page }) => {
    await openCanvas(page);
    const box = await surfaceBox(page);

    const at = { x: box.x + box.width * 0.5, y: box.y + box.height * 0.4 };
    await page.mouse.move(at.x, at.y);

    // Headless Chromium reaches the system clipboard only with extra permissions.
    // Firefox's ClipboardEvent constructor drops clipboardData, so it is set by hand.
    await page.evaluate(() => {
      const transfer = new DataTransfer();
      transfer.setData('text/plain', 'A paragraph copied off some page');
      const paste = new ClipboardEvent('paste', { clipboardData: transfer });
      Object.defineProperty(paste, 'clipboardData', { value: transfer });
      window.dispatchEvent(paste);
    });

    const note = noteWith(page, 'A paragraph copied off some page');
    await expect(note).toBeVisible();

    const placed = await note.boundingBox();
    if (placed === null) throw new Error('the note is not laid out');
    expect(Math.abs(placed.x + placed.width / 2 - at.x)).toBeLessThan(24);
    expect(Math.abs(placed.y + placed.height / 2 - at.y)).toBeLessThan(24);

    await page.keyboard.press('Delete');
    await expect(note).toHaveCount(0);
    await waitUntilSaved(page);
  });

  test('places a note where it is dropped, keeps it across a reload, and deletes it', async ({
    page,
  }) => {
    await openCanvas(page);

    const surface = page.locator('.canvas-surface');
    const box = await surface.boundingBox();
    if (box === null) throw new Error('the canvas surface is not laid out');

    const drop = { x: box.x + box.width * 0.65, y: box.y + box.height * 0.35 };

    await page.getByRole('button', { name: 'Add note' }).hover();
    await page.mouse.down();
    await page.mouse.move(drop.x, drop.y, { steps: 12 });
    await page.mouse.up();

    await waitForCaretInNote(page);
    await page.keyboard.type(DRAGGED);
    const note = noteWith(page, DRAGGED);
    await expect(note).toBeVisible();

    const placed = await note.boundingBox();
    if (placed === null) throw new Error('the note is not laid out');
    expect(placed.x + placed.width / 2).toBeGreaterThan(box.x + box.width / 2);

    await waitUntilSaved(page);
    await page.reload();
    await expect(noteWith(page, DRAGGED)).toBeVisible();

    await noteWith(page, DRAGGED).click();
    await page.keyboard.press('Delete');
    await expect(noteWith(page, DRAGGED)).toHaveCount(0);

    await waitUntilSaved(page);
    await page.reload();
    await expect(noteWith(page, DRAGGED)).toHaveCount(0);
  });

  test('catches two notes in a dragged rectangle and deletes them together', async ({ page }) => {
    await openCanvas(page);
    const box = await surfaceBox(page);

    await dropNote(page, LEFT, { x: box.x + box.width * 0.3, y: box.y + box.height * 0.35 });
    await dropNote(page, RIGHT, { x: box.x + box.width * 0.62, y: box.y + box.height * 0.35 });

    const dragMarquee = async (): Promise<void> => {
      await page.mouse.move(box.x + box.width * 0.1, box.y + box.height * 0.08);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width * 0.85, box.y + box.height * 0.62, { steps: 12 });

      await expect(noteWith(page, LEFT)).toHaveAttribute('data-selected', 'true');
      await expect(noteWith(page, RIGHT)).toHaveAttribute('data-selected', 'true');

      await page.mouse.up();
    };

    await dragMarquee();
    await expect(page.getByText('2 selected')).toBeVisible();

    await page.keyboard.press('Delete');
    await expect(noteWith(page, LEFT)).toHaveCount(0);
    await expect(noteWith(page, RIGHT)).toHaveCount(0);

    await page.keyboard.press('Control+z');
    await expect(noteWith(page, LEFT)).toBeVisible();
    await expect(noteWith(page, RIGHT)).toBeVisible();

    await dragMarquee();
    await page.keyboard.press('Delete');
    await expect(noteWith(page, LEFT)).toHaveCount(0);
    await expect(noteWith(page, RIGHT)).toHaveCount(0);
    await waitUntilSaved(page);
  });

  test('moves the board with the space bar held', async ({ page }) => {
    await openCanvas(page);
    const box = await surfaceBox(page);

    await dropNote(page, PANNED, { x: box.x + box.width * 0.4, y: box.y + box.height * 0.4 });
    const before = await noteWith(page, PANNED).boundingBox();
    if (before === null) throw new Error('the note is not laid out');

    await page.keyboard.down('Space');
    await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.7);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.2 + 120, box.y + box.height * 0.7 + 60, {
      steps: 10,
    });
    await page.mouse.up();
    await page.keyboard.up('Space');

    const after = await noteWith(page, PANNED).boundingBox();
    if (after === null) throw new Error('the note is not laid out');
    expect(after.x - before.x).toBeGreaterThan(100);
    expect(after.y - before.y).toBeGreaterThan(40);

    await page.keyboard.press('Escape');
    await noteWith(page, PANNED).click();
    await page.keyboard.press('Delete');
    await expect(noteWith(page, PANNED)).toHaveCount(0);
    await waitUntilSaved(page);
  });

  test('lines up a selection from the group toolbar', async ({ page }) => {
    await openCanvas(page);
    const box = await surfaceBox(page);

    await dropNote(page, ABOVE, { x: box.x + box.width * 0.3, y: box.y + box.height * 0.45 });
    await dropNote(page, BELOW, { x: box.x + box.width * 0.62, y: box.y + box.height * 0.62 });

    await page.mouse.move(box.x + box.width * 0.1, box.y + box.height * 0.2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.85, box.y + box.height * 0.85, { steps: 12 });
    await page.mouse.up();
    await expect(page.getByText('2 selected')).toBeVisible();

    const before = await noteWith(page, BELOW).boundingBox();
    if (before === null) throw new Error('the note is not laid out');

    await page.getByRole('button', { name: 'Align tops' }).click();

    const [above, below] = await Promise.all([
      noteWith(page, ABOVE).boundingBox(),
      noteWith(page, BELOW).boundingBox(),
    ]);
    if (above === null || below === null) throw new Error('the notes are not laid out');
    expect(Math.abs(above.y - below.y)).toBeLessThan(2);
    expect(Math.abs(below.x - before.x)).toBeLessThan(2);

    await page.keyboard.press('Control+z');
    const undone = await noteWith(page, BELOW).boundingBox();
    if (undone === null) throw new Error('the note is not laid out');
    expect(Math.abs(undone.y - before.y)).toBeLessThan(2);

    await page.keyboard.press('Delete');
    await expect(noteWith(page, ABOVE)).toHaveCount(0);
    await expect(noteWith(page, BELOW)).toHaveCount(0);
    await waitUntilSaved(page);
  });

  test('keeps a drag that pauses halfway as one move', async ({ page }) => {
    await openCanvas(page);
    const box = await surfaceBox(page);

    await dropNote(page, PAUSED, { x: box.x + box.width * 0.4, y: box.y + box.height * 0.4 });
    const note = noteWith(page, PAUSED);
    const before = await note.boundingBox();
    if (before === null) throw new Error('the note is not laid out');

    const grip = { x: before.x + 20, y: before.y + 20 };
    await page.mouse.move(grip.x, grip.y);
    await page.mouse.down();
    await page.mouse.move(grip.x + 60, grip.y + 40, { steps: 8 });
    // Longer than the pointer capture timeout, with the button still held.
    await page.waitForTimeout(1_200);
    await page.mouse.move(grip.x + 140, grip.y + 90, { steps: 8 });
    await page.mouse.up();

    const moved = await note.boundingBox();
    if (moved === null) throw new Error('the note is not laid out');
    expect(moved.x - before.x).toBeGreaterThan(100);

    await page.keyboard.press('Control+z');
    const back = await note.boundingBox();
    if (back === null) throw new Error('the note is not laid out');
    expect(Math.abs(back.x - before.x)).toBeLessThan(2);
    expect(Math.abs(back.y - before.y)).toBeLessThan(2);

    await page.keyboard.press('Delete');
    await expect(noteWith(page, PAUSED)).toHaveCount(0);
    await waitUntilSaved(page);
  });

  test('leaves what is dragged where the hand left the canvas, and takes it back on return', async ({
    page,
  }) => {
    await openCanvas(page);
    const box = await surfaceBox(page);

    await dropNote(page, HELD, { x: box.x + box.width * 0.5, y: box.y + box.height * 0.4 });
    const note = noteWith(page, HELD);
    const placed = await note.boundingBox();
    if (placed === null) throw new Error('the note is not laid out');

    const grip = { x: 20, y: 20 };
    await page.mouse.move(placed.x + grip.x, placed.y + grip.y);
    await page.mouse.down();

    await page.mouse.move(box.x + box.width + 2_000, placed.y + grip.y, { steps: 12 });

    const afterLeaving = await note.boundingBox();
    if (afterLeaving === null) throw new Error('the note is not laid out');
    expect(afterLeaving.x + grip.x).toBeLessThanOrEqual(box.x + box.width + 1);
    expect(afterLeaving.x).toBeGreaterThan(placed.x);

    const back = { x: box.x + box.width * 0.3, y: box.y + box.height * 0.7 };
    await page.mouse.move(back.x, back.y, { steps: 8 });
    await page.mouse.up();

    const returned = await note.boundingBox();
    if (returned === null) throw new Error('the note is not laid out');
    expect(Math.abs(returned.x + grip.x - back.x)).toBeLessThan(2);
    expect(Math.abs(returned.y + grip.y - back.y)).toBeLessThan(2);

    await page.keyboard.press('Delete');
    await expect(noteWith(page, HELD)).toHaveCount(0);
    await waitUntilSaved(page);
  });

  test('takes a placement back and puts it again', async ({ page }) => {
    await openCanvas(page);

    await page.getByRole('button', { name: 'Add note' }).click();
    await waitForCaretInNote(page);
    await page.keyboard.type(UNDONE);
    await expect(noteWith(page, UNDONE)).toBeVisible();

    await page.keyboard.press('Escape');

    // One word, so its typing merges into the placement's step.
    await page.keyboard.press('Control+z');
    await expect(page.locator('[data-element-id]')).toHaveCount(0);

    await page.keyboard.press('Control+Shift+z');
    await expect(noteWith(page, UNDONE)).toBeVisible();

    await page.keyboard.press('Control+z');
    await expect(page.locator('[data-element-id]')).toHaveCount(0);
    await waitUntilSaved(page);
  });

  test('draws a stroke, and only the line answers a press', async ({ page }) => {
    await openCanvas(page);
    const box = await surfaceBox(page);
    const surface = page.locator('.canvas-surface');

    await takeTool(page, 'Pen');
    await expect(surface).toHaveAttribute('data-tool', 'pen');

    const from = { x: box.x + 200, y: box.y + 160 };
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + 80, from.y + 80, { steps: 8 });
    await page.mouse.move(from.x + 220, from.y + 220, { steps: 12 });
    await page.mouse.up();

    const stroke = page.locator('[data-element-type="drawing"]');
    await expect(stroke).toHaveCount(1);

    await expect(surface).toHaveAttribute('data-tool', 'pen');
    await page.keyboard.press('Escape');
    await expect(surface).toHaveAttribute('data-tool', 'select');

    await page.mouse.click(box.x + 400, box.y + 180);
    await expect(stroke).toHaveAttribute('data-selected', 'false');

    await page.mouse.click(from.x + 110, from.y + 110);
    await expect(stroke).toHaveAttribute('data-selected', 'true');

    const before = await stroke.boundingBox();
    if (before === null) throw new Error('the stroke is not laid out');

    await page.mouse.move(box.x + 400, box.y + 180);
    await page.mouse.down();
    await page.mouse.move(box.x + 450, box.y + 230, { steps: 10 });
    await page.mouse.up();

    const after = await stroke.boundingBox();
    expect(after?.x ?? 0).toBeGreaterThan(before.x + 20);

    await page.keyboard.press('Delete');
    await expect(stroke).toHaveCount(0);
    await waitUntilSaved(page);
  });

  test('erases a whole stroke, and gives it back on one undo', async ({ page }) => {
    await openCanvas(page);
    const box = await surfaceBox(page);

    await takeTool(page, 'Pen');
    const from = { x: box.x + 260, y: box.y + 200 };
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + 200, from.y, { steps: 12 });
    await page.mouse.up();

    const stroke = page.locator('[data-element-type="drawing"]');
    await expect(stroke).toHaveCount(1);

    await takeTool(page, 'Eraser');
    await page.mouse.move(from.x + 100, from.y - 40);
    await page.mouse.down();
    await page.mouse.move(from.x + 100, from.y + 40, { steps: 10 });
    await page.mouse.up();
    await expect(stroke).toHaveCount(0);

    await page.keyboard.press('Escape');
    await page.keyboard.press('Control+z');
    await expect(stroke).toHaveCount(1);

    await page.keyboard.press('Control+z');
    await expect(stroke).toHaveCount(0);
    await waitUntilSaved(page);
  });

  // The first page of a PDF needs poppler in the API.
  test('a file that cannot be uploaded says so', async ({ page }) => {
    await page.route('**/api/auth/capabilities', async (route) => {
      const answer = await route.fetch();
      const capabilities = (await answer.json()) as Record<string, unknown>;
      await route.fulfill({ json: { ...capabilities, imageLimitBytes: 5 * 1024 * 1024 } });
    });
    await openCanvas(page);
    const cards = page.locator('[data-element-id]');
    const choose = async (
      button: string,
      file: { name: string; mimeType: string; buffer: Buffer },
    ) => {
      const chooser = page.waitForEvent('filechooser');
      await page.getByRole('button', { name: button }).click();
      await (await chooser).setFiles(file);
    };

    const tooLarge = page.getByText('Too large: 5 MB at most');
    const emptyFile = page.getByText('Empty file');
    const poster = {
      name: 'poster.png',
      mimeType: 'image/png',
      buffer: Buffer.alloc(5 * 1024 * 1024 + 1),
    };
    const nothing = { name: 'brief.txt', mimeType: 'text/plain', buffer: Buffer.alloc(0) };

    await choose('Add image', poster);
    await expect(tooLarge).toBeVisible();
    await choose('Add file', nothing);
    await expect(emptyFile).toBeVisible();

    await choose('Add file', poster);
    await expect(tooLarge).toBeVisible();
    await choose('Add file', nothing);
    await expect(emptyFile).toBeVisible();

    await page.locator('.canvas-surface').evaluate((surface) => {
      const transfer = new DataTransfer();
      const bytes = new Uint8Array(5 * 1024 * 1024 + 1);
      transfer.items.add(new File([bytes], 'poster.png', { type: 'image/png' }));
      surface.dispatchEvent(
        new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: transfer }),
      );
    });
    await expect(tooLarge).toBeVisible();
    await expect(cards).toHaveCount(0);

    await choose('Add image', {
      name: 'brief.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('Three fires, one tent'),
    });
    await expect(page.getByText('That file is not an image this instance accepts.')).toBeVisible();
    await expect(cards).toHaveCount(0);

    await page.route('**/api/assets/files*', (route) => route.abort('internetdisconnected'));
    await choose('Add file', {
      name: 'brief.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('Three fires, one tent'),
    });
    await expect(page.getByText('Upload failed')).toBeVisible();
    await expect(cards).toHaveCount(0);
  });

  test('a file is a card that downloads, and a PDF shows its first page and opens in a tab', async ({
    page,
  }) => {
    await openCanvas(page);
    const files = page.locator('[data-element-type="file"]');

    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Add file' }).click();
    await (
      await chooser
    ).setFiles([
      { name: 'Level brief.pdf', mimeType: 'application/pdf', buffer: onePagePdf() },
      { name: 'swatches.ase', mimeType: '', buffer: Buffer.from('ASEF, as far as this goes') },
    ]);
    await expect(files).toHaveCount(2);
    const pdf = files.filter({ hasText: 'Level brief.pdf' });
    const other = files.filter({ hasText: 'swatches.ase' });
    await expect(other).toContainText('ase');
    await expect(other).toContainText('25 B');

    const firstPage = pdf.locator('img[data-file-page]');
    await expect(firstPage).toBeVisible();
    await expect
      .poll(() => firstPage.evaluate((image: HTMLImageElement) => image.naturalWidth))
      .toBeGreaterThan(0);

    await other.click();
    const downloadOnSecondClick = page
      .waitForEvent('download', { timeout: 1500 })
      .catch(() => null);
    await other.click();
    expect(await downloadOnSecondClick).toBeNull();

    await page.keyboard.press('Escape');
    const download = page.waitForEvent('download');
    await other.dblclick();
    expect((await download).suggestedFilename()).toBe('swatches.ase');

    const popup = page.waitForEvent('popup');
    await pdf.dblclick();
    await (await popup).close();

    const ids = await files.evaluateAll((cards) =>
      cards.map((card) => card.getAttribute('data-element-id')),
    );
    expect(ids).toHaveLength(2);
    const addresses = await page.evaluate(() =>
      [...document.querySelectorAll('[data-element-type="file"] img[data-file-page]')].map(
        (image) => (image as HTMLImageElement).src,
      ),
    );
    const pdfAddress = (addresses[0] ?? '').replace(/\?.*$/, '');
    const served = await page.request.get(`${pdfAddress}?name=Level%20brief.pdf`);
    expect(served.headers()['content-type']).toBe('application/pdf');
    expect(served.headers()['content-security-policy']).toBe('sandbox allow-scripts');
    expect(served.headers()['content-disposition']).toMatch(/^inline; /);

    await files.first().click();
    await files.last().click({ modifiers: ['Shift'] });
    await page.keyboard.press('Delete');
    await expect(files).toHaveCount(0);
    await waitUntilSaved(page);
  });

  test('a swatch is made by hand or from a picture, changed from its toolbar, and copies a code', async ({
    page,
    browserName,
  }) => {
    await openCanvas(page);
    const swatches = page.locator('[data-element-type="color_swatch"]');

    await page.getByRole('button', { name: 'Add swatch' }).click();
    await expect(swatches).toHaveCount(1);
    const made = swatches.first();
    await expect(made.locator('[data-swatch-colour]')).toHaveCount(1);
    await page.getByRole('button', { name: 'Add colour' }).click();
    await page.getByRole('button', { name: 'Add colour' }).click();
    await expect(made.locator('[data-swatch-colour]')).toHaveCount(3);
    await page.getByRole('button', { name: 'Remove colour' }).click();
    await expect(made.locator('[data-swatch-colour]')).toHaveCount(2);

    const mixed = made.locator('[data-swatch-colour]').last();
    await page.getByRole('button', { name: 'Custom colour' }).last().click();
    const hexField = page.getByLabel('Hex colour');
    const square = page.locator('[data-colour-square]');
    await square.hover({ position: { x: 150, y: 20 } });
    await page.mouse.down();
    await expect(mixed).not.toHaveAttribute('data-swatch-colour', '#8a8f96');
    await expect(hexField).toBeVisible();
    const pressed = await square.boundingBox();
    if (pressed === null) throw new Error('the picker is not laid out');
    await page.mouse.move(pressed.x + 50, pressed.y + 70, { steps: 6 });
    await page.mouse.up();
    await expect(hexField).toBeVisible();
    await expect(mixed).toHaveAttribute('data-swatch-colour', await hexField.inputValue());
    await page.keyboard.press('Escape');
    await expect(hexField).toHaveCount(0);

    if (browserName === 'chromium') {
      await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
      await made.locator('[data-swatch-colour]').first().click();
      await expect(made).toContainText('Copied');
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('#8a8f96');
    }
    await page.keyboard.press('Escape');

    const picture = await page.evaluate(() => {
      const canvas = document.createElement('canvas');
      canvas.width = 120;
      canvas.height = 60;
      const context = canvas.getContext('2d');
      if (context === null) throw new Error('no canvas');
      context.fillStyle = '#1e3a5f';
      context.fillRect(0, 0, 70, 60);
      context.fillStyle = '#e8d5b0';
      context.fillRect(70, 0, 35, 60);
      context.fillStyle = '#c0392b';
      context.fillRect(105, 0, 15, 60);
      return canvas.toDataURL('image/png').split(',')[1] ?? '';
    });
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Add image' }).click();
    await (
      await chooser
    ).setFiles({
      name: 'blocks.png',
      mimeType: 'image/png',
      buffer: Buffer.from(picture, 'base64'),
    });
    const image = page.locator('[data-element-type="image"]');
    await expect(image.locator('img')).toBeVisible();
    await page.keyboard.press('Escape');
    await image.click();
    await page.getByRole('button', { name: 'Colours', exact: true }).click();
    await expect(swatches).toHaveCount(2);
    const extracted = swatches.last().locator('[data-swatch-colour]');
    await expect
      .poll(() =>
        extracted.evaluateAll((stripes) =>
          stripes.map((stripe) => stripe.getAttribute('data-swatch-colour')),
        ),
      )
      .toHaveLength(3);
    await expect(extracted.first()).toHaveAttribute(
      'data-swatch-colour',
      /^#1[c-f]3[8-c]5[d-f]|^#1e3a5f$/,
    );

    await page.keyboard.press('Control+a');
    await page.keyboard.press('Delete');
    await expect(page.locator('[data-element-id]')).toHaveCount(0);
    await waitUntilSaved(page);
  });

  test('a swatch, a picture and a file dragged out of the bar land where they are let go', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await openCanvas(page);
    const box = await surfaceBox(page);

    const dragOut = async (tile: string, to: { x: number; y: number }): Promise<void> => {
      await page.getByRole('button', { name: tile }).hover();
      await page.mouse.down();
      await page.mouse.move(to.x, to.y, { steps: 12 });
    };
    const offCentre = async (card: Locator, at: { x: number; y: number }): Promise<number> => {
      const placed = await card.boundingBox();
      if (placed === null) throw new Error('the card is not laid out');
      return Math.max(
        Math.abs(placed.x + placed.width / 2 - at.x),
        Math.abs(placed.y + placed.height / 2 - at.y),
      );
    };

    const swatchAt = { x: box.x + box.width * 0.82, y: box.y + box.height * 0.3 };
    await dragOut('Add swatch', swatchAt);
    await expect(page.locator('[data-placing="swatch"]')).toBeVisible();
    await page.mouse.up();
    const swatch = page.locator('[data-element-type="color_swatch"]');
    await expect(swatch).toHaveCount(1);
    expect(await offCentre(swatch, swatchAt)).toBeLessThan(24);

    const square = await page.evaluate(() => {
      const canvas = document.createElement('canvas');
      canvas.width = 360;
      canvas.height = 360;
      const context = canvas.getContext('2d');
      if (context === null) throw new Error('no canvas');
      context.fillStyle = '#2f6f8f';
      context.fillRect(0, 0, 360, 360);
      return canvas.toDataURL('image/png').split(',')[1] ?? '';
    });
    const pictureAt = { x: box.x + box.width * 0.28, y: box.y + box.height * 0.42 };
    const forPicture = page.waitForEvent('filechooser');
    await dragOut('Add image', pictureAt);
    await expect(page.locator('[data-placing="image"]')).toBeVisible();
    await page.mouse.up();
    const pictureBox = page.getByRole('button', { name: 'Choose image' });
    await expect(pictureBox).toBeVisible();
    await (
      await forPicture
    ).setFiles({
      name: 'let-go.png',
      mimeType: 'image/png',
      buffer: Buffer.from(square, 'base64'),
    });
    await expect(pictureBox).toHaveCount(0);
    const image = page.locator('[data-element-type="image"]');
    await expect(image.locator('img')).toBeVisible();
    expect(await offCentre(image, pictureAt)).toBeLessThan(24);

    // Past the user activation window, a browser may not open the file chooser by itself.
    const fileAt = { x: box.x + box.width * 0.6, y: box.y + box.height * 0.45 };
    await dragOut('Add file', fileAt);
    await page.waitForTimeout(5_500);
    const unasked = page.waitForEvent('filechooser', { timeout: 1_500 }).catch(() => null);
    await page.mouse.up();
    const fileBox = page.getByRole('button', { name: 'Choose file' });
    await expect(fileBox).toBeVisible();
    let forFile = await unasked;
    if (forFile === null) {
      const asked = page.waitForEvent('filechooser');
      await fileBox.click();
      forFile = await asked;
    }
    await forFile.setFiles({
      name: 'let-go.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('Let go on the board'),
    });
    await expect(fileBox).toHaveCount(0);
    const file = page.locator('[data-element-type="file"]');
    await expect(file).toHaveCount(1);
    expect(await offCentre(file, fileAt)).toBeLessThan(24);

    const neverAnswered = page.waitForEvent('filechooser');
    await dragOut('Add file', { x: fileAt.x, y: box.y + box.height * 0.15 });
    await page.mouse.up();
    await neverAnswered;
    await expect(fileBox).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(fileBox).toHaveCount(0);
    await expect(file).toHaveCount(1);

    await page.keyboard.press('Control+a');
    await page.keyboard.press('Delete');
    await expect(page.locator('[data-element-id]')).toHaveCount(0);
    await waitUntilSaved(page);
  });

  test('a picture and a file dropped or pasted together land apart, and neither is lost', async ({
    page,
  }) => {
    await openCanvas(page);
    const box = await surfaceBox(page);
    const at = { x: box.x + box.width * 0.35, y: box.y + box.height * 0.4 };
    await page.mouse.move(at.x, at.y);

    const arrive = (how: 'drop' | 'paste'): Promise<void> =>
      page.evaluate(
        async ({ by, point }) => {
          const canvas = document.createElement('canvas');
          canvas.width = 240;
          canvas.height = 160;
          const context = canvas.getContext('2d');
          if (context === null) throw new Error('no canvas');
          context.fillStyle = '#2f6f8f';
          context.fillRect(0, 0, 240, 160);
          const picture = await new Promise<Blob | null>((resolve) => {
            canvas.toBlob(resolve, 'image/png');
          });
          if (picture === null) throw new Error('no picture');

          const transfer = new DataTransfer();
          transfer.items.add(new File([picture], 'together.png', { type: 'image/png' }));
          transfer.items.add(
            new File(['Came with the picture'], 'together.txt', { type: 'text/plain' }),
          );

          // Some browsers' event constructors drop the transfer, so it is also set by hand.
          if (by === 'paste') {
            const paste = new ClipboardEvent('paste', { clipboardData: transfer });
            Object.defineProperty(paste, 'clipboardData', { value: transfer });
            window.dispatchEvent(paste);
            return;
          }
          const drop = new DragEvent('drop', {
            bubbles: true,
            cancelable: true,
            clientX: point.x,
            clientY: point.y,
            dataTransfer: transfer,
          });
          Object.defineProperty(drop, 'dataTransfer', { value: transfer });
          document.querySelector('.canvas-surface')?.dispatchEvent(drop);
        },
        { by: how, point: at },
      );

    const image = page.locator('[data-element-type="image"]');
    const file = page.locator('[data-element-type="file"]');
    for (const how of ['drop', 'paste'] as const) {
      await arrive(how);
      await expect(image).toHaveAttribute('data-selected', 'true');
      await expect(file).toHaveAttribute('data-selected', 'true');
      await expect(file).toContainText('together.txt');

      const picture = await image.boundingBox();
      const card = await file.boundingBox();
      if (picture === null || card === null) throw new Error('the batch is not laid out');
      expect(card.x).toBeGreaterThan(picture.x + picture.width);
      expect(Math.abs(card.y - picture.y)).toBeLessThan(4);

      await expect(image.locator('img')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Add file' })).toBeEnabled();

      await page.keyboard.press('Control+a');
      await page.keyboard.press('Delete');
      await expect(page.locator('[data-element-id]')).toHaveCount(0);
    }
    await waitUntilSaved(page);
  });

  test('the minimap moves the view where it is pressed and where its frame is dragged', async ({
    page,
  }) => {
    await openCanvas(page);
    const map = page.locator('[data-minimap]');
    const toggle = page.getByRole('button', { name: 'Minimap' });
    if ((await toggle.getAttribute('aria-pressed')) === 'true') await toggle.click();
    await expect(map).toHaveCount(0);

    await page.getByRole('button', { name: 'Add note' }).click();
    await waitForCaretInNote(page);
    await typeInNote(page, 'Mapped');
    await page.keyboard.press('Escape');
    const note = noteWith(page, 'Mapped');

    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await expect(map).toBeVisible();
    const box = await map.boundingBox();
    const before = await note.boundingBox();
    if (box === null || before === null) throw new Error('not laid out');

    await page.mouse.click(box.x + 6, box.y + 6);
    await expect
      .poll(async () => (await note.boundingBox())?.x ?? 0)
      .toBeGreaterThan(before.x + 40);

    const frame = await page.locator('[data-minimap-view]').boundingBox();
    const moved = await note.boundingBox();
    if (frame === null || moved === null) throw new Error('not laid out');
    await page.mouse.move(frame.x + frame.width / 2, frame.y + frame.height / 2);
    await page.mouse.down();
    await page.mouse.move(frame.x + frame.width / 2 + 24, frame.y + frame.height / 2, { steps: 6 });
    await page.mouse.up();
    await expect.poll(async () => (await note.boundingBox())?.x ?? 0).toBeLessThan(moved.x - 40);

    // On WebKit, a navigation that cuts short the reload's token exchange signs the page out.
    await waitUntilSaved(page);
    await page.reload();
    await expect(page.getByRole('button', { name: 'Add note' })).toBeVisible();
    await expect(page.getByText('Opening the board…')).toHaveCount(0);
    await expect(map).toBeVisible();
    await toggle.click();
    await expect(map).toHaveCount(0);

    await page.getByRole('button', { name: 'Zoom to fit' }).click();
    await note.click();
    await page.keyboard.press('Delete');
    await expect(note).toHaveCount(0);
    await waitUntilSaved(page);
  });

  test('places one stamp with the keyboard, however long Enter is held', async ({ page }) => {
    await openCanvas(page);
    const stickers = page.locator('[data-element-type="sticker"]');

    await page.getByRole('button', { name: 'Stamp' }).click();
    await page.getByRole('group', { name: 'Stamps' }).getByRole('button', { name: 'Love' }).focus();
    for (let repeat = 0; repeat < 3; repeat += 1) await page.keyboard.down('Enter');
    await page.keyboard.up('Enter');
    await expect(stickers).toHaveCount(1);

    await page.keyboard.press('Control+z');
    await expect(stickers).toHaveCount(0);
    await waitUntilSaved(page);
  });

  test('writes a word in the stamp that prints it', async ({ page }) => {
    await openCanvas(page);
    const stickers = page.locator('[data-element-type="sticker"]');

    await page.getByRole('button', { name: 'Stamp' }).click();
    const panel = page.getByRole('group', { name: 'Stamps' });
    const field = panel.getByRole('textbox', { name: 'Text' });
    await field.fill('');
    await field.blur();
    const box = await panel.boundingBox();
    if (box === null) throw new Error('the panel is not laid out');
    await page.mouse.click(box.x + 20, box.y + box.height - 28);
    await expect(field).toBeFocused();
    await page.keyboard.type('Finals');
    await page.keyboard.press('Backspace');

    const stamp = panel.getByRole('button', { name: /fin/i });
    await stamp.click();
    await expect(field).toBeFocused();
    await page.keyboard.type('-');
    await expect(field).toHaveValue(/^\w+-\w+$/);
    await stamp.dblclick();
    await page.keyboard.type('Fine');
    await expect(field).toHaveValue('Fine');

    await page.keyboard.press('Enter');
    await expect(stamp).toBeFocused();
    await expect(stickers).toHaveCount(0);
    await page.keyboard.press('Enter');
    await expect(stickers.getByRole('img', { name: 'Fine' })).toBeVisible();

    await page.keyboard.press('Control+z');
    await expect(stickers).toHaveCount(0);
    await waitUntilSaved(page);
  });

  test('drags a stamp out of its panel, and none by a click', async ({ page }) => {
    await openCanvas(page);
    const box = await surfaceBox(page);
    const stickers = page.locator('[data-element-type="sticker"]');

    await page.getByRole('button', { name: 'Stamp' }).click();
    const panel = page.getByRole('group', { name: 'Stamps' });
    const love = panel.getByRole('button', { name: 'Love' });
    await love.click();
    await expect(love).toHaveAttribute('aria-pressed', 'true');
    await page.mouse.click(box.x + 300, box.y + 120);
    await expect(stickers).toHaveCount(0);

    const dragOut = async (stamp: Locator, to: { x: number; y: number }) => {
      await stamp.hover();
      await page.mouse.down();
      await page.mouse.move(to.x, to.y, { steps: 8 });
      await expect(page.locator('[data-placing="sticker"]')).toBeVisible();
      await page.mouse.up();
      await expect(page.locator('[data-placing="sticker"]')).toHaveCount(0);
    };

    const first = { x: box.x + 300, y: box.y + 220 };
    await dragOut(love, first);
    await expect(stickers).toHaveCount(1);
    await expect(stickers.first().getByRole('img', { name: 'Love' })).toBeVisible();
    const stamped = await stickers.first().boundingBox();
    if (stamped === null) throw new Error('the sticker is not laid out');
    expect(Math.abs(stamped.x + stamped.width / 2 - first.x)).toBeLessThan(8);
    expect(Math.abs(stamped.y + stamped.height / 2 - first.y)).toBeLessThan(8);

    const panelBox = await panel.boundingBox();
    if (panelBox === null) throw new Error('the panel is not laid out');
    await dragOut(love, { x: panelBox.x + panelBox.width / 2, y: panelBox.y + 60 });
    await expect(stickers).toHaveCount(1);

    await panel.getByRole('textbox', { name: 'Text' }).fill('Final');
    await dragOut(panel.getByRole('button', { name: 'Final' }), {
      x: box.x + 540,
      y: box.y + 220,
    });
    await expect(stickers).toHaveCount(2);
    const word = stickers.last().getByRole('img', { name: 'Final' });
    await expect(word).toBeVisible();
    const wordBox = await stickers.last().boundingBox();
    expect(wordBox?.width ?? 0).toBeGreaterThan((wordBox?.height ?? 0) * 1.5);

    await page.keyboard.press('Escape');
    await expect(panel).toHaveCount(0);

    const inkOf = () => word.evaluate((svg) => getComputedStyle(svg).color);
    const firstInk = await inkOf();
    await page.getByRole('button', { name: 'Blue' }).click();
    await expect.poll(inkOf).not.toBe(firstInk);
    await page.keyboard.press('Control+z');
    await expect.poll(inkOf).toBe(firstInk);

    for (const remaining of [1, 0]) {
      await page.keyboard.press('Control+z');
      await expect(stickers).toHaveCount(remaining);
    }
    await waitUntilSaved(page);
  });

  test('rotates a card by its handle, resizes it as it stands, and takes both back', async ({
    page,
  }) => {
    await openCanvas(page);
    const box = await surfaceBox(page);
    await dropNote(page, ROTATED, { x: box.x + 420, y: box.y + 320 });
    const note = noteWith(page, ROTATED);
    const handle = page.getByRole('slider', { name: 'Rotate' });
    const middleOf = async (target: Locator) => {
      const at = await target.boundingBox();
      if (at === null) throw new Error('it is not laid out');
      return { x: at.x + at.width / 2, y: at.y + at.height / 2 };
    };
    const drag = async (target: Locator, to: { x: number; y: number }) => {
      const from = await middleOf(target);
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      await page.mouse.move(to.x, to.y, { steps: 10 });
      await page.mouse.up();
    };

    const centre = await middleOf(note);
    const grip = await middleOf(handle);
    const dx = grip.x - centre.x;
    const dy = grip.y - centre.y;
    await drag(handle, { x: centre.x - dy, y: centre.y + dx });
    await expect(handle).toHaveAttribute('aria-valuenow', '90');
    const upright = await note.boundingBox();
    if (upright === null) throw new Error('the note is not laid out');
    expect(upright.height).toBeGreaterThan(upright.width);
    const turned = await middleOf(note);
    expect(Math.abs(turned.x - centre.x)).toBeLessThan(2);
    expect(Math.abs(turned.y - centre.y)).toBeLessThan(2);

    const corner = page.getByRole('button', { name: 'Resize' });
    const cornerAt = await middleOf(corner);
    await drag(corner, { x: cornerAt.x - 40, y: cornerAt.y + 60 });
    const grown = await note.boundingBox();
    if (grown === null) throw new Error('the note is not laid out');
    expect(Math.abs(grown.height - upright.height - 60)).toBeLessThan(3);
    expect(Math.abs(grown.width - upright.width - 40)).toBeLessThan(3);
    expect(Math.abs(grown.y - upright.y)).toBeLessThan(2);

    await page.keyboard.press('Control+z');
    await expect
      .poll(async () => (await note.boundingBox())?.height)
      .toBeCloseTo(upright.height, 0);
    await page.keyboard.press('Control+z');
    await expect(handle).toHaveAttribute('aria-valuenow', '0');

    await handle.focus();
    await page.keyboard.press('Shift+ArrowRight');
    await expect(handle).toHaveAttribute('aria-valuenow', '15');
    await handle.dblclick();
    await expect(handle).toHaveAttribute('aria-valuenow', '0');

    await page.keyboard.press('Delete');
    await expect(note).toHaveCount(0);
    await waitUntilSaved(page);
  });

  test('grows a note to fit its text and refuses to shrink under it', async ({ page }) => {
    await openCanvas(page);

    await page.getByRole('button', { name: 'Add note' }).click();
    await waitForCaretInNote(page);
    await page.keyboard.type(CROWDED);

    const note = noteWith(page, CROWDED);

    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');

    await expect(page.getByRole('button', { name: 'Resize' })).toHaveCount(0);

    // clientHeight, because the tilt makes the bounding box taller than the card.
    const grownHeight = await note.evaluate((element) => element.clientHeight);
    expect(grownHeight).toBeGreaterThan(160);

    const isOverflowing = await note.evaluate(
      (element) => element.scrollHeight > element.clientHeight + 1,
    );
    expect(isOverflowing).toBe(false);

    await note.click();

    const box = await note.boundingBox();
    if (box === null) throw new Error('the note is not laid out');

    const handle = page.getByRole('button', { name: 'Resize' });
    await handle.hover();
    await page.mouse.down();
    await page.mouse.move(box.x + 20, box.y + 20, { steps: 10 });
    await page.mouse.up();

    const squeezed = await note.evaluate((element) => element.clientHeight);
    expect(squeezed).toBeGreaterThanOrEqual(grownHeight);

    await page.keyboard.press('Delete');
    await expect(noteWith(page, CROWDED)).toHaveCount(0);
    await waitUntilSaved(page);
  });

  test('a note reads and measures the same closed as open', async ({ page }) => {
    await openCanvas(page);

    await page.getByRole('button', { name: 'Add note' }).click();
    await waitForCaretInNote(page);
    await page.keyboard.type('## Pinned up');
    await page.keyboard.press('Enter');
    await page.keyboard.type('- linen');
    await page.keyboard.press('Enter');
    await page.keyboard.type('chalk');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    await page.keyboard.type('[ ] call the framer');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    await page.keyboard.type('Pale, then ');
    await page.keyboard.press('Control+b');
    await page.keyboard.type('bold');
    await page.keyboard.press('Shift+Enter');

    const note = noteWith(page, 'call the framer');
    const text = note.locator('.ProseMirror');
    await expect(text.locator('h2')).toHaveText('Pinned up');
    await expect(text.locator('ul[data-type="taskList"] li')).toHaveCount(1);
    const measureText = () =>
      text.evaluate((element) => ({
        height: (element as HTMLElement).offsetHeight,
        words: (element as HTMLElement).innerText,
      }));
    const asOpen = await measureText();

    await page.keyboard.press('Escape');
    await expect(page.locator('[contenteditable]')).toHaveCount(0);
    const cardHeight = await note.evaluate((element) => element.clientHeight);
    expect(await measureText()).toEqual(asOpen);

    await note.dblclick({ position: { x: 30, y: 30 } });
    await waitForCaretInNote(page);
    expect(await measureText()).toEqual(asOpen);
    await page.keyboard.press('Escape');
    expect(await note.evaluate((element) => element.clientHeight)).toBe(cardHeight);

    await page.keyboard.press('Delete');
    await expect(noteWith(page, 'call the framer')).toHaveCount(0);
    await waitUntilSaved(page);
  });

  test('a link card grows as one piece', async ({ page }) => {
    await openCanvas(page);

    await page.getByRole('button', { name: 'Add link' }).click();
    await page.getByLabel('Link address').fill('https://example.com');
    await page.getByRole('button', { name: 'Add', exact: true }).click();

    const card = page.locator('[data-element-type="link"]');
    await expect(card).toHaveAttribute('data-selected', 'true');
    await expect(card.getByText('Reading the page…')).toHaveCount(0);

    const headline = card.getByTitle(/example\.com/);
    const sizeOf = () =>
      card.evaluate((element) => ({ width: element.clientWidth, height: element.clientHeight }));
    const headlineHeight = () => headline.evaluate((span) => span.getBoundingClientRect().height);
    const small = await sizeOf();
    const smallHeadline = await headlineHeight();

    // Kept inside the window, since a pointer taken off the page sends nothing.
    const handle = page.getByRole('button', { name: 'Resize' });
    const grip = await handle.boundingBox();
    if (grip === null) throw new Error('the resize handle is not laid out');
    const from = { x: grip.x + grip.width / 2, y: grip.y + grip.height / 2 };
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + 250, from.y + 180, { steps: 10 });
    await page.mouse.up();

    const large = await sizeOf();
    expect(large.width).toBeGreaterThan(small.width * 1.5);
    expect(large.width / large.height).toBeCloseTo(small.width / small.height, 1);
    const headlineGrowth = (await headlineHeight()) / smallHeadline;
    expect(headlineGrowth).toBeGreaterThan((large.width / small.width) * 0.9);
    expect(headlineGrowth).toBeLessThan((large.width / small.width) * 1.1);

    await page.keyboard.press('Delete');
    await expect(card).toHaveCount(0);
    await waitUntilSaved(page);
  });

  test('draws a connector between two notes, and it follows one that moves', async ({ page }) => {
    await openCanvas(page);
    const surface = await surfaceBox(page);

    const from = { x: surface.x + 220, y: surface.y + 160 };
    const to = { x: surface.x + 640, y: surface.y + 160 };
    await dropNote(page, LINKED_FROM, from);
    await dropNote(page, LINKED_TO, to);

    await page.getByRole('button', { name: 'Connector' }).click();
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 12 });
    await page.mouse.up();

    const arrow = page.locator('[data-element-type="arrow"]');
    await expect(arrow).toHaveCount(1);

    await expect(arrow).toHaveAttribute('data-source', await idOf(page, LINKED_FROM));
    await expect(arrow).toHaveAttribute('data-target', await idOf(page, LINKED_TO));

    const before = await arrow.boundingBox();
    if (before === null) throw new Error('the connector is not laid out');

    await page.keyboard.press('Escape');

    const grip = { x: to.x - 70, y: to.y - 50 };
    await page.mouse.move(grip.x, grip.y);
    await page.mouse.down();
    await page.mouse.move(grip.x, grip.y + 220, { steps: 12 });
    await page.mouse.up();

    await expect
      .poll(async () => (await arrow.boundingBox())?.height ?? 0)
      .toBeGreaterThan(before.height + 120);

    await page.keyboard.press('Escape');
    await noteWith(page, LINKED_FROM).click({ position: OFF_CENTRE });
    await page.keyboard.press('Delete');
    await expect(noteWith(page, LINKED_FROM)).toHaveCount(0);
    await noteWith(page, LINKED_TO).click({ position: OFF_CENTRE });
    await page.keyboard.press('Delete');
    await expect(noteWith(page, LINKED_TO)).toHaveCount(0);
    await waitUntilSaved(page);
  });

  test('a dragged card takes the edge of the card beside it', async ({ page }) => {
    await openCanvas(page);
    const surface = await surfaceBox(page);

    const anchor = { x: surface.x + 300, y: surface.y + 160 };
    await dropNote(page, ABOVE, anchor);
    await dropNote(page, BELOW, { x: anchor.x + 40, y: anchor.y + 260 });

    // From the transform, since the tilt widens each bounding box by a different amount.
    const readLeftEdge = async (text: string): Promise<number> => {
      const transform = await noteWith(page, text).evaluate((node) => node.style.transform);
      const match = /translate\(([-\d.]+)px/.exec(transform);
      if (match === null) throw new Error(`no translate on ${text}`);
      return Number(match[1]);
    };
    const target = await readLeftEdge(ABOVE);
    expect(Math.abs((await readLeftEdge(BELOW)) - target)).toBeGreaterThan(20);

    const grip = { x: anchor.x + 40 - 60, y: anchor.y + 260 - 30 };
    await page.mouse.move(grip.x, grip.y);
    await page.mouse.down();
    await page.mouse.move(grip.x - 36, grip.y, { steps: 10 });
    await expect(page.locator('.bg-accent.pointer-events-none.absolute')).toHaveCount(1);
    await page.mouse.up();

    expect(await readLeftEdge(BELOW)).toBe(target);

    await page.keyboard.press('Escape');
    for (const text of [ABOVE, BELOW]) {
      await noteWith(page, text).click({ position: OFF_CENTRE });
      await page.keyboard.press('Delete');
      await expect(noteWith(page, text)).toHaveCount(0);
    }
    await waitUntilSaved(page);
  });

  test('a connector carries a label written on the line', async ({ page }) => {
    await openCanvas(page);
    const surface = await surfaceBox(page);

    const from = { x: surface.x + 220, y: surface.y + 160 };
    const to = { x: surface.x + 640, y: surface.y + 160 };
    await dropNote(page, LINKED_FROM, from);
    await dropNote(page, LINKED_TO, to);

    await page.getByRole('button', { name: 'Connector' }).click();
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 12 });
    await page.mouse.up();
    await page.keyboard.press('Escape');

    const arrow = page.locator('[data-element-type="arrow"]');
    await expect(arrow).toHaveCount(1);
    await page.mouse.click((from.x + to.x) / 2, from.y);
    await expect(arrow).toHaveAttribute('data-selected', 'true');

    await page.getByRole('button', { name: 'Label', exact: true }).click();
    const field = page.getByRole('textbox', { name: 'Label' });
    await expect(field).toBeFocused();
    await page.keyboard.type('leads to');
    await page.keyboard.press('Enter');
    await expect(arrow.getByText('leads to')).toBeVisible();

    const label = arrow.getByText('leads to');
    const before = await label.boundingBox();
    if (before === null) throw new Error('the label is not laid out');
    await page.evaluate(() => {
      const watched = window as unknown as { guidesSeen: number };
      watched.guidesSeen = 0;
      new MutationObserver(() => {
        watched.guidesSeen += document.querySelectorAll(
          '.canvas-surface .pointer-events-none.border-accent',
        ).length;
      }).observe(document.body, { childList: true, subtree: true });
    });
    const grip = { x: before.x + before.width / 2, y: before.y + before.height / 2 };
    await page.mouse.move(grip.x, grip.y);
    await page.mouse.down();
    for (const [dx, dy] of [
      [0, -60],
      [-120, -60],
      [-120, 60],
      [120, 60],
      [120, -60],
    ] as const) {
      await page.mouse.move(grip.x + dx, grip.y + dy, { steps: 15 });
    }
    await page.mouse.up();
    expect(
      await page.evaluate(() => (window as unknown as { guidesSeen: number }).guidesSeen),
    ).toBe(0);
    expect(await label.boundingBox()).toEqual(before);

    await page.mouse.dblclick(grip.x, grip.y);
    await page.getByRole('textbox', { name: 'Label' }).fill('then leads to');
    await noteWith(page, LINKED_FROM).click({ position: OFF_CENTRE });
    await expect(arrow.getByText('then leads to')).toBeVisible();

    await page.keyboard.press('Escape');
    for (const text of [LINKED_FROM, LINKED_TO]) {
      await noteWith(page, text).click({ position: OFF_CENTRE });
      await page.keyboard.press('Delete');
      await expect(noteWith(page, text)).toHaveCount(0);
    }
    await expect(arrow).toHaveCount(0);
    await waitUntilSaved(page);
  });

  test('a re-aimed connector end comes back on one undo, onto a handle included', async ({
    page,
  }) => {
    await openCanvas(page);
    const surface = await surfaceBox(page);

    const from = { x: surface.x + 200, y: surface.y + 160 };
    const to = { x: surface.x + 560, y: surface.y + 160 };
    const third = { x: surface.x + 560, y: surface.y + 440 };
    await dropNote(page, LINKED_FROM, from);
    await dropNote(page, LINKED_TO, to);
    await dropNote(page, REAIMED_TO, third);

    await page.getByRole('button', { name: 'Connector' }).click();
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 12 });
    await page.mouse.up();
    await page.keyboard.press('Escape');

    const arrow = page.locator('[data-element-type="arrow"]');
    await expect(arrow).toHaveCount(1);
    const originalTarget = await idOf(page, LINKED_TO);
    await expect(arrow).toHaveAttribute('data-target', originalTarget);

    await page.mouse.click((from.x + to.x) / 2, from.y);
    await expect(arrow).toHaveAttribute('data-selected', 'true');
    const handles = page.locator('circle.pointer-events-auto');
    await expect(handles).toHaveCount(2);
    const grip = await handles.nth(1).boundingBox();
    if (grip === null) throw new Error('the end handle is not laid out');

    const box = await noteWith(page, REAIMED_TO).boundingBox();
    if (box === null) throw new Error('the third note is not laid out');
    await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x - 40, box.y + box.height / 2, { steps: 10 });
    await page.mouse.move(box.x, box.y + box.height / 2, { steps: 10 });
    await page.mouse.up();

    const thirdId = await idOf(page, REAIMED_TO);
    await expect(arrow).toHaveAttribute('data-target', thirdId);

    await page.keyboard.press('ControlOrMeta+z');
    await expect(arrow).toHaveAttribute('data-target', originalTarget);

    await page.keyboard.press('ControlOrMeta+y');
    await expect(arrow).toHaveAttribute('data-target', thirdId);
    await expect(arrow).toHaveAttribute('data-selected', 'true');

    const pinned = await handles.nth(1).boundingBox();
    if (pinned === null) throw new Error('the pinned handle is not laid out');
    await page.mouse.move(pinned.x + pinned.width / 2, pinned.y + pinned.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x - 160, box.y - 60, { steps: 10 });
    await page.mouse.up();
    await expect(arrow).toHaveAttribute('data-target', '');
    await page.keyboard.press('ControlOrMeta+z');
    await expect(arrow).toHaveAttribute('data-target', thirdId);

    const again = await handles.nth(1).boundingBox();
    if (again === null) throw new Error('the pinned handle is not laid out');
    await page.mouse.move(again.x + again.width / 2, again.y + again.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2, box.y - 40, { steps: 10 });
    await page.mouse.move(box.x + box.width / 2, box.y, { steps: 10 });
    await page.mouse.up();
    await expect(arrow).toHaveAttribute('data-target', thirdId);
    const topBefore = await handles.nth(1).boundingBox();
    await page.keyboard.press('ControlOrMeta+z');
    await expect
      .poll(async () => (await handles.nth(1).boundingBox())?.y ?? 0, { timeout: 5_000 })
      .not.toBe(topBefore?.y ?? 0);
    await expect(arrow).toHaveAttribute('data-target', thirdId);

    const backBox = await noteWith(page, LINKED_TO).boundingBox();
    const fromPinned = await handles.nth(1).boundingBox();
    if (backBox === null || fromPinned === null) throw new Error('not laid out');
    await page.mouse.move(
      fromPinned.x + fromPinned.width / 2,
      fromPinned.y + fromPinned.height / 2,
    );
    await page.mouse.down();
    await page.mouse.move(backBox.x + backBox.width + 40, backBox.y + backBox.height / 2, {
      steps: 10,
    });
    await page.mouse.move(backBox.x + backBox.width, backBox.y + backBox.height / 2, { steps: 10 });
    await page.mouse.up();
    await expect(arrow).toHaveAttribute('data-target', originalTarget);
    await page.keyboard.press('ControlOrMeta+z');
    await expect(arrow).toHaveAttribute('data-target', thirdId);

    await page.keyboard.press('Escape');
    for (const text of [LINKED_FROM, LINKED_TO, REAIMED_TO]) {
      await noteWith(page, text).click({ position: OFF_CENTRE });
      await page.keyboard.press('Delete');
      await expect(noteWith(page, text)).toHaveCount(0);
    }
    await expect(arrow).toHaveCount(0);
    await waitUntilSaved(page);
  });

  test('takes a connector with the card it holds, and brings both back on one undo', async ({
    page,
  }) => {
    await openCanvas(page);
    const surface = await surfaceBox(page);

    const from = { x: surface.x + 220, y: surface.y + 420 };
    const to = { x: surface.x + 640, y: surface.y + 420 };
    await dropNote(page, LINKED_FROM, from);
    await dropNote(page, LINKED_TO, to);

    await page.getByRole('button', { name: 'Connector' }).click();
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 12 });
    await page.mouse.up();
    await page.keyboard.press('Escape');

    const arrow = page.locator('[data-element-type="arrow"]');
    await expect(arrow).toHaveCount(1);
    await expect(arrow).toHaveAttribute('data-target', await idOf(page, LINKED_TO));

    await noteWith(page, LINKED_TO).click({ position: OFF_CENTRE });
    await page.keyboard.press('Delete');
    await expect(noteWith(page, LINKED_TO)).toHaveCount(0);
    await expect(arrow).toHaveCount(0);

    await page.keyboard.press('Control+z');
    await expect(noteWith(page, LINKED_TO)).toHaveCount(1);
    await expect(arrow).toHaveCount(1);

    await noteWith(page, LINKED_FROM).click({ position: OFF_CENTRE });
    await page.keyboard.press('Delete');
    await noteWith(page, LINKED_TO).click({ position: OFF_CENTRE });
    await page.keyboard.press('Delete');
    await expect(arrow).toHaveCount(0);
    await waitUntilSaved(page);
  });

  test('a locked element ignores drag and delete until it is unlocked', async ({ page }) => {
    await openCanvas(page);
    const box = await surfaceBox(page);

    await dropNote(page, PADLOCKED, { x: box.x + box.width * 0.45, y: box.y + box.height * 0.4 });

    await page.getByRole('button', { name: 'Lock' }).click();
    const before = await noteWith(page, PADLOCKED).boundingBox();
    if (before === null) throw new Error('the note is not laid out');

    await page.mouse.move(before.x + 40, before.y + 40);
    await page.mouse.down();
    await page.mouse.move(before.x + 160, before.y + 120, { steps: 8 });
    await page.mouse.up();

    const held = await noteWith(page, PADLOCKED).boundingBox();
    if (held === null) throw new Error('the note is not laid out');
    expect(Math.abs(held.x - before.x)).toBeLessThan(2);
    expect(Math.abs(held.y - before.y)).toBeLessThan(2);

    await page.keyboard.press('Delete');
    await expect(noteWith(page, PADLOCKED)).toHaveCount(1);

    await page.getByRole('button', { name: 'Unlock' }).click();
    await page.keyboard.press('Delete');
    await expect(noteWith(page, PADLOCKED)).toHaveCount(0);
    await waitUntilSaved(page);
  });

  test('locks and unlocks a whole selection from the group toolbar', async ({ page }) => {
    await openCanvas(page);
    const box = await surfaceBox(page);

    await dropNote(page, PAIRED_A, { x: box.x + box.width * 0.3, y: box.y + box.height * 0.35 });
    await dropNote(page, PAIRED_B, { x: box.x + box.width * 0.6, y: box.y + box.height * 0.35 });

    await page.mouse.move(box.x + box.width * 0.1, box.y + box.height * 0.1);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.85, box.y + box.height * 0.6, { steps: 10 });
    await page.mouse.up();
    await expect(page.getByText('2 selected')).toBeVisible();

    await page.getByRole('button', { name: 'Lock' }).click();
    const before = await noteWith(page, PAIRED_A).boundingBox();
    if (before === null) throw new Error('the note is not laid out');

    await page.mouse.move(before.x + 40, before.y + 40);
    await page.mouse.down();
    await page.mouse.move(before.x + 160, before.y + 140, { steps: 8 });
    await page.mouse.up();
    const held = await noteWith(page, PAIRED_A).boundingBox();
    if (held === null) throw new Error('the note is not laid out');
    expect(Math.abs(held.x - before.x)).toBeLessThan(2);
    await page.keyboard.press('Delete');
    await expect(noteWith(page, PAIRED_A)).toHaveCount(1);
    await expect(noteWith(page, PAIRED_B)).toHaveCount(1);

    await page.getByRole('button', { name: 'Unlock' }).click();
    await page.keyboard.press('Delete');
    await expect(page.locator('[data-element-id]')).toHaveCount(0);
    await waitUntilSaved(page);
  });

  test('paints a note a colour the palette does not carry', async ({ page }) => {
    await openCanvas(page);
    const box = await surfaceBox(page);

    await dropNote(page, TINTED, { x: box.x + box.width * 0.5, y: box.y + 180 });

    await page.getByRole('button', { name: 'Custom colour' }).click();
    const hexField = page.getByLabel('Hex colour');
    const paneAt = await hexField.boundingBox();
    if (paneAt === null) throw new Error('the picker is not laid out');
    expect(paneAt.y).toBeGreaterThan(0);
    expect(paneAt.x).toBeGreaterThan(0);
    await hexField.fill('#3366ff');

    await expect(noteWith(page, TINTED)).toHaveAttribute('style', /3366ff/);
    await expect(page.getByRole('button', { name: 'White' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );

    await page.keyboard.press('Escape');
    await expect(page.getByLabel('Hex colour')).toHaveCount(0);

    await page.getByRole('button', { name: 'Custom colour' }).click();
    await expect(page.getByRole('button', { name: '#3366ff' })).toBeVisible();
    await page.keyboard.press('Escape');

    await page.keyboard.press('Delete');
    await expect(noteWith(page, TINTED)).toHaveCount(0);
    await waitUntilSaved(page);
  });

  test('sends a note under the rest and keeps it there', async ({ page }) => {
    await openCanvas(page);

    await page.getByRole('button', { name: 'Add note' }).click();
    await waitForCaretInNote(page);
    await typeInNote(page, COVERING);
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: 'Add note' }).click();
    await waitForCaretInNote(page);
    await typeInNote(page, BURIED);
    await page.keyboard.press('Escape');

    const buriedId = await idOf(page, BURIED);
    await page.getByRole('button', { name: 'To back' }).click();

    // Elements render in layer order.
    await expect(page.locator('[data-element-id]').first()).toHaveAttribute(
      'data-element-id',
      buriedId,
    );

    await page.keyboard.press('Delete');
    await noteWith(page, COVERING).click();
    await page.keyboard.press('Delete');
    await expect(page.locator('[data-element-id]')).toHaveCount(0);
    await waitUntilSaved(page);
  });

  test('draws a rectangle between two corners, and only its outline answers', async ({ page }) => {
    await openCanvas(page);
    const box = await surfaceBox(page);
    const surface = page.locator('.canvas-surface');

    await takeTool(page, 'Rectangle');
    await expect(surface).toHaveAttribute('data-tool', 'rectangle');

    const from = { x: box.x + 300, y: box.y + 160 };
    const to = { x: from.x + 220, y: from.y + 140 };
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 8 });
    await page.mouse.up();

    const drawing = page.locator('[data-element-type="drawing"]');
    await expect(drawing).toHaveCount(1);

    await expect(surface).toHaveAttribute('data-tool', 'rectangle');
    await page.keyboard.press('Escape');
    await expect(surface).toHaveAttribute('data-tool', 'select');

    await page.mouse.click((from.x + to.x) / 2, (from.y + to.y) / 2);
    await expect(drawing).toHaveAttribute('data-selected', 'false');

    await page.mouse.click((from.x + to.x) / 2, from.y);
    await expect(drawing).toHaveAttribute('data-selected', 'true');

    await page.keyboard.press('Delete');
    await expect(drawing).toHaveCount(0);
    await waitUntilSaved(page);
  });

  test('draws with the marker', async ({ page }) => {
    await openCanvas(page);
    const box = await surfaceBox(page);

    await takeTool(page, 'Marker');
    const from = { x: box.x + 260, y: box.y + 220 };
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + 180, from.y + 40, { steps: 10 });
    await page.mouse.up();

    const stroke = page.locator('[data-element-type="drawing"]');
    await expect(stroke).toHaveCount(1);

    await page.keyboard.press('Escape');
    await page.mouse.click(from.x + 90, from.y + 20);
    await expect(stroke).toHaveAttribute('data-selected', 'true');
    await page.keyboard.press('Delete');
    await expect(stroke).toHaveCount(0);
    await waitUntilSaved(page);
  });

  test('a press elsewhere drops the draft of a board', async ({ page }) => {
    await openCanvas(page);
    const surface = await surfaceBox(page);

    await page.getByRole('button', { name: 'Add board' }).click();
    const title = page.getByLabel('Board title');
    await expect(title).toBeFocused();
    await page.keyboard.type('Never made');

    await page.mouse.click(surface.x + 80, surface.y + 80);
    await expect(title).toHaveCount(0);
    await expect(page.locator('[data-element-type="container"]')).toHaveCount(0);
    await waitUntilSaved(page);
  });

  test('a sublevel names the path once, and a title earns its own icon', async ({ page }) => {
    await openCanvas(page);

    const bar = page.locator('header');
    const nav = bar.getByRole('navigation', { name: 'Path' });
    await expect(bar.getByText('Smoke', { exact: true })).toHaveCount(1);
    await expect(nav.getByText('Smoke', { exact: true })).toHaveAttribute('aria-current', 'page');
    await expect(nav.getByRole('link')).toHaveCount(0);

    await page.getByRole('button', { name: 'Add board' }).click();
    await page.getByLabel('Board title').fill('Audio references');
    await page.getByRole('button', { name: 'Create', exact: true }).click();

    const portal = page.locator('[data-element-type="container"]');
    await expect(portal).toBeVisible();
    await expect(portal.locator('.lucide-music')).toHaveCount(2);

    await portal.dblclick();
    await expect(page.getByRole('button', { name: 'Add note' })).toBeVisible();
    await expect(page.getByText('Opening the board…')).toHaveCount(0);

    await expect(nav.getByText('Audio references')).toBeVisible();
    await page.goBack();
    await expect(nav.getByRole('link')).toHaveCount(0);
    await expect(portal).toBeVisible();
    await page.goForward();
    await expect(page.getByText('Opening the board…')).toHaveCount(0);

    await expect(nav.getByText('Audio references')).toHaveAttribute('aria-current', 'page');
    await expect(bar.getByText('Smoke', { exact: true })).toHaveCount(1);
    await nav.getByRole('link', { name: 'Smoke' }).click();
    await expect(nav.getByRole('link')).toHaveCount(0);
    await expect(nav.getByText('Audio references')).toHaveCount(0);

    await portal.click({ position: { x: 40, y: 40 } });
    await page.getByRole('button', { name: 'Delete board…' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete board' }).click();
    await expect(page.getByRole('alertdialog')).toHaveCount(0);
    await expect(portal).toHaveCount(0);
    await waitUntilSaved(page);
  });

  test('opening a board does not flash its sublevels as unplaced', async ({ page }) => {
    const title = `Placed all along ${String(Date.now())}`;
    await openCanvas(page);
    await page.getByRole('button', { name: 'Add board' }).click();
    await page.getByLabel('Board title').fill(title);
    await page.getByRole('button', { name: 'Create', exact: true }).click();
    const portal = page.locator('[data-element-type="container"]');
    await expect(portal).toBeVisible();
    await waitUntilSaved(page);

    const unplaced = await watchFor(page, title, { within: '[data-unplaced]' });
    await openCanvas(page);
    await expect(portal).toBeVisible();
    await waitUntilSaved(page);
    expect(await unplaced()).toBe(false);

    await portal.click({ position: { x: 40, y: 40 } });
    await page.getByRole('button', { name: 'Delete board…' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete board' }).click();
    await expect(portal).toHaveCount(0);
    await waitUntilSaved(page);
  });

  test('the icon panel scrolls its own grid, and a tint paints the face', async ({ page }) => {
    await openCanvas(page);

    await page.getByRole('button', { name: 'Add board' }).click();
    await page.getByLabel('Board title').fill('Tinted board');
    await page.getByRole('button', { name: 'Create', exact: true }).click();

    const portal = page.locator('[data-element-type="container"]');
    await expect(portal).toBeVisible();
    await portal.click({ position: OFF_CENTRE });
    await page.getByRole('button', { name: 'Icon' }).click();

    const panel = page.getByRole('dialog', { name: 'Icon' });
    const grid = panel.locator('[data-icon-grid]');
    await expect(grid).toBeVisible();

    const before = await portal.boundingBox();
    await grid.hover();
    await page.mouse.wheel(0, 200);
    await expect.poll(() => grid.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
    expect(await portal.boundingBox()).toEqual(before);

    const red = panel.getByRole('button', { name: 'Red', exact: true });
    await red.click();
    await expect(red).toHaveAttribute('aria-pressed', 'true');
    await expect(portal.locator('svg').first()).toHaveAttribute('style', /c8402f/);

    await panel.getByRole('button', { name: 'Default colour' }).click();
    await expect(portal.locator('svg').first()).not.toHaveAttribute('style', /c8402f/);

    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Delete board…' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete board' }).click();
    await expect(portal).toHaveCount(0);
    await waitUntilSaved(page);
  });

  test('formats selected text from a bubble over the selection', async ({ page }) => {
    await openCanvas(page);

    await page.getByRole('button', { name: 'Add note' }).click();
    await waitForCaretInNote(page);
    await page.keyboard.type(EMBOLDENED);

    await page.keyboard.press('ControlOrMeta+a');

    const bold = page.getByRole('button', { name: 'Bold' });
    await expect(bold).toBeVisible();
    await bold.click();

    const note = noteWith(page, EMBOLDENED);
    await expect(note.locator('strong')).toHaveCount(1);
    await expect(bold).toHaveAttribute('aria-pressed', 'true');

    await page.getByRole('button', { name: 'Bullet list' }).click();
    await expect(note.locator('ul li')).toHaveCount(1);

    await page.keyboard.press('Escape');
    await expect(bold).toHaveCount(0);
    await page.keyboard.press('Delete');
    await expect(note).toHaveCount(0);
    await waitUntilSaved(page);
  });

  // Firefox and WebKit can leave the caret outside a focused note; here it is moved on purpose.
  test('a key that finds the caret outside its note is written in the note all the same', async ({
    page,
  }) => {
    await openCanvas(page);
    await page.getByRole('button', { name: 'Add note' }).click();
    await waitForCaretInNote(page);
    await typeInNote(page, 'Kept ');

    await page.evaluate(() => {
      let count = 0;
      window.addEventListener(
        'keydown',
        () => {
          const selection = document.getSelection();
          count += 1;
          if (selection === null) return;
          if (count % 2 === 1) {
            selection.removeAllRanges();
            return;
          }
          const label = [...document.querySelectorAll('button span')].find(
            (span) => span.textContent === 'Note',
          );
          if (label?.firstChild) selection.collapse(label.firstChild, 1);
        },
        true,
      );
    });
    await page.keyboard.type('anyway');
    await expect(page.locator('[contenteditable="true"]')).toHaveText('Kept anyway');

    await page.keyboard.press('Escape');
    await page.keyboard.press('Delete');
    await expect(noteWith(page, 'Kept anyway')).toHaveCount(0);
    await waitUntilSaved(page);
  });

  test('a note leads to the next on Tab, and a connector holds them', async ({ page }) => {
    await openCanvas(page);
    const notes = page.locator('[data-element-type="note"]');
    const arrows = page.locator('[data-element-type="arrow"]');

    await page.getByRole('button', { name: 'Add note' }).click();
    await waitForCaretInNote(page);
    await typeInNote(page, 'Root idea');
    await page.keyboard.press('Escape');
    const root = await idOf(page, 'Root idea');

    await page.keyboard.press('Tab');
    await expect(notes).toHaveCount(2);
    await waitForCaretInNote(page);
    await page.keyboard.type('First branch');
    const first = await idOf(page, 'First branch');
    await expect(arrows).toHaveCount(1);
    await expect(arrows).toHaveAttribute('data-source', root);
    await expect(arrows).toHaveAttribute('data-target', first);
    const rootBox = await noteWith(page, 'Root idea').boundingBox();
    const firstBox = await noteWith(page, 'First branch').boundingBox();
    expect(firstBox?.x).toBeGreaterThan((rootBox?.x ?? 0) + (rootBox?.width ?? 0));

    await page.keyboard.press('Tab');
    await expect(notes).toHaveCount(3);
    await waitForCaretInNote(page);
    await page.keyboard.type('Second branch');
    await expect(arrows.and(page.locator(`[data-source="${first}"]`))).toHaveCount(1);

    await page.keyboard.press('Escape');
    await page.keyboard.press('ControlOrMeta+ArrowDown');
    await expect(notes).toHaveCount(4);
    const secondBox = await noteWith(page, 'Second branch').boundingBox();
    const below = page.locator('[data-element-type="note"][data-selected="true"]');
    const belowBox = await below.boundingBox();
    expect(belowBox?.y).toBeGreaterThan((secondBox?.y ?? 0) + (secondBox?.height ?? 0));

    await page.keyboard.press('Escape');
    await page.keyboard.press('ControlOrMeta+z');
    await expect(notes).toHaveCount(3);
    await expect(arrows).toHaveCount(2);

    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.press('Delete');
    await expect(page.locator('[data-element-id]')).toHaveCount(0);
    await waitUntilSaved(page);
  });
});

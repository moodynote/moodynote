import {
  test as base,
  expect,
  type Browser,
  type BrowserContext,
  type Locator,
  type Page,
} from '@playwright/test';

export const ACCOUNT = {
  email: process.env.E2E_EMAIL ?? 'smoke@moodynote.test',
  password: process.env.E2E_PASSWORD ?? 'a-canvas-smoke-passphrase',
  displayName: 'Smoke',
};

export const VIEWER = {
  email: process.env.E2E_VIEWER_EMAIL ?? 'viewer-smoke@moodynote.test',
  password: process.env.E2E_VIEWER_PASSWORD ?? 'a-viewer-smoke-passphrase',
  displayName: 'Smoke viewer',
};

// The only workspace the suite writes in: the account may open onto a workspace holding real work.
const SMOKE_WORKSPACE = 'Smoke';

const ensureSmokeWorkspace = async (page: Page): Promise<void> => {
  const switcher = page.getByRole('button', { name: /^Workspace:/ });
  const label = (await switcher.getAttribute('aria-label')) ?? '';
  if (label === `Workspace: ${SMOKE_WORKSPACE}`) return;

  await switcher.click();
  await page.getByRole('menu').waitFor();
  const existing = page.getByRole('menuitemradio', { name: new RegExp(`^${SMOKE_WORKSPACE}\\b`) });

  if ((await existing.count()) > 0) {
    await existing.first().click();
  } else {
    await page.getByRole('menuitem', { name: /^New workspace/ }).click();
    await page.getByLabel('Workspace name').fill(SMOKE_WORKSPACE);
    await page.getByRole('button', { name: 'Create workspace' }).click();
  }

  await expect(page.getByRole('button', { name: 'Add note' })).toBeVisible();
};

const wipeSmokeBoard = async (page: Page): Promise<void> => {
  // The elements arrive with the realtime sync, a beat after the document has connected.
  await expect(page.getByText('Opening the board…')).toHaveCount(0);
  await page
    .locator('[data-element-id]')
    .first()
    .waitFor({ timeout: 5000 })
    .catch(() => undefined);

  if ((await page.locator('[data-element-id]').count()) === 0) return;
  await page.keyboard.press('ControlOrMeta+a');
  // Delete skips a locked element, and a failed run can leave one behind.
  const unlock = page.getByRole('button', { name: 'Unlock' });
  await unlock
    .waitFor({ state: 'visible', timeout: 500 })
    .then(() => unlock.click())
    .catch(() => undefined);
  await page.keyboard.press('Delete');
  await expect(page.locator('[data-element-id]')).toHaveCount(0);
  await waitUntilSaved(page);
};

export const signIn = async (page: Page, { wipe = true } = {}): Promise<void> => {
  await page.goto('/');

  const instanceName = page.getByLabel('Instance name');
  const email = page.getByLabel('Email');
  await expect(instanceName.or(email).first()).toBeVisible();

  if (await instanceName.isVisible()) {
    await instanceName.fill('Moodynote smoke');
    await page.getByRole('button', { name: 'Continue' }).click();

    await page.getByLabel('Display name').fill(ACCOUNT.displayName);
    await page.getByLabel('Email').fill(ACCOUNT.email);
    await page.getByLabel('Password', { exact: true }).fill(ACCOUNT.password);
    await page.getByRole('button', { name: 'Create account' }).click();

    await expect(page.getByRole('heading', { name: 'Who gets in' })).toBeVisible();
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByRole('button', { name: 'Later' }).click();
  } else {
    await email.fill(ACCOUNT.email);
    await page.getByLabel('Password', { exact: true }).fill(ACCOUNT.password);
    await page.getByRole('button', { name: 'Sign in' }).click();
  }

  const workspaceName = page.getByLabel('Workspace name');
  const addNote = page.getByRole('button', { name: 'Add note' });
  await expect(workspaceName.or(addNote).or(theWayIn(page)).first()).toBeVisible();

  if (await workspaceName.isVisible()) {
    await workspaceName.fill(SMOKE_WORKSPACE);
    await page.getByRole('button', { name: 'Create workspace' }).click();
  }
  await getPastTheWayIn(page, addNote);

  await ensureSmokeWorkspace(page);
  if (wipe) await wipeSmokeBoard(page);
};

// Playwright's Firefox moves its mouse as a pointer of no type, where a real mouse says "mouse".
const reportUntypedPointerAsMouse = (): void => {
  const native = Object.getOwnPropertyDescriptor(PointerEvent.prototype, 'pointerType');
  if (native === undefined) return;
  Object.defineProperty(PointerEvent.prototype, 'pointerType', {
    configurable: true,
    enumerable: true,
    get(this: PointerEvent): string {
      const type: unknown = native.get?.call(this);
      return typeof type === 'string' && type !== '' ? type : 'mouse';
    },
  });
};

// One sign-in per worker: the API allows ten sign-ins per five minutes from one address.
export const test = base.extend<object, { session: BrowserContext }>({
  session: [
    async ({ browser, browserName }, use) => {
      const context = await browser.newContext();
      if (browserName === 'firefox') await context.addInitScript(reportUntypedPointerAsMouse);
      const page = await context.newPage();
      await signIn(page);
      await page.close();

      await use(context);
      await context.close();
    },
    { scope: 'worker' },
  ],

  page: async ({ session }, use) => {
    const page = await session.newPage();
    await use(page);
    await page.close();
  },
});

export { expect } from '@playwright/test';

// A browser of its own, not a second context: two contexts of one Firefox share one mouse.
export const launchSecondPerson = async (browser: Browser): Promise<BrowserContext> =>
  (await browser.browserType().launch()).newContext();

// Over the API rather than through the admin screens, which are not what is under test.
export const ensureViewer = async (page: Page): Promise<void> => {
  const failure = await page.evaluate(async (viewer) => {
    const refreshed = await fetch('/api/auth/refresh', { method: 'POST' });
    if (!refreshed.ok) return `the refresh answered ${String(refreshed.status)}`;
    const { accessToken } = (await refreshed.json()) as { accessToken: string };
    const call = (method: string, path: string, body?: unknown) =>
      fetch(path, {
        method,
        headers: {
          authorization: `Bearer ${accessToken}`,
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });

    const created = await call('POST', '/api/users', { ...viewer, globalRole: 'member' });
    if (!created.ok && created.status !== 409) {
      return `creating the viewer answered ${String(created.status)}`;
    }

    const workspaces = (await (await call('GET', '/api/workspaces')).json()) as {
      id: string;
      name: string;
    }[];
    const smoke = workspaces.find((workspace) => workspace.name === 'Smoke');
    if (smoke === undefined) return 'the smoke workspace is not in the list';

    const added = await call('POST', `/api/workspaces/${smoke.id}/members`, {
      email: viewer.email,
      role: 'viewer',
    });
    return added.ok ? null : `adding the viewer answered ${String(added.status)}`;
  }, VIEWER);

  if (failure !== null) throw new Error(failure);
};

export const signInViewer = async (page: Page): Promise<void> => {
  await page.goto('/');
  await page.getByLabel('Email').fill(VIEWER.email);
  await page.getByLabel('Password', { exact: true }).fill(VIEWER.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  const switcher = page.getByRole('button', { name: /^Workspace:/ });
  await getPastTheWayIn(page, switcher);
  await expect(switcher).toHaveAttribute('aria-label', `Workspace: ${SMOKE_WORKSPACE}`);
  await expect(page.getByText('Opening the board…')).toHaveCount(0);
};

export const getPastTheWayIn = async (page: Page, after: Locator): Promise<void> => {
  const you = page.getByRole('heading', { name: 'You', exact: true });
  const wall = page.locator('[data-practice]');
  await expect(you.or(wall).or(after).first()).toBeVisible();
  if (await you.isVisible()) {
    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(wall.or(after).first()).toBeVisible();
  }
  if (await wall.isVisible()) await wall.getByRole('button', { name: 'Skip' }).click();
  await expect(after.first()).toBeVisible();
};

const theWayIn = (page: Page): Locator =>
  page.getByRole('heading', { name: 'You', exact: true }).or(page.locator('[data-practice]'));

// Watches from before the first byte: a polling assertion misses a text shown for a split second.
export const watchFor = async (
  page: Page,
  text: string,
  { within = 'body' }: { within?: string } = {},
): Promise<() => Promise<boolean>> => {
  const key = `${within} ${text}`;
  await page.addInitScript(
    ({ wanted, scope, key: id }) => {
      const host = window as unknown as { seen?: Record<string, boolean> };
      const seen = (host.seen ??= {});
      seen[id] = false;
      new MutationObserver(() => {
        for (const found of document.querySelectorAll(scope)) {
          if (found.textContent?.includes(wanted) === true) seen[id] = true;
        }
      }).observe(document, { subtree: true, childList: true, characterData: true });
    },
    { wanted: text, scope: within, key },
  );

  return () =>
    page.evaluate(
      (id: string) => (window as unknown as { seen?: Record<string, boolean> }).seen?.[id] === true,
      key,
    );
};

// The app trades the refresh cookie as it starts, so an API refresh racing it would be refused.
export const ensureOnApp = async (page: Page): Promise<void> => {
  if (page.url().startsWith('http')) return;
  await page.goto('/');
  await expect(page.getByRole('button', { name: /^Account:/ })).toBeVisible();
};

export const openCanvas = async (page: Page): Promise<void> => {
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Add note' })).toBeVisible();
  // The toolbar shows before the document connects, and a click in that gap places nothing.
  await expect(page.getByText('Opening the board…')).toHaveCount(0);
};

// A reload before this races the 600ms save debounce.
export const waitUntilSaved = async (page: Page): Promise<void> => {
  await expect(page.locator('[data-saving]')).toHaveAttribute('data-saving', 'false');
};

// Firefox and WebKit now and then drop the last keys typed into a note just opened.
export const typeInNote = async (page: Page, text: string): Promise<void> => {
  const editor = page.locator('[contenteditable="true"]');
  await editor.evaluate((node) => {
    const log: string[] = [];
    const start = performance.now();
    const describeTarget = (target: EventTarget | null) => {
      if (!(target instanceof Element)) return target === null ? 'nothing' : 'the page';
      const label = target.getAttribute('aria-label');
      return `${target.tagName.toLowerCase()}${label === null ? '' : `[${label}]`}${target === node ? ' (the note)' : ''}`;
    };
    const record = (what: string) => {
      if (log.length < 120) log.push(`${String(Math.round(performance.now() - start))}ms ${what}`);
    };
    const describeCaret = (selection: Selection | null): string => {
      if (selection === null || selection.rangeCount === 0) return 'no caret at all';
      const anchor = selection.anchorNode;
      const holder = anchor instanceof Element ? anchor : (anchor?.parentElement ?? null);
      if (holder === null) return 'a caret in nothing';
      const text = (holder.textContent ?? '').trim().slice(0, 24);
      const named = holder.closest('[aria-label], [data-element-id]');
      return `a caret in ${describeTarget(holder)} "${text}"${named !== null && named !== holder ? ` inside ${describeTarget(named)}` : ''}`;
    };
    let caretInside: boolean | null = null;
    const listeners: [string, (event: Event) => void][] = [
      ['focusin', (event) => record(`focus to ${describeTarget(event.target)}`)],
      ['focusout', (event) => record(`focus from ${describeTarget(event.target)}`)],
      [
        'keydown',
        (event) => {
          const caret = document.getSelection();
          const inside = caret !== null && caret.rangeCount > 0 && node.contains(caret.anchorNode);
          record(
            `${(event as KeyboardEvent).key} on ${describeTarget(event.target)}${node instanceof HTMLElement && node.isContentEditable ? '' : ', not writable'}${inside ? '' : `, caret elsewhere: ${describeCaret(caret)}`}`,
          );
        },
      ],
      [
        'selectionchange',
        () => {
          const caret = document.getSelection();
          const inside = caret !== null && caret.rangeCount > 0 && node.contains(caret.anchorNode);
          if (inside === caretInside) return;
          caretInside = inside;
          record(
            inside ? 'caret into the note' : `caret out of the note, to ${describeCaret(caret)}`,
          );
        },
      ],
      [
        'beforeinput',
        (event) => {
          const input = event as InputEvent;
          record(`beforeinput ${input.inputType} "${input.data ?? ''}"`);
        },
      ],
      ['input', () => record(`now "${node.textContent ?? ''}"`)],
    ];
    for (const [type, listener] of listeners) document.addEventListener(type, listener, true);
    const recordStoppedKey = (event: Event) => {
      if (event.defaultPrevented) record(`${(event as KeyboardEvent).key} stopped by the page`);
    };
    window.addEventListener('keydown', recordStoppedKey);
    let lastTick = performance.now();
    const busyWatch = window.setInterval(() => {
      const now = performance.now();
      if (now - lastTick > 80) record(`busy for ${String(Math.round(now - lastTick))}ms`);
      lastTick = now;
    }, 16);
    node.setAttribute('data-typed-into', '');
    Object.assign(window, {
      typing: {
        log,
        note: record,
        stop: () => {
          window.clearInterval(busyWatch);
          window.removeEventListener('keydown', recordStoppedKey);
          for (const [type, listener] of listeners) {
            document.removeEventListener(type, listener, true);
          }
        },
      },
    });
  });
  await page.keyboard.type(text);
  await page.evaluate(() => {
    (window as unknown as { typing?: { note: (what: string) => void } }).typing?.note(
      'typed, says the driver',
    );
  });
  try {
    await expect(editor).toHaveText(text);
    const log = await page.evaluate(
      () => (window as unknown as { typing?: { log: string[] } }).typing?.log ?? [],
    );
    if (log.some((line) => line.includes('caret elsewhere') || line.includes('caret out'))) {
      console.log(`The caret left the note while "${text}" was typed: ${log.join(' | ')}`);
    }
  } catch (error) {
    const pageState = await page.evaluate(() => {
      const openEditor = document.querySelector('[contenteditable="true"]');
      const { log } = (window as unknown as { typing: { log: string[] } }).typing;
      return {
        same: openEditor?.hasAttribute('data-typed-into') ?? false,
        log,
      };
    });
    throw new Error(
      `${error instanceof Error ? error.message : String(error)}\n\nThe note open now is ${pageState.same ? 'the one typed into' : 'another'}. What happened: ${pageState.log.join(' | ')}`,
      { cause: error },
    );
  } finally {
    await page.evaluate(() => {
      (window as unknown as { typing?: { stop: () => void } }).typing?.stop();
    });
  }
};

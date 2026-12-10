import type { CurrentUser } from '@moodynote/shared-types';
import { afterEach, describe, expect, it } from 'vitest';
import { PROFILE_CHANNEL, useSession } from './session-store';

const ANNA = {
  id: '22222222-2222-4222-8222-222222222222',
  email: 'anna@example.com',
  displayName: 'Anna',
  firstName: null,
  lastName: null,
  avatarUrl: null,
  handColor: 'red',
  globalRole: 'member',
  hasPassword: true,
  createdAt: '2026-10-21T00:00:00.000Z',
} as CurrentUser;

const openAnotherTab = () => new BroadcastChannel(PROFILE_CHANNEL);
const waitForMessage = (channel: BroadcastChannel) =>
  new Promise<unknown>((resolve) =>
    channel.addEventListener('message', (event) => resolve(event.data), { once: true }),
  );
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

afterEach(() => {
  useSession.setState({ accessToken: null, user: null });
});

describe('the profile across the tabs of one browser', () => {
  it('is told to the other tabs when it changes in this one', async () => {
    const tab = openAnotherTab();
    useSession.getState().signedIn('token', ANNA);

    const message = waitForMessage(tab);
    useSession.getState().profileUpdated({ ...ANNA, handColor: 'blue' });

    expect(await message).toMatchObject({ id: ANNA.id, handColor: 'blue' });
    tab.close();
  });

  it('is taken from another tab, for the account this tab is in', async () => {
    const tab = openAnotherTab();
    useSession.getState().signedIn('token', ANNA);

    tab.postMessage({ ...ANNA, handColor: 'green' });
    await settle();

    expect(useSession.getState().user?.handColor).toBe('green');
    expect(useSession.getState().accessToken).toBe('token');
    tab.close();
  });

  it('is not taken for another account, nor when it is not a profile at all', async () => {
    const tab = openAnotherTab();
    useSession.getState().signedIn('token', ANNA);

    tab.postMessage({ ...ANNA, id: '33333333-3333-4333-8333-333333333333', handColor: 'green' });
    tab.postMessage({ handColor: 'green' });
    await settle();

    expect(useSession.getState().user?.handColor).toBe('red');
    tab.close();
  });
});

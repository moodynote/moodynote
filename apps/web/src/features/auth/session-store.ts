import { currentUserSchema, type CurrentUser } from '@moodynote/shared-types';
import { create } from 'zustand';

type SessionState = {
  accessToken: string | null;
  user: CurrentUser | null;
  isRestored: boolean;
  isExpired: boolean;
};

type SessionActions = {
  signedIn: (accessToken: string, user: CurrentUser) => void;
  signedOut: () => void;
  sessionExpired: () => void;
  restoreFinished: () => void;
  profileUpdated: (user: CurrentUser) => void;
};

const HAD_SESSION_KEY = 'moodynote.session';

const rememberSession = (hasSession: boolean): void => {
  try {
    if (hasSession) localStorage.setItem(HAD_SESSION_KEY, '1');
    else localStorage.removeItem(HAD_SESSION_KEY);
  } catch {
    // Blocked storage costs only the expiry message.
  }
};

export const hadSession = (): boolean => {
  try {
    return localStorage.getItem(HAD_SESSION_KEY) === '1';
  } catch {
    return false;
  }
};

// The access token stays in memory only: any script on the page can read localStorage.
export const useSession = create<SessionState & SessionActions>((set) => ({
  accessToken: null,
  user: null,
  isRestored: false,
  isExpired: false,

  signedIn: (accessToken, user) => {
    rememberSession(true);
    set({ accessToken, user, isRestored: true, isExpired: false });
  },
  signedOut: () => {
    rememberSession(false);
    set({ accessToken: null, user: null, isRestored: true, isExpired: false });
  },
  sessionExpired: () => {
    rememberSession(false);
    set({ accessToken: null, user: null, isRestored: true, isExpired: true });
  },
  restoreFinished: () => set({ isRestored: true }),
  profileUpdated: (user) => {
    set({ user });
    profileChannel?.postMessage(user);
  },
}));

export const currentAccessToken = (): string | null => useSession.getState().accessToken;

export const PROFILE_CHANNEL = 'moodynote.profile';
const profileChannel =
  typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(PROFILE_CHANNEL);

profileChannel?.addEventListener('message', (event: MessageEvent<unknown>) => {
  const parsedProfile = currentUserSchema.safeParse(event.data);
  const { user } = useSession.getState();
  if (!parsedProfile.success || user?.id !== parsedProfile.data.id) return;
  // Not through profileUpdated, which would post it back and set two tabs echoing each other.
  useSession.setState({ user: parsedProfile.data });
});

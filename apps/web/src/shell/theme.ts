import { useSyncExternalStore } from 'react';
import { create } from 'zustand';

export type ThemePreference = 'system' | 'light' | 'dark';

export const THEME_PREFERENCES: readonly ThemePreference[] = ['system', 'light', 'dark'];

const STORAGE_KEY = 'moodynote.theme';

// Mirrored by theme-boot.js, which runs before the first paint to avoid a flash of the wrong theme.
const applyTheme = (preference: ThemePreference): void => {
  document.documentElement.dataset.theme =
    preference === 'system'
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
        ? 'dark'
        : 'light'
      : preference;
};

const readStoredPreference = (): ThemePreference => {
  try {
    const storedValue = localStorage.getItem(STORAGE_KEY);
    return storedValue === 'light' || storedValue === 'dark' ? storedValue : 'system';
  } catch {
    // Storage can be blocked, and tests run without it.
    return 'system';
  }
};

type ThemeState = {
  preference: ThemePreference;
  setPreference: (preference: ThemePreference) => void;
};

export const useTheme = create<ThemeState>((set) => ({
  preference: readStoredPreference(),

  setPreference: (preference) => {
    try {
      if (preference === 'system') localStorage.removeItem(STORAGE_KEY);
      else localStorage.setItem(STORAGE_KEY, preference);
    } catch {
      // Blocked storage only costs persistence.
    }
    applyTheme(preference);
    set({ preference });
  },
}));

/** Not run on import, so importing the store never touches window. */
export const initTheme = (): void => {
  applyTheme(useTheme.getState().preference);

  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (useTheme.getState().preference === 'system') applyTheme('system');
  });
};

const watchTheme = (onChange: () => void): (() => void) => {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  return () => observer.disconnect();
};

export const useShownTheme = (): 'light' | 'dark' =>
  useSyncExternalStore(watchTheme, () =>
    document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light',
  );

import { useSyncExternalStore } from 'react';

// Tailwind's sm breakpoint, so what is chosen here and what is chosen in CSS change together.
const PHONE_QUERY = '(width < 40rem)';

export const isPhone = (): boolean => window.matchMedia(PHONE_QUERY).matches;

const watchWidth = (onChange: () => void): (() => void) => {
  const query = window.matchMedia(PHONE_QUERY);
  query.addEventListener('change', onChange);

  return () => query.removeEventListener('change', onChange);
};

export const useIsPhone = (): boolean => useSyncExternalStore(watchWidth, isPhone);

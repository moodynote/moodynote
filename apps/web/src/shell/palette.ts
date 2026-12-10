import { DEFAULT_PALETTE, type PaletteName } from '@moodynote/shared-types';
import { useSession } from '../features/auth/session-store';

// theme-boot.js reads the same key to paint the first frame.
const STORAGE_KEY = 'moodynote.palette';
const MORE_CONTRAST_QUERY = '(prefers-contrast: more)';

export const resolvePalette = (
  chosenPalette: PaletteName | null,
  prefersMoreContrast: boolean,
): PaletteName => chosenPalette ?? (prefersMoreContrast ? 'contrast' : DEFAULT_PALETTE);

const systemPrefersMoreContrast = (): boolean => window.matchMedia(MORE_CONTRAST_QUERY).matches;

const applyPalette = (palette: PaletteName): void => {
  document.documentElement.dataset.palette = palette;
};

export const shownPalette = (): PaletteName =>
  resolvePalette(useSession.getState().user?.palette ?? null, systemPrefersMoreContrast());

const paintAccountPalette = (): void => {
  const { isRestored: isSessionRestored, user } = useSession.getState();
  // Until the session is restored, the palette theme-boot.js painted stays.
  if (!isSessionRestored) return;
  const chosenPalette = user?.palette ?? null;
  applyPalette(resolvePalette(chosenPalette, systemPrefersMoreContrast()));
  try {
    if (chosenPalette === null) localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, chosenPalette);
  } catch {
    // Blocked storage only costs the next visit's first frame.
  }
};

export const previewPalette = (palette: PaletteName): void => applyPalette(palette);

export const repaintPalette = (): void => paintAccountPalette();

export const initPalette = (): void => {
  paintAccountPalette();
  useSession.subscribe((state, previousState) => {
    if (
      state.isRestored !== previousState.isRestored ||
      state.user?.palette !== previousState.user?.palette
    ) {
      paintAccountPalette();
    }
  });
  window.matchMedia(MORE_CONTRAST_QUERY).addEventListener('change', paintAccountPalette);
};

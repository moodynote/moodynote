const STORAGE_KEY = 'moodynote.recent-colors';

export const RECENT_LIMIT = 8;

const isHex = (value: unknown): value is string =>
  typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);

export const withRecent = (list: readonly string[], hex: string): string[] => {
  const chosen = hex.toLowerCase();
  return [chosen, ...list.filter((entry) => entry.toLowerCase() !== chosen)].slice(0, RECENT_LIMIT);
};

export const loadRecentColors = (): string[] => {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '[]');
    return Array.isArray(parsed) ? parsed.filter(isHex).slice(0, RECENT_LIMIT) : [];
  } catch {
    return [];
  }
};

export const rememberColor = (hex: string): void => {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(withRecent(loadRecentColors(), hex)));
  } catch {
    // Storage refused: the colour is not remembered.
  }
};

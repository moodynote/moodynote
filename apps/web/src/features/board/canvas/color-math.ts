// h in degrees, s and v from 0 to 1.
export type Hsv = { h: number; s: number; v: number };

const clamp = (value: number): number => Math.min(1, Math.max(0, value));

const toHexChannel = (value: number): string =>
  Math.round(clamp(value) * 255)
    .toString(16)
    .padStart(2, '0');

export const hsvToHex = ({ h, s, v }: Hsv): string => {
  const part = (n: number): number => {
    const k = (n + h / 60) % 6;
    return v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
  };

  return `#${toHexChannel(part(5))}${toHexChannel(part(3))}${toHexChannel(part(1))}`;
};

export const hexToHsv = (hex: string): Hsv | null => {
  const match = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  const digits = match?.[1];
  if (digits === undefined) return null;

  const r = parseInt(digits.slice(0, 2), 16) / 255;
  const g = parseInt(digits.slice(2, 4), 16) / 255;
  const b = parseInt(digits.slice(4, 6), 16) / 255;

  const max = Math.max(r, g, b);
  const spread = max - Math.min(r, g, b);

  const h =
    spread === 0
      ? 0
      : max === r
        ? 60 * (((g - b) / spread + 6) % 6)
        : max === g
          ? 60 * ((b - r) / spread + 2)
          : 60 * ((r - g) / spread + 4);

  return { h, s: max === 0 ? 0 : spread / max, v: max };
};

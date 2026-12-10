import { describe, expect, it } from 'vitest';
import { tabIcon, tileIcon } from './app-icon';

const note = { surface: '#ffffff', border: '#e1e1df', ink: '#18181a', accent: '#0e6a62' };
const wall = { ...note, canvas: '#f4f4f3', canvasDot: '#d3d3d1', shadow: 'rgb(20 20 26 / 0.14)' };

const paintedColorsOf = (icon: string): Set<string> =>
  new Set([...icon.matchAll(/(?:fill|stroke)="([^"]+)"/g)].map(([, color]) => color ?? ''));

describe('the app icon', () => {
  it('is painted only in the colours it is given, so it wears any palette and theme', () => {
    expect(paintedColorsOf(tabIcon(note))).toEqual(new Set(Object.values(note)));
    expect(paintedColorsOf(tileIcon(wall))).toEqual(new Set(Object.values(wall)));
  });

  it('turns a single corner in the accent', () => {
    for (const icon of [tabIcon(note), tileIcon(wall)]) {
      expect(icon.match(/fill="#0e6a62"/g)).toHaveLength(1);
    }
  });

  it('thickens the M in a tab, where its hairlines would vanish, and only there', () => {
    expect(tabIcon(note)).toContain('stroke="#18181a"');
    expect(tileIcon(wall)).not.toContain('stroke="#18181a"');
  });

  it('is an SVG a browser takes as a file of its own', () => {
    for (const icon of [tabIcon(note), tileIcon(wall)]) {
      expect(icon).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 512 512">/);
      expect(icon).toMatch(/<\/svg>$/);
    }
  });
});

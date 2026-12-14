import { STAMP_MARKS } from '@moodynote/shared-types';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, describe, expect, it } from 'vitest';
import { initI18n } from '../../../i18n';
import { StampView } from './stamp-view';
import type { Stamp } from './stickers';

const COLOR = '#c8402f';

const drawn = (stamp: Stamp, seed = 'seed'): string =>
  renderToStaticMarkup(<StampView height={72} seed={seed} stamp={stamp} />);

describe('StampView', () => {
  beforeAll(initI18n);

  it('names every mark for who cannot see it', () => {
    const names = STAMP_MARKS.map(
      (mark) => /aria-label="([^"]+)"/.exec(drawn({ mark, color: COLOR }))?.[1],
    );
    expect(new Set(names).size).toBe(STAMP_MARKS.length);
    expect(names).toContain('Top pick');
  });

  it('draws every mark without the device having a say', () => {
    for (const mark of STAMP_MARKS) expect(drawn({ mark, color: COLOR })).not.toContain('<text');
  });

  it('says a date in full, and draws it without the device having a say', () => {
    const markup = drawn({ date: '2026-03-05', color: COLOR });
    expect(markup).toContain('aria-label="March 5, 2026"');
    expect(markup).not.toContain('<text');
  });

  it('draws a word it has the letters for, and leaves the others to the device', () => {
    expect(drawn({ word: 'però', color: COLOR })).not.toContain('<text');
    expect(drawn({ word: 'готово', color: COLOR })).toContain('>ГОТОВО</text>');
  });

  it('is the same stamp for the same seed, and another for another', () => {
    const stamp: Stamp = { mark: 'yes', color: COLOR };
    expect(drawn(stamp, 'one')).toBe(drawn(stamp, 'one'));
    expect(drawn(stamp, 'one')).not.toBe(drawn(stamp, 'two'));
  });
});

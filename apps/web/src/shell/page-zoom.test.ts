import { describe, expect, it } from 'vitest';
import { viewportFor } from './page-zoom';

const VIEWPORT = 'width=device-width, initial-scale=1, maximum-scale=5';
const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1';
const ANDROID =
  'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36';

describe('viewportFor', () => {
  it('stops an iPhone from zooming into a field', () => {
    expect(viewportFor(IPHONE, VIEWPORT)).toBe(
      'width=device-width, initial-scale=1, maximum-scale=1',
    );
  });

  it('leaves an Android phone free to zoom', () => {
    expect(viewportFor(ANDROID, VIEWPORT)).toBe(VIEWPORT);
  });
});

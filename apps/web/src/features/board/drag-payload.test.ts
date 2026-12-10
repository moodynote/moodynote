import { describe, expect, it } from 'vitest';
import { readDraggedUrl } from './drag-payload';

// DataTransfer.getData returns an empty string for a type the drag did not carry.
const fakeDataTransfer = (dataByType: Record<string, string>) => ({
  getData: (type: string) => dataByType[type] ?? '',
});

describe('readDraggedUrl', () => {
  it('takes the picture out of the markup, not the link wrapped around it', () => {
    expect(
      readDraggedUrl(
        fakeDataTransfer({
          'text/html':
            '<a href="https://site.example/file"><img src="https://cdn.example/a.jpg"></a>',
          'text/uri-list': 'https://site.example/file',
        }),
      ),
    ).toEqual({ image: 'https://cdn.example/a.jpg', page: 'https://site.example/file' });
  });

  it('does not mistake a linked image for a link', () => {
    const dragged = readDraggedUrl(
      fakeDataTransfer({
        'text/html': '<meta charset="utf-8"><img alt="" src="https://upload.example/cat.png">',
        'text/uri-list': 'https://en.example.org/wiki/File:Cat.png',
      }),
    );

    expect(dragged?.image).toBe('https://upload.example/cat.png');
  });

  it('gives an address missing its scheme the one from the page it was on', () => {
    const dragged = readDraggedUrl(
      fakeDataTransfer({
        'text/html': '<img src="//upload.wikimedia.org/wikipedia/en/c/cf/Endfield.png" alt="">',
        'text/uri-list': 'https://en.wikipedia.org/wiki/File:Endfield.png',
      }),
    );

    expect(dragged?.image).toBe('https://upload.wikimedia.org/wikipedia/en/c/cf/Endfield.png');
  });

  it('resolves a path written relative to the page', () => {
    expect(
      readDraggedUrl(
        fakeDataTransfer({
          'text/html': '<img src="/media/hero.jpg">',
          'text/uri-list': 'https://studio.example/work/2026',
        }),
      )?.image,
    ).toBe('https://studio.example/media/hero.jpg');
  });

  it('refuses a relative address with no page behind it', () => {
    expect(
      readDraggedUrl(fakeDataTransfer({ 'text/html': '<img src="/media/hero.jpg">' })),
    ).toBeNull();
  });

  it('unescapes the query string the markup carried', () => {
    expect(
      readDraggedUrl(
        fakeDataTransfer({ 'text/html': '<img src="https://cdn.example/p.png?a=1&amp;b=2">' }),
      )?.image,
    ).toBe('https://cdn.example/p.png?a=1&b=2');
  });

  it('reads an address that ends like a picture as one', () => {
    expect(
      readDraggedUrl(fakeDataTransfer({ 'text/uri-list': 'https://cdn.example/photo.JPEG' })),
    ).toEqual({
      image: 'https://cdn.example/photo.JPEG',
      page: 'https://cdn.example/photo.JPEG',
    });
  });

  it('reads a query string past the extension', () => {
    expect(
      readDraggedUrl(fakeDataTransfer({ 'text/uri-list': 'https://cdn.example/p.jpg?w=800' }))
        ?.image,
    ).toBe('https://cdn.example/p.jpg?w=800');
  });

  it('leaves an ordinary page as a page', () => {
    expect(
      readDraggedUrl(fakeDataTransfer({ 'text/uri-list': 'https://site.example/article' })),
    ).toEqual({
      image: null,
      page: 'https://site.example/article',
    });
  });

  it('falls back to plain text when no drag type named a URL', () => {
    expect(
      readDraggedUrl(fakeDataTransfer({ 'text/plain': '  https://site.example/x  ' }))?.page,
    ).toBe('https://site.example/x');
  });

  it('skips the comments a uri-list may start with', () => {
    expect(
      readDraggedUrl(
        fakeDataTransfer({ 'text/uri-list': '# dragged from Example\nhttps://site.example/x' }),
      )?.page,
    ).toBe('https://site.example/x');
  });

  it('does not read data-src as src', () => {
    expect(
      readDraggedUrl(
        fakeDataTransfer({
          'text/html': '<img data-src="https://cdn.example/real.jpg">',
          'text/uri-list': 'https://site.example/gallery',
        }),
      ),
    ).toEqual({ image: null, page: 'https://site.example/gallery' });
  });

  it('ignores a picture the server could never fetch', () => {
    expect(
      readDraggedUrl(fakeDataTransfer({ 'text/html': '<img src="data:image/png;base64,iVBOR">' })),
    ).toBeNull();
  });

  it('ignores a drag carrying no address at all', () => {
    expect(readDraggedUrl(fakeDataTransfer({ 'text/plain': 'some words' }))).toBeNull();
    expect(readDraggedUrl(fakeDataTransfer({}))).toBeNull();
  });
});

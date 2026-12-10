import { conventionalIconUrl, readIconUrls, readPageMetadata } from './open-graph';

const PAGE_URL = new URL('https://studio.example/blog/post');

const read = (html: string, url: URL = PAGE_URL) => readPageMetadata(html, url);

describe('readPageMetadata', () => {
  it('reads the Open Graph tags', () => {
    expect(
      read(`<html><head>
        <meta property="og:title" content="Concept art, week two">
        <meta property="og:description" content="Silhouettes and colour keys.">
        <meta property="og:site_name" content="Studio">
        <meta property="og:image" content="https://cdn.example/cover.png">
      </head></html>`),
    ).toEqual({
      title: 'Concept art, week two',
      description: 'Silhouettes and colour keys.',
      siteName: 'Studio',
      imageUrl: 'https://cdn.example/cover.png',
    });
  });

  it('takes the tags however they are spelled', () => {
    const metadata = read(`<meta content='Quoted differently' name = "og:title" >`);

    expect(metadata.title).toBe('Quoted differently');
  });

  it('falls back through twitter tags and then the document title', () => {
    expect(read('<title>Only a title</title>').title).toBe('Only a title');
    expect(read('<meta name="twitter:title" content="From twitter">').title).toBe('From twitter');
    expect(read('<meta name="description" content="Plain">').description).toBe('Plain');
  });

  it('prefers Open Graph over everything else', () => {
    const metadata = read(`<title>Document</title>
      <meta name="twitter:title" content="Twitter">
      <meta property="og:title" content="Open Graph">`);

    expect(metadata.title).toBe('Open Graph');
  });

  it('resolves a relative image against the page it was found on', () => {
    expect(read('<meta property="og:image" content="/cover.png">').imageUrl).toBe(
      'https://studio.example/cover.png',
    );
    expect(read('<meta property="og:image" content="cover.png">').imageUrl).toBe(
      'https://studio.example/blog/cover.png',
    );
  });

  it('turns entities back into the characters they stand for', () => {
    expect(
      read('<meta property="og:title" content="Tom &amp; Jerry &#8226; &quot;live&quot;">').title,
    ).toBe('Tom & Jerry • "live"');
  });

  it('collapses the whitespace a wrapped tag leaves behind', () => {
    expect(read('<title>\n  Spread\n  over lines\n</title>').title).toBe('Spread over lines');
  });

  it('reports nothing rather than empty strings', () => {
    expect(read('<html><head></head></html>')).toEqual({
      title: null,
      description: null,
      siteName: null,
      imageUrl: null,
    });
    expect(read('<meta property="og:title" content="   ">').title).toBeNull();
  });

  it('ignores an image URL it cannot make sense of', () => {
    expect(read('<meta property="og:image" content="http://">').imageUrl).toBeNull();
  });

  it('keeps the first of a repeated tag', () => {
    const metadata = read(`<meta property="og:title" content="First">
      <meta property="og:title" content="Second">`);

    expect(metadata.title).toBe('First');
  });

  it('does not choke on a page with no head at all', () => {
    expect(read('not html').title).toBeNull();
  });
});

describe('readIconUrls', () => {
  const readIcons = (html: string) => readIconUrls(html, PAGE_URL);

  it('finds an icon and makes its address absolute', () => {
    expect(readIcons('<link rel="icon" href="/favicon.png">')).toEqual([
      'https://studio.example/favicon.png',
    ]);
  });

  it('offers the biggest first: apple-touch, then a sized icon, then a bare one', () => {
    expect(
      readIcons(`<link rel="icon" href="/small.png">
        <link rel="icon" sizes="96x96" href="/medium.png">
        <link rel="apple-touch-icon" href="/large.png">`),
    ).toEqual([
      'https://studio.example/large.png',
      'https://studio.example/medium.png',
      'https://studio.example/small.png',
    ]);
  });

  it('reads the older spelling of the relation', () => {
    expect(readIcons('<link rel="shortcut icon" href="/f.ico">')).toEqual([
      'https://studio.example/f.ico',
    ]);
  });

  it('leaves SVG icons alone, however they are declared', () => {
    expect(readIcons('<link rel="icon" type="image/svg+xml" href="/f.svg">')).toEqual([]);
    expect(readIcons('<link rel="icon" href="/f.svg">')).toEqual([]);
  });

  it('ignores links that are not icons', () => {
    expect(readIcons('<link rel="stylesheet" href="/app.css">')).toEqual([]);
  });

  it('offers each address once', () => {
    expect(
      readIcons('<link rel="icon" href="/f.png"><link rel="shortcut icon" href="/f.png">'),
    ).toEqual(['https://studio.example/f.png']);
  });

  it('reports nothing for a page that declares none', () => {
    expect(readIcons('<html><head></head></html>')).toEqual([]);
  });
});

describe('conventionalIconUrl', () => {
  it('is the path every site has served since before the tag existed', () => {
    expect(conventionalIconUrl(PAGE_URL)).toBe('https://studio.example/favicon.ico');
  });
});

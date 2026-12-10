export type PageMetadata = {
  title: string | null;
  description: string | null;
  siteName: string | null;
  imageUrl: string | null;
};

const SCAN_LIMIT = 512 * 1024;

const META_TAG = /<meta\b[^>]*>/gi;
const TITLE_TAG = /<title[^>]*>([\s\S]*?)<\/title>/i;

const buildAttributePattern = (name: string): RegExp =>
  new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s"'>]+))`, 'i');

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  '#39': "'",
};

const decodeEntities = (value: string): string =>
  value
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code: string) => String.fromCodePoint(parseInt(code, 16)))
    .replace(
      /&([a-z0-9#]+);/gi,
      (whole, name: string) => NAMED_ENTITIES[name.toLowerCase()] ?? whole,
    )
    .replace(/\s+/g, ' ')
    .trim();

const readAttribute = (tag: string, name: string): string | null => {
  const match = buildAttributePattern(name).exec(tag);
  if (match === null) return null;

  return match[2] ?? match[3] ?? match[4] ?? null;
};

const clamp = (value: string | null, maxLength: number): string | null => {
  if (value === null) return null;
  const decoded = decodeEntities(value);
  return decoded === '' ? null : decoded.slice(0, maxLength);
};

export const readPageMetadata = (html: string, pageUrl: URL): PageMetadata => {
  const head = html.slice(0, SCAN_LIMIT);
  const contentByKey = new Map<string, string>();

  for (const [tag] of head.matchAll(META_TAG)) {
    const key = readAttribute(tag, 'property') ?? readAttribute(tag, 'name');
    const content = readAttribute(tag, 'content');
    if (key !== null && content !== null && !contentByKey.has(key.toLowerCase())) {
      contentByKey.set(key.toLowerCase(), content);
    }
  }

  const pick = (...keys: string[]): string | null =>
    keys.map((key) => contentByKey.get(key) ?? null).find((value) => value !== null) ?? null;

  const documentTitle = TITLE_TAG.exec(head)?.[1] ?? null;

  return {
    title: clamp(pick('og:title', 'twitter:title') ?? documentTitle, 300),
    description: clamp(pick('og:description', 'twitter:description', 'description'), 1000),
    siteName: clamp(pick('og:site_name', 'application-name'), 200),
    imageUrl: toAbsoluteUrl(pick('og:image', 'og:image:url', 'twitter:image'), pageUrl),
  };
};

const LINK_TAG = /<link\b[^>]*>/gi;

export const readIconUrls = (html: string, pageUrl: URL): string[] => {
  const candidates: { url: string; rank: number }[] = [];

  for (const [tag] of html.slice(0, SCAN_LIMIT).matchAll(LINK_TAG)) {
    const rel = readAttribute(tag, 'rel')?.toLowerCase();
    if (rel?.includes('icon') !== true) continue;

    const type = readAttribute(tag, 'type')?.toLowerCase() ?? '';
    const href = toAbsoluteUrl(readAttribute(tag, 'href'), pageUrl);
    // SVG is refused because an SVG can carry a script.
    if (href === null || type.includes('svg') || href.toLowerCase().endsWith('.svg')) continue;

    const hasSizes = readAttribute(tag, 'sizes') !== null;
    candidates.push({ url: href, rank: rel.includes('apple-touch') ? 0 : hasSizes ? 1 : 2 });
  }

  return [...new Set(candidates.sort((a, b) => a.rank - b.rank).map((entry) => entry.url))];
};

export const conventionalIconUrl = (pageUrl: URL): string =>
  new URL('/favicon.ico', pageUrl).toString();

const toAbsoluteUrl = (value: string | null, pageUrl: URL): string | null => {
  if (value === null) return null;

  try {
    return new URL(decodeEntities(value), pageUrl).toString();
  } catch {
    return null;
  }
};

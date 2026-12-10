import { isFetchableUrl } from './use-link-preview';
import { looksLikeImageUrl } from './use-upload';

export type DraggedUrl = {
  image: string | null;
  page: string | null;
};

// Browsers put a linked image's link in text/uri-list and the image itself in text/html.
export const readDraggedUrl = (dataTransfer: {
  getData: (type: string) => string;
}): DraggedUrl | null => {
  const page =
    firstUrl(dataTransfer.getData('text/uri-list')) ?? firstUrl(dataTransfer.getData('text/plain'));
  const embeddedImage = imageSrc(dataTransfer.getData('text/html'), page);
  const image = embeddedImage ?? (page !== null && looksLikeImageUrl(page) ? page : null);

  return image === null && page === null ? null : { image, page };
};

// \ssrc so that data-src, where lazy-loading sites keep the real address, does not match.
const IMAGE_SOURCE = /<img\b[^>]*?\ssrc\s*=\s*["']([^"']+)["']/i;

// Resolved against the drag's page: this document would point a relative src at this origin.
const imageSrc = (html: string, page: string | null): string | null => {
  const source = IMAGE_SOURCE.exec(html ?? '')?.[1];
  if (source === undefined) return null;

  try {
    const absoluteUrl = new URL(source.replace(/&amp;/g, '&'), page ?? undefined).toString();
    return isFetchableUrl(absoluteUrl) ? absoluteUrl : null;
  } catch {
    return null;
  }
};

// RFC 2483 lets a uri-list carry comment lines starting with #.
const firstUrl = (text: string): string | null => {
  for (const line of (text ?? '').split(/\r?\n/)) {
    const candidate = line.trim();
    if (candidate !== '' && !candidate.startsWith('#') && isFetchableUrl(candidate))
      return candidate;
  }
  return null;
};

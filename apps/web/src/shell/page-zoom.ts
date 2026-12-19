export const viewportFor = (userAgent: string, viewport: string): string => {
  const isIPhone = /iPhone|iPod/.test(userAgent);
  // Fingers still zoom on an iPhone, while on Android this limit would stop them.
  return isIPhone ? viewport.replace(/maximum-scale=\d+/, 'maximum-scale=1') : viewport;
};

/** Keeps an iPhone from zooming into a field whose text is under 16px, which it never undoes. */
export const initPageZoom = (): void => {
  const tag = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
  if (tag !== null) tag.content = viewportFor(navigator.userAgent, tag.content);
};

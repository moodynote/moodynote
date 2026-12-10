import { inkColor } from '@moodynote/ui';
import { Suspense, use, type CSSProperties } from 'react';
import { loadIcons } from './icon-set';

// Drawn inline so a board whose portals never chose an icon loads no icon set.
export const PortalGlyph = ({
  className,
  style,
}: {
  className?: string;
  style?: CSSProperties;
}) => (
  <svg
    aria-hidden="true"
    className={className}
    fill="none"
    stroke="currentColor"
    strokeLinecap="round"
    strokeLinejoin="round"
    strokeWidth={1.5}
    style={style}
    viewBox="0 0 24 24"
  >
    <path d="M4 7a2 2 0 0 1 2-2h3.6a2 2 0 0 1 1.4.6L12.5 7H18a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2Z" />
    <path d="M9.5 12h5m0 0-2 -2m2 2-2 2" />
  </svg>
);

export const LinkGlyph = ({ className }: { className?: string }) => (
  <svg
    aria-hidden="true"
    className={className}
    fill="none"
    stroke="currentColor"
    strokeLinecap="round"
    strokeLinejoin="round"
    strokeWidth={1.5}
    viewBox="0 0 24 24"
  >
    <path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7" />
    <path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7" />
  </svg>
);

export const CommentGlyph = ({ className }: { className?: string }) => (
  <svg
    aria-hidden="true"
    className={className}
    fill="none"
    stroke="currentColor"
    strokeLinecap="round"
    strokeLinejoin="round"
    strokeWidth={2}
    viewBox="0 0 24 24"
  >
    <path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z" />
  </svg>
);

const createLineGlyph =
  (...paths: string[]) =>
  ({ className }: { className?: string }) => (
    <svg
      aria-hidden="true"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={2}
      viewBox="0 0 24 24"
    >
      {paths.map((d) => (
        <path d={d} key={d} />
      ))}
    </svg>
  );

export const MoreGlyph = createLineGlyph(
  'M4 12a1 1 0 1 0 2 0a1 1 0 1 0-2 0',
  'M11 12a1 1 0 1 0 2 0a1 1 0 1 0-2 0',
  'M18 12a1 1 0 1 0 2 0a1 1 0 1 0-2 0',
);
export const CheckGlyph = createLineGlyph('M20 6 9 17l-5-5');
export const CrossGlyph = createLineGlyph('M6 6l12 12', 'M18 6 6 18');
export const ReopenGlyph = createLineGlyph(
  'M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8',
  'M3 3v5h5',
);
export const ReplyGlyph = createLineGlyph('M9 17l-5-5 5-5', 'M20 18v-2a4 4 0 0 0-4-4H4');
export const PencilGlyph = createLineGlyph(
  'M21.17 6.81a1 1 0 0 0-3.98-3.98L3.84 16.17a2 2 0 0 0-.5.83l-1.32 4.35a.5.5 0 0 0 .62.62l4.35-1.32a2 2 0 0 0 .83-.5z',
);
export const TrashGlyph = createLineGlyph(
  'M3 6h18',
  'M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6',
  'M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2',
);

const ResolvedIcon = ({
  name,
  className,
  style,
}: {
  name: string;
  className?: string;
  style?: CSSProperties;
}) => {
  const Glyph = use(loadIcons()).get(name);

  // A name unknown to this build may come from a newer client, so it is not an error.
  return Glyph === undefined ? (
    <PortalGlyph className={className} style={style} />
  ) : (
    <Glyph absoluteStrokeWidth className={className} strokeWidth={1.5} style={style} />
  );
};

export const IconGlyph = ({
  name,
  tint,
  className,
}: {
  name: string | null;
  // Null keeps the colour the surrounding chrome set.
  tint?: string | null;
  className?: string;
}) => {
  const style = tint == null ? undefined : { color: inkColor(tint) };

  if (name === null) return <PortalGlyph className={className} style={style} />;

  return (
    <Suspense fallback={<PortalGlyph className={className} style={style} />}>
      <ResolvedIcon className={className} name={name} style={style} />
    </Suspense>
  );
};

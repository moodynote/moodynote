import { cn } from '@moodynote/ui';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { CanvasTool } from './drawing';

// Drawn here because the icon library is a lazy chunk and the tray shows as a board opens.
export const Glyph = ({ children, className }: { children: ReactNode; className?: string }) => (
  <svg
    aria-hidden="true"
    className={cn('size-5', className)}
    fill="none"
    stroke="currentColor"
    strokeLinecap="round"
    strokeLinejoin="round"
    strokeWidth={1.5}
    viewBox="0 0 24 24"
  >
    {children}
  </svg>
);

export const Tile = ({
  label,
  name,
  glyph,
  selected,
  hint,
  shortcut,
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  label: string;
  name?: string;
  glyph: ReactNode;
  selected?: boolean;
  hint?: string;
  shortcut?: string;
}) => {
  const { t } = useTranslation();
  const keyCap = shortcut?.toUpperCase();
  const title = name ?? label;

  return (
    <button
      aria-keyshortcuts={keyCap}
      aria-label={title}
      aria-pressed={selected}
      className={cn(
        'group relative flex h-12 w-16 shrink-0 flex-col items-center justify-center gap-1 rounded-tool',
        'text-foreground-muted transition-colors hover:bg-surface-muted hover:text-foreground',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
        'disabled:pointer-events-none disabled:opacity-50',
        selected === true && 'bg-accent/15 text-accent hover:text-accent',
        className,
      )}
      title={
        hint ?? (keyCap === undefined ? title : t('tile.shortcut', { name: title, key: keyCap }))
      }
      type="button"
      {...props}
    >
      {glyph}
      {keyCap !== undefined && (
        <span
          aria-hidden
          className={cn(
            'absolute right-1.5 top-1.5 text-[10px] leading-none transition-opacity',
            'group-hover:opacity-100 [@media(pointer:coarse)]:hidden',
            selected !== true && 'opacity-60',
          )}
        >
          {keyCap}
        </span>
      )}
      <span className="text-[11px] leading-none tracking-tight">{label}</span>
    </button>
  );
};

export const PLACE_GLYPH = {
  note: (
    <Glyph>
      <path d="M5 4h14v10l-4 4H5z" />
      <path d="M15 18v-4h4" />
    </Glyph>
  ),
  board: (
    <Glyph>
      <path d="M4 7a2 2 0 0 1 2-2h3.6a2 2 0 0 1 1.4.6L12.5 7H18a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2Z" />
      <path d="M9.5 12h5m0 0-2 -2m2 2-2 2" />
    </Glyph>
  ),
  link: (
    <Glyph>
      <path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7" />
      <path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7" />
    </Glyph>
  ),
  frame: (
    <Glyph>
      <rect height="14" rx="1" width="16" x="4" y="5" />
      <path d="M4 9h16" />
    </Glyph>
  ),
  image: (
    <Glyph>
      <rect height="14" rx="1" width="16" x="4" y="5" />
      <circle cx="9" cy="10" r="1.5" />
      <path d="m4 17 5-5 4 4 3-3 4 4" />
    </Glyph>
  ),
  swatch: (
    <Glyph>
      <rect height="14" rx="1" width="16" x="4" y="5" />
      <path d="M9.33 5v14M14.67 5v14" />
    </Glyph>
  ),
  file: (
    <Glyph>
      <path d="M6 3h8l4 4v14H6z" />
      <path d="M14 3v4h4" />
    </Glyph>
  ),
} as const;

export const HISTORY_GLYPH = {
  undo: (
    <Glyph>
      <path d="M9 14 4 9l5-5" />
      <path d="M4 9h10a6 6 0 0 1 0 12h-3" />
    </Glyph>
  ),
  redo: (
    <Glyph>
      <path d="m15 14 5-5-5-5" />
      <path d="M20 9H10a6 6 0 0 0 0 12h3" />
    </Glyph>
  ),
} as const;

export type PlacedCard = keyof typeof PLACE_GLYPH;

export const PLACE_NAME = {
  note: 'board.addNote',
  board: 'board.addBoard',
  link: 'link.add',
  frame: 'frame.add',
  image: 'board.addImage',
  file: 'board.addFile',
  swatch: 'board.addSwatch',
} as const satisfies Record<PlacedCard, string>;

export const PLACE_KEYS: Readonly<Record<PlacedCard, string>> = {
  note: 'n',
  board: 'b',
  link: 'u',
  frame: 'f',
  image: 'i',
  file: 'a',
  swatch: 'w',
};

export const TOOL_KEYS: Readonly<Record<Exclude<CanvasTool, 'select'>, string>> = {
  arrow: 'c',
  pen: 'p',
  marker: 'm',
  highlighter: 'h',
  rectangle: 'r',
  ellipse: 'o',
  line: 'l',
  sticker: 's',
  eraser: 'e',
  laser: 'k',
};

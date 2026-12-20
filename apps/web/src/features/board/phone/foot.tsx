import { cn } from '@moodynote/ui';
import type { ButtonHTMLAttributes, ReactNode } from 'react';

const FOCUS_CLASSES =
  'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent';

export const MORE_GLYPH = (
  <svg aria-hidden="true" fill="currentColor" viewBox="0 0 24 24">
    <circle cx="5.5" cy="12" r="1.7" />
    <circle cx="12" cy="12" r="1.7" />
    <circle cx="18.5" cy="12" r="1.7" />
  </svg>
);

/** What stands at the foot of a phone's board, piled up from the edge of the screen. */
export const PhoneFoot = ({ children }: { children: ReactNode }) => (
  <div
    className={cn(
      'pointer-events-none absolute inset-x-0 flex flex-col items-center gap-2 px-3',
      'bottom-[max(0.75rem,env(safe-area-inset-bottom))]',
    )}
    onPointerDown={(event) => event.stopPropagation()}
  >
    {children}
  </div>
);

export const FootBar = ({ label, children }: { label: string; children: ReactNode }) => (
  <div
    aria-label={label}
    className="pointer-events-auto flex max-w-full gap-0.5 rounded-card bg-surface p-1 shadow-floating"
    role="group"
  >
    {children}
  </div>
);

export const FootTray = ({ children }: { children: ReactNode }) => (
  <div className="pointer-events-auto flex w-full flex-col gap-1 rounded-card bg-surface p-1.5 shadow-floating">
    {children}
  </div>
);

export const FootPill = ({ children }: { children: ReactNode }) => (
  <div className="pointer-events-auto flex rounded-card bg-surface p-0.5 shadow-floating">
    {children}
  </div>
);

type TouchButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  label: string;
  glyph: ReactNode;
};

export const FootSlot = ({
  label,
  name,
  glyph,
  selected,
  danger = false,
  className,
  ...props
}: TouchButtonProps & { name?: string; selected?: boolean; danger?: boolean }) => (
  <button
    aria-label={name ?? label}
    aria-pressed={selected}
    className={cn(
      'flex h-15 w-24 min-w-0 select-none flex-col items-center justify-center gap-1 rounded-control',
      'transition-colors disabled:opacity-40 [&_svg]:size-6.5',
      FOCUS_CLASSES,
      selected === true && 'bg-accent/15 text-accent',
      danger && 'text-danger',
      className,
    )}
    type="button"
    {...props}
  >
    {glyph}
    <span className="max-w-full truncate text-sm font-medium leading-tight tracking-tight max-[400px]:text-xs">
      {label}
    </span>
  </button>
);

export const TouchIconButton = ({
  label,
  glyph,
  selected,
  className,
  ...props
}: TouchButtonProps & { selected?: boolean }) => (
  <button
    aria-label={label}
    aria-pressed={selected}
    className={cn(
      'grid size-11 shrink-0 place-items-center rounded-control transition-colors',
      'disabled:opacity-35 [&_svg]:size-6',
      FOCUS_CLASSES,
      selected === true && 'bg-accent/15 text-accent',
      className,
    )}
    type="button"
    {...props}
  >
    {glyph}
  </button>
);

export const SheetTiles = ({ children }: { children: ReactNode }) => (
  <div className="grid grid-cols-4 gap-2 [@media(max-height:26rem)]:grid-cols-6">{children}</div>
);

export const SheetTile = ({
  label,
  name,
  glyph,
  className,
  ...props
}: TouchButtonProps & { name?: string }) => (
  <button
    aria-label={name ?? label}
    className={cn(
      'flex h-23 min-w-0 select-none flex-col items-center justify-center gap-2 rounded-control',
      'bg-surface-muted px-1 transition-colors active:bg-border disabled:opacity-40',
      '[&_svg]:size-7.5',
      FOCUS_CLASSES,
      className,
    )}
    type="button"
    {...props}
  >
    {glyph}
    <span className="line-clamp-2 max-w-full text-center text-body font-medium leading-tight tracking-tight">
      {label}
    </span>
  </button>
);

const ROW_CLASSES = cn(
  'flex h-13 w-full items-center justify-between gap-3 text-left text-base',
  FOCUS_CLASSES,
);

export const SheetRow = ({
  label,
  glyph,
  onClick,
}: {
  label: string;
  glyph?: ReactNode;
  onClick: () => void;
}) => (
  <button className={ROW_CLASSES} onClick={onClick} type="button">
    <span className="min-w-0 truncate">{label}</span>
    <span className="shrink-0 text-foreground-muted [&_svg]:size-6">{glyph}</span>
  </button>
);

export const SheetSwitch = ({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) => (
  <button
    aria-checked={checked}
    className={ROW_CLASSES}
    onClick={() => onChange(!checked)}
    role="switch"
    type="button"
  >
    <span className="min-w-0 truncate">{label}</span>
    <span
      aria-hidden
      className={cn(
        'flex h-7.5 w-12.5 shrink-0 items-center rounded-full p-0.75 transition-colors',
        checked ? 'bg-accent' : 'bg-border-strong',
      )}
    >
      <span
        className={cn(
          'size-6 rounded-full bg-white shadow-resting transition-transform',
          checked && 'translate-x-5',
        )}
      />
    </span>
  </button>
);

import { Button, Menu, MenuChoice, MenuChoiceItem, cn } from '@moodynote/ui';
import { createContext, useContext, useId, type ComponentProps, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { CrossGlyph, MoreGlyph } from '../features/board/canvas/icon-glyph';
import { Chevron } from './menu-trigger';

const ColumnClassesContext = createContext('');

const FOCUS_RING =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';
const HAIRLINE = 'shadow-[inset_0_-1px_0_var(--color-border)]';
const FOCUS_RING_ON_INK =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink-foreground';

export const List = ({
  label,
  columnClasses,
  head,
  children,
}: {
  label: string;
  /** Grid template classes: the phone's tracks first, then those from sm up. */
  columnClasses: string;
  head?: string[];
  children: ReactNode;
}) => (
  <div className="-mx-2 mt-4">
    {head !== undefined && (
      <div
        aria-hidden
        className={cn(
          'hidden h-8 items-center gap-x-3 px-2 text-xs text-foreground-muted sm:grid',
          HAIRLINE,
          columnClasses,
        )}
      >
        {head.map((name, index) => (
          <span className="truncate" key={index}>
            {name}
          </span>
        ))}
      </div>
    )}
    <ColumnClassesContext.Provider value={columnClasses}>
      <ul aria-label={label}>{children}</ul>
    </ColumnClassesContext.Provider>
  </div>
);

export const ListRow = ({
  selected = false,
  className,
  expandedContent,
  children,
}: {
  selected?: boolean;
  className?: string;
  expandedContent?: ReactNode;
  children: ReactNode;
}) => {
  const isExpanded =
    expandedContent !== undefined && expandedContent !== null && expandedContent !== false;

  return (
    <li className={cn(isExpanded && ['rounded-group last:shadow-none', HAIRLINE])}>
      <div
        className={cn(
          'group/row relative grid min-h-16 items-center gap-x-3 rounded-group px-2 py-2',
          'transition-colors',
          !isExpanded && [HAIRLINE, '[li:last-child>&]:shadow-none'],
          selected
            ? 'bg-accent/8 hover:bg-accent/12'
            : 'hover:bg-surface-muted has-[[data-state=open]]:bg-surface-muted',
          useContext(ColumnClassesContext),
          className,
        )}
      >
        {children}
      </div>
      {expandedContent}
    </li>
  );
};

export const RowCheck = ({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) => (
  <label className="flex cursor-pointer items-center justify-center self-stretch">
    <input
      aria-label={label}
      checked={checked}
      className={cn('size-[1.125rem] cursor-pointer accent-accent', FOCUS_RING)}
      onChange={(event) => onChange(event.target.checked)}
      type="checkbox"
    />
  </label>
);

export const RowPicture = ({ children, ...rest }: Omit<ComponentProps<'div'>, 'className'>) => (
  <div
    {...rest}
    className={cn(
      'relative grid h-11 w-16 place-items-center overflow-hidden rounded-tool bg-canvas',
      'shadow-well',
    )}
  >
    {children}
  </div>
);

export const RowName = ({
  leading,
  name,
  aside,
  muted = false,
  children,
}: {
  leading?: ReactNode;
  name: string;
  aside?: ReactNode;
  muted?: boolean;
  children?: ReactNode;
}) => (
  <div className="flex min-w-0 items-center gap-3">
    {leading}
    <div className="min-w-0">
      <p className={cn('truncate text-sm font-medium', muted && 'text-foreground-muted')}>
        {name}
        {aside !== undefined && (
          <span className="ml-2 text-xs font-normal text-foreground-muted">{aside}</span>
        )}
      </p>
      {children}
    </div>
  </div>
);

export const RowLine = ({ className, children }: { className?: string; children: ReactNode }) => (
  <p className={cn('truncate text-[0.8125rem] text-foreground-muted', className)}>{children}</p>
);

export const RowCell = ({
  column,
  className,
  children,
}: {
  column: string;
  className?: string;
  children: ReactNode;
}) => (
  <p className={cn('min-w-0 truncate text-sm', className)}>
    <span className="sr-only">{column} </span>
    {children}
  </p>
);

/** Without hover the action never shows, so the row's menu must hold it too. */
export const RowActionOnHover = ({
  action,
  className,
  children,
}: {
  action: ReactNode;
  className?: string;
  children: ReactNode;
}) => (
  <div className={cn('relative min-w-0', className)}>
    <div
      className={cn(
        'transition-opacity group-hover/row:opacity-0',
        '[@media(hover:hover)]:group-has-[:focus-visible]/row:opacity-0',
        '[@media(hover:hover)]:group-has-[[data-state=open]]/row:opacity-0',
      )}
    >
      {children}
    </div>
    <div
      className={cn(
        'absolute inset-y-0 right-0 hidden items-center opacity-0 transition-opacity',
        '[@media(hover:hover)]:flex group-hover/row:opacity-100',
        'group-has-[:focus-visible]/row:opacity-100',
        'group-has-[[data-state=open]]/row:opacity-100',
      )}
    >
      {action}
    </div>
  </div>
);

export const RowAction = ({
  className,
  ...rest
}: Omit<ComponentProps<typeof Button>, 'size' | 'variant'>) => (
  <Button
    {...rest}
    className={cn('bg-surface text-[0.8125rem] font-semibold shadow-resting', className)}
    size="sm"
  />
);

/** Shown on focus-visible, not focus: a checkbox ticked with the pointer keeps the focus. */
export const RowMenu = ({ label, children }: { label: string; children: ReactNode }) => (
  <Menu
    align="end"
    className="min-w-48"
    trigger={
      <button
        aria-label={label}
        className={cn(
          'flex size-8 shrink-0 items-center justify-center justify-self-end rounded-tool',
          'text-foreground-muted transition-[opacity,color,background-color]',
          'hover:text-foreground data-[state=open]:text-foreground',
          'group-hover/row:bg-border data-[state=open]:bg-border',
          'opacity-0 group-hover/row:opacity-100 group-has-[:focus-visible]/row:opacity-100',
          'data-[state=open]:opacity-100 [@media(hover:none)]:opacity-100',
          FOCUS_RING,
        )}
        type="button"
      >
        <MoreGlyph className="size-4" />
      </button>
    }
  >
    {children}
  </Menu>
);

export const RowChoice = <Value extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: Value;
  options: readonly { value: Value; label: string }[];
  onChange?: ((value: Value) => void) | undefined;
}) => {
  const { t } = useTranslation();
  const chosenLabel = options.find((option) => option.value === value)?.label ?? value;
  const spokenLabel = t('list.valued', { label, value: chosenLabel });

  if (onChange === undefined) {
    return (
      <p className="truncate text-sm">
        <span className="sr-only">{spokenLabel}</span>
        <span aria-hidden>{chosenLabel}</span>
      </p>
    );
  }

  return (
    <Menu
      className="min-w-40"
      trigger={
        <button
          aria-label={spokenLabel}
          className={cn(
            '-ml-2.5 flex h-8 items-center gap-1.5 justify-self-start rounded-tool px-2.5 text-sm',
            'transition-colors hover:bg-border group-hover/row:bg-border',
            'data-[state=open]:bg-border',
            FOCUS_RING,
          )}
          type="button"
        >
          <span className="truncate">{chosenLabel}</span>
          <Chevron className="size-3" />
        </button>
      }
    >
      <MenuChoice label={label} value={value}>
        {options.map((option) => (
          <MenuChoiceItem
            key={option.value}
            onSelect={() => {
              if (option.value !== value) onChange(option.value);
            }}
            value={option.value}
          >
            <span className="min-w-0 flex-1 truncate">{option.label}</span>
          </MenuChoiceItem>
        ))}
      </MenuChoice>
    </Menu>
  );
};

export const ListFind = ({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) => {
  const { t } = useTranslation();

  return (
    <label className="relative block w-full text-foreground-muted sm:w-52">
      <span className="sr-only">{t('list.find')}</span>
      <svg
        aria-hidden="true"
        className="pointer-events-none absolute left-3 top-2.5 size-4"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={1.5}
        viewBox="0 0 24 24"
      >
        <circle cx="11" cy="11" r="6.5" />
        <path d="m20 20-4.4-4.4" />
      </svg>
      <input
        className={cn(
          'h-9 w-full rounded-control bg-field pl-9 pr-3 text-sm text-foreground shadow-well',
          'placeholder:text-foreground-muted',
          'focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-accent',
        )}
        onChange={(event) => onChange(event.target.value)}
        placeholder={t('list.find')}
        type="search"
        value={value}
      />
    </label>
  );
};

export const SelectionBar = ({
  count,
  onClear,
  children,
}: {
  count: number;
  onClear: () => void;
  children: ReactNode;
}) => {
  const { t } = useTranslation();
  const countId = useId();
  const countText = count > 0 ? t('list.selected', { count }) : '';

  return (
    <>
      <p className="sr-only" id={countId} role="status">
        {countText}
      </p>
      {count > 0 && (
        <div
          className={cn(
            'pointer-events-none sticky z-[var(--z-raised)] mt-6 flex justify-center',
            'bottom-[max(1.5rem,env(safe-area-inset-bottom))]',
          )}
        >
          <div
            aria-describedby={countId}
            aria-label={t('list.selection')}
            className={cn(
              'pointer-events-auto flex h-12 max-w-full animate-panel-in items-center gap-1',
              'rounded-control bg-ink pl-4 pr-2 text-sm text-ink-foreground shadow-floating',
            )}
            role="toolbar"
          >
            <span aria-hidden className="mr-2 min-w-0 truncate tabular-nums">
              {countText}
            </span>
            {children}
            <button
              aria-label={t('list.clearSelection')}
              className={cn(
                'ml-1 flex size-8 shrink-0 items-center justify-center rounded-tool',
                'transition-colors hover:bg-ink-foreground/15',
                FOCUS_RING_ON_INK,
              )}
              onClick={onClear}
              type="button"
            >
              <CrossGlyph className="size-4" />
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export const SelectionAction = ({
  danger = false,
  disabled = false,
  onClick,
  children,
}: {
  danger?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) => (
  <button
    className={cn(
      'h-8 whitespace-nowrap rounded-full px-3 text-[0.8125rem] font-semibold transition-colors',
      'hover:bg-ink-foreground/15 disabled:pointer-events-none disabled:opacity-50',
      danger && 'text-[color:color-mix(in_srgb,var(--color-danger),var(--color-ink-foreground))]',
      FOCUS_RING_ON_INK,
    )}
    disabled={disabled}
    onClick={onClick}
    type="button"
  >
    {children}
  </button>
);

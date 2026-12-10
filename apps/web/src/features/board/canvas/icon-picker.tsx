import { Button, INK_PALETTE, TextField, cn, inkColor } from '@moodynote/ui';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CustomSwatch } from './custom-swatch';
import { ICON_GROUP_KEYS, groupOf, type IconGroupKey } from './icon-groups';
import { loadIcons, toSearchable, type IconComponent } from './icon-set';

const ICON_TINTS = INK_PALETTE.filter((entry) => entry.name !== 'paper');

const NO_TINT_BACKGROUND =
  'linear-gradient(135deg, transparent 44%, var(--color-border-strong) 44%, var(--color-border-strong) 56%, transparent 56%)';

const CELL_SIZE_PX = 36;
const CELL_GAP_PX = 2;
const GROUP_HEADING_HEIGHT_PX = 24;
const GROUP_BOTTOM_SPACE_PX = 12;
const GRID_INSET_PX = 4;
const DRAW_AHEAD_PX = 480;

const railButtonClassName = (isMarked: boolean): string =>
  cn(
    'h-7 shrink-0 truncate rounded-tile px-2.5 text-left text-[0.8125rem]',
    'hover:bg-surface-muted',
    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
    isMarked && 'bg-surface-muted font-semibold',
  );

type IconEntry = { name: string; Glyph: IconComponent; terms: string; group: IconGroupKey };

type Section = {
  group: IconGroupKey;
  entries: IconEntry[];
  top: number;
  height: number;
};

export const IconPicker = ({
  currentIcon,
  color,
  onPick,
  onColor,
  onClose,
}: {
  currentIcon: string | null;
  // Null for the chrome's muted grey.
  color: string | null;
  onPick: (name: string | null) => void;
  onColor: (hex: string | null) => void;
  onClose: () => void;
}) => {
  const { t } = useTranslation();
  const [icons, setIcons] = useState<Map<string, IconComponent> | null>(null);
  const [query, setQuery] = useState('');
  const panelRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const railRef = useRef<HTMLElement>(null);
  const [gridViewport, setGridViewport] = useState({ top: 0, height: 0, width: 0 });
  const [drawn, setDrawn] = useState<{ query: string; groups: ReadonlySet<IconGroupKey> }>({
    query: '',
    groups: new Set(),
  });
  const [offsetIntoWindow, setOffsetIntoWindow] = useState({ x: 0, y: 0 });

  useLayoutEffect(() => {
    const rect = panelRef.current?.getBoundingClientRect();
    if (rect === undefined) return;

    const MARGIN = 8;
    const offsetToFit = (top: number, bottom: number, limit: number): number => {
      const down = bottom > limit - MARGIN ? limit - MARGIN - bottom : 0;
      return top + down < MARGIN ? MARGIN - top : down;
    };
    // The rect is read with the previous offset already applied.
    setOffsetIntoWindow((previous) => ({
      x: previous.x + offsetToFit(rect.left, rect.right, window.innerWidth),
      y: previous.y + offsetToFit(rect.top, rect.bottom, window.innerHeight),
    }));
  }, [icons]);

  useEffect(() => {
    let isCancelled = false;

    void loadIcons().then((loaded) => {
      if (!isCancelled) setIcons(loaded);
    });

    return () => {
      isCancelled = true;
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
      }
    };
    const onPointerDown = (event: PointerEvent) => {
      if (!(event.target instanceof Node) || panelRef.current?.contains(event.target) === true)
        return;
      onClose();
    };

    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('pointerdown', onPointerDown, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('pointerdown', onPointerDown, true);
    };
  }, [onClose]);

  // React's onWheel fires at the root, too late to stop the canvas's native wheel listener.
  useEffect(() => {
    const element = panelRef.current;
    if (element === null) return undefined;

    const onWheel = (event: WheelEvent) => event.stopPropagation();
    element.addEventListener('wheel', onWheel);
    return () => element.removeEventListener('wheel', onWheel);
  }, []);

  useLayoutEffect(() => {
    const element = gridRef.current;
    if (element === null) return undefined;

    const measure = () =>
      setGridViewport({
        top: element.scrollTop,
        height: element.clientHeight,
        width: element.clientWidth,
      });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [icons]);

  const entries = useMemo((): IconEntry[] | null => {
    if (icons === null) return null;
    return [...icons].map(([name, Glyph]) => {
      const group = groupOf(name);
      return {
        name,
        Glyph,
        group,
        terms: `${toSearchable(name)} ${t(`icon.groups.${group}`).toLowerCase()}`,
      };
    });
  }, [icons, t]);

  const columnCount = Math.max(
    1,
    Math.floor(
      (gridViewport.width - 2 * GRID_INSET_PX + CELL_GAP_PX) / (CELL_SIZE_PX + CELL_GAP_PX),
    ),
  );

  const sections = useMemo((): Section[] => {
    if (entries === null) return [];

    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const matchingEntries = entries.filter((entry) =>
      words.every((word) => entry.terms.includes(word)),
    );

    let top = 0;
    return ICON_GROUP_KEYS.flatMap((group) => {
      const groupEntries = matchingEntries.filter((entry) => entry.group === group);
      if (groupEntries.length === 0) return [];
      const rowCount = Math.ceil(groupEntries.length / columnCount);
      const height =
        GROUP_HEADING_HEIGHT_PX +
        rowCount * CELL_SIZE_PX +
        (rowCount - 1) * CELL_GAP_PX +
        GROUP_BOTTOM_SPACE_PX;
      const section = { group, entries: groupEntries, top, height };
      top += height;
      return [section];
    });
  }, [entries, query, columnCount]);

  const nearGroups = sections
    .filter(
      (section) =>
        section.top < gridViewport.top + gridViewport.height + DRAW_AHEAD_PX &&
        section.top + section.height > gridViewport.top - DRAW_AHEAD_PX,
    )
    .map((section) => section.group);
  const isSameSearch = drawn.query === query;
  if (nearGroups.some((group) => !isSameSearch || !drawn.groups.has(group))) {
    setDrawn({ query, groups: new Set([...(isSameSearch ? drawn.groups : []), ...nearGroups]) });
  }

  // At the end of the scroll the last group is active, since a short one never reaches the top.
  const lastSection = sections.at(-1);
  const contentHeight = lastSection === undefined ? 0 : lastSection.top + lastSection.height;
  const isAtEnd =
    lastSection !== undefined &&
    contentHeight > gridViewport.height + 1 &&
    gridViewport.top + gridViewport.height >= contentHeight - 1;
  let activeGroup: IconGroupKey | undefined;
  for (const section of sections) {
    if (section.top > gridViewport.top + 1) break;
    activeGroup = section.group;
  }
  if (isAtEnd) activeGroup = lastSection.group;

  useEffect(() => {
    const element = railRef.current;
    const markedButton = element?.querySelector<HTMLElement>('[aria-current]');
    if (element == null || markedButton == null) return;
    const buttonBottom = markedButton.offsetTop + markedButton.offsetHeight;
    if (markedButton.offsetTop < element.scrollTop) element.scrollTop = markedButton.offsetTop;
    else if (buttonBottom > element.scrollTop + element.clientHeight)
      element.scrollTop = buttonBottom - element.clientHeight;
  }, [activeGroup]);

  const scrollGridTo = (top: number) => {
    const element = gridRef.current;
    if (element !== null) element.scrollTop = top;
  };

  const hasScrolledToCurrent = useRef(false);
  useLayoutEffect(() => {
    if (hasScrolledToCurrent.current || sections.length === 0 || gridViewport.width === 0) return;
    hasScrolledToCurrent.current = true;
    const group = currentIcon === null ? undefined : groupOf(currentIcon);
    const section = sections.find((each) => each.group === group);
    if (section !== undefined) scrollGridTo(section.top);
  }, [sections, currentIcon, gridViewport.width]);

  return (
    <div
      aria-label={t('icon.choose')}
      className={cn(
        'flex w-[36rem] max-w-[calc(100vw-1rem)] flex-col rounded-panel bg-surface',
        'shadow-floating',
      )}
      ref={panelRef}
      role="dialog"
      style={
        offsetIntoWindow.x === 0 && offsetIntoWindow.y === 0
          ? undefined
          : { translate: `${offsetIntoWindow.x}px ${offsetIntoWindow.y}px` }
      }
    >
      <div className="px-3 pb-2 pt-3">
        <TextField
          autoFocus
          label={t('icon.search')}
          onChange={(event) => {
            setQuery(event.target.value);
            scrollGridTo(0);
          }}
          value={query}
        />
      </div>

      <div className="flex h-80 min-h-0">
        <nav
          aria-label={t('icon.groupsLabel')}
          className="relative flex w-36 shrink-0 flex-col gap-px overflow-y-auto px-2 py-0.5 max-sm:hidden"
          ref={railRef}
        >
          <button
            className={railButtonClassName(false)}
            onClick={() => {
              setQuery('');
              scrollGridTo(0);
            }}
            type="button"
          >
            {t('icon.all')}
          </button>
          {sections.map((section) => (
            <button
              aria-current={section.group === activeGroup ? 'true' : undefined}
              className={railButtonClassName(section.group === activeGroup)}
              key={section.group}
              onClick={() => scrollGridTo(section.top)}
              type="button"
            >
              {t(`icon.groups.${section.group}`)}
            </button>
          ))}
        </nav>

        <div
          className="min-w-0 flex-1 overflow-y-auto"
          data-icon-grid
          onScroll={(event) => {
            const top = event.currentTarget.scrollTop;
            setGridViewport((previous) => (previous.top === top ? previous : { ...previous, top }));
          }}
          ref={gridRef}
          style={{ paddingInline: GRID_INSET_PX }}
        >
          {entries === null ? (
            <p className="px-1 py-6 text-center text-sm text-foreground-muted">
              {t('common.loading')}
            </p>
          ) : sections.length === 0 ? (
            <p className="px-1 py-6 text-center text-sm text-foreground-muted">{t('icon.none')}</p>
          ) : (
            sections.map((section) => (
              <div
                aria-label={t(`icon.groups.${section.group}`)}
                key={section.group}
                role="group"
                style={{ height: section.height }}
              >
                <h3
                  className="truncate px-1 text-xs font-semibold text-foreground-muted"
                  style={{
                    height: GROUP_HEADING_HEIGHT_PX,
                    lineHeight: `${String(GROUP_HEADING_HEIGHT_PX - 6)}px`,
                  }}
                >
                  {t(`icon.groups.${section.group}`)}
                </h3>
                {isSameSearch && drawn.groups.has(section.group) && (
                  <div
                    className="grid"
                    style={{
                      gridTemplateColumns: `repeat(${String(columnCount)}, ${String(CELL_SIZE_PX)}px)`,
                      gap: CELL_GAP_PX,
                    }}
                  >
                    {section.entries.map(({ name, Glyph }) => (
                      <button
                        aria-label={name}
                        aria-pressed={name === currentIcon}
                        className={cn(
                          'grid place-items-center rounded-tile text-foreground-muted',
                          'hover:bg-surface-muted hover:text-foreground',
                          'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
                          name === currentIcon &&
                            'bg-surface-muted text-foreground shadow-[inset_0_0_0_1.5px_var(--color-foreground)]',
                        )}
                        key={name}
                        onClick={() => onPick(name)}
                        style={{ width: CELL_SIZE_PX, height: CELL_SIZE_PX }}
                        title={name}
                        type="button"
                      >
                        <Glyph absoluteStrokeWidth className="size-[1.125rem]" strokeWidth={1.5} />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 border-t border-border px-3 py-2.5">
        <button
          aria-label={t('icon.defaultColor')}
          aria-pressed={color === null}
          className={cn(
            'size-5 rounded-full border transition-transform hover:scale-110',
            'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
            color === null ? 'border-foreground' : 'border-border',
          )}
          onClick={() => onColor(null)}
          style={{ background: NO_TINT_BACKGROUND }}
          title={t('icon.defaultColor')}
          type="button"
        />
        {ICON_TINTS.map((entry) => (
          <button
            aria-label={t(`color.${entry.name}`)}
            aria-pressed={entry.hex === color}
            className={cn(
              'size-5 rounded-full border transition-transform hover:scale-110',
              'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
              entry.hex === color ? 'border-foreground' : 'border-border',
            )}
            key={entry.name}
            onClick={() => onColor(entry.hex)}
            style={{ background: inkColor(entry.hex) }}
            title={t(`color.${entry.name}`)}
            type="button"
          />
        ))}
        <CustomSwatch
          isSelected={color !== null && !ICON_TINTS.some((entry) => entry.hex === color)}
          current={color ?? ICON_TINTS[0]?.hex ?? '#33312c'}
          onPick={onColor}
          paint={inkColor}
        />
        <Button className="ml-auto" onClick={() => onPick(null)} size="sm" variant="ghost">
          {t('icon.clear')}
        </Button>
      </div>
    </div>
  );
};

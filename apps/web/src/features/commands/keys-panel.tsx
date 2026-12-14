import { Presence, cn } from '@moodynote/ui';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { create } from 'zustand';
import { isTypingTarget } from '../board/canvas/keys';
import { PLACE_KEYS, PLACE_NAME, TOOL_KEYS, type PlacedCard } from '../board/canvas/tool-tile';
import { KEYS, isApple, keyCaps, type Keys } from './keys';

export const useKeysPanel = create<{ open: boolean; setOpen: (open: boolean) => void }>(
  (setState) => ({
    open: false,
    setOpen: (open) => setState({ open }),
  }),
);

export const KeyCaps = ({ keys }: { keys: Keys }) => {
  const { t } = useTranslation();
  return (
    <span className="flex shrink-0 items-center gap-1">
      {keyCaps(keys, isApple()).map((cap, index) =>
        cap === 'drag' ? (
          <span className="text-xs text-foreground-muted" key={index}>
            {t('keys.drag')}
          </span>
        ) : (
          <kbd
            className={cn(
              'min-w-5 rounded-[0.3125rem] border border-border px-1 text-center font-sans',
              'text-[11px] leading-[1.125rem] text-foreground-muted',
            )}
            key={index}
          >
            {cap}
          </kbd>
        ),
      )}
    </span>
  );
};

type Section = { title: string; rows: { label: string; keys: Keys }[] };

export const KeysPanel = () => {
  const { t } = useTranslation();
  const isOpen = useKeysPanel((state) => state.open);
  const setOpen = useKeysPanel((state) => state.setOpen);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const isShown = useKeysPanel.getState().open;
      const isQuestionMark = event.key === '?' && !event.ctrlKey && !event.metaKey && !event.altKey;
      if (isQuestionMark && !isTypingTarget(event.target)) {
        event.preventDefault();
        setOpen(!isShown);
        return;
      }
      if (isShown && event.key === 'Escape') {
        event.stopPropagation();
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [setOpen]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onPress = (event: PointerEvent) => {
      if (panel.current?.contains(event.target as Node | null) === true) return;
      setOpen(false);
    };
    document.addEventListener('pointerdown', onPress, true);
    // Waits for a closing menu to hand the focus back to its trigger.
    const focusTimer = window.setTimeout(() => panel.current?.focus(), 0);
    return () => {
      document.removeEventListener('pointerdown', onPress, true);
      window.clearTimeout(focusTimer);
    };
  }, [isOpen, setOpen]);

  const columns: Section[][] = [
    [
      {
        title: t('keys.everywhere'),
        rows: [
          { label: t('keys.palette'), keys: KEYS.palette },
          { label: t('keys.title'), keys: KEYS.keys },
        ],
      },
      {
        title: t('keys.onBoard'),
        rows: [
          ...(Object.keys(PLACE_KEYS) as PlacedCard[]).map((card) => ({
            label: t(PLACE_NAME[card]),
            keys: [PLACE_KEYS[card].toUpperCase()],
          })),
          { label: t('keys.pan'), keys: KEYS.pan },
          { label: t('board.zoomIn'), keys: KEYS.zoomIn },
          { label: t('board.zoomOut'), keys: KEYS.zoomOut },
          { label: t('board.zoomReset'), keys: KEYS.zoomReset },
          { label: t('board.zoomFit'), keys: KEYS.zoomFit },
        ],
      },
    ],
    [
      {
        title: t('keys.cards'),
        rows: [
          { label: t('canvas.undo'), keys: KEYS.undo },
          { label: t('canvas.redo'), keys: KEYS.redo },
          { label: t('commands.selectAll'), keys: KEYS.selectAll },
          { label: t('commands.duplicate'), keys: KEYS.duplicate },
          { label: t('keys.copy'), keys: KEYS.copy },
          { label: t('keys.paste'), keys: KEYS.paste },
          { label: t('common.delete'), keys: KEYS.delete },
          { label: t('keys.deselect'), keys: KEYS.deselect },
          { label: t('keys.noteRight'), keys: KEYS.noteRight },
          { label: t('keys.noteToward'), keys: KEYS.noteToward },
        ],
      },
    ],
    [
      {
        title: t('keys.tools'),
        rows: (Object.keys(TOOL_KEYS) as (keyof typeof TOOL_KEYS)[]).map((tool) => ({
          label: t(`canvas.tool.${tool}`),
          keys: [TOOL_KEYS[tool].toUpperCase()],
        })),
      },
    ],
  ];

  return (
    <Presence present={isOpen}>
      {isOpen && (
        <div
          aria-label={t('keys.title')}
          className={cn(
            'fixed left-1/2 top-16 z-[var(--z-chrome)] max-h-[min(85vh,44rem)] w-[min(60rem,calc(100vw-2rem))]',
            '-translate-x-1/2 animate-panel-in overflow-y-auto rounded-panel bg-surface px-6 py-5 shadow-floating',
            'outline-none group-data-[state=closed]/presence:animate-panel-out',
          )}
          data-keys-panel
          ref={panel}
          role="dialog"
          tabIndex={-1}
        >
          <h2 className="font-display text-xl">{t('keys.title')}</h2>
          <div className="mt-4 grid gap-x-10 sm:grid-cols-2 lg:grid-cols-3">
            {columns.map((sections) => (
              <div key={sections[0]?.title}>
                {sections.map((section) => (
                  <section className="mb-5" key={section.title}>
                    <h3 className="py-1 text-xs uppercase tracking-wide text-foreground-muted">
                      {section.title}
                    </h3>
                    <dl>
                      {section.rows.map((row) => (
                        <div
                          className="flex items-center justify-between gap-4 py-1"
                          key={row.label}
                        >
                          <dt className="text-sm">{row.label}</dt>
                          <dd>
                            <KeyCaps keys={row.keys} />
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </section>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}
    </Presence>
  );
};

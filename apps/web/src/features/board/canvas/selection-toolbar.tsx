import type { ElementId } from '@moodynote/shared-types';
import { Button, NOTE_PALETTE, cn, paperBackground } from '@moodynote/ui';
import { lazy, Suspense, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ExportMenu, ExportSpinner, useExportRun } from '../../export/export-menu';
import type { ExportFormat } from '../../export/save';
import { ALIGNMENTS, DISTRIBUTIONS, type Alignment, type Distribution } from './arrange';
import { AlignGlyph, DistributeGlyph } from './arrange-glyph';
import { ArrowSettings } from './arrow-settings';
import { useBoardIcon, type BoardFace } from '../board-icon';
import { arrowStyle, type Arrow, type ArrowStyle } from './arrows';
import { containerIcon } from './containers';
import { CustomSwatch } from './custom-swatch';
import { elementColor, noteVariant, type CanvasElement } from './elements';
import { DEFAULT_FRAME_COLOR, readFrame } from './frames';
import type { Rect, Viewport } from './geometry';
import { IconGlyph } from './icon-glyph';
import { InkSwatches } from './ink-swatches';
import { outlineBox } from './selection';
import { TagEditor } from '../tag-editor';
import { stampInk } from './stickers';
import { DEFAULT_SWATCH_COLOR, SWATCH_MAX, readSwatch } from './swatches';
import { usePanelPlacement } from './use-panel-placement';

const IconPicker = lazy(async () => ({ default: (await import('./icon-picker')).IconPicker }));

const NOTE_VARIANTS = ['flat', 'sticky', 'checklist'] as const;

const MIN_DISTRIBUTABLE_COUNT = 3;

const wordButton = cn(
  'whitespace-nowrap rounded-full px-2.5 py-1 text-xs text-foreground-muted transition-colors hover:text-foreground',
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
);

export const SelectionToolbar = ({
  element,
  arrow,
  viewport,
  isPickingIcon,
  boardTitle,
  boardFace,
  isBoardGone,
  onColor,
  onVariant,
  onRaise,
  onLower,
  onDelete,
  onIcon,
  onIconColor,
  onLabel,
  onPickIcon,
  onRename,
  onDeleteBoard,
  onArrowStyle,
  onLock,
  onComment,
  onExtract,
  onExport,
  onTemplate,
  onSwatch,
  tags,
  tagSuggestions,
  onTags,
}: {
  element: CanvasElement;
  arrow: Arrow | null;
  viewport: Viewport;
  isPickingIcon: boolean;
  boardTitle: string | null;
  boardFace: BoardFace | null;
  isBoardGone: boolean;
  onColor: (id: ElementId, hex: string) => void;
  onVariant: (id: ElementId, variant: (typeof NOTE_VARIANTS)[number]) => void;
  onRaise: (id: ElementId) => void;
  onLower: (id: ElementId) => void;
  onDelete: (id: ElementId) => void;
  onIcon: (icon: string | null) => void;
  onIconColor: (hex: string | null) => void;
  onLabel: () => void;
  onPickIcon: (id: ElementId | null) => void;
  onRename: (title: string) => void;
  onDeleteBoard: () => void;
  onArrowStyle: (id: ElementId, patch: Partial<ArrowStyle>) => void;
  onLock: (id: ElementId, locked: boolean) => void;
  onComment?: () => void;
  onExtract?: () => void;
  onExport?: (format: ExportFormat) => Promise<void>;
  onTemplate?: (() => void) | undefined;
  onSwatch: (id: ElementId, colors: string[]) => void;
  /** Null where there are no tags to change, as on a connector. */
  tags: readonly string[] | null;
  tagSuggestions: readonly string[];
  onTags: (tags: string[]) => void;
}) => {
  const { t } = useTranslation();
  const isNote = element.type === 'note';
  const isFrame = element.type === 'frame';
  const isContainer = element.type === 'container';
  const swatch = readSwatch(element);
  const ink = stampInk(element);
  const isLivePortal = isContainer && !isBoardGone;
  const currentColor = isFrame
    ? (readFrame(element)?.color ?? DEFAULT_FRAME_COLOR)
    : elementColor(element);
  const variant = noteVariant(element);
  const boardIcon = useBoardIcon(boardFace?.icon ?? containerIcon(element), boardTitle);
  const [renaming, setRenaming] = useState(false);
  const [tagging, setTagging] = useState(false);
  const anchorBox = outlineBox(element, viewport);
  const [panelRef, panelStyle] = usePanelPlacement(anchorBox);
  const flippedBelow = typeof panelStyle.top === 'number' && panelStyle.top > anchorBox.top;

  if (element.locked) {
    return (
      <div
        className={cn(
          'pointer-events-auto absolute z-[var(--z-raised)] flex max-w-[calc(100%-16px)] flex-wrap items-center',
          'gap-1 rounded-panel bg-surface p-1 shadow-floating',
          'animate-toolbar-in group-data-[state=closed]/presence:animate-toolbar-out',
        )}
        ref={panelRef}
        style={panelStyle}
      >
        {onComment !== undefined && (
          <button className={wordButton} onClick={onComment} type="button">
            {t('comment.action')}
          </button>
        )}
        <button className={wordButton} onClick={() => onLock(element.id, false)} type="button">
          {t('canvas.unlock')}
        </button>
      </div>
    );
  }

  return (
    <div
      className={cn(
        'pointer-events-auto absolute z-[var(--z-raised)] flex max-w-[calc(100%-16px)] flex-col',
        'gap-1 rounded-panel bg-surface p-1 shadow-floating',
        'animate-toolbar-in group-data-[state=closed]/presence:animate-toolbar-out',
      )}
      ref={panelRef}
      style={panelStyle}
    >
      {arrow !== null && (
        <ArrowSettings
          onChange={(patch) => onArrowStyle(element.id, patch)}
          pickerOpensDown={flippedBelow}
          style={arrowStyle(arrow)}
        />
      )}

      <div className="flex flex-wrap items-center gap-1">
        {(isNote || isFrame) && (
          <>
            <div className="flex items-center gap-0.5 pr-1">
              {NOTE_PALETTE.map((entry) => (
                <button
                  aria-label={t(`color.${entry.name}`)}
                  aria-pressed={entry.hex === currentColor}
                  className={cn(
                    'size-5 rounded-full border transition-transform hover:scale-110',
                    entry.hex === currentColor ? 'border-foreground' : 'border-border',
                  )}
                  key={entry.name}
                  onClick={() => onColor(element.id, entry.hex)}
                  style={{ background: paperBackground(entry.hex) }}
                  type="button"
                />
              ))}
              <CustomSwatch
                isSelected={!NOTE_PALETTE.some((entry) => entry.hex === currentColor)}
                current={currentColor}
                onPick={(hex) => onColor(element.id, hex)}
                openDown={flippedBelow}
                paint={paperBackground}
              />
            </div>

            <span aria-hidden className="h-5 w-px bg-border" />
          </>
        )}

        {ink !== null && (
          <>
            <div className="flex items-center gap-0.5 pr-1">
              <InkSwatches
                current={ink}
                onPick={(hex) => onColor(element.id, hex)}
                pickerOpensDown={flippedBelow}
              />
            </div>

            <span aria-hidden className="h-5 w-px bg-border" />
          </>
        )}

        {swatch !== null && (
          <>
            <div className="flex items-center gap-0.5 pr-1">
              {swatch.colors.map((hex, index) => (
                <CustomSwatch
                  isSelected
                  current={hex}
                  // Keyed by position: a colour in the key would remount the open picker on every pick.
                  key={index}
                  onPick={(next) =>
                    onSwatch(
                      element.id,
                      swatch.colors.map((color, colorIndex) =>
                        colorIndex === index ? next : color,
                      ),
                    )
                  }
                  openDown={flippedBelow}
                  paint={(color) => color}
                />
              ))}
            </div>
            <button
              aria-label={t('swatch.add')}
              className={wordButton}
              disabled={swatch.colors.length >= SWATCH_MAX}
              onClick={() =>
                onSwatch(element.id, [
                  ...swatch.colors,
                  swatch.colors.at(-1) ?? DEFAULT_SWATCH_COLOR,
                ])
              }
              type="button"
            >
              +
            </button>
            <button
              aria-label={t('swatch.remove')}
              className={wordButton}
              disabled={swatch.colors.length <= 1}
              onClick={() => onSwatch(element.id, swatch.colors.slice(0, -1))}
              type="button"
            >
              −
            </button>

            <span aria-hidden className="h-5 w-px bg-border" />
          </>
        )}

        {tags !== null && (
          <>
            <button
              aria-pressed={tagging}
              className={cn(wordButton, tagging && 'bg-accent/15 text-accent hover:text-accent')}
              onClick={() => setTagging((open) => !open)}
              type="button"
            >
              {tags.length === 0 ? t('tags.edit') : t('tags.count', { count: tags.length })}
            </button>

            <span aria-hidden className="h-5 w-px bg-border" />
          </>
        )}

        {onExtract !== undefined && (
          <>
            <button className={wordButton} onClick={onExtract} type="button">
              {t('swatch.extract')}
            </button>

            <span aria-hidden className="h-5 w-px bg-border" />
          </>
        )}

        {onExport !== undefined && (
          <>
            <FrameExport onExport={onExport} onTemplate={onTemplate} />
            <span aria-hidden className="h-5 w-px bg-border" />
          </>
        )}

        {isNote && (
          <>
            {NOTE_VARIANTS.map((option) => (
              <button
                aria-pressed={option === variant}
                className={cn(
                  wordButton,
                  option === variant && 'bg-accent/15 text-accent hover:text-accent',
                )}
                key={option}
                onClick={() => onVariant(element.id, option)}
                type="button"
              >
                {t(`note.variant.${option}`)}
              </button>
            ))}

            <span aria-hidden className="h-5 w-px bg-border" />
          </>
        )}

        {isLivePortal && (
          <>
            <button
              className={wordButton}
              onClick={() => setRenaming((value) => !value)}
              type="button"
            >
              {t('board.rename')}
            </button>

            {renaming && (
              <RenameField
                current={boardTitle ?? ''}
                onCancel={() => setRenaming(false)}
                onSubmit={(title) => {
                  onRename(title);
                  setRenaming(false);
                }}
              />
            )}

            <button
              aria-expanded={isPickingIcon}
              className={cn(
                'flex items-center gap-1.5',
                wordButton,
                isPickingIcon && 'bg-accent/15 text-accent hover:text-accent',
              )}
              onClick={() => onPickIcon(isPickingIcon ? null : element.id)}
              type="button"
            >
              <IconGlyph className="size-4" name={boardIcon} tint={boardFace?.color} />
              {t('icon.choose')}
            </button>

            <span aria-hidden className="h-5 w-px bg-border" />

            {isPickingIcon && (
              <div className="absolute left-1/2 top-full mt-2 -translate-x-1/2">
                <Suspense fallback={null}>
                  <IconPicker
                    color={boardFace?.color ?? null}
                    currentIcon={boardFace?.icon ?? null}
                    onClose={() => onPickIcon(null)}
                    onColor={onIconColor}
                    onPick={(name) => {
                      onIcon(name);
                      onPickIcon(null);
                    }}
                  />
                </Suspense>
              </div>
            )}
          </>
        )}

        {arrow !== null && (
          <>
            <button className={wordButton} onClick={onLabel} type="button">
              {t('canvas.label')}
            </button>
            <span aria-hidden className="h-5 w-px bg-border" />
          </>
        )}

        {onComment !== undefined && (
          <>
            <button className={wordButton} onClick={onComment} type="button">
              {t('comment.action')}
            </button>
            <span aria-hidden className="h-5 w-px bg-border" />
          </>
        )}

        <button className={wordButton} onClick={() => onRaise(element.id)} type="button">
          {t('canvas.bringToFront')}
        </button>

        <button className={wordButton} onClick={() => onLower(element.id)} type="button">
          {t('canvas.sendToBack')}
        </button>

        <button className={wordButton} onClick={() => onLock(element.id, true)} type="button">
          {t('canvas.lock')}
        </button>

        <button
          className={cn(wordButton, 'hover:text-danger')}
          onClick={() => onDelete(element.id)}
          type="button"
        >
          {isContainer ? t('board.removePortal') : t('common.delete')}
        </button>

        {isLivePortal && (
          <button
            className={cn(wordButton, 'hover:text-danger')}
            onClick={onDeleteBoard}
            type="button"
          >
            {t('board.deleteBoard')}
          </button>
        )}
      </div>

      {tagging && tags !== null && (
        <TagEditor onChange={onTags} suggestions={tagSuggestions} tags={tags} />
      )}
    </div>
  );
};

const FrameExport = ({
  onExport,
  onTemplate,
}: {
  onExport: (format: ExportFormat) => Promise<void>;
  onTemplate: (() => void) | undefined;
}) => {
  const { t } = useTranslation();
  const { working, start } = useExportRun(onExport);
  return (
    <ExportMenu
      align="center"
      onExport={start}
      onTemplate={onTemplate}
      trigger={
        <button
          aria-busy={working}
          className={cn('flex items-center gap-1.5', wordButton)}
          type="button"
        >
          {working && <ExportSpinner className="size-3.5" />}
          {t('export.title')}
        </button>
      }
    />
  );
};

export const CommentToolbar = ({
  element,
  viewport,
  onComment,
}: {
  element: CanvasElement;
  viewport: Viewport;
  onComment: () => void;
}) => {
  const { t } = useTranslation();
  const [panelRef, panelStyle] = usePanelPlacement(outlineBox(element, viewport));

  return (
    <div
      className={cn(
        'pointer-events-auto absolute z-[var(--z-raised)] flex max-w-[calc(100%-16px)] flex-wrap items-center',
        'gap-1 rounded-panel bg-surface p-1 shadow-floating',
        'animate-toolbar-in group-data-[state=closed]/presence:animate-toolbar-out',
      )}
      ref={panelRef}
      style={panelStyle}
    >
      <button className={wordButton} onClick={onComment} type="button">
        {t('comment.action')}
      </button>
    </div>
  );
};

export const GroupToolbar = ({
  box,
  count,
  lockedCount,
  viewport,
  onAlign,
  onDistribute,
  onRaise,
  onLower,
  onDelete,
  onLock,
  onUnlock,
}: {
  /** In board coordinates. */
  box: Rect;
  count: number;
  lockedCount: number;
  viewport: Viewport;
  onAlign: (how: Alignment) => void;
  onDistribute: (along: Distribution) => void;
  onRaise: () => void;
  onLower: () => void;
  onDelete: () => void;
  onLock: () => void;
  onUnlock: () => void;
}) => {
  const { t } = useTranslation();
  const [panelRef, panelStyle] = usePanelPlacement(outlineBox(box, viewport));

  return (
    <div
      className={cn(
        'pointer-events-auto absolute z-[var(--z-raised)] flex max-w-[calc(100%-16px)] flex-wrap items-center',
        'gap-1 rounded-panel bg-surface p-1 shadow-floating',
        'animate-toolbar-in group-data-[state=closed]/presence:animate-toolbar-out',
      )}
      ref={panelRef}
      style={panelStyle}
    >
      <span className="px-2 text-xs text-foreground-muted">{t('canvas.selected', { count })}</span>

      <span aria-hidden className="h-5 w-px bg-border" />

      {ALIGNMENTS.map((alignment) => (
        <Button
          aria-label={t(`canvas.align.${alignment}`)}
          key={alignment}
          onClick={() => onAlign(alignment)}
          size="icon-sm"
          title={t(`canvas.align.${alignment}`)}
          variant="tool"
        >
          <AlignGlyph alignment={alignment} />
        </Button>
      ))}

      <span aria-hidden className="h-5 w-px bg-border" />

      {DISTRIBUTIONS.map((along) => (
        <Button
          aria-label={t(`canvas.distribute.${along}`)}
          disabled={count < MIN_DISTRIBUTABLE_COUNT}
          key={along}
          onClick={() => onDistribute(along)}
          size="icon-sm"
          title={t(`canvas.distribute.${along}`)}
          variant="tool"
        >
          <DistributeGlyph along={along} />
        </Button>
      ))}

      <span aria-hidden className="h-5 w-px bg-border" />

      <button className={wordButton} onClick={onRaise} type="button">
        {t('canvas.bringToFront')}
      </button>
      <button className={wordButton} onClick={onLower} type="button">
        {t('canvas.sendToBack')}
      </button>
      {count - lockedCount > 0 && (
        <button className={wordButton} onClick={onLock} type="button">
          {t('canvas.lock')}
        </button>
      )}
      {lockedCount > 0 && (
        <button className={wordButton} onClick={onUnlock} type="button">
          {t('canvas.unlock')}
        </button>
      )}
      <button className={cn(wordButton, 'hover:text-danger')} onClick={onDelete} type="button">
        {t('common.delete')}
      </button>
    </div>
  );
};

export const GroupOutline = ({ box, viewport }: { box: Rect; viewport: Viewport }) => (
  <div
    className="pointer-events-none absolute rounded-card border border-dashed border-accent"
    style={outlineBox(box, viewport)}
  />
);

const RenameField = ({
  current,
  onSubmit,
  onCancel,
}: {
  current: string;
  onSubmit: (title: string) => void;
  onCancel: () => void;
}) => {
  const { t } = useTranslation();
  const [title, setTitle] = useState(current);

  return (
    <form
      className="flex items-center gap-1"
      onSubmit={(event) => {
        event.preventDefault();
        const next = title.trim();
        if (next !== '' && next !== current) onSubmit(next);
        else onCancel();
      }}
    >
      <input
        aria-label={t('board.newTitle')}
        autoFocus
        className="h-7 w-40 rounded-full bg-field px-3 text-xs shadow-well"
        onChange={(event) => setTitle(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== 'Escape') return;
          event.stopPropagation();
          onCancel();
        }}
        value={title}
      />
      <Button size="sm" type="submit" variant="secondary">
        {t('common.save')}
      </Button>
    </form>
  );
};

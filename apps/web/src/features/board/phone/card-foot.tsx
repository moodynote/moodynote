import { Sheet, cn, inkColor, paperBackground } from '@moodynote/ui';
import { lazy, Suspense, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ExportGlyph, ExportMenu, ExportSpinner, useExportRun } from '../../export/export-menu';
import { useBoardIcon } from '../board-icon';
import { ALIGNMENTS, DISTRIBUTIONS } from '../canvas/arrange';
import { AlignGlyph, DistributeGlyph } from '../canvas/arrange-glyph';
import { ArrowSettings } from '../canvas/arrow-settings';
import { arrowStyle } from '../canvas/arrows';
import { containerIcon } from '../canvas/containers';
import { elementColor, noteVariant, type CanvasElement } from '../canvas/elements';
import { DEFAULT_FRAME_COLOR, readFrame } from '../canvas/frames';
import { IconGlyph } from '../canvas/icon-glyph';
import { InkSwatches, PaperSwatches } from '../canvas/palette-swatches';
import {
  MIN_DISTRIBUTABLE_COUNT,
  NOTE_VARIANTS,
  RenameField,
  type CardActions,
  type GroupActions,
} from '../canvas/selection-toolbar';
import { stampInk } from '../canvas/stickers';
import { SwatchColors } from '../canvas/swatch-colors';
import { readSwatch } from '../canvas/swatches';
import { Glyph, PLACE_GLYPH } from '../canvas/tool-tile';
import { TagEditor } from '../tag-editor';
import { TrashGlyph } from '../trash-button';
import { FootBar, FootSlot, FootTray, MORE_GLYPH, SheetTile, SheetTiles } from './foot';
import { leaveSheet } from './leave-sheet';

const IconPicker = lazy(async () => ({
  default: (await import('../canvas/icon-picker')).IconPicker,
}));

const COMMENT_GLYPH = (
  <Glyph>
    <path d="M20 11.5a7.5 7.5 0 0 1-11 6.6L4.5 19.5l1.4-4.3A7.5 7.5 0 1 1 20 11.5z" />
  </Glyph>
);
const STYLE_GLYPH = (
  <Glyph>
    <path d="M4 6.5h2M4 12h2M4 17.5h2M9.5 6.5H20M9.5 12H20M9.5 17.5H16" />
  </Glyph>
);
const PENCIL_GLYPH = (
  <Glyph>
    <path d="m5 19 1-4L16.5 4.5l3 3L9 18z" />
  </Glyph>
);
const LABEL_GLYPH = (
  <Glyph>
    <path d="M5.5 7.5V5h13v2.5M12 5v14M9.5 19h5" />
  </Glyph>
);
const TAG_GLYPH = (
  <Glyph>
    <path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H12l8 8-8 8-8-8z" />
    <path d="M8.5 8.5h.01" />
  </Glyph>
);
const FRONT_GLYPH = (
  <Glyph>
    <rect fill="currentColor" height="11" rx="1.5" width="11" x="4" y="4" />
    <path d="M18.5 9.5a1.5 1.5 0 0 1 1.5 1.5v7.5a1.5 1.5 0 0 1-1.5 1.5H11a1.5 1.5 0 0 1-1.5-1.5" />
  </Glyph>
);
const BACK_GLYPH = (
  <Glyph>
    <rect height="11" rx="1.5" width="11" x="4" y="4" />
    <path
      d="M18.5 9.5a1.5 1.5 0 0 1 1.5 1.5v7.5a1.5 1.5 0 0 1-1.5 1.5H11a1.5 1.5 0 0 1-1.5-1.5h7a2 2 0 0 0 2-2z"
      fill="currentColor"
    />
  </Glyph>
);
const LOCK_GLYPH = (
  <Glyph>
    <rect height="9" rx="2" width="14" x="5" y="11" />
    <path d="M8 11V8a4 4 0 0 1 8 0v3" />
  </Glyph>
);
const UNLOCK_GLYPH = (
  <Glyph>
    <rect height="9" rx="2" width="14" x="5" y="11" />
    <path d="M8 11V8a4 4 0 0 1 7.6-1.7" />
  </Glyph>
);

const ColorDot = ({ background, isOpen }: { background: string; isOpen: boolean }) => (
  <span
    aria-hidden
    className={cn(
      'size-6.5 rounded-full border-2',
      isOpen ? 'border-accent' : 'border-border-strong',
    )}
    style={{ background }}
  />
);

const trayChoiceClasses = cn(
  'h-11 min-w-0 flex-1 truncate rounded-control px-1 text-body font-medium transition-colors',
  'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent',
);

const SWATCHES_CLASSES = 'flex items-center justify-between px-1.5 py-2';

const paperOf = (element: CanvasElement): string | null => {
  if (element.type === 'note') return elementColor(element);
  if (element.type === 'frame') return readFrame(element)?.color ?? DEFAULT_FRAME_COLOR;

  return null;
};

type Tray = 'color' | 'style' | 'tags' | 'rename';

/** The actions of the chosen card, in the place of the tools. */
export const CardFoot = ({
  element,
  arrow,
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
}: CardActions) => {
  const { t } = useTranslation();
  const isNote = element.type === 'note';
  const isBoardCard = element.type === 'container';
  const isLiveBoard = isBoardCard && !isBoardGone;
  const paper = paperOf(element);
  const ink = stampInk(element);
  const swatch = readSwatch(element);
  const hasColors = paper !== null || ink !== null || swatch !== null;
  const boardIcon = useBoardIcon(boardFace?.icon ?? containerIcon(element), boardTitle);
  const [tray, setTray] = useState<Tray | null>(hasColors ? 'color' : null);
  const [isMoreOpen, setMoreOpen] = useState(false);

  const barLabel = t('canvas.selected', { count: 1 });
  const commentSlot = onComment !== undefined && <CommentSlot onComment={onComment} />;
  const opens = (which: Tray) => ({
    'aria-expanded': tray === which,
    onClick: () => setTray(tray === which ? null : which),
    selected: tray === which,
  });

  if (element.locked) {
    return (
      <FootBar label={barLabel}>
        {commentSlot}
        <FootSlot
          glyph={UNLOCK_GLYPH}
          label={t('canvas.unlock')}
          onClick={() => onLock(element.id, false)}
        />
      </FootBar>
    );
  }

  if (isPickingIcon) {
    return (
      <div className="pointer-events-auto">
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
    );
  }

  const moreActions: { label: string; glyph: ReactNode; isDanger?: boolean; run: () => void }[] = [
    ...(onExtract === undefined
      ? []
      : [{ label: t('swatch.extract'), glyph: PLACE_GLYPH.swatch, run: onExtract }]),
    ...(tags === null
      ? []
      : [{ label: t('tags.edit'), glyph: TAG_GLYPH, run: () => setTray('tags') }]),
    { label: t('canvas.bringToFront'), glyph: FRONT_GLYPH, run: () => onRaise(element.id) },
    { label: t('canvas.sendToBack'), glyph: BACK_GLYPH, run: () => onLower(element.id) },
    { label: t('canvas.lock'), glyph: LOCK_GLYPH, run: () => onLock(element.id, true) },
    ...(isLiveBoard
      ? [
          {
            label: t('board.deleteBoard'),
            glyph: <TrashGlyph />,
            isDanger: true,
            run: onDeleteBoard,
          },
        ]
      : []),
  ];

  return (
    <>
      {tray !== null && (
        <FootTray>
          {tray === 'color' && paper !== null && (
            <div className={SWATCHES_CLASSES}>
              <PaperSwatches current={paper} onPick={(hex) => onColor(element.id, hex)} />
            </div>
          )}
          {tray === 'color' && ink !== null && (
            <div className={SWATCHES_CLASSES}>
              <InkSwatches current={ink} onPick={(hex) => onColor(element.id, hex)} />
            </div>
          )}
          {tray === 'color' && swatch !== null && (
            <div className="flex items-center">
              <SwatchColors
                colors={swatch.colors}
                onChange={(colors) => onSwatch(element.id, colors)}
              />
            </div>
          )}
          {tray === 'style' && arrow !== null && (
            <ArrowSettings
              onChange={(patch) => onArrowStyle(element.id, patch)}
              style={arrowStyle(arrow)}
            />
          )}
          {tray === 'style' && isNote && (
            <div className="flex gap-1">
              {NOTE_VARIANTS.map((variant) => {
                const isCurrent = variant === noteVariant(element);

                return (
                  <button
                    aria-pressed={isCurrent}
                    className={cn(trayChoiceClasses, isCurrent && 'bg-accent/15 text-accent')}
                    key={variant}
                    onClick={() => onVariant(element.id, variant)}
                    type="button"
                  >
                    {t(`note.variant.${variant}`)}
                  </button>
                );
              })}
            </div>
          )}
          {tray === 'tags' && tags !== null && (
            <TagEditor onChange={onTags} suggestions={tagSuggestions} tags={tags} />
          )}
          {tray === 'rename' && (
            <RenameField
              current={boardTitle ?? ''}
              onCancel={() => setTray(null)}
              onSubmit={(title) => {
                onRename(title);
                setTray(null);
              }}
            />
          )}
        </FootTray>
      )}

      <FootBar label={barLabel}>
        {hasColors && (
          <FootSlot
            {...opens('color')}
            glyph={
              swatch !== null ? (
                PLACE_GLYPH.swatch
              ) : (
                <ColorDot
                  background={paper === null ? inkColor(ink ?? '') : paperBackground(paper)}
                  isOpen={tray === 'color'}
                />
              )
            }
            label={t(swatch === null ? 'foot.color' : 'foot.colors')}
          />
        )}
        {(isNote || arrow !== null) && (
          <FootSlot {...opens('style')} glyph={STYLE_GLYPH} label={t('foot.style')} />
        )}
        {arrow !== null && (
          <FootSlot glyph={LABEL_GLYPH} label={t('canvas.label')} onClick={onLabel} />
        )}
        {isLiveBoard && (
          <>
            <FootSlot {...opens('rename')} glyph={PENCIL_GLYPH} label={t('board.rename')} />
            <FootSlot
              aria-haspopup="dialog"
              glyph={<IconGlyph name={boardIcon} tint={boardFace?.color} />}
              label={t('icon.choose')}
              onClick={() => onPickIcon(element.id)}
            />
          </>
        )}
        {onExport !== undefined && <ExportSlot onExport={onExport} onTemplate={onTemplate} />}
        {commentSlot}
        <FootSlot
          danger
          glyph={<TrashGlyph />}
          label={t(isBoardCard ? 'common.remove' : 'common.delete')}
          name={t(isBoardCard ? 'board.removePortal' : 'common.delete')}
          onClick={() => onDelete(element.id)}
        />
        <FootSlot
          aria-expanded={isMoreOpen}
          aria-haspopup="dialog"
          glyph={MORE_GLYPH}
          label={t('foot.more')}
          onClick={() => setMoreOpen(true)}
        />
      </FootBar>

      <Sheet
        closeLabel={t('common.close')}
        label={t('foot.more')}
        onClose={() => setMoreOpen(false)}
        open={isMoreOpen}
      >
        <SheetTiles>
          {moreActions.map(({ label, glyph, isDanger, run }) => (
            <SheetTile
              className={cn(isDanger === true && 'text-danger')}
              glyph={glyph}
              key={label}
              label={label}
              onClick={() => {
                leaveSheet(() => setMoreOpen(false));
                run();
              }}
            />
          ))}
        </SheetTiles>
      </Sheet>
    </>
  );
};

const CommentSlot = ({ onComment }: { onComment: () => void }) => {
  const { t } = useTranslation();

  return <FootSlot glyph={COMMENT_GLYPH} label={t('comment.action')} onClick={onComment} />;
};

const ExportSlot = ({
  onExport,
  onTemplate,
}: {
  onExport: NonNullable<CardActions['onExport']>;
  onTemplate: CardActions['onTemplate'];
}) => {
  const { t } = useTranslation();
  const { working, start } = useExportRun(onExport);

  return (
    <ExportMenu
      align="center"
      onExport={start}
      onTemplate={onTemplate}
      trigger={
        <FootSlot
          aria-busy={working}
          glyph={working ? <ExportSpinner /> : <ExportGlyph />}
          label={t('export.title')}
        />
      }
    />
  );
};

/** What a reader who may comment can do with the chosen card. */
export const CommentFoot = ({ onComment }: { onComment: () => void }) => {
  const { t } = useTranslation();

  return (
    <FootBar label={t('canvas.selected', { count: 1 })}>
      <CommentSlot onComment={onComment} />
    </FootBar>
  );
};

/** The actions of several chosen cards, in the place of the tools. */
export const GroupFoot = ({
  count,
  lockedCount,
  onAlign,
  onDistribute,
  onRaise,
  onLower,
  onDelete,
  onLock,
  onUnlock,
}: GroupActions) => {
  const { t } = useTranslation();
  const [isAligning, setAligning] = useState(false);

  return (
    <>
      {isAligning && (
        <FootTray>
          <div className="flex">
            {ALIGNMENTS.map((alignment) => (
              <ArrangeButton
                glyph={<AlignGlyph alignment={alignment} />}
                key={alignment}
                label={t(`canvas.align.${alignment}`)}
                onClick={() => onAlign(alignment)}
              />
            ))}
            {DISTRIBUTIONS.map((along) => (
              <ArrangeButton
                disabled={count < MIN_DISTRIBUTABLE_COUNT}
                glyph={<DistributeGlyph along={along} />}
                key={along}
                label={t(`canvas.distribute.${along}`)}
                onClick={() => onDistribute(along)}
              />
            ))}
          </div>
        </FootTray>
      )}

      <FootBar label={t('canvas.selected', { count })}>
        <FootSlot
          aria-expanded={isAligning}
          glyph={<AlignGlyph alignment="left" />}
          label={t('foot.align')}
          onClick={() => setAligning(!isAligning)}
          selected={isAligning}
        />
        <FootSlot glyph={FRONT_GLYPH} label={t('canvas.bringToFront')} onClick={onRaise} />
        <FootSlot glyph={BACK_GLYPH} label={t('canvas.sendToBack')} onClick={onLower} />
        {count > lockedCount && (
          <FootSlot glyph={LOCK_GLYPH} label={t('canvas.lock')} onClick={onLock} />
        )}
        {lockedCount > 0 && (
          <FootSlot glyph={UNLOCK_GLYPH} label={t('canvas.unlock')} onClick={onUnlock} />
        )}
        <FootSlot danger glyph={<TrashGlyph />} label={t('common.delete')} onClick={onDelete} />
      </FootBar>
    </>
  );
};

const ArrangeButton = ({
  label,
  glyph,
  disabled,
  onClick,
}: {
  label: string;
  glyph: ReactNode;
  disabled?: boolean;
  onClick: () => void;
}) => (
  <button
    aria-label={label}
    className={cn(trayChoiceClasses, 'grid place-items-center disabled:opacity-35 [&_svg]:size-5')}
    disabled={disabled}
    onClick={onClick}
    type="button"
  >
    {glyph}
  </button>
);

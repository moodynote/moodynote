import { Sheet } from '@moodynote/ui';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowSettings } from '../canvas/arrow-settings';
import {
  InkColors,
  InkSizes,
  TOOL_GLYPH,
  TOOL_GROUPS,
  groupOf,
  useLastToolOfGroup,
  type ModalTool,
} from '../canvas/canvas-tools';
import { isShapeTool, isStrokeTool, type CanvasTool } from '../canvas/drawing';
import { StickerSettings } from '../canvas/sticker-settings';
import {
  Glyph,
  HISTORY_GLYPH,
  PLACE_GLYPH,
  PLACE_NAME,
  type PlacedCard,
} from '../canvas/tool-tile';
import { DRAGGED_TILE_CLASSES, type ToolbarProps } from '../canvas/toolbar';
import type { PlacementHandlers } from '../canvas/use-drag-to-place';
import { ZOOM_GLYPH } from '../canvas/zoom-controls';
import {
  FootBar,
  FootPill,
  FootSlot,
  FootTray,
  SheetTile,
  SheetTiles,
  TouchIconButton,
} from './foot';
import { leaveSheet } from './leave-sheet';

const FOOT_CARDS: readonly PlacedCard[] = ['note', 'image', 'board'];
const SHEET_CARDS: readonly PlacedCard[] = [
  'note',
  'image',
  'board',
  'link',
  'file',
  'frame',
  'swatch',
];

const ALL_TOOLS_GLYPH = (
  <Glyph>
    <rect height="6.5" rx="1.5" width="6.5" x="4" y="4" />
    <rect height="6.5" rx="1.5" width="6.5" x="13.5" y="4" />
    <rect height="6.5" rx="1.5" width="6.5" x="4" y="13.5" />
    <rect height="6.5" rx="1.5" width="6.5" x="13.5" y="13.5" />
  </Glyph>
);

const DONE_GLYPH = (
  <Glyph>
    <path d="m5 12.5 4.5 4.5L19 7.5" />
  </Glyph>
);

const glyphOf = (tool: ModalTool): ReactNode => <Glyph>{TOOL_GLYPH[tool]}</Glyph>;

type PhoneToolsProps = ToolbarProps & {
  /** Takes the place of the tools while none is in hand. */
  chosenCard?: ReactNode;
  onFit: () => void;
};

export const PhoneTools = ({ chosenCard, ...props }: PhoneToolsProps) => {
  const { t } = useTranslation();
  const { placements, pendingUploadCount, tool, onTool } = props;
  const [isSheetOpen, setSheetOpen] = useState(false);
  const lastToolOfGroup = useLastToolOfGroup(tool);
  const isPlacing = Object.values(placements).some(({ point }) => point !== null);

  const closeSheet = () => leaveSheet(() => setSheetOpen(false));
  const isUploading = (card: PlacedCard) =>
    pendingUploadCount > 0 && (card === 'image' || card === 'file');

  const fromSheet = (handlers: PlacementHandlers): PlacementHandlers => ({
    ...handlers,
    onClick: (event) => {
      closeSheet();
      handlers.onClick(event);
    },
    onPointerUp: (event) => {
      if (isPlacing) closeSheet();
      handlers.onPointerUp(event);
    },
  });
  const takeFromSheet = (taken: ModalTool) => () => {
    closeSheet();
    onTool(taken);
  };
  const sheetTools: { label: string; taken: ModalTool; glyph: ReactNode }[] = [
    { label: t('canvas.tool.sticker'), taken: 'sticker', glyph: glyphOf('sticker') },
    { label: t('canvas.group.draw'), taken: lastToolOfGroup.draw, glyph: glyphOf('pen') },
    { label: t('canvas.group.shape'), taken: lastToolOfGroup.shape, glyph: glyphOf('rectangle') },
    { label: t('canvas.tool.arrow'), taken: 'arrow', glyph: glyphOf('arrow') },
    { label: t('canvas.tool.laser'), taken: 'laser', glyph: glyphOf('laser') },
  ];

  return (
    <>
      {tool !== 'select' ? (
        <ToolInHand {...props} tool={tool} />
      ) : (
        (chosenCard ?? (
          <>
            <FloatingButtons {...props} />
            <FootBar label={t('commands.group.tools')}>
              {FOOT_CARDS.map((card) => (
                <FootSlot
                  {...placements[card].handlers}
                  className={DRAGGED_TILE_CLASSES}
                  disabled={isUploading(card)}
                  glyph={PLACE_GLYPH[card]}
                  key={card}
                  label={t(`tile.${card}`)}
                  name={t(PLACE_NAME[card])}
                />
              ))}
              <FootSlot
                glyph={glyphOf('pen')}
                label={t('canvas.group.draw')}
                onClick={() => onTool(lastToolOfGroup.draw)}
              />
              <FootSlot
                aria-expanded={isSheetOpen}
                aria-haspopup="dialog"
                glyph={ALL_TOOLS_GLYPH}
                label={t('commands.group.tools')}
                onClick={() => setSheetOpen(true)}
              />
            </FootBar>
          </>
        ))
      )}

      <Sheet
        closeLabel={t('common.close')}
        label={t('commands.group.tools')}
        onClose={() => setSheetOpen(false)}
        open={isSheetOpen}
        seeThrough={isPlacing}
      >
        <SheetTiles>
          {SHEET_CARDS.map((card) => (
            <SheetTile
              {...fromSheet(placements[card].handlers)}
              className={DRAGGED_TILE_CLASSES}
              disabled={isUploading(card)}
              glyph={PLACE_GLYPH[card]}
              key={card}
              label={t(`tile.${card}`)}
              name={t(PLACE_NAME[card])}
            />
          ))}
          {sheetTools.map(({ label, taken, glyph }) => (
            <SheetTile glyph={glyph} key={label} label={label} onClick={takeFromSheet(taken)} />
          ))}
        </SheetTiles>
      </Sheet>
    </>
  );
};

const ToolInHand = ({
  tool,
  onTool,
  ink,
  onColor,
  onSize,
  arrowStyle,
  onArrowStyle,
  stampPad,
  stampPanel,
  stampDrag,
  onStamp,
  onStampPad,
  ...props
}: Omit<PhoneToolsProps, 'chosenCard' | 'tool'> & { tool: ModalTool }) => {
  const { t } = useTranslation();
  const group = groupOf(tool);
  const siblings: readonly ModalTool[] = group === null ? [tool] : TOOL_GROUPS[group];
  const hasSettings = tool !== 'eraser' && tool !== 'laser';

  return (
    <>
      {!hasSettings && <FloatingButtons {...props} />}

      {(isStrokeTool(tool) || isShapeTool(tool)) && (
        <FootTray>
          <div className="flex items-center justify-between px-1.5 py-2">
            <InkColors color={ink.color} onColor={onColor} tool={tool} />
          </div>
          <div className="flex items-center justify-between">
            <div className="flex">
              <InkSizes color={ink.color} onSize={onSize} size={ink.size} tool={tool} />
            </div>
            <div className="flex">
              <UndoRedo {...props} />
            </div>
          </div>
        </FootTray>
      )}

      {tool === 'arrow' && (
        <FootTray>
          <ArrowSettings onChange={onArrowStyle} style={arrowStyle} />
        </FootTray>
      )}

      {tool === 'sticker' && (
        <StickerSettings
          drag={stampDrag}
          onPad={onStampPad}
          onPlace={onStamp}
          pad={stampPad}
          ref={stampPanel}
        />
      )}

      <FootBar label={t(group === null ? `canvas.tool.${tool}` : `canvas.group.${group}`)}>
        {siblings.map((sibling) => (
          <FootSlot
            glyph={glyphOf(sibling)}
            key={sibling}
            label={t(`canvas.tool.${sibling}`)}
            onClick={() => onTool(sibling)}
            selected={sibling === tool}
          />
        ))}
        <FootSlot glyph={DONE_GLYPH} label={t('tile.done')} onClick={() => onTool('select')} />
      </FootBar>
    </>
  );
};

type HistoryProps = Pick<ToolbarProps, 'canUndo' | 'canRedo' | 'onUndo' | 'onRedo'>;

const UndoRedo = ({ canUndo, canRedo, onUndo, onRedo }: HistoryProps) => {
  const { t } = useTranslation();

  return (
    <>
      <TouchIconButton
        disabled={!canUndo}
        glyph={HISTORY_GLYPH.undo}
        label={t('canvas.undo')}
        onClick={onUndo}
      />
      <TouchIconButton
        disabled={!canRedo}
        glyph={HISTORY_GLYPH.redo}
        label={t('canvas.redo')}
        onClick={onRedo}
      />
    </>
  );
};

const FloatingButtons = ({ onFit, ...history }: HistoryProps & { onFit: () => void }) => (
  <div className="flex w-full justify-between">
    <FootPill>
      <UndoRedo {...history} />
    </FootPill>
    <FitPill onFit={onFit} />
  </div>
);

const FitPill = ({ onFit }: { onFit: () => void }) => {
  const { t } = useTranslation();

  return (
    <FootPill>
      <TouchIconButton glyph={ZOOM_GLYPH.fit} label={t('board.zoomFit')} onClick={onFit} />
    </FootPill>
  );
};

export const PhoneReaderTools = ({
  tool,
  onTool,
  onFit,
  children,
}: {
  tool: CanvasTool;
  onTool: (tool: CanvasTool) => void;
  onFit: () => void;
  children?: ReactNode;
}) => {
  const { t } = useTranslation();
  const isLaserOn = tool === 'laser';

  return (
    <>
      <div className="flex w-full justify-between">
        <FootPill>
          <TouchIconButton
            glyph={glyphOf('laser')}
            label={t('canvas.tool.laser')}
            onClick={() => onTool(isLaserOn ? 'select' : 'laser')}
            selected={isLaserOn}
          />
        </FootPill>
        <FitPill onFit={onFit} />
      </div>
      {children}
    </>
  );
};

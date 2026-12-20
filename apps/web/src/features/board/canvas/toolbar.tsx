import { cn } from '@moodynote/ui';
import type { RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { KEYS, isApple, keysText } from '../../commands/keys';
import { ArrowSettings } from './arrow-settings';
import type { ArrowStyle } from './arrows';
import { CanvasTools, ToolSettings } from './canvas-tools';
import type { CanvasTool } from './drawing';
import { StickerSettings } from './sticker-settings';
import type { StampPad } from './stickers';
import {
  HISTORY_GLYPH,
  PLACE_GLYPH,
  PLACE_KEYS,
  PLACE_NAME,
  Tile,
  type PlacedCard,
} from './tool-tile';
import type { DragToPlace, PlacementHandlers } from './use-drag-to-place';

export type ToolbarProps = {
  placements: Readonly<Record<PlacedCard, DragToPlace>>;
  canUndo: boolean;
  canRedo: boolean;
  pendingUploadCount: number;
  tool: CanvasTool;
  ink: { color: string; size: number };
  arrowStyle: ArrowStyle;
  onUndo: () => void;
  onRedo: () => void;
  onTool: (tool: CanvasTool) => void;
  onColor: (hex: string) => void;
  onSize: (size: number) => void;
  onArrowStyle: (patch: Partial<ArrowStyle>) => void;
  stampPad: StampPad;
  stampPanel: RefObject<HTMLDivElement | null>;
  stampDrag: PlacementHandlers;
  onStamp: (held: StampPad['held']) => void;
  onStampPad: (pad: StampPad) => void;
};

export const DRAGGED_TILE_CLASSES = 'cursor-grab touch-none select-none active:cursor-grabbing';

export const Toolbar = ({
  bar,
  placements,
  canUndo,
  canRedo,
  pendingUploadCount,
  tool,
  ink,
  arrowStyle,
  onUndo,
  onRedo,
  onTool,
  onColor,
  onSize,
  onArrowStyle,
  stampPad,
  stampPanel,
  stampDrag,
  onStamp,
  onStampPad,
}: ToolbarProps & { bar: RefObject<HTMLDivElement | null> }) => {
  const { t } = useTranslation();

  return (
    <div
      className="pointer-events-none absolute inset-x-0 bottom-6 flex flex-col items-center gap-2 px-6"
      onPointerDown={(event) => event.stopPropagation()}
    >
      <ToolSettings
        color={ink.color}
        onColor={onColor}
        onSize={onSize}
        onTool={onTool}
        size={ink.size}
        tool={tool}
      />

      {tool === 'sticker' && (
        <StickerSettings
          drag={stampDrag}
          onPad={onStampPad}
          onPlace={onStamp}
          pad={stampPad}
          ref={stampPanel}
        />
      )}

      {tool === 'arrow' && (
        <div className="pointer-events-auto rounded-panel bg-surface p-1.5 shadow-floating">
          <ArrowSettings onChange={onArrowStyle} style={arrowStyle} />
        </div>
      )}

      <div
        className={cn(
          'pointer-events-auto flex max-w-full items-center gap-1 overflow-x-auto rounded-panel',
          'bg-surface p-1.5 shadow-floating',
        )}
        ref={bar}
      >
        <Tile
          {...placements.note.handlers}
          className={DRAGGED_TILE_CLASSES}
          glyph={PLACE_GLYPH.note}
          label={t('tile.note')}
          name={t(PLACE_NAME.note)}
          shortcut={PLACE_KEYS.note}
        />
        <Tile
          {...placements.board.handlers}
          className={DRAGGED_TILE_CLASSES}
          glyph={PLACE_GLYPH.board}
          label={t('tile.board')}
          name={t(PLACE_NAME.board)}
          shortcut={PLACE_KEYS.board}
        />
        <Tile
          {...placements.link.handlers}
          className={DRAGGED_TILE_CLASSES}
          glyph={PLACE_GLYPH.link}
          label={t('tile.link')}
          name={t(PLACE_NAME.link)}
          shortcut={PLACE_KEYS.link}
        />
        <Tile
          {...placements.frame.handlers}
          className={DRAGGED_TILE_CLASSES}
          glyph={PLACE_GLYPH.frame}
          label={t('tile.frame')}
          name={t(PLACE_NAME.frame)}
          shortcut={PLACE_KEYS.frame}
        />

        <Tile
          {...placements.image.handlers}
          className={DRAGGED_TILE_CLASSES}
          disabled={pendingUploadCount > 0}
          glyph={PLACE_GLYPH.image}
          hint={
            pendingUploadCount > 0 ? t('board.uploading', { count: pendingUploadCount }) : undefined
          }
          label={t('tile.image')}
          name={t(PLACE_NAME.image)}
          shortcut={PLACE_KEYS.image}
        />
        <Tile
          {...placements.file.handlers}
          className={DRAGGED_TILE_CLASSES}
          disabled={pendingUploadCount > 0}
          glyph={PLACE_GLYPH.file}
          label={t('tile.file')}
          name={t(PLACE_NAME.file)}
          shortcut={PLACE_KEYS.file}
        />
        <Tile
          {...placements.swatch.handlers}
          className={DRAGGED_TILE_CLASSES}
          glyph={PLACE_GLYPH.swatch}
          label={t('tile.swatch')}
          name={t(PLACE_NAME.swatch)}
          shortcut={PLACE_KEYS.swatch}
        />

        <span aria-hidden className="mx-1.5 size-1 shrink-0 rounded-full bg-border-strong" />

        <CanvasTools onTool={onTool} tool={tool} />

        <span aria-hidden className="mx-1.5 size-1 shrink-0 rounded-full bg-border-strong" />

        <Tile
          disabled={!canUndo}
          glyph={HISTORY_GLYPH.undo}
          hint={t('tile.shortcut', { name: t('canvas.undo'), key: keysText(KEYS.undo, isApple()) })}
          label={t('canvas.undo')}
          onClick={onUndo}
        />
        <Tile
          disabled={!canRedo}
          glyph={HISTORY_GLYPH.redo}
          hint={t('tile.shortcut', { name: t('canvas.redo'), key: keysText(KEYS.redo, isApple()) })}
          label={t('canvas.redo')}
          onClick={onRedo}
        />
      </div>
    </div>
  );
};

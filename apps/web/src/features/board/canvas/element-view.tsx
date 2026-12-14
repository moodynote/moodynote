import { getNoteText } from '@moodynote/board-doc';
import { variantWidthFor, type BoardId, type ElementId } from '@moodynote/shared-types';
import { cn, inkColor, paperBackground, paperTilt } from '@moodynote/ui';
import { NoteFold } from '../../../shell/note-fold';
import {
  memo,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import { useTranslation } from 'react-i18next';
import type * as Y from 'yjs';
import { useBoardIcon, type BoardFace } from '../board-icon';
import { useBoardPicture } from '../board-picture';
import { ArrowBody, ArrowLabel } from './arrow-view';
import { cardArrives, cardLeaves } from './card-motion';
import { isPinned, readArrow, relabelArrow } from './arrows';
import { useAssetUrl } from './asset-url';
import { containerIcon, containerTitle, linkedBoardId, pointsNowhere } from './containers';
import { readShape, readStroke } from './drawing';
import { ShapeBody, StrokeBody } from './drawing-view';
import { DEFAULT_FRAME_COLOR, readFrame, setFrameTitle } from './frames';
import {
  elementAssetId,
  elementColor,
  linkCard,
  naturalSize,
  noteVariant,
  type CanvasElement,
  type LinkCard,
  type NoteVariant,
} from './elements';
import type { Point, Rect } from './geometry';
import { RotateHandle } from './rotate-handle';
import { canRotate, centreOf, footprint, resizeCursor, rotated } from './rotation';
import { IconGlyph, LinkGlyph } from './icon-glyph';
import {
  growthToFit,
  isResizable,
  LINK_SIZE,
  PORTAL_PICTURE_HEIGHT,
  sizingPolicy,
  startResize,
  stepResize,
  type Size,
} from './sizing';
import { useHoldSettled, type Hand } from '../presence';
import { wordFrame } from './stamp-letters';
import { StampView } from './stamp-view';
import { EMOJI_FONT, readSticker, stampedWord } from './stickers';
import { FileBody } from './file-view';
import { fileCard, type FileCard } from './files';
import { SwatchBody, colorUnder } from './swatch-view';
import { UploadedVideoBody, VideoBody } from './video-view';
import { uploadedVideo, videoCard } from './videos';
import { readSwatch, swatchLayout } from './swatches';
import { useContentSize } from './use-content-size';
import { useElementDrag } from './use-element-drag';
import { useNoteEditor } from './note-editor';
import { NoteText } from './note-text';

const DOUBLE_CLICK_MS = 500;
const COPIED_SHOWN_MS = 1400;

export type ElementViewProps = {
  doc: Y.Doc;
  element: CanvasElement;
  // Bumped on every change, since the element's node object stays the same.
  revision: number;
  selected: boolean;
  grouped: boolean;
  editing: boolean;
  heldByOther: boolean;
  // Null when nobody holds it, or the holder never said who it was.
  heldBy: Hand | null;
  chosenBy: Hand | null;
  readOnly: boolean;
  onHold: (id: ElementId) => void;
  onRelease: () => void;
  // True only on the client that changed the variant, so the text is converted once.
  converting: boolean;
  onConverted: () => void;
  boardTakesPress: boolean;
  snapToGrid: boolean;
  scaleNow: () => number;
  rendition: number | null;
  // Null except for a frame, whose cards are not inside it in the DOM.
  frameContentSize: Size | null;
  // Null while the list is loading.
  boardTitles: Map<string, string> | null;
  boardFaces: Map<string, BoardFace> | null;
  // Null when the point is off the canvas.
  toBoardPoint: (point: { x: number; y: number }) => { x: number; y: number } | null;
  onSelect: (id: ElementId, additive: boolean) => void;
  onEdit: (id: ElementId | null) => void;
  onMoveBy: (id: ElementId, dx: number, dy: number) => void;
  // A null target clears the guides.
  onAlign: (id: ElementId, target: Rect | null) => { x: number | null; y: number | null } | null;
  onDrop: (id: ElementId) => void;
  onResize: (id: ElementId, width: number, height: number) => void;
  onFit: (id: ElementId, size: Size) => void;
  onRotate: (id: ElementId, rotation: number) => void;
  onOpenBoard: (boardId: BoardId) => void;
  onOpenLink: (url: string) => void;
  onOpenFile: (card: FileCard) => void;
  onOpenVideo: (id: ElementId) => void;
  uploading: boolean;
};

const mentionUnder = (root: HTMLElement | null, point: Point | null): HTMLElement | null => {
  if (root === null || point === null) return null;
  for (const mention of root.querySelectorAll<HTMLElement>(
    '[data-mention]:not([data-mention-gone])',
  )) {
    const box = mention.getBoundingClientRect();
    if (
      point.x >= box.left &&
      point.x <= box.right &&
      point.y >= box.top &&
      point.y <= box.bottom
    ) {
      return mention;
    }
  }
  return null;
};

const arrowEndAttributes = (element: CanvasElement): Record<string, string> => {
  const arrow = readArrow(element);
  return arrow === null
    ? {}
    : {
        'data-source': arrow.source.elementId ?? '',
        'data-target': arrow.target.elementId ?? '',
      };
};

const ElementViewBody = ({
  doc,
  element,
  selected,
  grouped,
  editing,
  heldByOther,
  heldBy,
  chosenBy,
  readOnly,
  boardTakesPress,
  snapToGrid,
  scaleNow,
  rendition,
  frameContentSize,
  boardTitles,
  boardFaces,
  toBoardPoint,
  onSelect,
  onEdit,
  onHold,
  onRelease,
  converting,
  onConverted,
  onMoveBy,
  onAlign,
  onDrop,
  onResize,
  onFit,
  onRotate,
  onOpenBoard,
  onOpenLink,
  onOpenFile,
  onOpenVideo,
  uploading,
}: ElementViewProps) => {
  const { t } = useTranslation();

  const heldShown = useHoldSettled(heldByOther);
  // heldBy clears a frame before the settled hold does, so the last holder is kept for that frame.
  const lastHand = useRef(heldBy);
  if (heldBy !== null) lastHand.current = heldBy;
  const holder = heldBy ?? lastHand.current;
  const outlineColor =
    heldShown && holder !== null
      ? inkColor(holder.color)
      : !heldShown && !selected && chosenBy !== null
        ? inkColor(chosenBy.color)
        : 'var(--color-accent)';
  const boardId = linkedBoardId(element);
  const isBoardGone = pointsNowhere(boardId, boardTitles);
  const opensText = element.type === 'note' || element.type === 'frame' || element.type === 'arrow';
  const isInk = element.type === 'drawing' || element.type === 'arrow';
  const isBare = element.type === 'sticker';
  const shell = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const card = shell.current;
    if (card === null || isInk) return undefined;
    cardArrives(card);
    return () => cardLeaves(card);
  }, [isInk]);
  const arrow = readArrow(element);
  const isPinnedArrow = arrow !== null && isPinned(arrow);
  const pressedAt = useRef<Point | null>(null);

  const [contentRef, measurement] = useContentSize({
    width: element.width,
    height: element.height,
  });
  const latestMeasurement = useRef(measurement);
  latestMeasurement.current = measurement;
  const swatch = readSwatch(element);
  const word = stampedWord(element);
  const natural =
    swatch !== null
      ? swatchLayout(swatch.colors.length)
      : word !== null
        ? wordFrame(word)
        : naturalSize(element);
  const [copiedColor, setCopiedColor] = useState<string | null>(null);
  const copiedTimeout = useRef(0);
  const naturalWidth = natural?.width ?? null;
  const naturalHeight = natural?.height ?? null;

  const policy = useMemo(
    () =>
      sizingPolicy(
        element.type,
        naturalWidth !== null && naturalHeight !== null
          ? { width: naturalWidth, height: naturalHeight }
          : null,
      ),
    [element.type, naturalWidth, naturalHeight],
  );

  const isResizing = useRef(false);

  const { id, width, height } = element;
  useEffect(() => {
    if (isResizing.current) return;

    const growth = growthToFit(policy, { width, height }, measurement.needed);
    if (growth !== null) onFit(id, growth);
  }, [policy, id, width, height, measurement, onFit]);

  const open = () => {
    if (element.locked || heldByOther) return;
    if (boardId !== null) {
      if (!isBoardGone) onOpenBoard(boardId);
      return;
    }
    if (element.type === 'link') {
      const card = linkCard(element);
      if (card !== null) onOpenLink(card.url);
      return;
    }
    if (element.type === 'file') {
      const card = fileCard(element);
      if (card !== null) onOpenFile(card);
      return;
    }
    if (element.type === 'video') {
      onOpenVideo(element.id);
      return;
    }
    if (element.type === 'color_swatch') {
      const hex = colorUnder(pressedAt.current);
      if (hex === null) return;
      void navigator.clipboard.writeText(hex).then(
        () => {
          setCopiedColor(hex);
          window.clearTimeout(copiedTimeout.current);
          copiedTimeout.current = window.setTimeout(() => setCopiedColor(null), COPIED_SHOWN_MS);
        },
        () => undefined,
      );
      return;
    }
    // A closed note's text takes no pointer events, so the mention under the press is found here.
    const mention = mentionUnder(contentRef.current, pressedAt.current);
    if (mention !== null) {
      mention.click();
      return;
    }
    if (opensText && !readOnly) onEdit(element.id);
  };

  // The second click of a double click has already opened the card.
  const openedByClickAt = useRef(0);
  const openByClick = () => {
    if (element.type === 'file' || element.type === 'link' || element.type === 'video') return;
    openedByClickAt.current = Date.now();
    open();
  };
  const openByDoubleClick = () => {
    if (Date.now() - openedByClickAt.current > DOUBLE_CLICK_MS) open();
  };

  const drag = useElementDrag({
    boardTakesPress,
    element,
    grouped,
    heldByOther,
    readOnly,
    onAlign: (target) => onAlign(element.id, target),
    toBoardPoint,
    onDrop,
    onHold,
    onMoveBy,
    onOpen: openByClick,
    onRelease,
    onPress: (point) => (pressedAt.current = point),
    onSelect,
    scaleNow,
    selected,
    snapToGrid,
  });

  const shouldCancelDrag = drag.dragging && (element.locked || heldByOther);
  useEffect(() => {
    if (shouldCancelDrag) drag.onPointerCancel();
  }, [shouldCancelDrag, drag]);

  const isStraight = element.rotation === 0;
  const tilt = drag.dragging || editing || isInk || !isStraight ? 0 : paperTilt(element.id);

  const cursor = boardTakesPress
    ? ''
    : element.locked || heldShown || readOnly
      ? 'cursor-default'
      : editing
        ? 'cursor-text'
        : isPinnedArrow
          ? 'cursor-pointer'
          : 'cursor-grab';

  const resize = (event: ReactPointerEvent) => {
    event.stopPropagation();
    if (heldByOther) return;
    const startX = event.clientX;
    const startY = event.clientY;
    const startWidth = element.width;
    const startHeight = element.height;
    const target = event.currentTarget;
    target.setPointerCapture(event.pointerId);
    isResizing.current = true;
    onHold(element.id);

    let askedSize: Size = { width: startWidth, height: startHeight };
    let walk = startResize(askedSize);

    const applyResizeStep = () => {
      const { needed, measuredAt } = latestMeasurement.current;
      const next = stepResize(policy, walk, askedSize, {
        overflowing: needed.width > 0 || needed.height > 0,
        isFresh: measuredAt.width === walk.size.width && measuredAt.height === walk.size.height,
        hardMinimum: frameContentSize,
      });
      const hasSizeChanged =
        next.size.width !== walk.size.width || next.size.height !== walk.size.height;
      walk = next;
      if (hasSizeChanged) onResize(element.id, next.size.width, next.size.height);
    };

    const pointerId = event.pointerId;

    const onMoveResize = (move: PointerEvent) => {
      if (move.pointerId !== pointerId) return;
      const scale = scaleNow();
      const grown = rotated(
        { x: (move.clientX - startX) / scale, y: (move.clientY - startY) / scale },
        { x: 0, y: 0 },
        -element.rotation,
      );
      askedSize = { width: startWidth + grown.x, height: startHeight + grown.y };
      applyResizeStep();
    };
    const finishResize = () => {
      window.removeEventListener('pointermove', onMoveResize);
      window.removeEventListener('pointerup', onUpResize);
      window.removeEventListener('pointercancel', onCancelResize);
      isResizing.current = false;
      onRelease();
    };
    const onUpResize = (up: PointerEvent) => {
      if (up.pointerId !== pointerId) return;
      finishResize();
      applyResizeStep();
    };
    // Touch and pen gestures can end in pointercancel instead of pointerup.
    const onCancelResize = (cancel: PointerEvent) => {
      if (cancel.pointerId !== pointerId) return;
      finishResize();
    };

    window.addEventListener('pointermove', onMoveResize);
    window.addEventListener('pointerup', onUpResize);
    window.addEventListener('pointercancel', onCancelResize);
  };

  const angle = isStraight ? `${tilt}deg` : `${element.rotation}rad`;
  const placement = `translate(${element.x}px, ${element.y}px) rotate(${angle})`;
  const isInHand = selected && !element.locked && !heldShown && !readOnly;
  const resizable = isInHand && isResizable(policy);
  const rotatable = isInHand && !grouped && !editing && canRotate(element.type);
  const drawnBox = footprint(element);

  return (
    <>
      <div
        className={cn(
          'absolute origin-center',
          selected &&
            element.type !== 'arrow' &&
            'animate-ring-in outline-2 outline-offset-2 outline-accent',
          heldShown && element.type !== 'arrow' && 'outline-2 outline-offset-2 outline-dashed',
          !selected &&
            !heldShown &&
            chosenBy !== null &&
            element.type !== 'arrow' &&
            'outline outline-offset-2',
          cursor,
          isInk
            ? [
                'overflow-visible rounded-control',
                (!selected || element.type === 'arrow') && 'pointer-events-none',
              ]
            : isBare
              ? 'overflow-visible rounded-control'
              : [
                  // overflow-hidden lets the inner wrapper report max(box, content) to useContentSize.
                  'paper-grain overflow-hidden border',
                  element.type === 'frame' ? 'rounded-surface' : 'rounded-card',
                  element.type === 'note' && noteVariant(element) === 'sticky' && 'rounded-br-none',
                  // No transition on the transform: an eased drag lags a frame behind the pointer.
                  'transition-shadow',
                  drag.dragging
                    ? 'shadow-floating'
                    : selected
                      ? 'shadow-selected'
                      : 'shadow-resting',
                ],
        )}
        data-element-id={element.id}
        data-element-type={element.type}
        {...(element.type === 'arrow' ? arrowEndAttributes(element) : {})}
        data-selected={String(selected)}
        data-held={String(heldShown)}
        data-held-by={heldShown ? (holder?.name ?? '') : undefined}
        data-chosen-by={chosenBy?.name}
        onDoubleClick={openByDoubleClick}
        onPointerCancel={drag.onPointerCancel}
        onPointerDown={drag.onPointerDown}
        onPointerMove={drag.onPointerMove}
        onPointerUp={drag.onPointerUp}
        ref={shell}
        style={{
          transform: placement,
          width: element.width,
          height: element.height,
          outlineColor,
          ...(isInk || isBare ? {} : surfaceStyle(element)),
        }}
      >
        <div className="flex h-full flex-col" ref={contentRef}>
          <Body
            boardId={boardId}
            caretAt={editing ? pressedAt.current : null}
            converting={converting}
            copiedColor={copiedColor}
            onEnlarge={() => onOpenVideo(element.id)}
            doc={doc}
            editing={editing}
            element={element}
            isBoardGone={isBoardGone}
            held={heldShown}
            heldColor={heldShown ? outlineColor : null}
            chosenColor={!selected && !heldShown && chosenBy !== null ? outlineColor : null}
            boardFaces={boardFaces}
            onConverted={onConverted}
            onEdit={onEdit}
            rendition={rendition}
            selected={selected}
            boardTitles={boardTitles}
            uploading={uploading}
          />
        </div>

        {element.type === 'note' && noteVariant(element) === 'sticky' && <NoteFold />}
      </div>

      {element.tags.length > 0 && !isInk && (
        <div
          className="pointer-events-none absolute flex flex-wrap gap-1"
          data-element-tags={element.id}
          style={{
            transform: `translate(${drawnBox.x}px, ${drawnBox.y + drawnBox.height + 6}px)`,
            width: drawnBox.width,
          }}
        >
          {element.tags.map((tag) => (
            <span
              className="rounded-full bg-surface/85 px-1.5 text-[11px] leading-4 text-foreground-muted shadow-resting"
              key={tag}
            >
              {tag}
            </span>
          ))}
        </div>
      )}

      {(resizable || rotatable) && (
        <div
          className="pointer-events-none absolute origin-center"
          style={{ transform: placement, width: element.width, height: element.height }}
        >
          {resizable && (
            <button
              aria-label={t('canvas.resize')}
              className={cn(
                'pointer-events-auto absolute -bottom-2 -right-2 size-3.5 rounded-full',
                'border-2 border-canvas bg-accent shadow-resting',
                "before:absolute before:-inset-2 before:content-['']",
              )}
              data-handle
              onPointerDown={resize}
              style={{ cursor: resizeCursor(element.rotation) }}
              type="button"
            />
          )}
          {rotatable && (
            <RotateHandle
              centreOnScreen={() => {
                const box = shell.current?.getBoundingClientRect();
                return box === undefined ? null : centreOf(box);
              }}
              onHold={() => onHold(element.id)}
              onRelease={onRelease}
              onRotate={(rotation) => onRotate(element.id, rotation)}
              rotation={element.rotation}
            />
          )}
        </div>
      )}
    </>
  );
};

const sameHand = (a: Hand | null, b: Hand | null): boolean =>
  a === b ||
  (a !== null && b !== null && a.id === b.id && a.name === b.name && a.color === b.color);

const sameSize = (a: Size | null, b: Size | null): boolean =>
  a === b || (a !== null && b !== null && a.width === b.width && a.height === b.height);

const sameElement = (a: CanvasElement, b: CanvasElement): boolean =>
  a === b ||
  (a.id === b.id &&
    a.type === b.type &&
    a.x === b.x &&
    a.y === b.y &&
    a.width === b.width &&
    a.height === b.height &&
    a.rotation === b.rotation &&
    a.index === b.index &&
    a.locked === b.locked &&
    a.tags.join('\n') === b.tags.join('\n') &&
    a.parentId === b.parentId &&
    a.node === b.node &&
    JSON.stringify(a.ends) === JSON.stringify(b.ends));

export const sameView = (a: ElementViewProps, b: ElementViewProps): boolean =>
  (Object.keys(b) as (keyof ElementViewProps)[]).every((key) => {
    switch (key) {
      case 'element':
        return sameElement(a.element, b.element);
      case 'frameContentSize':
        return sameSize(a.frameContentSize, b.frameContentSize);
      case 'heldBy':
      case 'chosenBy':
        return sameHand(a[key], b[key]);
      default:
        return a[key] === b[key];
    }
  });

export const ElementView = memo(ElementViewBody, sameView);

export const renditionFor = (
  element: Pick<CanvasElement, 'type' | 'width'>,
  scale: number,
  ratio: number = window.devicePixelRatio,
): number | null =>
  PICTURED_TYPES.has(element.type) ? variantWidthFor(element.width * scale * ratio) : null;

const PICTURED_TYPES: ReadonlySet<string> = new Set(['image', 'link', 'video', 'file']);

const NoteBody = ({
  fragment,
  open,
  editable,
  caretAt,
  converting,
  onConverted,
  variant,
}: {
  fragment: Y.XmlFragment;
  open: boolean;
  editable: boolean;
  caretAt: { x: number; y: number } | null;
  converting: boolean;
  onConverted: () => void;
  variant: NoteVariant;
}) => {
  const NoteEditor = useNoteEditor(open);
  return NoteEditor === null ? (
    <NoteText fragment={fragment} />
  ) : (
    <NoteEditor
      caretAt={caretAt}
      shouldConvert={converting}
      editable={editable}
      fragment={fragment}
      onConverted={onConverted}
      variant={variant}
    />
  );
};

const surfaceStyle = (element: CanvasElement): { background: string; borderColor: string } => {
  if (element.type === 'note' && noteVariant(element) === 'sticky') {
    return { background: paperBackground(elementColor(element)), borderColor: 'transparent' };
  }
  if (element.type === 'frame') {
    const color = paperBackground(readFrame(element)?.color ?? DEFAULT_FRAME_COLOR);
    return { background: `color-mix(in oklab, ${color} 45%, transparent)`, borderColor: color };
  }
  if (element.type === 'note') {
    return {
      background: paperBackground(elementColor(element)),
      borderColor: 'var(--color-border)',
    };
  }
  return { background: 'var(--color-surface)', borderColor: 'transparent' };
};

const Body = ({
  doc,
  element,
  boardId,
  editing,
  onEdit,
  isBoardGone,
  rendition,
  selected,
  held,
  heldColor,
  chosenColor,
  converting,
  onConverted,
  boardTitles,
  boardFaces,
  uploading,
  caretAt,
  copiedColor,
  onEnlarge,
}: {
  doc: Y.Doc;
  element: CanvasElement;
  boardId: BoardId | null;
  editing: boolean;
  onEdit: (id: ElementId | null) => void;
  isBoardGone: boolean;
  rendition: number | null;
  selected: boolean;
  held: boolean;
  heldColor: string | null;
  chosenColor: string | null;
  converting: boolean;
  onConverted: () => void;
  boardTitles: Map<string, string> | null;
  boardFaces: Map<string, BoardFace> | null;
  uploading: boolean;
  caretAt: { x: number; y: number } | null;
  copiedColor: string | null;
  onEnlarge: () => void;
}) => {
  const { t } = useTranslation();

  if (element.type === 'note') {
    const fragment = getNoteText(doc, element.id);
    if (fragment === null) return null;

    return (
      // Every body is shrink-0 grow, so its content can push past the card and be measured.
      <div className="flex shrink-0 grow basis-auto flex-col p-4">
        <NoteBody
          caretAt={caretAt}
          converting={converting}
          editable={editing && !element.locked}
          fragment={fragment}
          onConverted={onConverted}
          open={editing || converting}
          variant={noteVariant(element)}
        />
      </div>
    );
  }

  if (element.type === 'drawing') {
    const shape = readShape(element);
    if (shape !== null) {
      return <ShapeBody {...shape} height={element.height} width={element.width} />;
    }
    const stroke = readStroke(element);
    return stroke === null ? null : (
      <StrokeBody {...stroke} height={element.height} width={element.width} />
    );
  }

  if (element.type === 'arrow') {
    const arrow = readArrow(element);
    return arrow === null || element.ends == null ? null : (
      <>
        <ArrowBody
          arrow={arrow}
          ends={element.ends}
          height={element.height}
          held={held}
          heldColor={heldColor}
          chosenColor={chosenColor}
          selected={selected}
          width={element.width}
          x={element.x}
          y={element.y}
        />
        <ArrowLabel
          arrow={arrow}
          editing={editing}
          ends={element.ends}
          onCommit={(label) => relabelArrow(doc, element.id, label)}
          onDone={() => onEdit(null)}
          x={element.x}
          y={element.y}
        />
      </>
    );
  }

  if (element.type === 'image') {
    return <ImageBody element={element} rendition={rendition} uploading={uploading} />;
  }

  if (element.type === 'link') {
    const card = linkCard(element);
    return card === null ? null : (
      <LinkBody card={card} element={element} fetching={uploading} rendition={rendition} />
    );
  }

  if (element.type === 'container') {
    return (
      <ContainerBody
        element={element}
        isBoardGone={isBoardGone}
        boardFace={boardId === null ? null : (boardFaces?.get(boardId) ?? null)}
        title={boardId === null ? null : (boardTitles?.get(boardId) ?? null)}
      />
    );
  }

  if (element.type === 'frame') {
    return <FrameBody doc={doc} editing={editing} element={element} onDone={() => onEdit(null)} />;
  }

  if (element.type === 'video') {
    const card = videoCard(element);
    if (card === null) {
      const uploaded = uploadedVideo(element);
      return uploaded === null ? null : (
        <UploadedVideoBody
          element={element}
          onEnlarge={onEnlarge}
          rendition={rendition}
          video={uploaded}
        />
      );
    }
    return (
      <VideoBody
        card={card}
        element={element}
        fetching={uploading}
        onEnlarge={onEnlarge}
        rendition={rendition}
      />
    );
  }

  if (element.type === 'color_swatch') {
    const swatch = readSwatch(element);
    return swatch === null ? null : (
      <SwatchBody copiedColor={copiedColor} element={element} swatch={swatch} />
    );
  }

  if (element.type === 'file') {
    const card = fileCard(element);
    return card === null ? null : (
      <FileBody card={card} element={element} rendition={rendition} uploading={uploading} />
    );
  }

  if (element.type === 'sticker') {
    const sticker = readSticker(element);
    if (sticker === null) return null;
    if (!('emoji' in sticker)) {
      return <StampView height={element.height} seed={element.id} stamp={sticker} />;
    }
    return (
      <div
        className="flex shrink-0 grow basis-auto select-none items-center justify-center leading-none"
        style={{
          fontFamily: EMOJI_FONT,
          fontSize: element.height * 0.8,
          filter: 'drop-shadow(0 1px 2px rgb(0 0 0 / 0.22))',
        }}
      >
        {sticker.emoji}
      </div>
    );
  }

  const unknownType: string = element.type;
  return (
    <div className="flex shrink-0 grow basis-auto select-none items-center justify-center p-4 text-sm text-foreground-muted">
      {t(`elementType.${unknownType}`, { defaultValue: unknownType })}
    </div>
  );
};

const FrameBody = ({
  doc,
  element,
  editing,
  onDone,
}: {
  doc: Y.Doc;
  element: CanvasElement;
  editing: boolean;
  onDone: () => void;
}) => {
  const { t } = useTranslation();
  const frame = readFrame(element);

  return (
    <div className="flex shrink-0 grow basis-auto flex-col">
      <div className="flex h-8 shrink-0 items-center px-2.5">
        <div
          className="flex h-6.5 min-w-0 max-w-full items-center rounded-full px-3"
          style={{ background: paperBackground(frame?.color ?? DEFAULT_FRAME_COLOR) }}
        >
          {editing && !element.locked ? (
            <input
              aria-label={t('frame.title')}
              autoFocus
              className="w-44 max-w-full border-none bg-transparent font-display text-sm font-semibold text-foreground outline-none placeholder:text-foreground-muted"
              defaultValue={frame?.title ?? ''}
              onBlur={(event) => setFrameTitle(doc, element.id, event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === 'Escape') event.currentTarget.blur();
                if (event.key === 'Enter') onDone();
              }}
              placeholder={t('frame.untitled')}
            />
          ) : (
            <span
              className={cn(
                'select-none truncate font-display text-sm font-semibold',
                frame?.title != null ? 'text-foreground' : 'text-foreground-muted',
              )}
            >
              {frame?.title ?? t('frame.untitled')}
            </span>
          )}
        </div>
      </div>
    </div>
  );
};

const ContainerBody = ({
  element,
  isBoardGone,
  title,
  boardFace,
}: {
  element: CanvasElement;
  isBoardGone: boolean;
  title: string | null;
  boardFace: BoardFace | null;
}) => {
  const { t } = useTranslation();
  const name = title ?? containerTitle(element) ?? t('board.card');
  const boardIcon = useBoardIcon(boardFace?.icon ?? containerIcon(element), name);
  const boardId = linkedBoardId(element);
  const picture = useBoardPicture(isBoardGone ? null : boardId, boardFace?.pictureVersion);
  const showsPicture = picture.src !== null;
  const tint = boardFace?.color == null ? 'var(--color-border-strong)' : inkColor(boardFace.color);

  return (
    <div
      className={cn(
        'relative flex shrink-0 grow basis-auto select-none flex-col',
        isBoardGone && 'opacity-60',
      )}
    >
      <div
        className="relative flex shrink-0 items-center justify-center overflow-hidden bg-canvas"
        style={{ height: PORTAL_PICTURE_HEIGHT }}
      >
        {picture.src !== null ? (
          <img
            alt=""
            className="absolute inset-0 h-full w-full object-contain"
            draggable={false}
            onError={picture.onError}
            src={picture.src}
          />
        ) : (
          <IconGlyph
            className="size-10 text-foreground-muted"
            name={boardIcon}
            tint={boardFace?.color}
          />
        )}
        {isBoardGone && (
          <span className="absolute inset-x-2 bottom-2 text-center text-xs text-danger">
            {t('board.gone')}
          </span>
        )}
        {!showsPicture && (
          <span
            aria-hidden
            className="absolute left-2.5 top-2 h-1.5 w-7 rounded-full opacity-70"
            style={{ background: tint }}
          />
        )}
      </div>
      <div className="flex min-w-0 flex-1 items-center gap-1.5 px-2.5">
        <IconGlyph
          className="size-4 shrink-0 text-foreground-muted"
          name={boardIcon}
          tint={boardFace?.color}
        />
        <span className="min-w-0 truncate font-display text-sm" title={name}>
          {name}
        </span>
      </div>
    </div>
  );
};

const hostOf = (url: string): string => {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
};

const pathOf = (url: string): string | null => {
  try {
    const { pathname, search } = new URL(url);
    const rest = `${pathname}${search}`.replace(/^\/+/, '');
    return rest === '' ? null : decodeURI(rest);
  } catch {
    return null;
  }
};

const linkCardLines = (card: LinkCard): { primary: string; secondary: string } => {
  const host = hostOf(card.url);

  return card.title === null
    ? { primary: card.siteName ?? host, secondary: pathOf(card.url) ?? host }
    : { primary: card.title, secondary: card.siteName ?? host };
};

const LinkBody = ({
  card,
  element,
  fetching,
  rendition,
}: {
  card: LinkCard;
  element: CanvasElement;
  fetching: boolean;
  rendition: number | null;
}) => {
  const preview = useAssetUrl(card.imageAssetId, rendition);
  // An icon is smaller than the narrowest rendition, so asking for one would only add a cache key.
  const icon = useAssetUrl(card.iconAssetId, null);

  const waiting = !card.fetched && fetching;
  const unreachable = !card.fetched && !fetching;
  const { primary, secondary } = linkCardLines(card);
  const fitScale = Math.min(element.width / LINK_SIZE.width, element.height / LINK_SIZE.height);

  return (
    <div className="relative shrink-0 grow basis-auto select-none">
      <div
        className="absolute left-0 top-0 flex origin-top-left flex-col"
        style={{
          width: element.width / fitScale,
          height: element.height / fitScale,
          transform: `scale(${fitScale})`,
        }}
      >
        <LinkFace
          card={card}
          icon={icon}
          preview={preview}
          primary={primary}
          secondary={secondary}
          unreachable={unreachable}
          waiting={waiting}
        />
      </div>
    </div>
  );
};

const LinkFace = ({
  card,
  preview,
  icon,
  primary,
  secondary,
  waiting,
  unreachable,
}: {
  card: LinkCard;
  preview: ReturnType<typeof useAssetUrl>;
  icon: ReturnType<typeof useAssetUrl>;
  primary: string;
  secondary: string;
  waiting: boolean;
  unreachable: boolean;
}) => {
  const { t } = useTranslation();

  return (
    <>
      <div
        className={cn(
          'relative flex min-h-16 grow basis-0 items-center justify-center overflow-hidden bg-surface-muted',
          waiting && 'animate-pulse',
        )}
      >
        {preview.url !== null && !preview.failed ? (
          <img
            alt=""
            className="absolute inset-0 h-full w-full object-cover"
            draggable={false}
            onError={preview.onError}
            src={preview.url}
          />
        ) : icon.url !== null && !icon.failed ? (
          <img
            alt=""
            className="size-12 object-contain"
            draggable={false}
            onError={icon.onError}
            src={icon.url}
          />
        ) : (
          <LinkGlyph className="size-6 text-foreground-muted" />
        )}
      </div>

      <div className="flex shrink-0 flex-col gap-1 p-3">
        <span className="line-clamp-2 font-display text-sm leading-tight" title={card.url}>
          {primary}
        </span>

        <span className="flex items-center gap-1.5 text-xs text-foreground-muted">
          {icon.url !== null && !icon.failed && (
            <img
              alt=""
              className="size-3.5 shrink-0 object-contain"
              onError={icon.onError}
              src={icon.url}
            />
          )}
          <span className="truncate">{secondary}</span>
        </span>

        {card.description !== null && (
          <span className="line-clamp-2 text-xs leading-snug text-foreground-muted">
            {card.description}
          </span>
        )}

        {waiting && <span className="text-xs text-foreground-muted">{t('link.reading')}</span>}
        {unreachable && <span className="text-xs text-danger">{t('link.unreachable')}</span>}
      </div>
    </>
  );
};

const ImagePlaceholder = ({
  children,
  pulse = false,
}: {
  children?: ReactNode;
  pulse?: boolean;
}) => (
  <div
    className={cn(
      'flex shrink-0 grow basis-auto select-none items-center justify-center',
      'bg-surface-muted p-4 text-center text-sm text-foreground-muted',
      pulse && 'animate-pulse',
    )}
  >
    {children}
  </div>
);

const ImageBody = ({
  element,
  rendition,
  uploading,
}: {
  element: CanvasElement;
  rendition: number | null;
  uploading: boolean;
}) => {
  const { t } = useTranslation();
  const assetId = elementAssetId(element);
  const { url, failed, onError } = useAssetUrl(assetId, rendition);
  // Reset per asset, not per url, so a better rendition never brings the placeholder back.
  const [arrived, setArrived] = useState(false);
  useEffect(() => setArrived(false), [assetId]);

  if (assetId === null) {
    return uploading ? (
      <ImagePlaceholder pulse>{t('image.uploading')}</ImagePlaceholder>
    ) : (
      <ImagePlaceholder>{t('image.interrupted')}</ImagePlaceholder>
    );
  }

  if (failed) {
    return (
      <div className="flex shrink-0 grow basis-auto select-none items-center justify-center p-4 text-center text-sm text-danger">
        {t('image.unavailable')}
      </div>
    );
  }

  if (url === null) return <ImagePlaceholder pulse />;

  return (
    <div className="relative m-1.5 shrink-0 grow basis-auto">
      {!arrived && (
        <div className="absolute inset-0 flex">
          <ImagePlaceholder pulse />
        </div>
      )}
      <img
        alt={t('image.alt')}
        className={cn(
          'h-full w-full select-none rounded-[3px] object-cover transition-opacity',
          arrived ? 'opacity-100' : 'opacity-0',
        )}
        draggable={false}
        onError={onError}
        onLoad={() => setArrived(true)}
        src={url}
      />
    </div>
  );
};

import {
  updateElement,
  boardDocOf,
  getViewSettings,
  replaceElements,
  restoreCards,
  restoreElements,
  setViewSettings,
  snapshotElements,
} from '@moodynote/board-doc';
import {
  hasWorkspaceRole,
  newElementId,
  type Asset,
  type TrashedCard,
  type Board,
  type BoardVersion,
  type BoardId,
  type ElementId,
  type WorkspaceId,
} from '@moodynote/shared-types';
import {
  ConfirmDialog,
  DEFAULT_HIGHLIGHTER_COLOR,
  DEFAULT_INK_COLOR,
  Presence,
  cn,
  inkColor,
  paperBackground,
} from '@moodynote/ui';
import { useQueryClient } from '@tanstack/react-query';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import * as Y from 'yjs';
import { errorMessage } from '../../lib/error-message';
import { InlineLoading } from '../../shell/app-loading';
import {
  containerTitle,
  findUnplacedChildren,
  linkedBoardId,
  outgrownPortals,
  pointsNowhere,
  placeContainer,
} from './canvas/containers';
import { alignedTo, distributedAlong, type Placement } from './canvas/arrange';
import { ArrowSettings } from './canvas/arrow-settings';
import { AnchorDot } from './canvas/arrow-view';
import {
  ARROW_END_KEYS,
  ARROW_WIDTH,
  DEFAULT_ARROW_STYLE,
  ANCHOR_GAP,
  addArrow,
  anchorHandles,
  canHoldArrow,
  elementNear,
  isArrowUnder,
  arrowsHolding,
  driftedArrows,
  moveArrowBy,
  placeArrows,
  arrowMidpoint,
  readArrow,
  reaimArrow,
  restyleArrow,
  settleArrowBoxes,
  type ArrowEnd,
  type ArrowEndKey,
  type ArrowStyle,
} from './canvas/arrows';
import { heldClipping, holdClipping } from './canvas/clipboard';
import { CanvasTools, ToolSettings } from './canvas/canvas-tools';
import { StickerSettings } from './canvas/sticker-settings';
import { Minimap } from './canvas/minimap';
import { VideoOverlay } from './canvas/video-view';
import {
  addVideoEmbed,
  addVideoUpload,
  attachEmbed,
  attachVideoUpload,
  isVideoFile,
  parseVideoUrl,
  uploadedVideo,
  videoCard,
  youtubeCover,
  type VideoEmbed,
} from './canvas/videos';
import { useWorkspaceTags } from '../search/search';
import {
  DEFAULT_SWATCH_COLOR,
  addSwatch,
  paletteOf,
  setSwatchColors,
  swatchLayout,
} from './canvas/swatches';
import { addFile, attachFile, openFile } from './canvas/files';
import {
  addStamp,
  loadStampPad,
  saveStampPad,
  stampOf,
  stampSize,
  type StampPad,
} from './canvas/stickers';
import {
  ERASER_REACH_PX,
  addDrawing,
  addShape,
  defaultSize,
  isShapeTool,
  toolOnBoard,
  isStrokeTool,
  isShapeUnder,
  isStrokeUnder,
  type CanvasTool,
  type Shape,
} from './canvas/drawing';
import { ElementView, renditionFor } from './canvas/element-view';
import { loadNoteEditor } from './canvas/note-editor';
import { EmptyBoardNote } from './empty-board-note';
import {
  IMAGE_MAX_SIDE,
  LINK_HEIGHT,
  LINK_WIDTH,
  NOTE_HEIGHT,
  NOTE_WIDTH,
  addImage,
  addLink,
  addNote,
  attachImage,
  attachPreview,
  elementAssetId,
  fitElement,
  imageBox,
  lowerElement,
  noteVariant,
  raiseElement,
  readElements,
  removeElement,
  resizeElement,
  rotateElement,
  setElementData,
  setLocked,
  type CanvasElement,
} from './canvas/elements';
import {
  FRAME_HEIGHT,
  FRAME_WIDTH,
  addFrame,
  minFrameSize,
  framedBy,
  moveFramed,
  movesWithFrame,
  placeChildren,
  placeFramed,
  readFrame,
  settleDrop,
} from './canvas/frames';
import {
  DRAG_THRESHOLD_PX,
  draggedBounds,
  draggedRect,
  GRID_SPACING,
  gridPlacements,
  isOverCanvas,
  placementFor,
  snappedToGrid,
  toBoardPoint,
  type Point,
  type Rect,
  type Viewport,
} from './canvas/geometry';
import { useMarkOpened } from '../workspace/use-shortcuts';
import { followMovedAway, useFollowing } from './use-following';
import { isTypingTarget } from './canvas/keys';
import { canLeadFrom, DIRECTION_KEYS, leadNote, type Direction } from './canvas/quick-connect';
import { readDraggedUrl, type DraggedUrl } from './drag-payload';
import { HandTag } from './canvas/hand-tag';
import { LaserLayer } from './canvas/laser-layer';
import {
  PLACEMENT_SIZE,
  PlacementGhost,
  StampGhost,
  UnchosenPlacement,
  type FileChoiceKind,
} from './canvas/placement-ghost';
import { RemoteCursor } from './canvas/remote-cursor';
import { RemoteDraft, draftingOf } from './canvas/remote-draft';
import {
  boundsOf,
  copyCorner,
  elementsWithin,
  outlineBox,
  selectionBounds,
  toggleSelection,
  withSelection,
} from './canvas/selection';
import { footprint, type RotatedRect } from './canvas/rotation';
import { CommentBadges, CommentPanel, type Drafts } from './canvas/comment-panel';
import {
  CommentToolbar,
  GroupOutline,
  GroupToolbar,
  SelectionToolbar,
} from './canvas/selection-toolbar';
import { CONTAINER_SIZE, FILE_SIZE, VIDEO_SIZE, type Size } from './canvas/sizing';
import { strokeOpacity, type Stroke, type StrokeTool } from './canvas/stroke';
import { useArrowDraft } from './canvas/use-arrow-draft';
import { ALIGN_REACH_PX, alignedToNeighbours, type Guide } from './canvas/alignment';
import { DraftPlacement, type Draft } from './canvas/draft-placement';
import {
  HISTORY_GLYPH,
  PLACE_GLYPH,
  PLACE_KEYS,
  PLACE_NAME,
  TOOL_KEYS,
  Tile,
  type PlacedCard,
} from './canvas/tool-tile';
import { useBoardStatus } from '../../shell/board-status-store';
import { useDragToPlace, type PlacementHandlers } from './canvas/use-drag-to-place';
import { useDrawing } from './canvas/use-drawing';
import { useLaser } from './canvas/use-laser';
import { useElementRevisions } from './canvas/use-element-revisions';
import { hushCards } from './canvas/card-motion';
import { useGlides } from './canvas/use-glides';
import { useSteady } from './canvas/use-steady';
import { useTouchGestures } from './canvas/use-touch-gestures';
import { useViewport } from './canvas/use-viewport';
import { ZoomControls } from './canvas/zoom-controls';
import { NOT_FOLLOWING } from './follow';
import { useFollowStore } from './follow-store';
import { FollowStrip } from './follow-strip';
import { HistoryPanel, VersionBanner } from './history-panel';
import { TrashPanel } from './trash-panel';
import { useInvalidateCardTrash, useTrashPanel } from './use-card-trash';
import { useRestoreBoards } from '../trash/use-trash';
import { ApiRequestError } from '../../lib/api-client';
import { fetchVersionState, useHistoryPanel, useSaveVersion } from './use-versions';
import { createTrails, useHeardTrails } from './laser';
import { askedColor, outOfReach, useHoldsSettled, usePresence, type Hand } from './presence';
import { useSession } from '../auth/session-store';
import { useWorkspaces } from '../workspace/use-workspaces';
import { isReadOnly } from './transport-status';
import { goneReason } from './board-gone';
import { threadsByElement } from './comments';
import { useCommentActions, useComments } from './use-comments';
import { BoardUnavailable } from './board-unavailable';
import { MentionDirectoryProvider, type LiveDirectory } from './mentions/directory';
import { useWorkspaceAccess } from '../workspace/use-workspace-access';
import { useBoardDoc } from './use-board-doc';
import {
  useBoards,
  useBreadcrumb,
  useCreateBoard,
  useDeleteBoard,
  useDeletionImpact,
  useRenameBoard,
  useSetBoardIcon,
  useSetBoardTags,
} from './use-boards';
import { isFetchableUrl, useLinkPreview } from './use-link-preview';
import { savePicture, useBoardExport } from '../export/export-menu';
import { useSaveTemplate } from '../templates/use-templates';
import { showToast } from '../../shell/toast';
import { useCommands, type Command } from '../commands/commands';
import { KEYS, isApple, keysText } from '../commands/keys';
import { exportRegion, frameContents } from '../export/region';
import { drawBoard } from '../export/snapshot';
import { useBoardPictures } from '../export/use-board-pictures';
import type { ExportFormat } from '../export/save';
import {
  IMAGE_ACCEPT,
  isUploadableImage,
  looksLikeImageUrl,
  readDimensions,
  useUpload,
} from './use-upload';

const ARRIVAL_GAP = 16;

const DUPLICATE_OFFSET = 24;

// Time for the restored cards to be saved and dropped from the server's trash list.
const TRASH_SAVED_DELAY_MS = 5000;

const ARROW_BOX_SETTLE_DELAY_MS = 400;

// A screen point, a corner already in board coordinates, or null for the middle of the view.
type Landing = Point | { corner: Point } | null;

type Arrival = { as: 'image' | 'video' | 'file'; file: File };

const arrivalByType = (file: File): Arrival => ({
  as: isUploadableImage(file) ? 'image' : isVideoFile(file) ? 'video' : 'file',
  file,
});

const ARRIVAL_SIZE: Record<Arrival['as'], Size> = {
  image: { width: IMAGE_MAX_SIDE, height: IMAGE_MAX_SIDE },
  video: VIDEO_SIZE,
  file: FILE_SIZE,
};

const HANDLE_REACH_PX = 10;

const assetDimensions = (asset: Asset): { width: number; height: number } | null =>
  asset.metadata.width != null && asset.metadata.height != null
    ? { width: asset.metadata.width, height: asset.metadata.height }
    : null;

export const BoardCanvasScreen = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const params = useParams<{ workspaceId: string; boardId: string }>();
  const workspaceId = params.workspaceId as WorkspaceId | undefined;
  const boardId = params.boardId as BoardId | undefined;
  useMarkOpened(boardId);

  const surface = useRef<HTMLDivElement>(null);
  const imagePicker = useRef<HTMLInputElement>(null);
  const filePicker = useRef<HTMLInputElement>(null);
  const world = useRef<HTMLDivElement>(null);
  const [isMinimapShown, setIsMinimapShown] = useState(() => {
    try {
      return window.localStorage.getItem(MINIMAP_KEY) === 'on';
    } catch {
      return false;
    }
  });
  const toggleMinimap = () => {
    setIsMinimapShown((wasShown) => {
      try {
        window.localStorage.setItem(MINIMAP_KEY, wasShown ? 'off' : 'on');
      } catch {
        // The choice is not remembered.
      }
      return !wasShown;
    });
  };
  const {
    viewport,
    panning,
    panReady,
    startPan,
    zoomBy,
    zoomTo,
    zoomToFit,
    reveal,
    centreOn,
    showRect,
    panBy,
    pinch,
  } = useViewport(surface, followMovedAway);
  const pastePoint = useRef<Point | null>(null);

  const boards = useBoards(workspaceId);
  const createBoard = useCreateBoard(workspaceId);
  const renameBoard = useRenameBoard(workspaceId);
  const setBoardIcon = useSetBoardIcon(workspaceId);
  const setBoardTags = useSetBoardTags(workspaceId);
  const workspaceTags = useWorkspaceTags(workspaceId);
  const {
    doc,
    awareness,
    send,
    docRevision,
    status,
    error,
    isSaving,
    saveError,
    retrySave,
    writable,
    canUndo,
    canRedo,
    undo,
    redo,
    endStep,
  } = useBoardDoc(boardId);
  const upload = useUpload();
  const linkPreview = useLinkPreview();
  const comments = useComments(boardId);
  const commentActions = useCommentActions(boardId);
  const threads = useMemo(() => threadsByElement(comments.data ?? []), [comments.data]);
  const access = useWorkspaceAccess(workspaceId);
  const sessionUser = useSession((state) => state.user);
  const directoryClient = useQueryClient();
  const mentionDirectory = useMemo<LiveDirectory>(
    () => ({
      people: new Map(
        (access.data ?? []).map((entry) => [
          entry.userId,
          {
            id: entry.userId,
            name: entry.displayName,
            avatarUrl: entry.avatarUrl,
            role: entry.role,
          },
        ]),
      ),
      places: new Map(
        (boards.data ?? []).map((board) => [
          board.id,
          { id: board.id, title: board.title, icon: board.icon, iconColor: board.iconColor },
        ]),
      ),
      isLoaded: { '@': access.isSuccess, '#': boards.isSuccess },
      me: sessionUser?.id ?? null,
      openBoard: (target) => void navigate(`/w/${workspaceId ?? ''}/b/${target}`),
      refreshPeople: () =>
        void directoryClient.invalidateQueries({ queryKey: ['workspace', workspaceId, 'access'] }),
    }),
    [
      access.data,
      access.isSuccess,
      boards.data,
      boards.isSuccess,
      sessionUser,
      navigate,
      workspaceId,
      directoryClient,
    ],
  );
  const [commentingElementId, setCommentingElementId] = useState<ElementId | null>(null);
  const commentDrafts = useMemo<Drafts>(() => new Map(), []);
  const path = useBreadcrumb(boardId);
  const boardGoneReason = goneReason(status === 'error' ? error : null, path.error);
  const [lastShownBoardId, setLastShownBoardId] = useState<BoardId | null>(null);
  useEffect(() => {
    if (status === 'ready' && boardId !== undefined) setLastShownBoardId(boardId);
  }, [status, boardId]);

  const [selection, setSelection] = useState<readonly ElementId[]>([]);
  // In screen coordinates.
  const [marquee, setMarquee] = useState<{ from: Point; to: Point; additive: boolean } | null>(
    null,
  );
  const [tool, setTool] = useState<CanvasTool>('select');
  const [stampPad, setStampPad] = useState(loadStampPad);
  const stampPanel = useRef<HTMLDivElement>(null);
  const toolbar = useRef<HTMLDivElement>(null);
  const nextStampId = useRef(newElementId());
  const [watchedVideoId, setWatchedVideoId] = useState<ElementId | null>(null);
  const [ink, setInk] = useState<Record<StrokeTool | 'shape', { color: string; size: number }>>({
    pen: { color: DEFAULT_INK_COLOR, size: defaultSize('pen') },
    marker: { color: DEFAULT_INK_COLOR, size: defaultSize('marker') },
    highlighter: { color: DEFAULT_HIGHLIGHTER_COLOR, size: defaultSize('highlighter') },
    shape: { color: DEFAULT_INK_COLOR, size: defaultSize('pen') },
  });
  const [arrowStyle, setArrowStyle] = useState<ArrowStyle>(DEFAULT_ARROW_STYLE);
  const [editingElementId, setEditingElementId] = useState<ElementId | null>(null);
  const user = useSession((state) => state.user);
  const workspaces = useWorkspaces();
  const role = workspaces.data?.find((workspace) => workspace.id === workspaceId)?.role ?? null;
  const [versionPreview, setVersionPreview] = useState<{
    version: BoardVersion;
    doc: Y.Doc;
  } | null>(null);
  const canEdit = !isReadOnly(writable, role);
  const readOnly = versionPreview !== null || !canEdit;
  useEffect(() => {
    if (canEdit) loadNoteEditor();
  }, [canEdit]);
  const commentRights = {
    me: user?.id ?? null,
    canComment: role !== null && hasWorkspaceRole(role, 'commenter'),
    canResolve: role !== null && hasWorkspaceRole(role, 'editor'),
    isOwner: role !== null && hasWorkspaceRole(role, 'owner'),
  };
  // A scope changed on reconnect is a changed role, which the workspace list carries too.
  const queryClient = useQueryClient();
  const lastScope = useRef(writable);
  useEffect(() => {
    const hasScopeChanged =
      lastScope.current !== null && writable !== null && lastScope.current !== writable;
    if (writable !== null) lastScope.current = writable;
    if (hasScopeChanged) void queryClient.invalidateQueries({ queryKey: ['workspaces'] });
  }, [writable, queryClient]);
  // Per board, not per connection, so a reconnect keeps its claim on a contested colour.
  const joinedAt = useMemo(() => Date.now(), [boardId]);
  const me = useMemo<Hand | null>(
    () =>
      user === null
        ? null
        : { id: user.id, name: user.displayName, color: askedColor(user), role, joinedAt },
    [user, role, joinedAt],
  );
  const {
    held,
    selectedBy,
    hands,
    cursors,
    drafts,
    ownPaint,
    clientId,
    publishHolding,
    publishSelection,
    publishCursor,
    publishDraft,
    publishLaser,
  } = usePresence(awareness, me);
  const trails = useMemo(() => createTrails(), []);
  useHeardTrails(awareness, trails);

  const followTo = useCallback(
    (id: BoardId) => void navigate(`/w/${workspaceId ?? ''}/b/${id}`),
    [navigate, workspaceId],
  );
  useFollowing({
    awareness,
    send,
    boardId,
    me: user?.id,
    readOnly,
    editing: editingElementId !== null,
    viewport,
    surface,
    showRect,
    hands,
    goTo: followTo,
  });
  const handBehind = (
    id: ElementId,
    clientsByElement: ReadonlyMap<ElementId, number | readonly number[]>,
  ) => {
    const client = clientsByElement.get(id);
    const first = typeof client === 'number' ? client : client?.[0];
    return first === undefined ? null : (hands.get(first) ?? null);
  };
  const [gestureHeldIds, setGestureHeldIds] = useState<readonly ElementId[]>([]);
  const canTouch = (element: CanvasElement) =>
    !readOnly && !element.locked && !outOfReach(element.id, held, gestureHeldIds, clientId);
  const holdSelection = (id: ElementId) =>
    setGestureHeldIds(
      (selection.includes(id) ? selection : [id]).filter(
        (each) =>
          !held.has(each) && elements.find((element) => element.id === each)?.locked !== true,
      ),
    );
  const releaseHold = () => setGestureHeldIds([]);
  // Only the client that changed the variant converts the text; every client has an editor on it.
  const [convertingNoteId, setConvertingNoteId] = useState<ElementId | null>(null);
  const settledHolds = useHoldsSettled(held);
  const selectedInAnotherHand =
    selection.length === 1 && selection[0] !== undefined && settledHolds.has(selection[0]);
  const [guides, setGuides] = useState<Guide[]>([]);
  const [hoverTargetId, setHoverTargetId] = useState<ElementId | null>(null);
  useEffect(() => {
    if (tool !== 'arrow') setHoverTargetId(null);
  }, [tool]);

  const reportStatus = useBoardStatus((state) => state.report);
  const clearStatus = useBoardStatus((state) => state.clear);
  useEffect(() => {
    reportStatus({
      isSaving,
      hasFailed: saveError !== null,
      retry: retrySave,
      isReadOnly: readOnly,
      isGone: boardGoneReason !== null,
    });
  }, [isSaving, saveError, retrySave, readOnly, boardGoneReason, reportStatus]);
  useEffect(() => clearStatus, [clearStatus]);
  const [placementDraft, setPlacementDraft] = useState<Draft | null>(null);
  const [unchosenPlacement, setUnchosenPlacement] = useState<{
    kind: FileChoiceKind;
    at: Point;
  } | null>(null);
  const leaveUnchosenPlacement = useCallback(() => setUnchosenPlacement(null), []);
  // Local, not in the document: a waiting element nobody is filling was interrupted.
  const [fillingElementIds, setFillingElementIds] = useState<ReadonlySet<ElementId>>(new Set());
  const [iconPickerElementId, setIconPickerElementId] = useState<ElementId | null>(null);
  const [deletingBoardId, setDeletingBoardId] = useState<BoardId | null>(null);

  useEffect(() => {
    if (!readOnly) return;
    setTool((current) => (current === 'laser' ? current : 'select'));
    setEditingElementId(null);
    setPlacementDraft(null);
    setUnchosenPlacement(null);
  }, [readOnly]);

  useEffect(() => {
    setSelection([]);
    setEditingElementId(null);
    setUnchosenPlacement(null);
  }, [boardId]);

  const clearSelection = () => {
    setSelection([]);
    setEditingElementId(null);
    setIconPickerElementId(null);
  };

  const chooseTool = (next: CanvasTool) => {
    setTool(next);
    if (toolOnBoard(next) !== 'select') clearSelection();
  };
  const boardTool = toolOnBoard(tool);

  const inkKey = isStrokeTool(tool) ? tool : isShapeTool(tool) ? 'shape' : null;
  const toolInk = inkKey === null ? ink.pen : ink[inkKey];

  const select = (id: ElementId, additive: boolean) => {
    setSelection((current) => toggleSelection(current, id, additive));
    setEditingElementId((current) => (current === id ? current : null));
  };

  const listedTitles = useMemo(
    () =>
      boards.data === undefined
        ? null
        : new Map(boards.data.map((board) => [board.id, board.title])),
    [boards.data],
  );
  const boardFaces = useMemo(
    () =>
      boards.data === undefined
        ? null
        : new Map(
            boards.data.map((board) => [
              board.id,
              { icon: board.icon, color: board.iconColor, pictureVersion: board.thumbnailVersion },
            ]),
          ),
    [boards.data],
  );

  const shownDoc = versionPreview?.doc ?? doc;
  // Depends on the revision, not on the doc: the doc is mutated in place and keeps its identity.
  const storedElements = useMemo(
    () => (shownDoc === null ? [] : readElements(shownDoc)),
    [shownDoc, docRevision],
  );
  const glide = useGlides();
  const holdingHands = new Set(held.values());
  const glided = storedElements.map((element) => {
    const at = glide(`e:${element.id}`, element, versionPreview === null && held.has(element.id));
    return at.x === element.x && at.y === element.y ? element : { ...element, x: at.x, y: at.y };
  });
  const elementsToPlace = glided.every((element, index) => element === storedElements[index])
    ? storedElements
    : glided;
  // Children before arrows: an arrow reads a framed card's position once its frame is added.
  const elements = useMemo(() => placeArrows(placeChildren(elementsToPlace)), [elementsToPlace]);

  const drawn = useRef({ elements, scale: viewport.scale });
  drawn.current = { elements, scale: viewport.scale };
  const drawRegion = useCallback((includedIds: ReadonlySet<ElementId> | null) => {
    const node = world.current;
    if (node === null) return Promise.reject(new Error('The board is not drawn.'));
    const { elements: shown, scale } = drawn.current;
    return drawBoard({ world: node, scale, region: exportRegion(shown, includedIds), includedIds });
  }, []);
  const boardTitle = boards.data?.find((entry) => entry.id === boardId)?.title ?? null;
  const drawable = shownDoc !== null;

  const saveTemplate = useSaveTemplate(workspaceId);
  const keepAsTemplate = useRef<(frame: CanvasElement | null) => void>(() => undefined);
  keepAsTemplate.current = (frame) => {
    if (shownDoc === null) return;
    saveTemplate.mutate(
      {
        doc: shownDoc,
        frameId: frame?.id ?? null,
        name:
          frame === null
            ? (boardTitle ?? t('board.card'))
            : (readFrame(frame)?.title ?? t('export.frame')),
      },
      {
        onSuccess: () => showToast({ text: t('templates.saved') }),
        onError: () =>
          showToast({
            text: t('templates.saveFailed'),
            failed: true,
            action: { label: t('export.retry'), run: () => keepAsTemplate.current(frame) },
          }),
      },
    );
  };
  const hasCopyableCards = elements.some((element) => element.type !== 'container');

  useEffect(() => {
    if (!drawable) return undefined;
    useBoardExport.getState().set({
      title: boardTitle ?? t('board.card'),
      draw: () => drawRegion(null),
      saveTemplate: canEdit && hasCopyableCards ? () => keepAsTemplate.current(null) : null,
    });
    return () => useBoardExport.getState().set(null);
  }, [drawable, boardTitle, drawRegion, t, canEdit, hasCopyableCards]);
  const exportFrame = (frame: CanvasElement, format: ExportFormat) =>
    savePicture(
      () => drawRegion(frameContents(drawn.current.elements, frame.id)),
      format,
      readFrame(frame)?.title ?? t('export.frame'),
      t('export.frame'),
    );

  useBoardPictures({ boardId, doc, world, drawn, active: !readOnly });

  useEffect(() => {
    if (doc === null || readOnly || status !== 'ready') return;
    const grown = outgrownPortals(storedElements);
    if (grown.length === 0) return;
    doc.transact(() => {
      for (const { id, ...box } of grown) updateElement(doc, id, box, 'fit');
    });
  }, [doc, storedElements, readOnly, status]);

  const isTrashOpen = useTrashPanel((state) => state.open);
  const restoreBoardFromTrash = useRestoreBoards(workspaceId);
  const forgetCardTrash = useInvalidateCardTrash(boardId);
  const restoreFromTrash = async (cards: TrashedCard[], trash: TrashedCard[]) => {
    if (doc === null) return;
    for (const card of cards) {
      if (card.linkedBoardId === null) continue;
      // A 404 means the board was already restored from the workspace trash.
      await restoreBoardFromTrash.mutateAsync([card.linkedBoardId]).catch((error: unknown) => {
        if (!(error instanceof ApiRequestError && error.status === 404)) throw error;
      });
    }
    restoreCards(doc, cards, trash);
    setTimeout(() => void forgetCardTrash(), TRASH_SAVED_DELAY_MS);
  };

  const isHistoryOpen = useHistoryPanel((state) => state.open);
  const saveVersion = useSaveVersion(boardId);
  const leavePreview = useCallback(() => {
    setVersionPreview((current) => {
      current?.doc.destroy();
      return null;
    });
    setSelection([]);
  }, []);
  const hasOwnerRights =
    role === 'owner' || user?.globalRole === 'super_admin' || user?.globalRole === 'owner';
  const mayChangeVersion = (chosen: BoardVersion) =>
    canEdit && (!chosen.manual || hasOwnerRights || chosen.createdBy?.id === user?.id);
  useEffect(() => leavePreview, [boardId, leavePreview]);
  useLayoutEffect(() => {
    hushCards();
  }, [boardId, status, versionPreview]);
  useLayoutEffect(() => {
    if (status !== 'ready') hushCards();
  });

  const viewVersion = (chosen: BoardVersion) => {
    if (boardId === undefined) return;
    void fetchVersionState(boardId, chosen.id)
      .then((state) => {
        setVersionPreview((current) => {
          current?.doc.destroy();
          return { version: chosen, doc: boardDocOf(state) };
        });
        setSelection([]);
        setEditingElementId(null);
        useFollowStore.getState().set({ follow: NOT_FOLLOWING });
        if (window.matchMedia('(max-width: 639px)').matches)
          useHistoryPanel.getState().setOpen(false);
      })
      .catch(() => undefined);
  };

  const saveNow = (label: string | null) => {
    if (doc === null) return;
    saveVersion.mutate({ state: Y.encodeStateAsUpdate(doc), label });
  };

  const restoreVersion = async () => {
    if (doc === null || versionPreview === null) return;
    await saveVersion.mutateAsync({
      state: Y.encodeStateAsUpdate(doc),
      label: t('history.beforeRestore'),
    });
    endStep();
    replaceElements(doc, versionPreview.doc);
    endStep();
    leavePreview();
  };

  const [searchParams, setSearchParams] = useSearchParams();
  const focusElementId = searchParams.get('focus');
  useEffect(() => {
    if (focusElementId === null || status !== 'ready') return;
    const target = elements.find((element) => element.id === focusElementId);
    if (target !== undefined) {
      setSelection([target.id]);
      zoomToFit(footprint(target));
      if (searchParams.get('comments') === '1') setCommentingElementId(target.id);
    }
    setSearchParams({}, { replace: true });
  }, [focusElementId, status, elements, searchParams, setSearchParams, zoomToFit]);

  const unlistedPortals = useMemo(
    () =>
      listedTitles === null
        ? []
        : elements.flatMap((element) => {
            const id = linkedBoardId(element);
            return id === null || listedTitles.has(id)
              ? []
              : [{ id, title: containerTitle(element) }];
          }),
    [elements, listedTitles],
  );
  const [refetchAskedAt, setRefetchAskedAt] = useState<ReadonlyMap<BoardId, number>>(new Map());
  const refetchBoards = boards.refetch;
  useEffect(() => {
    const fresh = unlistedPortals.filter(({ id }) => !refetchAskedAt.has(id));
    if (fresh.length === 0) return;
    const now = Date.now();
    setRefetchAskedAt(
      (current) => new Map([...current, ...fresh.map(({ id }) => [id, now] as const)]),
    );
    void refetchBoards();
  }, [unlistedPortals, refetchAskedAt, refetchBoards]);

  // Null until the list arrives: a portal reads an id missing from a loaded map as a deleted board.
  const boardTitles = useMemo(() => {
    if (listedTitles === null) return null;
    const waiting = unlistedPortals.filter(({ id }) => {
      const asked = refetchAskedAt.get(id);
      return asked === undefined || boards.isFetching || boards.dataUpdatedAt < asked;
    });
    if (waiting.length === 0) return listedTitles;
    const known = new Map(listedTitles);
    for (const { id, title } of waiting) known.set(id, title ?? t('board.card'));
    return known;
  }, [listedTitles, unlistedPortals, refetchAskedAt, boards.isFetching, boards.dataUpdatedAt, t]);

  const view = useMemo(
    () =>
      doc === null
        ? { showDotGrid: true, snapToGrid: false, snapToCards: true }
        : getViewSettings(doc),
    [doc, docRevision],
  );

  // Not before the first sync: the empty document would show every sublevel as unplaced.
  const unplacedBoards = useMemo(
    () =>
      doc === null || boardId === undefined || status !== 'ready'
        ? []
        : findUnplacedChildren(doc, boards.data ?? [], boardId),
    [doc, boards.data, boardId, status, docRevision],
  );

  const onlySelectedId = selection.length === 1 ? selection[0] : null;
  const selectedElement = elements.find((element) => element.id === onlySelectedId) ?? null;
  const commentingElement =
    commentingElementId === null
      ? null
      : (elements.find((element) => element.id === commentingElementId) ?? null);
  const closeComments = useCallback(() => setCommentingElementId(null), []);
  const selectedBoardId = selectedElement === null ? null : linkedBoardId(selectedElement);
  const isSelectedBoardGone = pointsNowhere(selectedBoardId, boardTitles);
  const groupBox = selection.length > 1 ? selectionBounds(elements, selection) : null;
  const aimingArrow = selectedElement?.type === 'arrow' && !readOnly ? selectedElement : null;
  const aimingEnds = aimingArrow?.ends ?? null;
  const aimingAnchors = aimingArrow === null ? null : readArrow(aimingArrow);
  const movable = elements.filter(
    (element) =>
      canTouch(element) && selection.includes(element.id) && !movesWithFrame(element, selection),
  );
  const lockedChosen = elements.filter(
    (element) => element.locked && selection.includes(element.id),
  );

  const surfaceBounds = () => surface.current?.getBoundingClientRect() ?? null;

  // Null off the canvas, which a drag reads as a pause.
  const boardPoint = (point: Point): Point | null => {
    const rect = surfaceBounds();
    return rect === null || !isOverCanvas(rect, point) ? null : toBoardPoint(rect, viewport, point);
  };

  // Null while the gesture is still a click.
  const caughtByMarquee = (marqueeEnds: {
    from: Point;
    to: Point;
  }): readonly ElementId[] | null => {
    const rect = surfaceBounds();
    const distanceMoved =
      Math.abs(marqueeEnds.to.x - marqueeEnds.from.x) +
      Math.abs(marqueeEnds.to.y - marqueeEnds.from.y);
    if (rect === null || distanceMoved < DRAG_THRESHOLD_PX) return null;

    return elementsWithin(elements, draggedRect(rect, viewport, marqueeEnds.from, marqueeEnds.to));
  };

  const selectedWith = (caughtIds: readonly ElementId[] | null): readonly ElementId[] =>
    caughtIds === null
      ? selection
      : marquee?.additive
        ? withSelection(selection, caughtIds)
        : caughtIds;

  const highlightedIds = selectedWith(marquee === null ? null : caughtByMarquee(marquee));

  const cascade = useRef({ count: 0, viewport: null as Viewport | null });

  const snapPoint = (point: Point): Point =>
    view.snapToGrid ? { x: snappedToGrid(point.x), y: snappedToGrid(point.y) } : point;

  const landingCorner = (drop: Landing, width: number, height: number): Point | null => {
    if (drop !== null && 'corner' in drop) return drop.corner;

    const rect = surfaceBounds();
    const corner = rect === null ? null : placementFor(rect, viewport, { width, height }, drop);
    if (corner === null) return null;
    if (drop !== null) return snapPoint(corner);

    const state = cascade.current;
    const isSameViewport =
      state.viewport?.x === viewport.x &&
      state.viewport?.y === viewport.y &&
      state.viewport?.scale === viewport.scale;
    if (!isSameViewport) {
      state.count = 0;
      state.viewport = { ...viewport };
    }

    const offset = state.count * DUPLICATE_OFFSET;
    state.count += 1;
    return snapPoint({ x: corner.x + offset, y: corner.y + offset });
  };

  const leadFrom = (sourceId: ElementId, direction: Direction): boolean => {
    if (doc === null || readOnly) return false;
    const source = elements.find((element) => element.id === sourceId);
    if (source === undefined || !canLeadFrom(source)) return false;

    endStep();
    const { id, box } = leadNote(doc, elements, source, direction, arrowStyle, snapPoint);
    setSelection([id]);
    setEditingElementId(id);
    reveal(box);
    return true;
  };

  const typedInElementId = (target: EventTarget | null): string | null =>
    target instanceof HTMLElement
      ? (target.closest('[data-element-id]')?.getAttribute('data-element-id') ?? null)
      : null;

  const leadsOnTab = (id: ElementId): boolean => {
    const element = elements.find((entry) => entry.id === id);
    return element?.type === 'note' && noteVariant(element) !== 'checklist';
  };

  const isOnBoard = (target: EventTarget | null): boolean =>
    target === document.body ||
    (target instanceof HTMLElement &&
      surface.current?.contains(target) === true &&
      target.closest('button, a, [role="menuitem"], [role="option"], [role="dialog"]') === null);

  const createNote = (drop: Point | null) => {
    const at = landingCorner(drop, NOTE_WIDTH, NOTE_HEIGHT);
    if (doc === null || at === null) return;

    endStep();
    const id = addNote(doc, at);
    setSelection([id]);
    setEditingElementId(id);
  };

  const pasteText = (text: string, drop: Point | null) => {
    const at = landingCorner(drop, NOTE_WIDTH, NOTE_HEIGHT);
    if (doc === null || at === null) return;

    endStep();
    const id = addNote(doc, at, text);
    setEditingElementId(null);
    setSelection([id]);
  };

  const createFrame = (drop: Point | null) => {
    const at = landingCorner(drop, FRAME_WIDTH, FRAME_HEIGHT);
    if (doc === null || at === null) return;

    endStep();
    const id = addFrame(doc, at);
    setSelection([id]);
    setEditingElementId(null);
  };

  const canStampLand = (point: Point): boolean => {
    const panel = stampPanel.current?.getBoundingClientRect();
    return isPointOverCanvas(point) && (panel === undefined || !isOverCanvas(panel, point));
  };

  const placeStamp = (held: StampPad['held'], drop: Point | null) => {
    const stamp = stampOf(stampPad, held, new Date());
    const { width, height } = stampSize(stamp);
    const targetDoc = doc;
    if (targetDoc === null || readOnly || (drop !== null && !canStampLand(drop))) return;
    const at = landingCorner(drop, width, height);
    if (at === null) return;

    endStep();
    const id = nextStampId.current;
    nextStampId.current = newElementId();
    targetDoc.transact(() => {
      addStamp(targetDoc, at, stamp, id);
      const board = placeChildren(readElements(targetDoc));
      const stamped = board.find((element) => element.id === id);
      if (stamped !== undefined) settleDrop(targetDoc, board, [stamped]);
    });
    setSelection([id]);
    setEditingElementId(null);
    // The keys belong to the board after a drag: Space pans, and would press the tile again.
    if (drop !== null && document.activeElement instanceof HTMLElement)
      document.activeElement.blur();
  };

  const startBoard = (drop: Point | null) => {
    const at = landingCorner(drop, CONTAINER_SIZE.width, CONTAINER_SIZE.height);
    if (at !== null) setPlacementDraft({ kind: 'board', value: '', at, template: null });
  };

  const startLink = (drop: Point | null) => {
    const at = landingCorner(drop, LINK_WIDTH, LINK_HEIGHT);
    if (at !== null) setPlacementDraft({ kind: 'link', value: '', at, template: null });
  };

  const submitDraft = (value: string) => {
    if (doc === null || placementDraft === null) return;

    if (placementDraft.kind === 'link') {
      setPlacementDraft(null);
      void placeLink(value, placementDraft.at);
      return;
    }

    if (boardId === undefined) return;
    createBoard.mutate(
      { title: value, parentBoardId: boardId, template: placementDraft.template },
      {
        // The board row must exist before the element that points at it.
        onSuccess: (board: Board) => {
          endStep();
          placeContainer(doc, board, placementDraft.at);
          setPlacementDraft(null);
        },
      },
    );
  };

  const copySelection = (clipboard: DataTransfer | null): boolean => {
    if (shownDoc === null || selection.length === 0 || clipboard === null) return false;

    const clipping = snapshotElements(shownDoc, selection);
    if (clipping === null) return false;

    holdClipping(clipboard, clipping);
    return true;
  };

  const pasteClipping = (clipboard: DataTransfer | null, drop: Point | null): boolean => {
    const clipping = heldClipping(clipboard);
    if (doc === null || clipping === null) return false;

    const at = landingCorner(drop, clipping.width, clipping.height);
    if (at === null) return false;

    endStep();
    const created = restoreElements(doc, clipping, at);
    setEditingElementId(null);
    setSelection(created);
    return created.length > 0;
  };

  const duplicateSelection = () => {
    const corner = copyCorner(elements, selection);
    if (doc === null || corner === null) return;

    const clipping = snapshotElements(doc, selection);
    if (clipping === null) return;

    endStep();
    const created = restoreElements(doc, clipping, {
      x: corner.x + DUPLICATE_OFFSET,
      y: corner.y + DUPLICATE_OFFSET,
    });
    clipping.holder.destroy();

    setEditingElementId(null);
    setSelection(created);
  };

  const moveSelection = (id: ElementId, dx: number, dy: number) => {
    if (doc === null) return;

    const chosenIds = selection.includes(id) ? selection : [id];
    const moving = elements.filter(
      (element) => canTouch(element) && chosenIds.includes(element.id),
    );

    doc.transact(() => {
      for (const element of moving) {
        if (movesWithFrame(element, chosenIds)) continue;
        if (element.type === 'arrow') moveArrowBy(doc, element, dx, dy);
        else moveFramed(doc, elements, element, dx, dy);
      }
    });
  };

  // A null target means the drag ended, which clears the guides.
  const alignDrag = (id: ElementId, target: Rect | null) => {
    if (target === null || !view.snapToCards) {
      if (guides.length > 0) setGuides([]);
      return null;
    }

    const chosenIds = selection.includes(id) ? selection : [id];
    const neighbours = elements
      .filter(
        (element) =>
          !chosenIds.includes(element.id) &&
          element.type !== 'arrow' &&
          element.type !== 'drawing' &&
          !movesWithFrame(element, chosenIds),
      )
      .map(footprint);

    const alignment = alignedToNeighbours(target, neighbours, ALIGN_REACH_PX / viewport.scale);
    if (alignment.guides.length > 0 || guides.length > 0) setGuides(alignment.guides);
    return alignment;
  };

  const dropSelection = (id: ElementId) => {
    if (doc === null) return;

    const chosenIds = selection.includes(id) ? selection : [id];
    const dropped = elements.filter(
      (element) =>
        canTouch(element) &&
        chosenIds.includes(element.id) &&
        element.type !== 'arrow' &&
        !movesWithFrame(element, chosenIds),
    );

    settleDrop(doc, elements, dropped);
  };

  const removalFor = (ids: readonly ElementId[]): ElementId[] => {
    const withFramed = [...ids, ...framedBy(elements, ids)];
    return [...new Set([...withFramed, ...arrowsHolding(elements, withFramed)])];
  };

  const removeSelection = () => {
    if (doc === null || selection.length === 0) return;

    const removableIds = selection.filter((id) => {
      const element = elements.find((candidate) => candidate.id === id);
      return element !== undefined && canTouch(element);
    });
    if (removableIds.length === 0) return;

    endStep();
    doc.transact(() => {
      for (const id of removalFor(removableIds)) removeElement(doc, id);
    });
    const kept = selection.filter((id) => !removableIds.includes(id));
    if (kept.length === 0) clearSelection();
    else setSelection(kept);
  };

  const lockElements = (ids: readonly ElementId[], locked: boolean) => {
    if (doc === null) return;
    const reachable = ids.filter((id) => {
      const element = elements.find((candidate) => candidate.id === id);
      return element !== undefined && !outOfReach(id, held, gestureHeldIds, clientId);
    });
    if (reachable.length === 0) return;

    endStep();
    doc.transact(() => {
      for (const id of reachable) setLocked(doc, id, locked);
    });
  };

  const arrange = (moves: readonly Placement[]) => {
    if (doc === null || moves.length === 0) return;

    const movesById = new Map(moves.map((move) => [move.id, move]));
    const arrangedElements = elements.map((element) => {
      const move = movesById.get(element.id);
      return move === undefined ? element : { ...element, x: move.x, y: move.y };
    });

    endStep();
    doc.transact(() => {
      for (const element of arrangedElements) {
        const move = movesById.get(element.id);
        if (move !== undefined) placeFramed(doc, elements, element, move.x, move.y);
      }
      settleDrop(
        doc,
        arrangedElements,
        arrangedElements.filter((element) => movesById.has(element.id) && element.type !== 'arrow'),
      );
    });
  };

  const commitStroke = (stroke: Stroke, drawnAtScale: number) => {
    if (doc === null) return;

    endStep();
    addDrawing(doc, stroke, drawnAtScale);
  };

  const commitShape = (shape: Shape) => {
    if (doc === null) return;

    endStep();
    addShape(doc, shape);
  };

  const commitArrow = (draft: { source: ArrowEnd; target: ArrowEnd }) => {
    if (doc === null) return;

    endStep();
    addArrow(doc, elements, { ...arrowStyle, ...draft });
  };

  const eraseAt = (point: Point) => {
    if (doc === null) return;

    const reach = ERASER_REACH_PX / viewport.scale;
    const rubbed = elements.filter(
      (element) =>
        canTouch(element) &&
        (isStrokeUnder(element, point, reach) ||
          isShapeUnder(element, point, reach) ||
          isArrowUnder(element, point, reach)),
    );
    if (rubbed.length === 0) return;

    // No step closed here: the press holds one step open for the whole sweep.
    doc.transact(() => {
      for (const element of rubbed) removeElement(doc, element.id);
    });
  };

  const drawing = useDrawing({
    color: toolInk.color,
    toBoardPoint: boardPoint,
    onCommit: commitStroke,
    onCommitShape: commitShape,
    onErase: eraseAt,
    scale: viewport.scale,
    size: toolInk.size,
    snap: snapPoint,
    tool,
  });

  const laser = useLaser({
    toBoardPoint: boardPoint,
    publish: publishLaser,
    scale: viewport.scale,
    trails,
  });

  const aimArrow = (id: ElementId, which: ArrowEndKey, end: ArrowEnd) => {
    const element = elements.find((entry) => entry.id === id);
    if (doc === null || element === undefined) return;

    // No step closed here: the press that took the end opened it.
    reaimArrow(doc, element, which, end);
  };

  const connector = useArrowDraft({
    elements,
    toBoardPoint: boardPoint,
    onAim: (id, which, end) => {
      const element = elements.find((candidate) => candidate.id === id);
      if (doc !== null && element !== undefined) reaimArrow(doc, element, which, end);
    },
    onCommit: commitArrow,
    onReaim: aimArrow,
    onDraft: (draft) =>
      publishDraft(draft === null ? null : draftingOf(draft.source, draft.target, draft.style)),
    scale: viewport.scale,
    style: arrowStyle,
  });

  useTouchGestures(surface, {
    toolInHand: () => boardTool !== 'select',
    isSelected: (id) => selection.includes(id),
    select: (id) => select(id, false),
    clearSelection,
    startMarquee: (at) => {
      clearSelection();
      setMarquee({ from: at, to: at, additive: false });
    },
    cancelOneFinger: () => {
      setMarquee(null);
      drawing.cancel();
      connector.cancel();
      laser.cancel();
    },
    panBy,
    pinch,
  });

  const boxes = useMemo<ReadonlyMap<ElementId, RotatedRect>>(
    () => new Map(elements.map((element) => [element.id, element])),
    [elements],
  );

  const aimingId = connector.aiming?.reaimedId ?? null;
  useEffect(() => {
    const holding = [...gestureHeldIds];
    if (editingElementId !== null && !holding.includes(editingElementId))
      holding.push(editingElementId);
    if (aimingId !== null && !holding.includes(aimingId)) holding.push(aimingId);
    publishHolding(holding);
  }, [gestureHeldIds, editingElementId, aimingId, publishHolding]);

  useEffect(() => {
    publishSelection(selection);
  }, [selection, publishSelection]);

  const boardPointRef = useRef(boardPoint);
  boardPointRef.current = boardPoint;
  const pointerAt = useRef<Point | null>(null);
  const panningRef = useRef(panning);
  panningRef.current = panning;
  // On the window in the capture phase: a drag captures the pointer on the element.
  useEffect(() => {
    const move = (event: PointerEvent) => {
      if (event.pointerType === 'touch') return;
      pointerAt.current = { x: event.clientX, y: event.clientY };
      // During a pan the view here is a frame old; the effect below publishes once it has moved.
      if (panningRef.current) return;
      publishCursor(boardPointRef.current(pointerAt.current));
    };
    const forgetPointer = () => {
      pointerAt.current = null;
      publishCursor(null);
    };
    window.addEventListener('pointermove', move, true);
    document.documentElement.addEventListener('mouseleave', forgetPointer);
    window.addEventListener('blur', forgetPointer);
    return () => {
      window.removeEventListener('pointermove', move, true);
      document.documentElement.removeEventListener('mouseleave', forgetPointer);
      window.removeEventListener('blur', forgetPointer);
    };
  }, [publishCursor]);
  useEffect(() => {
    if (pointerAt.current === null) return;
    const at = boardPointRef.current(pointerAt.current);
    publishCursor(at !== null && panning ? { ...at, grab: true } : at);
  }, [viewport, panning, publishCursor]);

  // WebKit starts a text selection from a press on the canvas despite user-select: none.
  useEffect(() => {
    const refuse = (event: Event) => {
      const { target } = event;
      const at =
        target instanceof Element ? target : target instanceof Node ? target.parentElement : null;
      if (at?.closest('.canvas-surface') == null) return;
      if (at.closest('[contenteditable="true"], input, textarea') !== null) return;
      event.preventDefault();
    };
    document.addEventListener('selectstart', refuse, true);
    return () => document.removeEventListener('selectstart', refuse, true);
  }, []);

  useEffect(() => {
    if (doc === null || readOnly) return;

    const settle = window.setTimeout(() => {
      const drifted = driftedArrows(elements);
      if (drifted.length > 0) settleArrowBoxes(doc, drifted);
    }, ARROW_BOX_SETTLE_DELAY_MS);

    return () => window.clearTimeout(settle);
  }, [doc, elements, readOnly]);

  const raiseSelection = () => {
    if (doc === null) return;
    // In render order, so a group keeps its own layering.
    doc.transact(() => {
      for (const element of elements) {
        if (selection.includes(element.id) && canTouch(element)) raiseElement(doc, element.id);
      }
    });
  };

  const lowerSelection = () => {
    if (doc === null) return;
    // In reverse render order, so a group keeps its own layering.
    doc.transact(() => {
      for (const element of [...elements].reverse()) {
        if (selection.includes(element.id) && canTouch(element)) lowerElement(doc, element.id);
      }
    });
  };

  const placeEmbed = async (embed: VideoEmbed, at: Point) => {
    const targetDoc = doc;
    if (targetDoc === null || workspaceId === undefined) return;

    endStep();
    const id = addVideoEmbed(targetDoc, at, embed);
    setSelection([id]);
    setEditingElementId(null);
    setFillingElementIds((current) => new Set(current).add(id));

    const [preview, cover] = await Promise.all([
      linkPreview.fetchPreview(workspaceId, embed.url),
      embed.provider === 'youtube'
        ? upload.sendUrl(workspaceId, youtubeCover(embed.videoId))
        : Promise.resolve(null),
    ]);
    attachEmbed(targetDoc, id, {
      title: preview?.title ?? null,
      thumbnailAssetId: cover?.id ?? preview?.imageAssetId ?? null,
    });

    setFillingElementIds((current) => {
      const remaining = new Set(current);
      remaining.delete(id);
      return remaining;
    });
  };

  const placeLink = async (url: string, at: Point) => {
    if (doc === null || workspaceId === undefined) return;
    const embed = parseVideoUrl(url);
    if (embed !== null) {
      await placeEmbed(embed, at);
      return;
    }

    endStep();
    const id = addLink(doc, at, url);
    setSelection([id]);
    setEditingElementId(null);
    setFillingElementIds((current) => new Set(current).add(id));

    const preview = await linkPreview.fetchPreview(workspaceId, url);
    if (preview !== null) attachPreview(doc, id, preview);

    setFillingElementIds((current) => {
      const remaining = new Set(current);
      remaining.delete(id);
      return remaining;
    });
  };

  const placeRemoteImage = async (url: string, drop: Point | null): Promise<boolean> => {
    if (doc === null || workspaceId === undefined) return false;

    const at = landingCorner(drop, IMAGE_MAX_SIDE, IMAGE_MAX_SIDE);
    if (at === null) return false;

    endStep();
    // No dimensions: reading them would make the browser fetch from the remote site.
    const id = addImage(doc, at, null, null);
    setEditingElementId(null);
    setSelection([id]);
    setFillingElementIds((current) => new Set(current).add(id));

    const asset = await upload.sendUrl(workspaceId, url);
    // The 'upload' origin keeps the removal off the undo history.
    if (asset === null) removeElement(doc, id, 'upload');
    else attachImage(doc, id, asset.id, assetDimensions(asset));

    setFillingElementIds((current) => {
      const remaining = new Set(current);
      remaining.delete(id);
      return remaining;
    });

    return asset !== null;
  };

  const placeDraggedUrl = async (dragged: DraggedUrl, drop: Point | null) => {
    if (dragged.image !== null && (await placeRemoteImage(dragged.image, drop))) return;

    const url = dragged.page ?? dragged.image;
    const at = landingCorner(drop, LINK_WIDTH, LINK_HEIGHT);
    if (url !== null && at !== null) await placeLink(url, at);
  };

  const placeArrivals = async (arrivals: readonly Arrival[], drop: Landing) => {
    const targetDoc = doc;
    const firstArrival = arrivals[0];
    if (targetDoc === null || workspaceId === undefined || firstArrival === undefined) return;

    const measuredArrivals = await Promise.all(
      arrivals.map(async ({ as, file }) => ({
        as,
        file,
        natural: as === 'image' ? await readDimensions(file) : null,
      })),
    );

    const start = landingCorner(
      drop,
      ARRIVAL_SIZE[firstArrival.as].width,
      ARRIVAL_SIZE[firstArrival.as].height,
    );
    if (start === null) return;

    // One step for the batch: the synchronous placements below merge into it.
    endStep();

    const spots = gridPlacements(
      measuredArrivals.map(({ as, natural }) =>
        as === 'image' ? imageBox(natural?.width, natural?.height) : ARRIVAL_SIZE[as],
      ),
      start,
      ARRIVAL_GAP,
    );
    const placedArrivals = measuredArrivals.map(({ as, file, natural }, index) => {
      const at = spots[index] ?? start;
      const id =
        as === 'image'
          ? addImage(targetDoc, at, null, natural)
          : as === 'video'
            ? addVideoUpload(targetDoc, at, file.name === '' ? 'video' : file.name)
            : addFile(targetDoc, at, {
                filename: file.name === '' ? 'file' : file.name.slice(0, 255),
                sizeBytes: file.size,
                mimeType: file.type,
              });
      return { id, as, file, natural };
    });

    setEditingElementId(null);
    setSelection(placedArrivals.map((entry) => entry.id));
    setFillingElementIds(
      (current) => new Set([...current, ...placedArrivals.map((entry) => entry.id)]),
    );

    const sendByKind = { image: upload.sendImage, video: upload.sendVideo, file: upload.sendFile };

    await Promise.all(
      (['image', 'video', 'file'] as const).map(async (kind) => {
        for (const { id, as, file, natural } of placedArrivals) {
          if (as !== kind) continue;

          const asset = await sendByKind[kind](workspaceId, file);
          if (asset === null) removeElement(targetDoc, id, 'upload');
          else if (kind === 'image') {
            attachImage(targetDoc, id, asset.id, natural ?? assetDimensions(asset));
          } else if (kind === 'video') attachVideoUpload(targetDoc, id, asset.id);
          else attachFile(targetDoc, id, asset.id);

          setFillingElementIds((current) => {
            const remaining = new Set(current);
            remaining.delete(id);
            return remaining;
          });
        }
      }),
    );
  };

  const noteDrag = useDragToPlace(createNote, toolbar);
  const boardDrag = useDragToPlace(startBoard, toolbar);
  const linkDrag = useDragToPlace(startLink, toolbar);
  const frameDrag = useDragToPlace(createFrame, toolbar);

  const createSwatch = (drop: Point | null) => {
    const size = swatchLayout(1);
    const at = landingCorner(drop, size.width, size.height);
    if (doc === null || at === null) return;

    endStep();
    const id = addSwatch(doc, at, [DEFAULT_SWATCH_COLOR], null);
    setSelection([id]);
    setEditingElementId(null);
  };
  const swatchDrag = useDragToPlace(createSwatch, toolbar);
  const stampDrag = useDragToPlace((drop) => placeStamp(stampPad.held, drop));

  const chooseFileFor = (kind: FileChoiceKind) => (drop: Point | null) => {
    const { width, height } = PLACEMENT_SIZE[kind];
    const at = drop === null ? null : landingCorner(drop, width, height);
    // Released off the board: nothing is placed.
    if (drop !== null && at === null) return;
    setUnchosenPlacement(at === null ? null : { kind, at });
    (kind === 'image' ? imagePicker : filePicker).current?.click();
  };
  const imageDrag = useDragToPlace(chooseFileFor('image'), toolbar);
  const fileDrag = useDragToPlace(chooseFileFor('file'), toolbar);

  const takeLanding = (kind: FileChoiceKind): Landing => {
    const landing = unchosenPlacement?.kind === kind ? { corner: unchosenPlacement.at } : null;
    setUnchosenPlacement(null);
    return landing;
  };

  const extractColors = async (image: CanvasElement) => {
    const assetId = elementAssetId(image);
    const targetDoc = doc;
    if (targetDoc === null || assetId === null) return;

    let colors: string[];
    try {
      colors = await paletteOf(`/api/assets/${assetId}?w=320`);
    } catch {
      return;
    }
    if (colors.length === 0) return;

    endStep();
    let swatchId: ElementId | null = null;
    targetDoc.transact(() => {
      swatchId = addSwatch(
        targetDoc,
        { x: image.x + image.width + 24, y: image.y },
        colors,
        assetId,
      );
      const board = placeChildren(readElements(targetDoc));
      const placed = board.find((element) => element.id === swatchId);
      if (placed !== undefined) settleDrop(targetDoc, board, [placed]);
    });
    if (swatchId !== null) setSelection([swatchId]);
  };

  const isPointOverCanvas = (point: Point): boolean => {
    const rect = surfaceBounds();
    return rect !== null && isOverCanvas(rect, point);
  };

  const handleKeyDown = (event: KeyboardEvent) => {
    // A confirmation's buttons are not typing targets, so Delete would reach the canvas through it.
    if (deletingBoardId !== null) return;

    const hasShortcutModifier = event.ctrlKey || event.metaKey;
    const key = event.key.toLowerCase();

    // Before the typing check: the canvas and the text in it share one undo history.
    if (hasShortcutModifier && (key === 'z' || key === 'y')) {
      event.preventDefault();
      if (readOnly) return;
      if (key === 'y' || event.shiftKey) redo();
      else undo();
      return;
    }

    const isPlainTab =
      event.key === 'Tab' && !event.shiftKey && !hasShortcutModifier && !event.altKey;

    if (isTypingTarget(event.target)) {
      if (
        isPlainTab &&
        !event.defaultPrevented &&
        editingElementId !== null &&
        typedInElementId(event.target) === editingElementId &&
        leadsOnTab(editingElementId)
      ) {
        event.preventDefault();
        leadFrom(editingElementId, 'right');
        return;
      }
      if (event.key === ' ' || event.key === 'Enter') endStep();
      if (event.key === 'Escape') setEditingElementId(null);
      return;
    }

    // Ctrl+C is answered on the copy event, the only place the clipboard can be written.
    if (hasShortcutModifier && key === 'd') {
      // Ctrl+D opens the browser's bookmark dialog otherwise.
      event.preventDefault();
      if (!readOnly) duplicateSelection();
      return;
    }

    if (hasShortcutModifier && key === 'a') {
      event.preventDefault();
      setEditingElementId(null);
      setSelection(elements.map((element) => element.id));
      return;
    }

    const zoomAction = hasShortcutModifier && !event.altKey ? ZOOM_KEYS[event.key] : undefined;
    const isFitKey =
      event.shiftKey && !hasShortcutModifier && !event.altKey && event.code === 'Digit1';
    if (zoomAction !== undefined || isFitKey) {
      event.preventDefault();
      keyCalls.current.zoom(zoomAction ?? 'fit');
      return;
    }

    const direction = isPlainTab
      ? 'right'
      : hasShortcutModifier && !event.altKey && !event.shiftKey
        ? DIRECTION_KEYS[event.key]
        : undefined;
    const selectedId = selection.length === 1 ? selection[0] : undefined;
    if (
      direction !== undefined &&
      selectedId !== undefined &&
      isOnBoard(event.target) &&
      leadFrom(selectedId, direction)
    ) {
      event.preventDefault();
      return;
    }

    if (!hasShortcutModifier && !event.altKey) {
      const placed = (Object.keys(PLACE_KEYS) as PlacedCard[]).find(
        (card) => PLACE_KEYS[card] === key,
      );
      if (placed !== undefined && !readOnly) {
        event.preventDefault();
        // A key held down repeats, and would place one card after another.
        if (!event.repeat) keyCalls.current.place(placed);
        return;
      }
      const wanted = (Object.keys(TOOL_KEYS) as (keyof typeof TOOL_KEYS)[]).find(
        (name) => TOOL_KEYS[name] === key,
      );
      if (wanted !== undefined && (!readOnly || wanted === 'laser')) {
        event.preventDefault();
        chooseTool(tool === wanted ? 'select' : wanted);
        return;
      }
    }

    if (event.key === 'Escape') {
      if (commentingElementId !== null) setCommentingElementId(null);
      else if (tool !== 'select') setTool('select');
      else clearSelection();
      return;
    }

    if (event.key !== 'Delete' && event.key !== 'Backspace') return;
    if (doc === null || selection.length === 0) return;

    // Backspace with nothing focused navigates back in some browsers.
    event.preventDefault();
    removeSelection();
  };
  // The listener is added once and calls what the last render made. Kept by the effect, the
  // handler went on reading whatever the effect's list left out: the cards other people hold.
  const latestKeyDown = useRef(handleKeyDown);
  latestKeyDown.current = handleKeyDown;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => latestKeyDown.current(event);
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const onCopied = useRef(copySelection);
  onCopied.current = copySelection;

  useEffect(() => {
    const onCopy = (event: ClipboardEvent) => {
      if (isTypingTarget(event.target)) return;
      // Prevented only when something was written, or Ctrl+C would break elsewhere on the page.
      if (onCopied.current(event.clipboardData)) event.preventDefault();
    };

    window.addEventListener('copy', onCopy);
    return () => window.removeEventListener('copy', onCopy);
  }, []);

  const onPasted = useRef({
    arrivals: placeArrivals,
    dragged: placeDraggedUrl,
    clipping: pasteClipping,
    text: pasteText,
  });
  onPasted.current = {
    arrivals: placeArrivals,
    dragged: placeDraggedUrl,
    clipping: pasteClipping,
    text: pasteText,
  };
  const pasteRefused = useRef(readOnly);
  pasteRefused.current = readOnly;

  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      if (isTypingTarget(event.target) || pasteRefused.current) return;

      const pasted = Array.from(event.clipboardData?.files ?? []);
      if (pasted.length > 0) {
        event.preventDefault();
        void onPasted.current.arrivals(pasted.map(arrivalByType), pastePoint.current);
        return;
      }

      if (onPasted.current.clipping(event.clipboardData, pastePoint.current)) {
        event.preventDefault();
        return;
      }

      const text = event.clipboardData?.getData('text/plain')?.trim() ?? '';
      if (text === '') return;

      // The whitespace check matters: the URL parser percent-encodes spaces into a valid path.
      if (!/\s/.test(text) && isFetchableUrl(text)) {
        event.preventDefault();
        void onPasted.current.dragged(
          { image: looksLikeImageUrl(text) ? text : null, page: text },
          pastePoint.current,
        );
        return;
      }

      event.preventDefault();
      onPasted.current.text(text, pastePoint.current);
    };

    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, []);

  // The tile of a picture or a file waits for the uploads under way, and so does its key.
  const canPlace = (card: PlacedCard): boolean =>
    (card !== 'image' && card !== 'file') || upload.pendingCount === 0;

  const keyActions = {
    zoom: (which: ZoomAction) => {
      if (which === 'in') zoomBy(1.25);
      else if (which === 'out') zoomBy(1 / 1.25);
      else if (which === 'reset') zoomTo(1);
      else zoomToFit(boundsOf(elements));
    },
    place: (card: PlacedCard) => {
      if (card === 'note') createNote(null);
      else if (card === 'board') startBoard(null);
      else if (card === 'link') startLink(null);
      else if (card === 'frame') createFrame(null);
      else if (card === 'swatch') createSwatch(null);
      else if (canPlace(card)) chooseFileFor(card)(null);
    },
  };
  const keyCalls = useRef(keyActions);
  keyCalls.current = keyActions;

  useCommands('board', () => {
    if (boardGoneReason !== null) return [];
    const command = (
      id: string,
      group: Command['group'],
      label: string,
      run: () => void,
      more: Pick<Command, 'keys' | 'keywords'> = {},
    ): Command => ({ id, group, label, run, ...more });
    const commands: Command[] = [];

    if (!readOnly) {
      for (const card of (Object.keys(PLACE_KEYS) as PlacedCard[]).filter(canPlace)) {
        commands.push(
          command(`add-${card}`, 'add', t(PLACE_NAME[card]), () => keyCalls.current.place(card), {
            keys: [PLACE_KEYS[card].toUpperCase()],
            keywords: t(`commands.words.${card}`),
          }),
        );
      }
    }

    for (const name of Object.keys(TOOL_KEYS) as (keyof typeof TOOL_KEYS)[]) {
      if (readOnly && name !== 'laser') continue;
      commands.push(
        command(`tool-${name}`, 'tools', t(`canvas.tool.${name}`), () => chooseTool(name), {
          keys: [TOOL_KEYS[name].toUpperCase()],
        }),
      );
    }

    if (!readOnly && canUndo)
      commands.push(command('undo', 'edit', t('canvas.undo'), undo, { keys: KEYS.undo }));
    if (!readOnly && canRedo)
      commands.push(command('redo', 'edit', t('canvas.redo'), redo, { keys: KEYS.redo }));
    commands.push(
      command(
        'select-all',
        'edit',
        t('commands.selectAll'),
        () => {
          setEditingElementId(null);
          setSelection(elements.map((element) => element.id));
        },
        { keys: KEYS.selectAll },
      ),
    );
    if (!readOnly && selection.length > 0) {
      commands.push(
        command('duplicate', 'edit', t('commands.duplicate'), duplicateSelection, {
          keys: KEYS.duplicate,
        }),
        command('delete', 'edit', t('common.delete'), removeSelection, {
          keys: KEYS.delete,
          keywords: t('commands.words.delete'),
        }),
      );
    }

    commands.push(
      command('zoom-in', 'view', t('board.zoomIn'), () => keyCalls.current.zoom('in'), {
        keys: KEYS.zoomIn,
      }),
      command('zoom-out', 'view', t('board.zoomOut'), () => keyCalls.current.zoom('out'), {
        keys: KEYS.zoomOut,
      }),
      command('zoom-reset', 'view', t('board.zoomReset'), () => keyCalls.current.zoom('reset'), {
        keys: KEYS.zoomReset,
        keywords: t('commands.words.zoom'),
      }),
      command('zoom-fit', 'view', t('board.zoomFit'), () => keyCalls.current.zoom('fit'), {
        keys: KEYS.zoomFit,
      }),
      command(
        'minimap',
        'view',
        t(isMinimapShown ? 'commands.hideMinimap' : 'commands.showMinimap'),
        toggleMinimap,
      ),
    );
    return commands;
  });

  const revisionOf = useElementRevisions(shownDoc);
  const cardCalls = useSteady({
    toBoardPoint: boardPoint,
    onDrop: dropSelection,
    onEdit: setEditingElementId,
    onConverted: () => setConvertingNoteId(null),
    onFit: (id: ElementId, size: Size) => {
      if (!readOnly && doc !== null) fitElement(doc, id, size);
    },
    onRotate: (id: ElementId, rotation: number) => {
      if (doc !== null) rotateElement(doc, id, rotation);
    },
    onAlign: alignDrag,
    onHold: holdSelection,
    onMoveBy: moveSelection,
    onRelease: releaseHold,
    onOpenBoard: (target: BoardId) => void navigate(`/w/${workspaceId ?? ''}/b/${target}`),
    // noopener stops the opened page from navigating this tab through window.opener.
    onOpenLink: (url: string) => window.open(url, '_blank', 'noopener,noreferrer'),
    onOpenFile: openFile,
    onOpenVideo: setWatchedVideoId,
    onResize: (id: ElementId, width: number, height: number) => {
      if (doc !== null) resizeElement(doc, id, width, height);
    },
    onSelect: select,
    scaleNow: () => viewport.scale,
  });

  if (boardGoneReason !== null) {
    return (
      <BoardUnavailable
        error={error}
        reason={boardGoneReason}
        wasOpen={lastShownBoardId === boardId}
        workspaceId={workspaceId}
      />
    );
  }

  return (
    <MentionDirectoryProvider value={mentionDirectory} workspaceId={workspaceId}>
      <div className="relative flex min-h-0 flex-1 flex-col">
        <div
          className={cn(
            'canvas-surface relative min-h-0 flex-1 overflow-hidden bg-canvas',
            'touch-none [-webkit-touch-callout:none] [@media(pointer:coarse)]:select-none',
            panning
              ? 'cursor-grabbing'
              : panReady
                ? 'cursor-grab'
                : boardTool === 'select'
                  ? 'cursor-default'
                  : 'cursor-crosshair',
          )}
          data-tool={tool}
          data-saving={String(isSaving)}
          onContextMenu={(event) => {
            if (boardTool === 'select') return;
            event.preventDefault();
            if (!drawing.isActive() && !connector.isActive() && !laser.isActive())
              chooseTool('select');
          }}
          onDragOver={(event) => event.preventDefault()}
          // Prevented first and always, or the browser navigates to what was dropped.
          onDrop={(event) => {
            event.preventDefault();
            if (readOnly) return;

            const at = { x: event.clientX, y: event.clientY };
            const dropped = Array.from(event.dataTransfer.files);
            if (dropped.length > 0) {
              void placeArrivals(dropped.map(arrivalByType), at);
              return;
            }

            const dragged = readDraggedUrl(event.dataTransfer);
            if (dragged !== null) void placeDraggedUrl(dragged, at);
          }}
          onPointerMove={(event) => {
            pastePoint.current = { x: event.clientX, y: event.clientY };
            if (tool === 'arrow' || connector.isActive()) {
              const at = boardPoint({ x: event.clientX, y: event.clientY });
              const reach = ANCHOR_GAP + HANDLE_REACH_PX / viewport.scale;
              const under =
                at === null ? null : (elementNear(elements, at, reach, hoverTargetId)?.id ?? null);
              if (under !== hoverTargetId) setHoverTargetId(under);
            }
            if (connector.isActive()) {
              connector.extend(event);
              return;
            }
            if (laser.isActive()) {
              laser.extend(event);
              return;
            }
            if (drawing.isActive()) {
              drawing.extend(event);
              return;
            }
            if (marquee !== null) {
              setMarquee({ ...marquee, to: { x: event.clientX, y: event.clientY } });
            }
          }}
          onPointerDown={(event) => {
            if (panReady || event.button === 1) {
              startPan(event);
              return;
            }

            if (boardTool !== 'select') {
              if (event.button !== 0) return;
              event.currentTarget.setPointerCapture(event.pointerId);
              if (tool === 'arrow') connector.start(event);
              else if (tool === 'laser') laser.start(event);
              else drawing.start(event);
              return;
            }

            // Capturing the pointer on a press bubbled from a toolbar would retarget its click.
            if (event.target !== event.currentTarget || event.button !== 0) return;

            if (!event.shiftKey) clearSelection();
            event.currentTarget.setPointerCapture(event.pointerId);
            setMarquee({
              from: { x: event.clientX, y: event.clientY },
              to: { x: event.clientX, y: event.clientY },
              additive: event.shiftKey,
            });
          }}
          onPointerUp={(event) => {
            if (connector.isActive()) {
              connector.finish();
              return;
            }
            if (laser.isActive()) {
              laser.finish();
              return;
            }
            if (drawing.isActive()) {
              drawing.finish();
              return;
            }
            if (marquee === null) return;
            setMarquee(null);

            // Measured at the release: pointer moves can outpace renders.
            const caughtIds = caughtByMarquee({
              ...marquee,
              to: { x: event.clientX, y: event.clientY },
            });
            if (caughtIds !== null) setSelection(selectedWith(caughtIds));
          }}
          onPointerCancel={() => {
            connector.cancel();
            laser.cancel();
            drawing.cancel();
            setMarquee(null);
          }}
          ref={surface}
          style={
            view.showDotGrid
              ? {
                  backgroundImage: 'radial-gradient(var(--color-canvas-dot) 1px, transparent 1px)',
                  backgroundSize: `${GRID_SPACING * viewport.scale}px ${GRID_SPACING * viewport.scale}px`,
                  backgroundPosition: `${viewport.x}px ${viewport.y}px`,
                }
              : undefined
          }
        >
          <div
            className="absolute left-0 top-0 origin-top-left"
            data-board-world
            ref={world}
            style={{
              transform: `translate(${viewport.x}px, ${viewport.y}px) scale(${viewport.scale})`,
            }}
          >
            {shownDoc !== null &&
              elements
                .filter((element) => element.id !== connector.aiming?.reaimedId)
                .map((element) => (
                  <ElementView
                    boardTakesPress={panReady || boardTool !== 'select'}
                    doc={shownDoc}
                    editing={element.id === editingElementId}
                    element={element}
                    grouped={highlightedIds.length > 1}
                    heldByOther={outOfReach(element.id, held, gestureHeldIds, clientId)}
                    heldBy={handBehind(element.id, held)}
                    chosenBy={handBehind(element.id, selectedBy)}
                    readOnly={readOnly}
                    converting={convertingNoteId === element.id}
                    onConverted={cardCalls.onConverted}
                    frameContentSize={
                      element.type === 'frame' ? minFrameSize(elements, element) : null
                    }
                    key={element.id}
                    toBoardPoint={cardCalls.toBoardPoint}
                    onDrop={cardCalls.onDrop}
                    onEdit={cardCalls.onEdit}
                    onFit={cardCalls.onFit}
                    onRotate={cardCalls.onRotate}
                    onAlign={cardCalls.onAlign}
                    onHold={cardCalls.onHold}
                    onMoveBy={cardCalls.onMoveBy}
                    onRelease={cardCalls.onRelease}
                    onOpenBoard={cardCalls.onOpenBoard}
                    onOpenLink={cardCalls.onOpenLink}
                    onOpenFile={cardCalls.onOpenFile}
                    onOpenVideo={cardCalls.onOpenVideo}
                    onResize={cardCalls.onResize}
                    onSelect={cardCalls.onSelect}
                    rendition={renditionFor(element, viewport.scale)}
                    revision={revisionOf(element.id)}
                    scaleNow={cardCalls.scaleNow}
                    selected={highlightedIds.includes(element.id)}
                    snapToGrid={view.snapToGrid}
                    boardFaces={boardFaces}
                    boardTitles={boardTitles}
                    uploading={fillingElementIds.has(element.id)}
                  />
                ))}
          </div>

          {status === 'ready' && elements.length === 0 && unplacedBoards.length === 0 && (
            <EmptyBoardNote readOnly={readOnly} />
          )}

          {(isStrokeTool(tool) || isShapeTool(tool)) && (
            <svg aria-hidden className="pointer-events-none absolute inset-0 h-full w-full">
              <g transform={`translate(${viewport.x} ${viewport.y}) scale(${viewport.scale})`}>
                {isShapeTool(tool) ? (
                  <path
                    fill="none"
                    ref={drawing.path}
                    stroke={inkColor(toolInk.color)}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={toolInk.size}
                  />
                ) : (
                  <path
                    fill={
                      tool === 'highlighter'
                        ? paperBackground(toolInk.color)
                        : inkColor(toolInk.color)
                    }
                    opacity={strokeOpacity(tool)}
                    ref={drawing.path}
                  />
                )}
              </g>
            </svg>
          )}

          {(tool === 'arrow' || aimingArrow !== null) && (
            <svg className="pointer-events-none absolute inset-0 h-full w-full">
              <g transform={`translate(${viewport.x} ${viewport.y}) scale(${viewport.scale})`}>
                {(tool === 'arrow' || connector.aiming !== null) &&
                  elements
                    .filter((element) => element.id === hoverTargetId && canHoldArrow(element))
                    .flatMap((element) =>
                      anchorHandles(element).map(({ side, at }) => (
                        <AnchorDot at={at} key={`${element.id}:${side}`} scale={viewport.scale} />
                      )),
                    )}

                <rect
                  className="fill-accent/10 stroke-accent"
                  height={0}
                  ref={connector.holdOutline}
                  strokeWidth={2 / viewport.scale}
                  width={0}
                />
                <path
                  fill="none"
                  ref={connector.line}
                  stroke={inkColor(arrowStyle.color)}
                  strokeLinecap="round"
                  strokeWidth={ARROW_WIDTH}
                />
                <path fill={inkColor(arrowStyle.color)} ref={connector.startHead} />
                <path fill={inkColor(arrowStyle.color)} ref={connector.endHead} />

                {aimingArrow !== null &&
                  aimingEnds !== null &&
                  !held.has(aimingArrow.id) &&
                  ARROW_END_KEYS.map((which) => (
                    <AnchorDot
                      // The pointer is not captured: the move and release bubble to the surface.
                      at={which === 'source' ? aimingEnds.from : aimingEnds.to}
                      grabbable
                      key={which}
                      onPointerDown={(event) => {
                        event.stopPropagation();
                        connector.reaim(event, aimingArrow, which);
                      }}
                      pinned={aimingAnchors?.[which].anchor !== 'auto'}
                      scale={viewport.scale}
                    />
                  ))}
              </g>
            </svg>
          )}

          {marquee !== null && (
            <div
              className="pointer-events-none absolute border border-accent bg-accent/10"
              style={draggedBounds(
                surfaceBounds() ?? { left: 0, top: 0, width: 0, height: 0 },
                marquee.from,
                marquee.to,
              )}
            />
          )}

          {guides.map((guide) =>
            guide.kind === 'gap' ? (
              <div
                className="pointer-events-none absolute border-accent"
                key={`${guide.kind}:${guide.axis}:${guide.from}:${guide.to}`}
                style={
                  guide.axis === 'x'
                    ? {
                        left: viewport.x + guide.from * viewport.scale,
                        top: viewport.y + guide.at * viewport.scale,
                        width: (guide.to - guide.from) * viewport.scale,
                        height: 0,
                        borderTopWidth: 1,
                      }
                    : {
                        top: viewport.y + guide.from * viewport.scale,
                        left: viewport.x + guide.at * viewport.scale,
                        height: (guide.to - guide.from) * viewport.scale,
                        width: 0,
                        borderLeftWidth: 1,
                      }
                }
              >
                {[0, 1].map((end) => (
                  <span
                    className="absolute border-accent"
                    key={end}
                    style={
                      guide.axis === 'x'
                        ? {
                            [end === 0 ? 'left' : 'right']: 0,
                            top: -4,
                            height: 8,
                            borderLeftWidth: 1,
                          }
                        : {
                            [end === 0 ? 'top' : 'bottom']: 0,
                            left: -4,
                            width: 8,
                            borderTopWidth: 1,
                          }
                    }
                  />
                ))}
              </div>
            ) : (
              <div
                className={cn('pointer-events-none absolute', guide.kind === 'edge' && 'bg-accent')}
                key={`${guide.kind}:${guide.axis}:${guide.at}`}
                style={{
                  ...(guide.axis === 'x'
                    ? {
                        left: viewport.x + guide.at * viewport.scale,
                        top: viewport.y + guide.from * viewport.scale - 8,
                        width: 1,
                        height: (guide.to - guide.from) * viewport.scale + 16,
                      }
                    : {
                        top: viewport.y + guide.at * viewport.scale,
                        left: viewport.x + guide.from * viewport.scale - 8,
                        height: 1,
                        width: (guide.to - guide.from) * viewport.scale + 16,
                      }),
                  ...(guide.kind === 'centre'
                    ? {
                        backgroundImage: `repeating-linear-gradient(to ${guide.axis === 'x' ? 'bottom' : 'right'}, var(--color-accent) 0 4px, transparent 4px 8px)`,
                      }
                    : {}),
                }}
              />
            ),
          )}

          {elements
            .filter((element) => outOfReach(element.id, held, gestureHeldIds, clientId))
            .map((element) => {
              const hand = handBehind(element.id, held);
              if (hand === null) return null;
              const arrow = element.type === 'arrow' ? readArrow(element) : null;
              if (arrow !== null && element.ends != null) {
                const mid = arrowMidpoint(arrow, element.ends);
                return (
                  <HandTag
                    anchorPoint={{
                      left: viewport.x + mid.x * viewport.scale,
                      top: viewport.y + mid.y * viewport.scale - 10,
                    }}
                    centred
                    hand={hand}
                    key={element.id}
                  />
                );
              }
              const box = outlineBox(element, viewport);
              return (
                <HandTag
                  anchorPoint={{ left: box.left, top: box.top - 2 }}
                  hand={hand}
                  key={element.id}
                />
              );
            })}

          <CommentBadges
            elements={elements}
            me={commentRights.me}
            onOpen={setCommentingElementId}
            ready={status === 'ready' && comments.isSuccess}
            threads={threads}
            viewport={viewport}
          />

          <LaserLayer
            hands={hands}
            ownHand={me === null ? null : { name: me.name, color: ownPaint ?? me.color }}
            trails={trails}
            viewport={viewport}
          />

          {cursors.size > 0 && (
            <div
              className="pointer-events-none absolute top-0 left-0 origin-top-left"
              style={{
                transform: `translate(${viewport.x}px, ${viewport.y}px) scale(${viewport.scale})`,
              }}
            >
              {[...cursors].map(([client, seen]) => {
                const hand = hands.get(client);
                const at = glide(`c:${String(client)}`, seen.cursor, holdingHands.has(client));
                return hand === undefined ? null : (
                  <RemoteCursor
                    at={{ ...seen.cursor, x: at.x, y: at.y }}
                    hand={hand}
                    key={client}
                    scale={viewport.scale}
                  />
                );
              })}
            </div>
          )}

          {drafts.size > 0 && (
            <svg aria-hidden className="pointer-events-none absolute inset-0 h-full w-full">
              <g transform={`translate(${viewport.x} ${viewport.y}) scale(${viewport.scale})`}>
                {[...drafts].map(([client, drafting]) => {
                  const hand = hands.get(client);
                  return hand === undefined ? null : (
                    <RemoteDraft
                      boxes={boxes}
                      drafting={drafting}
                      hand={hand}
                      key={client}
                      scale={viewport.scale}
                    />
                  );
                })}
              </g>
            </svg>
          )}

          {groupBox !== null && (
            <>
              <GroupOutline box={groupBox} viewport={viewport} />
              {!readOnly && (
                <GroupToolbar
                  box={groupBox}
                  count={selection.length}
                  lockedCount={lockedChosen.length}
                  onAlign={(how) => arrange(alignedTo(movable, how))}
                  onDelete={removeSelection}
                  onDistribute={(along) => arrange(distributedAlong(movable, along))}
                  onLock={() =>
                    lockElements(
                      elements
                        .filter((element) => canTouch(element) && selection.includes(element.id))
                        .map((element) => element.id),
                      true,
                    )
                  }
                  onLower={lowerSelection}
                  onRaise={raiseSelection}
                  onUnlock={() =>
                    lockElements(
                      lockedChosen.map((element) => element.id),
                      false,
                    )
                  }
                  viewport={viewport}
                />
              )}
            </>
          )}

          {placementDraft !== null && (
            <DraftPlacement
              draft={placementDraft}
              onCancel={() => setPlacementDraft(null)}
              onChange={(value) =>
                setPlacementDraft((current) => (current === null ? null : { ...current, value }))
              }
              onSubmit={submitDraft}
              onTemplate={(template) =>
                setPlacementDraft((current) => (current === null ? null : { ...current, template }))
              }
              isPending={createBoard.isPending}
              viewport={viewport}
              workspaceId={workspaceId}
            />
          )}

          {unchosenPlacement !== null && (
            <UnchosenPlacement
              at={unchosenPlacement.at}
              disabled={upload.pendingCount > 0}
              input={unchosenPlacement.kind === 'image' ? imagePicker : filePicker}
              kind={unchosenPlacement.kind}
              onLeave={leaveUnchosenPlacement}
              viewport={viewport}
            />
          )}

          <Presence
            present={
              doc !== null && selectedElement !== null && !selectedInAnotherHand && !readOnly
            }
          >
            {doc !== null && selectedElement !== null && !selectedInAnotherHand && !readOnly && (
              <SelectionToolbar
                arrow={readArrow(selectedElement)}
                isBoardGone={isSelectedBoardGone}
                boardFace={
                  selectedBoardId === null ? null : (boardFaces?.get(selectedBoardId) ?? null)
                }
                boardTitle={
                  selectedBoardId === null ? null : (boardTitles?.get(selectedBoardId) ?? null)
                }
                element={selectedElement}
                // Writes check held at the press: the toolbar lingers after another hand takes the card.
                onArrowStyle={(id, patch) => {
                  if (!held.has(id)) restyleArrow(doc, id, patch);
                }}
                onExtract={
                  selectedElement.type === 'image' && elementAssetId(selectedElement) !== null
                    ? () => void extractColors(selectedElement)
                    : undefined
                }
                onExport={
                  selectedElement.type === 'frame'
                    ? (format) => exportFrame(selectedElement, format)
                    : undefined
                }
                onTemplate={
                  selectedElement.type === 'frame' && canEdit
                    ? () => keepAsTemplate.current(selectedElement)
                    : undefined
                }
                tags={
                  selectedElement.type === 'arrow'
                    ? null
                    : selectedElement.type === 'container'
                      ? isSelectedBoardGone || selectedBoardId === null
                        ? null
                        : (boards.data?.find((entry) => entry.id === selectedBoardId)?.tags ?? [])
                      : selectedElement.tags
                }
                tagSuggestions={workspaceTags.data ?? []}
                onTags={(tags) => {
                  if (selectedElement.type === 'container') {
                    if (selectedBoardId !== null) {
                      setBoardTags.mutate({ boardId: selectedBoardId, tags });
                    }
                    return;
                  }
                  if (held.has(selectedElement.id)) return;
                  endStep();
                  updateElement(doc, selectedElement.id, { tags });
                }}
                onSwatch={(id, colors) => {
                  const swatch = elements.find((element) => element.id === id);
                  if (swatch !== undefined && !held.has(id)) setSwatchColors(doc, swatch, colors);
                }}
                onColor={(id, hex) => {
                  if (!held.has(id)) setElementData(doc, id, { color: hex });
                }}
                onDelete={(id) => {
                  if (held.has(id)) return;
                  doc.transact(() => {
                    for (const going of removalFor([id])) removeElement(doc, going);
                  });
                  clearSelection();
                }}
                onDeleteBoard={() => setDeletingBoardId(selectedBoardId)}
                onIcon={(icon) => {
                  if (selectedBoardId !== null) {
                    setBoardIcon.mutate({ boardId: selectedBoardId, icon });
                  }
                }}
                onIconColor={(iconColor) => {
                  if (selectedBoardId !== null) {
                    setBoardIcon.mutate({ boardId: selectedBoardId, iconColor });
                  }
                }}
                onLabel={() => {
                  if (!held.has(selectedElement.id)) setEditingElementId(selectedElement.id);
                }}
                onComment={
                  commentRights.canComment && selectedElement.type !== 'arrow'
                    ? () => setCommentingElementId(selectedElement.id)
                    : undefined
                }
                onLock={(id, locked) => lockElements([id], locked)}
                onLower={(id) => {
                  if (!held.has(id)) lowerElement(doc, id);
                }}
                onPickIcon={setIconPickerElementId}
                onRaise={(id) => {
                  if (!held.has(id)) raiseElement(doc, id);
                }}
                onRename={(title) => {
                  if (selectedBoardId !== null)
                    renameBoard.mutate({ boardId: selectedBoardId, title });
                }}
                onVariant={(id, variant) => {
                  if (held.has(id)) return;
                  setConvertingNoteId(id);
                  setElementData(doc, id, { variant });
                }}
                isPickingIcon={iconPickerElementId === selectedElement.id}
                viewport={viewport}
              />
            )}
          </Presence>

          {readOnly &&
            versionPreview === null &&
            commentRights.canComment &&
            selectedElement !== null &&
            selectedElement.type !== 'arrow' &&
            commentingElementId !== selectedElement.id && (
              <CommentToolbar
                element={selectedElement}
                onComment={() => setCommentingElementId(selectedElement.id)}
                viewport={viewport}
              />
            )}

          <Presence present={commentingElement !== null}>
            {commentingElement !== null && (
              <CommentPanel
                actions={{
                  post: (body, parentCommentId) =>
                    commentActions.post.mutateAsync({
                      elementId: commentingElement.id,
                      body,
                      parentCommentId,
                    }),
                  edit: (id, body) => commentActions.edit.mutateAsync({ id, body }),
                  remove: (id) => commentActions.remove.mutateAsync(id),
                  resolve: (id, resolved) => commentActions.resolve.mutateAsync({ id, resolved }),
                }}
                drafts={commentDrafts}
                element={commentingElement}
                key={commentingElement.id}
                onClose={closeComments}
                rights={commentRights}
                threads={threads.get(commentingElement.id) ?? []}
                viewport={viewport}
              />
            )}
          </Presence>

          {deletingBoardId !== null && (
            <DeleteBoardDialog
              boardId={deletingBoardId}
              onCancel={() => setDeletingBoardId(null)}
              onDeleted={() => {
                const portal = elements.find(
                  (element) => linkedBoardId(element) === deletingBoardId,
                );
                // The 'cascade' origin keeps it off the undo history, which cannot restore the board row.
                if (doc !== null && portal !== undefined) removeElement(doc, portal.id, 'cascade');

                setDeletingBoardId(null);
                clearSelection();
              }}
              title={boardTitles?.get(deletingBoardId) ?? t('board.card')}
              workspaceId={workspaceId}
            />
          )}

          {status === 'loading' && <CanvasLoading />}

          {(() => {
            const watchedElement = elements.find((element) => element.id === watchedVideoId);
            const card = watchedElement === undefined ? null : videoCard(watchedElement);
            const uploaded = watchedElement === undefined ? null : uploadedVideo(watchedElement);
            return card === null && uploaded === null ? null : (
              <VideoOverlay
                card={card}
                onClose={() => setWatchedVideoId(null)}
                uploaded={uploaded}
              />
            );
          })()}

          {unplacedBoards.length > 0 && !readOnly && (
            <UnplacedTray
              boards={unplacedBoards}
              onPlace={(board) => {
                const at = landingCorner(null, CONTAINER_SIZE.width, CONTAINER_SIZE.height);
                if (doc !== null && at !== null) placeContainer(doc, board, at);
              }}
            />
          )}

          {!readOnly && (
            <Toolbar
              arrowStyle={arrowStyle}
              board={boardDrag.handlers}
              canRedo={canRedo}
              canUndo={canUndo}
              ink={toolInk}
              onArrowStyle={(patch) => setArrowStyle((current) => ({ ...current, ...patch }))}
              file={fileDrag.handlers}
              frame={frameDrag.handlers}
              image={imageDrag.handlers}
              swatch={swatchDrag.handlers}
              link={linkDrag.handlers}
              note={noteDrag.handlers}
              onColor={(hex) => {
                if (inkKey !== null) setInk({ ...ink, [inkKey]: { ...ink[inkKey], color: hex } });
              }}
              onImages={(files) =>
                void placeArrivals(
                  files.map(arrivalByType).filter((arrival) => arrival.as !== 'file'),
                  takeLanding('image'),
                )
              }
              onFiles={(files) =>
                void placeArrivals(
                  files.map((file) => ({ as: 'file', file })),
                  takeLanding('file'),
                )
              }
              onRedo={redo}
              onSize={(size) => {
                if (inkKey !== null) setInk({ ...ink, [inkKey]: { ...ink[inkKey], size } });
              }}
              onStampPad={(pad) => {
                setStampPad(pad);
                saveStampPad(pad);
              }}
              filePicker={filePicker}
              imagePicker={imagePicker}
              onTool={chooseTool}
              onUndo={undo}
              stampDrag={stampDrag.handlers}
              stampPad={stampPad}
              stampPanel={stampPanel}
              bar={toolbar}
              onStamp={(held) => placeStamp(held, null)}
              tool={tool}
              pendingUploadCount={upload.pendingCount}
            />
          )}

          {readOnly && <ReaderTray onTool={chooseTool} tool={tool} />}

          {versionPreview === null ? (
            <FollowStrip boardId={boardId} workspaceId={workspaceId} />
          ) : (
            <VersionBanner
              canEdit={canEdit}
              onBack={leavePreview}
              onRestore={() => void restoreVersion()}
              restoring={saveVersion.isPending}
              version={versionPreview.version}
            />
          )}

          <Presence present={isTrashOpen}>
            {isTrashOpen && (
              <TrashPanel
                boardId={boardId}
                canEdit={canEdit}
                onRestore={restoreFromTrash}
                canPurge={hasOwnerRights}
              />
            )}
          </Presence>

          <Presence present={isHistoryOpen}>
            {isHistoryOpen && (
              <HistoryPanel
                boardId={boardId}
                canEdit={canEdit}
                mayChange={mayChangeVersion}
                onSave={saveNow}
                onView={viewVersion}
                saving={saveVersion.isPending}
                viewingVersionId={versionPreview?.version.id ?? null}
              />
            )}
          </Presence>

          <div
            className="absolute bottom-24 right-6 flex flex-col items-end gap-2 min-[1420px]:bottom-6"
            onPointerDown={(event) => event.stopPropagation()}
          >
            <Presence present={isMinimapShown}>
              {isMinimapShown && (
                <Minimap
                  elements={elements}
                  onCentre={centreOn}
                  onPanBy={panBy}
                  surface={surface}
                  viewport={viewport}
                />
              )}
            </Presence>
            <ZoomControls
              isMinimapShown={isMinimapShown}
              onFit={() => zoomToFit(boundsOf(elements))}
              onMinimap={toggleMinimap}
              onIn={() => zoomBy(1.25)}
              onOut={() => zoomBy(1 / 1.25)}
              onReset={() => zoomTo(1)}
              onView={
                readOnly
                  ? undefined
                  : (patch) => {
                      if (doc !== null) setViewSettings(doc, patch);
                    }
              }
              scale={viewport.scale}
              view={view}
            />
          </div>
        </div>

        {(
          [
            ['note', noteDrag],
            ['board', boardDrag],
            ['link', linkDrag],
            ['frame', frameDrag],
            ['image', imageDrag],
            ['file', fileDrag],
            ['swatch', swatchDrag],
          ] as const
        ).map(
          ([kind, { point }]) =>
            point !== null && (
              <PlacementGhost
                key={kind}
                kind={kind}
                isOverCanvas={isPointOverCanvas(point)}
                point={point}
                scale={viewport.scale}
              />
            ),
        )}
        {stampDrag.point !== null && (
          <StampGhost
            isOverCanvas={canStampLand(stampDrag.point)}
            point={stampDrag.point}
            scale={viewport.scale}
            seed={nextStampId.current}
            stamp={stampOf(stampPad, stampPad.held, new Date())}
          />
        )}
      </div>
    </MentionDirectoryProvider>
  );
};

const DeleteBoardDialog = ({
  boardId,
  title,
  workspaceId,
  onDeleted,
  onCancel,
}: {
  boardId: BoardId;
  title: string;
  workspaceId: WorkspaceId | undefined;
  onDeleted: () => void;
  onCancel: () => void;
}) => {
  const { t } = useTranslation();
  const impact = useDeletionImpact(boardId);
  const remove = useDeleteBoard(workspaceId);

  return (
    <ConfirmDialog
      cancelLabel={t('common.cancel')}
      confirmLabel={t('board.deleteConfirm')}
      description={
        <>
          {impact.data === undefined
            ? t('board.deleteCounting')
            : // i18next picks the plural form from the count option and no other.
              t(impact.data.elementCount === 0 ? 'board.deleteImpactEmpty' : 'board.deleteImpact', {
                count: impact.data.boardCount,
                elements: t('board.elementCount', { count: impact.data.elementCount }),
              })}{' '}
          {t('board.deleteRecovery')}
          {remove.error !== null && (
            <span className="mt-3 block text-danger">{errorMessage(remove.error, t)}</span>
          )}
        </>
      }
      onConfirm={() => remove.mutate(boardId, { onSuccess: onDeleted })}
      onOpenChange={(open) => {
        if (!open) onCancel();
      }}
      open
      pending={remove.isPending || impact.isPending}
      title={t('board.deleteTitle', { title })}
    />
  );
};

const CanvasLoading = () => {
  const { t } = useTranslation();

  return (
    <div className="pointer-events-none absolute inset-x-0 top-1/3">
      <InlineLoading label={t('board.opening')} />
    </div>
  );
};

const UnplacedTray = ({
  boards,
  onPlace,
}: {
  boards: Board[];
  onPlace: (board: Board) => void;
}) => {
  const { t } = useTranslation();

  return (
    <div
      className="absolute right-4 top-4 w-56 rounded-panel bg-surface p-2 shadow-floating"
      data-unplaced
      onPointerDown={(event) => event.stopPropagation()}
    >
      <p className="px-2 pt-1 text-xs font-semibold text-foreground-muted">{t('board.unplaced')}</p>
      <ul className="mt-2 flex flex-col gap-1">
        {boards.map((board) => (
          <li key={board.id}>
            <button
              className="w-full truncate rounded-item px-2 py-1.5 text-left text-sm transition-colors hover:bg-surface-muted"
              onClick={() => onPlace(board)}
              type="button"
            >
              {board.title}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
};

const MINIMAP_KEY = 'moodynote.minimap';

const READER_TOOLS = ['laser'] as const;

type ZoomAction = 'in' | 'out' | 'reset' | 'fit';

// '=' as well as '+': the plus needs Shift on many keyboards.
const ZOOM_KEYS: Partial<Record<string, ZoomAction>> = {
  '+': 'in',
  '=': 'in',
  '-': 'out',
  '0': 'reset',
};

const ReaderTray = ({ tool, onTool }: { tool: CanvasTool; onTool: (tool: CanvasTool) => void }) => (
  <div
    className="pointer-events-none absolute inset-x-0 bottom-6 flex justify-center px-6"
    onPointerDown={(event) => event.stopPropagation()}
  >
    <div className="pointer-events-auto flex items-center gap-1 rounded-panel bg-surface p-1.5 shadow-floating">
      <CanvasTools onTool={onTool} offeredEntries={READER_TOOLS} tool={tool} />
    </div>
  </div>
);

const DRAGGED_TILE_CLASSES = 'cursor-grab touch-none select-none active:cursor-grabbing';

const Toolbar = ({
  bar,
  note,
  board,
  link,
  frame,
  image,
  file,
  canUndo,
  canRedo,
  pendingUploadCount,
  tool,
  ink,
  arrowStyle,
  onUndo,
  onRedo,
  onImages,
  onFiles,
  onTool,
  onColor,
  onSize,
  onArrowStyle,
  stampPad,
  stampPanel,
  stampDrag,
  onStamp,
  onStampPad,
  swatch,
  imagePicker,
  filePicker,
}: {
  bar: RefObject<HTMLDivElement | null>;
  note: PlacementHandlers;
  board: PlacementHandlers;
  link: PlacementHandlers;
  frame: PlacementHandlers;
  image: PlacementHandlers;
  file: PlacementHandlers;
  swatch: PlacementHandlers;
  canUndo: boolean;
  canRedo: boolean;
  pendingUploadCount: number;
  tool: CanvasTool;
  ink: { color: string; size: number };
  arrowStyle: ArrowStyle;
  onUndo: () => void;
  onRedo: () => void;
  onImages: (files: File[]) => void;
  onFiles: (files: File[]) => void;
  onTool: (tool: CanvasTool) => void;
  onColor: (hex: string) => void;
  onSize: (size: number) => void;
  onArrowStyle: (patch: Partial<ArrowStyle>) => void;
  stampPad: StampPad;
  stampPanel: RefObject<HTMLDivElement | null>;
  stampDrag: PlacementHandlers;
  onStamp: (held: StampPad['held']) => void;
  onStampPad: (pad: StampPad) => void;
  imagePicker: RefObject<HTMLInputElement | null>;
  filePicker: RefObject<HTMLInputElement | null>;
}) => {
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
          {...note}
          className={DRAGGED_TILE_CLASSES}
          glyph={PLACE_GLYPH.note}
          label={t('tile.note')}
          name={t(PLACE_NAME.note)}
          shortcut={PLACE_KEYS.note}
        />
        <Tile
          {...board}
          className={DRAGGED_TILE_CLASSES}
          glyph={PLACE_GLYPH.board}
          label={t('tile.board')}
          name={t(PLACE_NAME.board)}
          shortcut={PLACE_KEYS.board}
        />
        <Tile
          {...link}
          className={DRAGGED_TILE_CLASSES}
          glyph={PLACE_GLYPH.link}
          label={t('tile.link')}
          name={t(PLACE_NAME.link)}
          shortcut={PLACE_KEYS.link}
        />
        <Tile
          {...frame}
          className={DRAGGED_TILE_CLASSES}
          glyph={PLACE_GLYPH.frame}
          label={t('tile.frame')}
          name={t(PLACE_NAME.frame)}
          shortcut={PLACE_KEYS.frame}
        />

        <Tile
          {...image}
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
        <input
          accept={`${IMAGE_ACCEPT},video/*`}
          className="hidden"
          multiple
          onChange={(event) => {
            onImages(Array.from(event.target.files ?? []));
            // Cleared, or choosing the same file again fires no change event.
            event.target.value = '';
          }}
          ref={imagePicker}
          type="file"
        />
        <Tile
          {...file}
          className={DRAGGED_TILE_CLASSES}
          disabled={pendingUploadCount > 0}
          glyph={PLACE_GLYPH.file}
          label={t('tile.file')}
          name={t(PLACE_NAME.file)}
          shortcut={PLACE_KEYS.file}
        />
        <input
          className="hidden"
          multiple
          onChange={(event) => {
            onFiles(Array.from(event.target.files ?? []));
            event.target.value = '';
          }}
          ref={filePicker}
          type="file"
        />
        <Tile
          {...swatch}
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

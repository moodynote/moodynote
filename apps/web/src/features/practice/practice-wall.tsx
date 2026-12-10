import { Button, NOTE_PALETTE, cn, paperBackground } from '@moodynote/ui';
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';
import { useTranslation } from 'react-i18next';
import { NoteFold } from '../../shell/note-fold';
import { dottedGround } from '../../shell/notice';
import { PICTURES, Picture, type PictureName } from '../../shell/pictures';

type CardId = PictureName | 'note' | 'portal';
type Box = { x: number; y: number; width: number; height: number };
type Offset = { x: number; y: number };

type Layout = {
  width: number;
  height: number;
  frame: Box;
  cards: Record<CardId, Box & { tilt: number }>;
};

const WIDE_LAYOUT: Layout = {
  width: 1440,
  height: 900,
  frame: { x: 640, y: 120, width: 520, height: 330 },
  cards: {
    dunes: { x: 664, y: 168, width: 210, height: 150, tilt: 0 },
    terracotta: { x: 896, y: 180, width: 180, height: 128, tilt: 0 },
    harbour: { x: 1236, y: 132, width: 160, height: 112, tilt: 2.5 },
    sunset: { x: 1214, y: 318, width: 190, height: 134, tilt: 4 },
    pines: { x: 560, y: 520, width: 200, height: 140, tilt: -2 },
    glacier: { x: 800, y: 540, width: 176, height: 124, tilt: 1.5 },
    note: { x: 1230, y: 560, width: 188, height: 132, tilt: -1.5 },
    portal: { x: 140, y: 560, width: 200, height: 150, tilt: 0 },
  },
};

const TALL_LAYOUT: Layout = {
  width: 480,
  height: 600,
  frame: { x: 20, y: 20, width: 440, height: 270 },
  cards: {
    dunes: { x: 36, y: 60, width: 170, height: 120, tilt: 0 },
    terracotta: { x: 230, y: 70, width: 150, height: 106, tilt: 0 },
    harbour: { x: 16, y: 326, width: 140, height: 99, tilt: 2.5 },
    pines: { x: 170, y: 318, width: 150, height: 106, tilt: -2 },
    sunset: { x: 326, y: 330, width: 140, height: 99, tilt: 4 },
    glacier: { x: 24, y: 476, width: 150, height: 106, tilt: 1.5 },
    note: { x: 190, y: 470, width: 130, height: 100, tilt: -1.5 },
    portal: { x: 334, y: 470, width: 130, height: 100, tilt: 0 },
  },
};

const PHOTOS = Object.keys(PICTURES) as PictureName[];
const TASKS = ['move', 'frame', 'open'] as const;
const MIN_MOVE_DISTANCE = 24;
const NOTE_PAPER = (NOTE_PALETTE[0] satisfies { name: 'white'; hex: string }).hex;
const NO_OFFSET: Offset = { x: 0, y: 0 };

const centreOf = (box: Box): Offset => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
const within = (point: Offset, box: Box): boolean =>
  point.x >= box.x &&
  point.x <= box.x + box.width &&
  point.y >= box.y &&
  point.y <= box.y + box.height;

const advance = (
  doneCount: number,
  state: { moved: boolean; framed: boolean; opened: boolean },
): number => {
  let next = doneCount;
  if (next === 0 && state.moved) next = 1;
  if (next === 1 && state.framed) next = 2;
  if (next === 2 && state.opened) next = 3;
  return next;
};

const useWindowSize = () => {
  const [size, setSize] = useState({ width: window.innerWidth, height: window.innerHeight });
  useEffect(() => {
    const measure = () => setSize({ width: window.innerWidth, height: window.innerHeight });
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);
  return size;
};

export const PracticeWall = ({
  onDone,
  busy = false,
  failure = null,
}: {
  onDone: () => void;
  busy?: boolean;
  failure?: string | null;
}) => {
  const { t } = useTranslation();
  const windowSize = useWindowSize();
  const isWide = windowSize.width >= 900 && windowSize.width >= windowSize.height;
  const layout = isWide ? WIDE_LAYOUT : TALL_LAYOUT;

  const [offsets, setOffsets] = useState<Partial<Record<CardId, Offset>>>({});
  const [order, setOrder] = useState<CardId[]>(Object.keys(layout.cards) as CardId[]);
  const [selectedId, setSelectedId] = useState<CardId | null>(null);
  const [draggedId, setDraggedId] = useState<CardId | null>(null);
  const [isInsidePortal, setIsInsidePortal] = useState(false);
  const [doneCount, setDoneCount] = useState(0);
  const press = useRef<{
    id: CardId;
    pointer: number;
    x: number;
    y: number;
    from: Offset;
    dragged: boolean;
    wasSelected: boolean;
  } | null>(null);

  const tasksPanel = useRef<HTMLDivElement>(null);
  const [tasksBottom, setTasksBottom] = useState(0);
  useLayoutEffect(() => {
    const element = tasksPanel.current;
    if (element === null || isWide) return undefined;
    const measure = () => setTasksBottom(element.getBoundingClientRect().bottom);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [isWide]);

  const area = isWide
    ? { left: 0, top: 0, width: windowSize.width, height: windowSize.height }
    : {
        left: 16,
        top: tasksBottom + 12,
        width: windowSize.width - 32,
        height: Math.max(windowSize.height - tasksBottom - 28, 120),
      };
  const scale = Math.min(area.width / layout.width, area.height / layout.height);
  const stage = {
    left: area.left + (area.width - layout.width * scale) / 2,
    top: isWide ? area.top + (area.height - layout.height * scale) / 2 : area.top,
  };

  const boxOf = (id: CardId): Box => {
    const base = layout.cards[id];
    const offset = offsets[id] ?? NO_OFFSET;
    return { ...base, x: base.x + offset.x, y: base.y + offset.y };
  };
  const isInFrame = (id: CardId) => within(centreOf(boxOf(id)), layout.frame);
  const moved = PHOTOS.some((id) => {
    const offset = offsets[id];
    return offset !== undefined && Math.hypot(offset.x, offset.y) >= MIN_MOVE_DISTANCE;
  });
  const framed = PHOTOS.every((id) => isInFrame(id) === PICTURES[id].warm);

  const reached =
    draggedId === null ? advance(doneCount, { moved, framed, opened: isInsidePortal }) : doneCount;
  if (reached !== doneCount) setDoneCount(reached);
  const isFinished = doneCount === TASKS.length;

  const raise = (id: CardId) =>
    setOrder((currentOrder) => [...currentOrder.filter((each) => each !== id), id]);
  const moveBy = (id: CardId, by: Offset) =>
    setOffsets((currentOffsets) => {
      const from = currentOffsets[id] ?? NO_OFFSET;
      return { ...currentOffsets, [id]: { x: from.x + by.x, y: from.y + by.y } };
    });

  const onPointerDown = (id: CardId) => (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    press.current = {
      id,
      pointer: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      from: offsets[id] ?? NO_OFFSET,
      dragged: false,
      wasSelected: selectedId === id,
    };
    setSelectedId(id);
    raise(id);
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const currentPress = press.current;
    if (currentPress?.pointer !== event.pointerId) return;
    const x = (event.clientX - currentPress.x) / scale;
    const y = (event.clientY - currentPress.y) / scale;
    if (!currentPress.dragged && Math.hypot(x, y) < 3) return;
    currentPress.dragged = true;
    setDraggedId(currentPress.id);
    setOffsets((all) => ({
      ...all,
      [currentPress.id]: { x: currentPress.from.x + x, y: currentPress.from.y + y },
    }));
  };

  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    const currentPress = press.current;
    if (currentPress?.pointer !== event.pointerId) return;
    press.current = null;
    setDraggedId(null);
    if (!currentPress.dragged && currentPress.id === 'portal' && currentPress.wasSelected)
      setIsInsidePortal(true);
  };

  const onPointerCancel = () => {
    press.current = null;
    setDraggedId(null);
  };

  const onKeyDown = (id: CardId) => (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? 64 : 16;
    const arrowOffsets: Record<string, Offset> = {
      ArrowLeft: { x: -step, y: 0 },
      ArrowRight: { x: step, y: 0 },
      ArrowUp: { x: 0, y: -step },
      ArrowDown: { x: 0, y: step },
    };
    const arrowOffset = arrowOffsets[event.key];
    if (arrowOffset !== undefined) {
      event.preventDefault();
      setSelectedId(id);
      raise(id);
      moveBy(id, arrowOffset);
    } else if (id === 'portal' && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault();
      setIsInsidePortal(true);
    }
  };

  const isDropTarget =
    draggedId !== null && draggedId !== 'portal' && draggedId !== 'note' && isInFrame(draggedId);

  const renderFace = (id: CardId): ReactNode => {
    if (id === 'note') {
      return (
        <div
          className="relative size-full rounded-card rounded-br-none p-4 text-sm leading-[1.45]"
          style={{ background: paperBackground(NOTE_PAPER) }}
        >
          {t('practice.note')}
          <NoteFold />
        </div>
      );
    }
    if (id === 'portal') {
      return (
        <div className="flex size-full flex-col items-center justify-center gap-2.5 rounded-card bg-surface">
          <PortalGlyph className="size-7" />
          <span className="font-display text-base font-semibold">{t('practice.portal')}</span>
        </div>
      );
    }
    return <Picture name={id} />;
  };

  const labelOf = (id: CardId): string =>
    id === 'note'
      ? t('practice.note')
      : id === 'portal'
        ? t('practice.portal')
        : t(`practice.pictures.${id}`);

  return (
    <div
      className="fixed inset-0 overflow-hidden bg-canvas text-foreground"
      data-practice
      onPointerDown={() => setSelectedId(null)}
      style={dottedGround}
    >
      {!isInsidePortal && (
        <div
          className="absolute top-0 left-0 origin-top-left"
          style={{
            width: layout.width,
            height: layout.height,
            transform: `translate(${String(stage.left)}px, ${String(stage.top)}px) scale(${String(scale)})`,
          }}
        >
          <div
            aria-label={t('practice.frame')}
            className={cn(
              'absolute rounded-[1.5rem] bg-surface-muted/50 shadow-[inset_0_0_0_1px_var(--color-border)]',
              isDropTarget &&
                'shadow-[inset_0_0_0_1px_var(--color-border),0_0_0_2px_var(--color-accent)]',
            )}
            data-target={isDropTarget ? '' : undefined}
            role="group"
            style={{
              left: layout.frame.x,
              top: layout.frame.y,
              width: layout.frame.width,
              height: layout.frame.height,
            }}
          >
            <span className="absolute top-1 left-2.5 flex h-6.5 items-center rounded-full bg-surface-muted px-3 text-sm font-semibold">
              {t('practice.frame')}
            </span>
          </div>

          {order.map((id) => {
            const box = boxOf(id);
            const tilt = layout.cards[id].tilt + (draggedId === id ? 2 : 0);
            return (
              <div
                aria-label={labelOf(id)}
                className={cn(
                  'absolute cursor-grab touch-none rounded-[0.625rem] select-none',
                  id === 'note' || id === 'portal' ? 'rounded-card' : null,
                  draggedId === id ? 'cursor-grabbing shadow-floating' : 'shadow-resting',
                  selectedId === id && 'outline-2 outline-offset-2 outline-accent',
                  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
                )}
                data-card={id}
                data-in-frame={isInFrame(id) ? '' : undefined}
                key={id}
                onDoubleClick={id === 'portal' ? () => setIsInsidePortal(true) : undefined}
                onKeyDown={onKeyDown(id)}
                onPointerCancel={onPointerCancel}
                onPointerDown={onPointerDown(id)}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                role="button"
                style={{
                  left: box.x,
                  top: box.y,
                  width: box.width,
                  height: box.height,
                  transform: tilt === 0 ? undefined : `rotate(${String(tilt)}deg)`,
                }}
                tabIndex={0}
              >
                {renderFace(id)}
              </div>
            );
          })}
        </div>
      )}

      <div
        className={cn('pointer-events-none absolute', isWide ? null : 'inset-x-0 top-0 px-6 pt-18')}
        ref={tasksPanel}
        style={
          isWide
            ? {
                left: stage.left + 96 * scale,
                top: stage.top + 116 * scale,
                width: Math.max(480 * scale, 280),
              }
            : undefined
        }
      >
        <div className="pointer-events-auto w-fit max-w-full bg-canvas shadow-[0_0_1.5rem_1.25rem_var(--color-canvas)]">
          <h1
            aria-live="polite"
            className="font-display text-[clamp(2.25rem,5.3vw,4.75rem)] leading-[0.95] font-normal! tracking-[-0.02em]!"
          >
            {isFinished
              ? t('practice.ready')
              : t('practice.heading', { task: t(`practice.tasks.${TASKS[doneCount] ?? 'open'}`) })}
          </h1>
          <ol
            aria-label={t('practice.steps')}
            className="mt-6 flex flex-wrap gap-x-5.5 gap-y-2 text-sm"
          >
            {TASKS.map((task, index) => (
              <li
                className={cn(
                  'flex items-center gap-1.5',
                  index === doneCount ? 'font-semibold' : 'text-foreground-muted',
                )}
                data-done={index < doneCount ? '' : undefined}
                key={task}
              >
                {index < doneCount ? (
                  <svg
                    aria-hidden
                    className="size-4 text-accent"
                    fill="none"
                    stroke="currentColor"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2.25}
                    viewBox="0 0 24 24"
                  >
                    <path d="M20 6 9 17l-5-5" />
                  </svg>
                ) : (
                  <span
                    aria-hidden
                    className={cn(
                      'mx-1 size-2 rounded-full',
                      index === doneCount
                        ? 'bg-accent'
                        : 'shadow-[inset_0_0_0_1.5px_var(--color-border-strong)]',
                    )}
                  />
                )}
                {t(`practice.tasks.${task}`)}
              </li>
            ))}
          </ol>
          {isFinished && (
            <Button className="mt-6" disabled={busy} onClick={onDone} variant="primary">
              {t('practice.done')}
            </Button>
          )}
          {failure !== null && (
            <p className="mt-3 text-sm text-danger" role="alert">
              {failure}
            </p>
          )}
        </div>
      </div>

      <header className="pointer-events-none absolute inset-x-3 top-2 flex items-center justify-between">
        <nav
          aria-label={t('practice.path')}
          className="pointer-events-auto flex h-10 items-center gap-2 rounded-group bg-surface px-3 shadow-resting"
        >
          <PracticeGlyph className="size-5 text-foreground-muted" />
          {isInsidePortal ? (
            <>
              <button
                className="rounded-tile px-1 font-display text-[1.0625rem] font-semibold hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                onClick={() => setIsInsidePortal(false)}
                type="button"
              >
                {t('practice.title')}
              </button>
              <span aria-hidden className="text-border-strong">
                /
              </span>
              <span aria-current="page" className="font-display text-[1.0625rem] font-semibold">
                {t('practice.portal')}
              </span>
            </>
          ) : (
            <span aria-current="page" className="font-display text-[1.0625rem] font-semibold">
              {t('practice.title')}
            </span>
          )}
        </nav>
        {!isFinished && (
          <div className="pointer-events-auto flex h-10 items-center rounded-group bg-surface px-1 shadow-resting">
            <Button disabled={busy} onClick={onDone} size="sm" variant="ghost">
              {t('practice.skip')}
            </Button>
          </div>
        )}
      </header>
    </div>
  );
};

const PortalGlyph = ({ className }: { className?: string }) => (
  <svg
    aria-hidden
    className={className}
    fill="none"
    stroke="currentColor"
    strokeLinecap="round"
    strokeLinejoin="round"
    strokeWidth={1.6}
    viewBox="0 0 24 24"
  >
    <rect height="14" rx="2" width="18" x="3" y="5" />
    <path d="M9 12h7" />
    <path d="m13 9 3 3-3 3" />
  </svg>
);

export const PracticeGlyph = ({ className }: { className?: string }) => (
  <svg
    aria-hidden
    className={className}
    fill="none"
    stroke="currentColor"
    strokeLinecap="round"
    strokeWidth={1.75}
    viewBox="0 0 24 24"
  >
    <rect height="16" rx="3" strokeDasharray="3 3" width="16" x="4" y="4" />
  </svg>
);

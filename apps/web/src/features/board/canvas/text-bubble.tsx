import { cn } from '@moodynote/ui';
import type { Editor } from '@tiptap/core';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';

const SELECTION_GAP_PX = 8;
const WINDOW_MARGIN_PX = 8;

type Spot = { left: number; top: number };

const placeOverSelection = (editor: Editor, size: { width: number; height: number }): Spot => {
  const { from, to } = editor.state.selection;
  const startCoords = editor.view.coordsAtPos(from);
  const endCoords = editor.view.coordsAtPos(to);

  const centre = (startCoords.left + endCoords.right) / 2;
  const left = Math.round(
    Math.min(
      Math.max(centre - size.width / 2, WINDOW_MARGIN_PX),
      window.innerWidth - size.width - WINDOW_MARGIN_PX,
    ),
  );
  const topAbove = Math.min(startCoords.top, endCoords.top) - size.height - SELECTION_GAP_PX;
  const top = Math.round(
    topAbove >= WINDOW_MARGIN_PX
      ? topAbove
      : Math.max(startCoords.bottom, endCoords.bottom) + SELECTION_GAP_PX,
  );

  return { left, top };
};

const bubbleButton = (active: boolean): string =>
  cn(
    'flex h-7 min-w-7 items-center justify-center rounded-item px-1.5 text-xs transition-colors',
    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
    active ? 'bg-accent/15 text-accent' : 'text-foreground-muted hover:text-foreground',
  );

const ListGlyph = ({ ordered }: { ordered: boolean }) => (
  <svg
    aria-hidden="true"
    className="size-4"
    fill="none"
    stroke="currentColor"
    strokeLinecap="round"
    strokeLinejoin="round"
    strokeWidth={1.5}
    viewBox="0 0 24 24"
  >
    {[6, 12, 18].map((y) => (
      <path d={`M11 ${y}h9`} key={y} />
    ))}
    {ordered
      ? ['1', '2', '3'].map((digit, row) => (
          <text
            fill="currentColor"
            fontSize="8"
            key={digit}
            stroke="none"
            textAnchor="middle"
            x={5.5}
            y={6 + row * 6 + 3}
          >
            {digit}
          </text>
        ))
      : [6, 12, 18].map((y) => (
          <circle cx={5.5} cy={y} fill="currentColor" key={y} r={1.4} stroke="none" />
        ))}
  </svg>
);

export const TextBubble = ({ editor }: { editor: Editor }) => {
  const { t } = useTranslation();
  const panelRef = useRef<HTMLDivElement | null>(null);
  const [spot, setSpot] = useState<Spot | null>(null);
  const [, setTransactionCount] = useState(0);

  const isSelectionEmpty = editor.isDestroyed || editor.state.selection.empty;

  useEffect(() => {
    const countTransaction = () => setTransactionCount((count) => count + 1);
    editor.on('transaction', countTransaction);
    return () => {
      editor.off('transaction', countTransaction);
    };
  }, [editor]);

  // Panning and zooming move the selection without a transaction, hence a poll every frame.
  useEffect(() => {
    if (isSelectionEmpty) {
      setSpot(null);
      return;
    }

    let frame = 0;
    const followSelection = () => {
      const panel = panelRef.current;
      if (panel !== null && !editor.isDestroyed) {
        const next = placeOverSelection(editor, {
          width: panel.offsetWidth,
          height: panel.offsetHeight,
        });
        setSpot((current) =>
          current?.left === next.left && current?.top === next.top ? current : next,
        );
      }
      frame = requestAnimationFrame(followSelection);
    };
    frame = requestAnimationFrame(followSelection);
    return () => cancelAnimationFrame(frame);
  }, [editor, isSelectionEmpty]);

  if (isSelectionEmpty) return null;

  const marks = [
    {
      key: 'bold',
      label: t('note.bold'),
      glyph: <span className="font-bold">B</span>,
      run: () => editor.chain().focus().toggleBold().run(),
    },
    {
      key: 'italic',
      label: t('note.italic'),
      glyph: <span className="italic">I</span>,
      run: () => editor.chain().focus().toggleItalic().run(),
    },
    {
      key: 'strike',
      label: t('note.strike'),
      glyph: <span className="line-through">S</span>,
      run: () => editor.chain().focus().toggleStrike().run(),
    },
  ];

  const lists = [
    {
      key: 'bulletList',
      label: t('note.bulletList'),
      ordered: false,
      run: () => editor.chain().focus().toggleBulletList().run(),
    },
    {
      key: 'orderedList',
      label: t('note.orderedList'),
      ordered: true,
      run: () => editor.chain().focus().toggleOrderedList().run(),
    },
  ];

  // In the body, because position fixed inside the canvas's transformed layer is not fixed.
  return createPortal(
    <div
      className={cn(
        'fixed z-[var(--z-raised)] flex items-center gap-0.5',
        'rounded-group bg-surface p-1 shadow-floating',
      )}
      // Focus is mousedown's default action: cancelling it keeps the editor's selection.
      onMouseDown={(event) => event.preventDefault()}
      // React bubbles a portal's events through the React tree, up to the element's drag handler.
      onPointerDown={(event) => event.stopPropagation()}
      ref={panelRef}
      style={spot ?? { left: 0, top: 0, visibility: 'hidden' }}
    >
      {marks.map((mark) => (
        <button
          aria-label={mark.label}
          aria-pressed={editor.isActive(mark.key)}
          className={bubbleButton(editor.isActive(mark.key))}
          key={mark.key}
          onClick={(event) => event.detail === 0 && mark.run()}
          onMouseDown={(event) => {
            // On the press: a re-render can move the button off the pointer, and the click is lost.
            event.preventDefault();
            mark.run();
          }}
          title={mark.label}
          type="button"
        >
          {mark.glyph}
        </button>
      ))}

      <span aria-hidden className="h-5 w-px bg-border" />

      {lists.map((list) => (
        <button
          aria-label={list.label}
          aria-pressed={editor.isActive(list.key)}
          className={bubbleButton(editor.isActive(list.key))}
          key={list.key}
          onClick={(event) => event.detail === 0 && list.run()}
          onMouseDown={(event) => {
            event.preventDefault();
            list.run();
          }}
          title={list.label}
          type="button"
        >
          <ListGlyph ordered={list.ordered} />
        </button>
      ))}
    </div>,
    document.body,
  );
};

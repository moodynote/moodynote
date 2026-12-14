import { STAMP_WORD_MAX_LENGTH } from '@moodynote/shared-types';
import { cn } from '@moodynote/ui';
import { useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { DRAG_THRESHOLD_PX, type Point } from './geometry';
import { caretAt, caretIndexAt, wordFrame } from './stamp-letters';
import { StampView } from './stamp-view';
import type { PlacementHandlers } from './use-drag-to-place';

const STAMP_HEIGHT = 38;
const STAMP_MAX_WIDTH = 236;
const CARET_OVERHANG = 4;

type Selection = { start: number; end: number };

// Out of the pointer's way: a press takes the caret down, and the browser drops a click whose pressed
// element is gone.
const Caret = ({ word, start, end }: { word: string } & Selection) => {
  const { capTop, capHeight } = wordFrame(word);
  const from = caretAt(word, start);
  const top = capTop - CARET_OVERHANG;
  const height = capHeight + 2 * CARET_OVERHANG;

  return start === end ? (
    // The key starts the blink again, so the caret is in sight as it moves.
    <path
      className="stamp-caret pointer-events-none"
      d={`M${from} ${top}v${height}`}
      key={`${word}-${start}`}
      strokeWidth="2.5"
    />
  ) : (
    <rect
      className="pointer-events-none"
      fill="currentColor"
      height={height}
      opacity="0.25"
      stroke="none"
      width={caretAt(word, end) - from}
      x={from}
      y={top}
    />
  );
};

/**
 * A word written in the stamp that will print it. The text field is out of sight and has the keys;
 * the stamp has the pointer, which drags it out.
 */
export const StampField = ({
  word,
  color,
  ground,
  grip,
  onHold,
  onPlace,
  onWrite,
}: {
  word: string;
  color: string;
  ground: string;
  grip: Omit<PlacementHandlers, 'onClick'> & {
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
  };
  onHold: () => void;
  onPlace: () => void;
  onWrite: (word: string) => void;
}) => {
  const { t } = useTranslation();
  const field = useRef<HTMLInputElement>(null);
  const stamp = useRef<HTMLButtonElement>(null);
  const pressedAt = useRef<Point | null>(null);
  const [selection, setSelection] = useState<Selection | null>(null);

  const isBlank = word.trim() === '';
  const drawn = isBlank ? t('sticker.word') : word.trim();
  const frame = wordFrame(drawn);
  const height = Math.min(STAMP_HEIGHT, (STAMP_MAX_WIDTH * frame.height) / frame.width);

  const readSelection = (input: HTMLInputElement) =>
    setSelection({ start: input.selectionStart ?? 0, end: input.selectionEnd ?? 0 });

  const write = (start: number, end = start) => {
    const input = field.current;
    if (input === null) return;
    input.focus();
    input.setSelectionRange(start, end);
    readSelection(input);
  };

  const writeWhereClicked = (event: MouseEvent<HTMLElement>) => {
    event.stopPropagation();
    // A keyboard click has a detail of 0.
    if (event.detail === 0) return onPlace();
    const pressed = pressedAt.current;
    const wasDragged =
      pressed !== null &&
      Math.abs(event.clientX - pressed.x) + Math.abs(event.clientY - pressed.y) >=
        DRAG_THRESHOLD_PX;
    if (wasDragged) return;
    if (event.detail > 1) return write(0, word.length);
    const box = event.currentTarget.getBoundingClientRect();
    const fromCentre = event.clientX - (box.left + box.width / 2);
    write(caretIndexAt(word, frame.width / 2 + (fromCentre * frame.height) / height));
  };

  const view = (
    <StampView height={height} seed="word" stamp={{ word: drawn, color }}>
      {selection !== null && (
        <Caret word={isBlank ? drawn : word} {...(isBlank ? { start: 0, end: 0 } : selection)} />
      )}
    </StampView>
  );

  return (
    <div
      className="relative flex h-12 cursor-text items-center justify-center"
      onClick={() => write(word.length)}
    >
      <input
        aria-label={t('sticker.word')}
        autoComplete="off"
        className="pointer-events-none absolute inset-0 text-base opacity-0"
        maxLength={STAMP_WORD_MAX_LENGTH}
        onBlur={() => setSelection(null)}
        onChange={(event) => {
          onWrite(event.target.value);
          readSelection(event.target);
        }}
        onFocus={onHold}
        onKeyDown={(event) => {
          if (event.key === 'Escape') event.currentTarget.blur();
          if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
            event.preventDefault();
            stamp.current?.focus();
          }
        }}
        onSelect={(event) => readSelection(event.currentTarget)}
        ref={field}
        spellCheck={false}
        value={word}
      />
      {isBlank ? (
        <span aria-hidden className={selection === null ? 'opacity-35' : 'opacity-60'}>
          {view}
        </span>
      ) : (
        <button
          {...grip}
          className={cn(
            'cursor-grab touch-none rounded-item p-1 active:cursor-grabbing',
            'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
          )}
          onClick={writeWhereClicked}
          onPointerDown={(event: PointerEvent<HTMLElement>) => {
            pressedAt.current = { x: event.clientX, y: event.clientY };
            grip.onPointerDown(event);
          }}
          ref={stamp}
          style={{ background: ground }}
          type="button"
        >
          {view}
        </button>
      )}
    </div>
  );
};

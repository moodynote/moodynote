import { inkColor, inkLabelBackground } from '@moodynote/ui';
import type { Cursor, Hand } from '../presence';

// In board units and with no transition, so it moves on the same updates as the card it drags.
export const RemoteCursor = ({ hand, at, scale }: { hand: Hand; at: Cursor; scale: number }) => {
  const fillColor = inkColor(hand.color);

  return (
    <div
      className="pointer-events-none absolute top-0 left-0"
      data-cursor={hand.name}
      data-color={hand.color}
      style={{ transform: `translate(${at.x}px, ${at.y}px)` }}
    >
      <div className="origin-top-left" style={{ transform: `scale(${1 / scale})` }}>
        {at.grab === true ? (
          <svg
            aria-hidden
            className="absolute -top-2.5 -left-2.5"
            data-grab
            height="20"
            viewBox="0 0 20 20"
            width="20"
          >
            <path
              d="M3.5 9 a1.9 1.9 0 0 1 3.4 -1.2 a1.9 1.9 0 0 1 3.4 -0.6 a1.9 1.9 0 0 1 3.4 0.3 a1.9 1.9 0 0 1 3.3 1.5 V12.5 a5 5 0 0 1 -5 5 H8.5 a5 5 0 0 1 -5 -5 Z"
              fill={fillColor}
              stroke="white"
              strokeLinejoin="round"
              strokeWidth="1.5"
            />
          </svg>
        ) : (
          <svg aria-hidden height="22" viewBox="0 0 18 22" width="18">
            <path
              d="M1.5 1.5 L15.5 12 L9 13.2 L5.5 19.5 Z"
              fill={fillColor}
              stroke="white"
              strokeLinejoin="round"
              strokeWidth="1.5"
            />
          </svg>
        )}
        <span
          className="absolute top-4 left-4 max-w-40 truncate rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap text-white shadow-resting"
          style={{ backgroundColor: inkLabelBackground(hand.color) }}
        >
          {hand.name}
        </span>
      </div>
    </div>
  );
};

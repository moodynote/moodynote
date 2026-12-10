import { NOTE_PALETTE, paperBackground } from '@moodynote/ui';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { NoteFold } from '../../shell/note-fold';
import { Picture, type PictureName } from '../../shell/pictures';

const NOTE_PAPER = (NOTE_PALETTE[0] satisfies { name: 'white'; hex: string }).hex;

const SWATCHES = ['#2E4656', '#6F95A8', '#B2CBD6', '#E8F1F4'];

type Card = {
  id: string;
  side: 'left' | 'right';
  inset: string;
  top: number;
  width: number;
  height: number;
  tilt: number;
} & (
  | { kind: 'photo'; picture: PictureName }
  | { kind: 'note'; text: 'light' | 'shoot' }
  | { kind: 'swatches' }
  | { kind: 'portal' }
);

const CARDS: readonly Card[] = [
  {
    id: 'harbour',
    side: 'left',
    inset: '4.4%',
    top: 118,
    width: 210,
    height: 148,
    tilt: -2,
    kind: 'photo',
    picture: 'harbour',
  },
  {
    id: 'light',
    side: 'right',
    inset: '5.8%',
    top: 104,
    width: 196,
    height: 112,
    tilt: 2,
    kind: 'note',
    text: 'light',
  },
  {
    id: 'pines',
    side: 'left',
    inset: '9.2%',
    top: 330,
    width: 196,
    height: 138,
    tilt: 1.5,
    kind: 'photo',
    picture: 'pines',
  },
  {
    id: 'swatches',
    side: 'right',
    inset: '3.5%',
    top: 286,
    width: 280,
    height: 96,
    tilt: -1,
    kind: 'swatches',
  },
  {
    id: 'dunes',
    side: 'left',
    inset: '3.9%',
    top: 566,
    width: 220,
    height: 156,
    tilt: 2.5,
    kind: 'photo',
    picture: 'dunes',
  },
  {
    id: 'portal',
    side: 'right',
    inset: '4.7%',
    top: 456,
    width: 176,
    height: 112,
    tilt: 0,
    kind: 'portal',
  },
  {
    id: 'shoot',
    side: 'right',
    inset: '6.5%',
    top: 640,
    width: 210,
    height: 120,
    tilt: -1.5,
    kind: 'note',
    text: 'shoot',
  },
];

export const STILL_BOARD_SIZE = CARDS.length;

export const StillBoard = ({ count = STILL_BOARD_SIZE }: { count?: number }) => {
  const { t } = useTranslation();
  const [initialCount] = useState(count);

  const renderFace = (card: Card): ReactNode => {
    switch (card.kind) {
      case 'photo':
        return <Picture className="shadow-resting" name={card.picture} />;
      case 'note':
        return (
          <div
            className="relative size-full rounded-card rounded-br-none p-4 text-sm leading-[1.45] shadow-resting"
            style={{ background: paperBackground(NOTE_PAPER) }}
          >
            {t(`door.cards.${card.text}`)}
            <NoteFold />
          </div>
        );
      case 'swatches':
        return (
          <div className="flex size-full overflow-hidden rounded-[0.625rem] bg-surface shadow-resting">
            {SWATCHES.map((hex) => (
              <div className="flex flex-1 flex-col" key={hex}>
                <div className="flex-1" style={{ background: hex }} />
                <span className="py-1.5 text-center font-mono text-[0.6875rem] text-foreground-muted">
                  {hex}
                </span>
              </div>
            ))}
          </div>
        );
      case 'portal':
        return (
          <div className="flex size-full flex-col items-center justify-center gap-2 rounded-card bg-surface shadow-resting">
            <svg
              className="size-5.5"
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
            <span className="font-display text-[0.9375rem] font-semibold">
              {t('door.cards.portal')}
            </span>
          </div>
        );
    }
  };

  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-0 hidden select-none min-[72rem]:block"
    >
      {CARDS.slice(0, count).map((card, index) => (
        <div
          className="card-settle absolute"
          key={card.id}
          style={{
            [card.side]: card.inset,
            top: card.top,
            width: card.width,
            height: card.height,
            ['--tilt' as string]: `${String(card.tilt)}deg`,
            animationDelay: `${String(index < initialCount ? 120 + index * 70 : 60)}ms`,
          }}
        >
          {renderFace(card)}
        </div>
      ))}
    </div>
  );
};

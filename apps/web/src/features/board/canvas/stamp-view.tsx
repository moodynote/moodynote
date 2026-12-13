import type { StampMark } from '@moodynote/shared-types';
import { cn, inkColor, paperTilt, steadyFraction } from '@moodynote/ui';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { CAP_HEIGHT, LETTER_STROKE, letteringOf, wordFrame, type Lettering } from './stamp-letters';
import type { Stamp } from './stickers';

const MARK_SIDE = 100;
const MAX_TILT = 7;
const MAX_WORD_TILT = 4;
// The ink texture is a tile twice as tall as the stamp it wears, so two stamps seldom match.
const TEXTURE_SCALE = 2;
const ACCENT_STROKE = 3.4;

const Letters = ({
  lettering,
  centre,
  capTop,
  capHeight,
}: {
  lettering: Lettering;
  centre: number;
  capTop: number;
  capHeight: number;
}) => {
  const scale = capHeight / CAP_HEIGHT;
  const left = centre - (lettering.width * scale) / 2;
  return (
    <g transform={`translate(${left} ${capTop}) scale(${scale})`}>
      <g strokeWidth={LETTER_STROKE}>
        {lettering.letters.map((letter) => (
          <path d={letter.path} key={letter.x} transform={`translate(${letter.x} 0)`} />
        ))}
      </g>
      <g strokeWidth={ACCENT_STROKE}>
        {lettering.accents.map((accent, index) => (
          <path d={accent.path} key={index} transform={`translate(${accent.x} 0)`} />
        ))}
      </g>
    </g>
  );
};

const CentredText = ({
  text,
  ...place
}: Omit<Parameters<typeof Letters>[0], 'lettering'> & { text: string }) => {
  const lettering = letteringOf(text);
  return lettering === null ? null : <Letters {...place} lettering={lettering} />;
};

const POSTAGE_EDGE =
  'M12 5H15.3A4.3 4.3 0 0 0 23.9 5H30.5A4.3 4.3 0 0 0 39.1 5H45.7A4.3 4.3 0 0 0 54.3 5H60.9A4.3 4.3 0 0 0 69.5 5H76.1A4.3 4.3 0 0 0 84.7 5H88V8.2A4.3 4.3 0 0 0 88 16.8V23.2A4.3 4.3 0 0 0 88 31.8V38.2A4.3 4.3 0 0 0 88 46.8V53.2A4.3 4.3 0 0 0 88 61.8V68.2A4.3 4.3 0 0 0 88 76.8V83.2A4.3 4.3 0 0 0 88 91.8V95H84.7A4.3 4.3 0 0 0 76.1 95H69.5A4.3 4.3 0 0 0 60.9 95H54.3A4.3 4.3 0 0 0 45.7 95H39.1A4.3 4.3 0 0 0 30.5 95H23.9A4.3 4.3 0 0 0 15.3 95H12V91.8A4.3 4.3 0 0 0 12 83.2V76.8A4.3 4.3 0 0 0 12 68.2V61.8A4.3 4.3 0 0 0 12 53.2V46.8A4.3 4.3 0 0 0 12 38.2V31.8A4.3 4.3 0 0 0 12 23.2V16.8A4.3 4.3 0 0 0 12 8.2Z';

const NumberArt = ({ digit, centre = 50 }: { digit: string; centre?: number }) => (
  <>
    <path
      d={`${POSTAGE_EDGE}M23 16V84H77V16Z`}
      fill="currentColor"
      fillRule="evenodd"
      stroke="none"
    />
    <path d="M27.5 20.5H72.5V79.5H27.5Z" strokeWidth="1.5" />
    <CentredText capHeight={41} capTop={29.5} centre={centre} text={digit} />
  </>
);

const HEART = 'M50 85C21 65 11 49 12 34C13 17 36 11 50 29C64 11 87 17 88 34C89 49 79 65 50 85Z';

const MARKS: Record<StampMark, ReactNode> = {
  yes: (
    <>
      <circle cx="50" cy="50" r="42" strokeWidth="5" />
      <circle cx="50" cy="50" r="35" strokeWidth="1.5" />
      <path d="M30 51 44 66 71 33" strokeWidth="10.5" />
    </>
  ),
  no: (
    <>
      <rect height="78" rx="9" strokeWidth="5" width="78" x="11" y="11" />
      <rect height="64" rx="4" strokeWidth="1.5" width="64" x="18" y="18" />
      <path d="M32 32 68 68M68 32 32 68" strokeWidth="10.5" />
    </>
  ),
  maybe: (
    <>
      <rect height="50" rx="25" strokeWidth="5" width="90" x="5" y="25" />
      <rect height="37" rx="18.5" strokeWidth="1.5" width="77" x="11.5" y="31.5" />
      <path d="M28 55C34 41 43 42 50 50C57 58 66 59 72 45" strokeWidth="8.5" />
    </>
  ),
  love: (
    <>
      <path d={HEART} strokeWidth="5" />
      <path
        d="M23.9 29.3H39.9V30.7H23.9ZM60.1 29.3H76.1V30.7H60.1ZM21.1 34.2H46.1V35.8H21.1ZM53.9 34.2H78.9V35.8H53.9ZM21 39H79V41H21ZM22.2 43.9H77.8V46.1H22.2ZM24.5 48.7H75.5V51.3H24.5ZM27.9 53.5H72.1V56.5H27.9ZM32.3 58.4H67.7V61.6H32.3ZM37.5 63.2H62.5V66.8H37.5ZM43.4 68.1H56.6V71.9H43.4Z"
        fill="currentColor"
        stroke="none"
      />
    </>
  ),
  top_pick: (
    <path
      d="M50 10A7 7 0 0 1 62.4 12A7 7 0 0 1 73.5 17.6A7 7 0 0 1 82.4 26.5A7 7 0 0 1 88 37.6A7 7 0 0 1 90 50A7 7 0 0 1 88 62.4A7 7 0 0 1 82.4 73.5A7 7 0 0 1 73.5 82.4A7 7 0 0 1 62.4 88A7 7 0 0 1 50 90A7 7 0 0 1 37.6 88A7 7 0 0 1 26.5 82.4A7 7 0 0 1 17.6 73.5A7 7 0 0 1 12 62.4A7 7 0 0 1 10 50A7 7 0 0 1 12 37.6A7 7 0 0 1 17.6 26.5A7 7 0 0 1 26.5 17.6A7 7 0 0 1 37.6 12A7 7 0 0 1 50 10ZM50 26 56.5 43.1 74.7 44 60.5 55.4 65.3 73 50 63 34.7 73 39.5 55.4 25.3 44 43.5 43.1Z"
      fill="currentColor"
      fillRule="evenodd"
      stroke="none"
    />
  ),
  question: (
    <path
      d="M27 15H73C82 15 88 21 88 30V56C88 65 82 71 73 71H49L31 87V71H27C18 71 12 65 12 56V30C12 21 18 15 27 15ZM35 35A15 14 0 0 1 65 35C65 45 53.8 45.5 53.8 54H46.3C46.3 42 57.5 42.5 57.5 35A7.5 6.5 0 0 0 42.5 35ZM46.3 57.5H53.8V65H46.3Z"
      fill="currentColor"
      fillRule="evenodd"
      stroke="none"
    />
  ),
  important: (
    <path
      d="M33 8H67L92 33V67L67 92H33L8 67V33ZM34.5 12.6 12.6 34.5V65.5L34.5 87.4H65.5L87.4 65.5V34.5L65.5 12.6ZM35.3 14.4H64.7L85.6 35.3V64.7L64.7 85.6H35.3L14.4 64.7V35.3ZM44 25H56L53.5 58H46.5ZM45.5 64H54.5V74H45.5Z"
      fill="currentColor"
      fillRule="evenodd"
      stroke="none"
    />
  ),
  look: (
    <>
      <path d="M8 52C24 28 76 28 92 52C76 76 24 76 8 52Z" strokeLinejoin="round" strokeWidth="5" />
      <circle cx="50" cy="52" r="14.5" strokeWidth="3" />
      <circle cx="50" cy="52" fill="currentColor" r="7.5" stroke="none" />
      <path
        d="M50 42H60.5M50 46H63.2M50 50H64.4M50 54H64.4M50 58H63.2M50 62H60.5"
        strokeWidth="1.2"
      />
      <path d="M50 28V15M32 31 26 19M68 31 74 19M17 40 9 31M83 40 91 31" strokeWidth="4" />
    </>
  ),
  on_hold: (
    <>
      <circle cx="50" cy="50" r="42" strokeWidth="5" />
      <path d="M50 15V23M85 50H77M50 85V77M15 50H23" strokeWidth="4" />
      <path
        d="M67.5 19.7 65.5 23.2M80.3 32.5 76.8 34.5M80.3 67.5 76.8 65.5M67.5 80.3 65.5 76.8M32.5 80.3 34.5 76.8M19.7 67.5 23.2 65.5M19.7 32.5 23.2 34.5M32.5 19.7 34.5 23.2"
        strokeWidth="2"
      />
      <path d="M50 30V51L63 60" strokeWidth="6.5" />
    </>
  ),
  here: (
    <>
      <path d="M12 20 52 60" strokeWidth="11" />
      <path d="M26 14 44 32M8 34 26 52" strokeWidth="3.5" />
      <path d="M86 88 36 76 74 38Z" fill="currentColor" stroke="none" />
    </>
  ),
  more: (
    <path
      d="M42.9 9.1Q50 2 57.1 9.1L90.9 42.9Q98 50 90.9 57.1L57.1 90.9Q50 98 42.9 90.9L9.1 57.1Q2 50 9.1 42.9ZM45 13Q50 8 55 13L87 45Q92 50 87 55L55 87Q50 92 45 87L13 55Q8 50 13 45ZM45.8 14.6Q50 10.4 54.2 14.6L85.4 45.8Q89.6 50 85.4 54.2L54.2 85.4Q50 89.6 45.8 85.4L14.6 54.2Q10.4 50 14.6 45.8ZM44.8 28H55.2V44.8H72V55.2H55.2V72H44.8V55.2H28V44.8H44.8Z"
      fill="currentColor"
      fillRule="evenodd"
      stroke="none"
    />
  ),
  less: (
    <>
      <path
        d="M42.9 12.1Q50 5 57.1 12.1L87.9 42.9Q95 50 87.9 57.1L57.1 87.9Q50 95 42.9 87.9L12.1 57.1Q5 50 12.1 42.9Z"
        strokeWidth="5"
      />
      <path
        d="M45.8 17.8Q50 13.6 54.2 17.8L82.2 45.8Q86.4 50 82.2 54.2L54.2 82.2Q50 86.4 45.8 82.2L17.8 54.2Q13.6 50 17.8 45.8Z"
        strokeWidth="1.5"
      />
      <path d="M30 50H70" strokeWidth="10.5" />
    </>
  ),
  idea: (
    <>
      <path
        d="M38 72C38 63 34 61 29 55C23.5 48.5 21 43 21 36.5C21 20 33.5 8 50 8C66.5 8 79 20 79 36.5C79 43 76.5 48.5 71 55C66 61 62 63 62 72Z"
        strokeLinejoin="round"
        strokeWidth="5"
      />
      <path d="M45 72V54L36 40 43.5 44 50 35 56.5 44 64 40 55 54V72" strokeWidth="2.6" />
      <path d="M36 80H64M38.5 87.5H61.5" strokeWidth="4.6" />
      <path d="M43 94.5H57" strokeWidth="4" />
      <path
        d="M67 22H71.5M69 26.5H74M70.2 31H75M70.6 35.5H75.2M70 40H74.8M68.4 44.5H73.2M65.5 49H70.5"
        strokeWidth="1.4"
      />
    </>
  ),
  change: (
    <>
      <g transform="translate(-3 -4) rotate(-45 50 50)">
        <path
          d="M24 37.5H80V62.5H24ZM29 44.8V46.6H77V44.8ZM29 53.4V55.2H77V53.4ZM84 37.5H88V62.5H84ZM92 37.5H99A6 6 0 0 1 105 43.5V56.5A6 6 0 0 1 99 62.5H92Z"
          fill="currentColor"
          fillRule="evenodd"
          stroke="none"
        />
        <path d="M26 39.8-1 50 26 60.2" strokeLinejoin="round" strokeWidth="4.6" />
        <path d="M-3 50 9 45V55Z" fill="currentColor" stroke="none" />
      </g>
      <path d="M36 90C43 80 50 80 55 86.5C60 93 67 93 73 86C78 80 84 80 91 85" strokeWidth="5.5" />
    </>
  ),
  one: <NumberArt centre={48.5} digit="1" />,
  two: <NumberArt digit="2" />,
  three: <NumberArt digit="3" />,
};

const DateArt = ({ date }: { date: string }) => {
  const { i18n } = useTranslation();
  const [year = '', month = '', day = ''] = date.split('-');
  const monthName = new Intl.DateTimeFormat(i18n.language, { month: 'short', timeZone: 'UTC' })
    .format(new Date(`${date}T00:00:00Z`))
    .replace('.', '');

  return (
    <>
      <circle cx="50" cy="50" r="43" strokeWidth="4" />
      <path d="M9 38H91M10 66H90" strokeWidth="2" />
      <CentredText
        capHeight={14}
        capTop={18}
        centre={50}
        text={letteringOf(monthName) === null ? month : monthName}
      />
      <CentredText capHeight={20} capTop={42} centre={50} text={day} />
      <CentredText capHeight={11} capTop={71} centre={50} text={year} />
    </>
  );
};

const WordBorder = ({ width, height }: { width: number; height: number }) => (
  <>
    <rect height={height - 5} rx="7" strokeWidth="5" width={width - 5} x="2.5" y="2.5" />
    <rect height={height - 17} rx="3" strokeWidth="1.5" width={width - 17} x="8.5" y="8.5" />
  </>
);

const WordArt = ({ word }: { word: string }) => {
  const { width, height, capHeight, capTop, lettering } = wordFrame(word);
  return (
    <>
      <WordBorder height={height} width={width} />
      {lettering === null ? (
        <text
          className="font-sans font-bold"
          dominantBaseline="central"
          fill="currentColor"
          fontSize={capHeight}
          stroke="none"
          textAnchor="middle"
          x={width / 2}
          y={height / 2}
        >
          {word.toUpperCase()}
        </text>
      ) : (
        <Letters capHeight={capHeight} capTop={capTop} centre={width / 2} lettering={lettering} />
      )}
    </>
  );
};

const BLANK_WIDTH = 132;
const BLANK_HEIGHT = 60;

/** The frame of a word not written yet. */
export const BlankStamp = ({ color, height }: { color: string; height: number }) => (
  <svg
    aria-hidden
    className="opacity-25"
    fill="none"
    height={height}
    stroke={inkColor(color)}
    viewBox={`0 0 ${BLANK_WIDTH} ${BLANK_HEIGHT}`}
  >
    <WordBorder height={BLANK_HEIGHT} width={BLANK_WIDTH} />
  </svg>
);

const useStampName = (stamp: Stamp): string => {
  const { t, i18n } = useTranslation();
  if ('word' in stamp) return stamp.word;
  if ('mark' in stamp) return t(`sticker.stamp.${stamp.mark}`);
  return new Intl.DateTimeFormat(i18n.language, { dateStyle: 'long', timeZone: 'UTC' }).format(
    new Date(`${stamp.date}T00:00:00Z`),
  );
};

/** Two stamps with a different seed tilt differently and miss ink in different places. */
export const StampView = ({
  stamp,
  seed,
  height,
  className,
}: {
  stamp: Stamp;
  seed: string;
  height: number;
  className?: string;
}) => {
  const name = useStampName(stamp);
  const isWord = 'word' in stamp;
  const box = isWord ? wordFrame(stamp.word) : { width: MARK_SIDE, height: MARK_SIDE };
  const textureSide = height * TEXTURE_SCALE;

  return (
    <div
      className={cn('ink-texture shrink-0', className)}
      style={{
        color: inkColor(stamp.color),
        height,
        maskPosition: `${Math.round(steadyFraction(`${seed}-x`) * textureSide)}px ${Math.round(steadyFraction(`${seed}-y`) * textureSide)}px`,
        maskSize: `${textureSide}px`,
        rotate: `${paperTilt(seed, isWord ? MAX_WORD_TILT : MAX_TILT)}deg`,
        width: (height * box.width) / box.height,
      }}
    >
      <svg
        aria-label={name}
        className="block size-full"
        fill="none"
        role="img"
        stroke="currentColor"
        viewBox={`0 0 ${box.width} ${box.height}`}
      >
        {isWord ? (
          <WordArt word={stamp.word} />
        ) : 'date' in stamp ? (
          <DateArt date={stamp.date} />
        ) : (
          MARKS[stamp.mark]
        )}
      </svg>
    </div>
  );
};

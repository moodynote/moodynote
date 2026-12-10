import type { ReactNode } from 'react';
import type { Arrowhead, ArrowEndKey, Curvature, LineStyle } from './arrows';

// Drawn by hand because the icon library is a lazy chunk and the toolbar renders as a board opens.
const Glyph = ({ children }: { children: ReactNode }) => (
  <svg
    aria-hidden="true"
    className="size-5"
    fill="none"
    stroke="currentColor"
    strokeLinecap="round"
    strokeLinejoin="round"
    strokeWidth={1.5}
    viewBox="0 0 24 24"
  >
    {children}
  </svg>
);

const CURVATURE_PATH: Record<Curvature, string> = {
  straight: 'M4 20 20 4',
  curved: 'M4 20C4 11 11 4 20 4',
  elbow: 'M4 20 12 20 12 4 20 4',
};

export const CurvatureGlyph = ({ curvature }: { curvature: Curvature }) => (
  <Glyph>
    <path d={CURVATURE_PATH[curvature]} />
  </Glyph>
);

// In glyph units, not board units.
const LINE_DASHES: Record<LineStyle, string | undefined> = {
  solid: undefined,
  dashed: '5 3.5',
  dotted: '0.5 4',
};

export const LineStyleGlyph = ({ lineStyle }: { lineStyle: LineStyle }) => (
  <Glyph>
    <path d="M3 12 21 12" strokeDasharray={LINE_DASHES[lineStyle]} />
  </Glyph>
);

const HEAD_SHAPE: Record<Arrowhead, { line: string; shape: ReactNode }> = {
  none: { line: 'M3 12 21 12', shape: null },
  arrow: { line: 'M3 12 14 12', shape: <path d="M21 12 13 7.5 13 16.5Z" fill="currentColor" /> },
  circle: {
    line: 'M3 12 14 12',
    shape: <circle cx={17.5} cy={12} fill="currentColor" r={3.5} stroke="none" />,
  },
  diamond: {
    line: 'M3 12 13 12',
    shape: <path d="M21 12 17 8 13 12 17 16Z" fill="currentColor" />,
  },
};

export const HeadGlyph = ({ head, end }: { head: Arrowhead; end: ArrowEndKey }) => {
  const { line, shape } = HEAD_SHAPE[head];

  return (
    <Glyph>
      <g transform={end === 'source' ? 'translate(24 0) scale(-1 1)' : undefined}>
        <path d={line} />
        {shape}
      </g>
    </Glyph>
  );
};

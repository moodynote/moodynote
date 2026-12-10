import type { ReactNode } from 'react';
import type { Alignment, Distribution } from './arrange';

// Drawn by hand because the icon library is a lazy chunk the selection toolbar must not fetch.
const Glyph = ({ children }: { children: ReactNode }) => (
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
    {children}
  </svg>
);

const Edge = ({ x1, y1, x2, y2 }: { x1: number; y1: number; x2: number; y2: number }) => (
  <line strokeWidth={2} x1={x1} x2={x2} y1={y1} y2={y2} />
);

const Bar = (props: { x: number; y: number; width: number; height: number }) => (
  <rect rx={1} {...props} />
);

const ALIGN_GLYPH: Record<Alignment, ReactNode> = {
  left: (
    <>
      <Edge x1={4} x2={4} y1={3} y2={21} />
      <Bar height={4} width={13} x={5} y={6} />
      <Bar height={4} width={8} x={5} y={14} />
    </>
  ),
  centreX: (
    <>
      <Edge x1={12} x2={12} y1={3} y2={21} />
      <Bar height={4} width={16} x={4} y={6} />
      <Bar height={4} width={8} x={8} y={14} />
    </>
  ),
  right: (
    <>
      <Edge x1={20} x2={20} y1={3} y2={21} />
      <Bar height={4} width={13} x={6} y={6} />
      <Bar height={4} width={8} x={11} y={14} />
    </>
  ),
  top: (
    <>
      <Edge x1={3} x2={21} y1={4} y2={4} />
      <Bar height={13} width={4} x={6} y={5} />
      <Bar height={8} width={4} x={14} y={5} />
    </>
  ),
  middleY: (
    <>
      <Edge x1={3} x2={21} y1={12} y2={12} />
      <Bar height={16} width={4} x={6} y={4} />
      <Bar height={8} width={4} x={14} y={8} />
    </>
  ),
  bottom: (
    <>
      <Edge x1={3} x2={21} y1={20} y2={20} />
      <Bar height={13} width={4} x={6} y={6} />
      <Bar height={8} width={4} x={14} y={11} />
    </>
  ),
};

const DISTRIBUTE_GLYPH: Record<Distribution, ReactNode> = {
  horizontal: (
    <>
      <Bar height={12} width={4} x={3} y={6} />
      <Bar height={12} width={4} x={10} y={6} />
      <Bar height={12} width={4} x={17} y={6} />
    </>
  ),
  vertical: (
    <>
      <Bar height={4} width={12} x={6} y={3} />
      <Bar height={4} width={12} x={6} y={10} />
      <Bar height={4} width={12} x={6} y={17} />
    </>
  ),
};

export const AlignGlyph = ({ alignment }: { alignment: Alignment }) => (
  <Glyph>{ALIGN_GLYPH[alignment]}</Glyph>
);

export const DistributeGlyph = ({ along }: { along: Distribution }) => (
  <Glyph>{DISTRIBUTE_GLYPH[along]}</Glyph>
);

import { inkColor, paperBackground } from '@moodynote/ui';
import { memo } from 'react';
import { shapePath, type Shape } from './drawing';
import { sampleAt, sampleCount, strokeOpacity, strokePath, type Stroke } from './stroke';

// In board units.
const MIN_HIT_WIDTH = 18;

const centreline = (points: readonly number[]): string => {
  const steps: string[] = [];

  for (let index = 0; index < sampleCount(points); index += 1) {
    const { x, y } = sampleAt(points, index);
    steps.push(`${index === 0 ? 'M' : 'L'}${x},${y}`);
  }

  return steps.join(' ');
};

const StrokeShape = ({ width, height, ...stroke }: Stroke & { width: number; height: number }) => (
  <svg
    aria-hidden="true"
    className="absolute left-0 top-0 overflow-visible"
    height={height}
    width={width}
  >
    <path
      d={strokePath(stroke, true)}
      fill={stroke.tool === 'highlighter' ? paperBackground(stroke.color) : inkColor(stroke.color)}
      opacity={strokeOpacity(stroke.tool)}
      style={{ pointerEvents: 'none' }}
    />
    <path
      // Transparent, not none: WebKit hit-tests a none stroke only inside the path's bounding box.
      d={centreline(stroke.points)}
      fill="none"
      stroke="transparent"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={Math.max(stroke.size, MIN_HIT_WIDTH)}
      style={{ pointerEvents: 'stroke' }}
    />
  </svg>
);

// Yjs returns the same points array until it is rewritten, so memo skips unchanged strokes.
export const StrokeBody = memo(StrokeShape);

const ShapeShape = ({ width, height, ...shape }: Shape & { width: number; height: number }) => (
  <svg
    aria-hidden="true"
    className="absolute left-0 top-0 overflow-visible"
    height={height}
    width={width}
  >
    <path
      d={shapePath(shape)}
      fill="none"
      stroke={inkColor(shape.color)}
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={shape.size}
      style={{ pointerEvents: 'none' }}
    />
    <path
      d={shapePath(shape)}
      fill="none"
      stroke="transparent"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={Math.max(shape.size, MIN_HIT_WIDTH)}
      style={{ pointerEvents: 'stroke' }}
    />
  </svg>
);

export const ShapeBody = memo(ShapeShape);

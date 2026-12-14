import type { ElementId } from '@moodynote/shared-types';
import { inkColor } from '@moodynote/ui';
import type { Drafting, Hand } from '../presence';
import {
  ARROW_WIDTH,
  DASH_ARRAY,
  arrowEnds,
  arrowShape,
  headPath,
  type Arrow,
  type ArrowEnd,
  type ArrowStyle,
} from './arrows';
import { svgRotation, type RotatedRect } from './rotation';

export const draftingOf = (source: ArrowEnd, target: ArrowEnd, style: ArrowStyle): Drafting => ({
  sourceElementId: source.elementId,
  targetElementId: target.elementId,
  sourceAnchor: source.anchor,
  targetAnchor: target.anchor,
  sourcePoint: source.point,
  targetPoint: target.point,
  curvature: style.curvature,
  lineStyle: style.lineStyle,
  arrowheadStart: style.arrowheadStart,
  arrowheadEnd: style.arrowheadEnd,
  color: style.color,
});

const arrowOf = (drafting: Drafting): Arrow => ({
  curvature: drafting.curvature,
  lineStyle: drafting.lineStyle,
  arrowheadStart: drafting.arrowheadStart,
  arrowheadEnd: drafting.arrowheadEnd,
  color: drafting.color,
  source: {
    elementId: drafting.sourceElementId,
    anchor: drafting.sourceAnchor,
    point: drafting.sourcePoint,
  },
  target: {
    elementId: drafting.targetElementId,
    anchor: drafting.targetAnchor,
    point: drafting.targetPoint,
  },
  label: null,
});

export const RemoteDraft = ({
  hand,
  drafting,
  boxes,
  scale,
}: {
  hand: Hand;
  drafting: Drafting;
  boxes: ReadonlyMap<ElementId, RotatedRect>;
  scale: number;
}) => {
  const arrow = arrowOf(drafting);
  const ends = arrowEnds(arrow, boxes);
  if (ends === null) return null;

  const shape = arrowShape(arrow, ends);
  const lineColor = inkColor(arrow.color);
  const targetBox = arrow.target.elementId === null ? undefined : boxes.get(arrow.target.elementId);
  const heads = [
    { end: 'start', d: headPath(arrow.arrowheadStart, shape.start.at, shape.start.angle) },
    { end: 'end', d: headPath(arrow.arrowheadEnd, shape.end.at, shape.end.angle) },
  ].filter((head) => head.d !== '');

  return (
    <g data-draft={hand.name} opacity={0.6}>
      {targetBox !== undefined && (
        <rect
          fill="none"
          height={targetBox.height}
          stroke={inkColor(hand.color)}
          strokeDasharray={`${6 / scale} ${4 / scale}`}
          strokeWidth={2 / scale}
          transform={svgRotation(targetBox)}
          width={targetBox.width}
          x={targetBox.x}
          y={targetBox.y}
        />
      )}
      <path
        d={shape.d}
        fill="none"
        stroke={lineColor}
        strokeDasharray={DASH_ARRAY[arrow.lineStyle]}
        strokeLinecap="round"
        strokeWidth={ARROW_WIDTH}
      />
      {heads.map((head) => (
        <path d={head.d} fill={lineColor} key={head.end} />
      ))}
    </g>
  );
};

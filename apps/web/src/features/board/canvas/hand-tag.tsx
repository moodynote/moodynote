import { cn, inkLabelBackground } from '@moodynote/ui';
import { useHoldSettled, type Hand } from '../presence';

export const HandTag = ({
  hand,
  anchorPoint,
  centred = false,
}: {
  hand: Hand;
  /** In screen coordinates: the chip's bottom left corner, or its bottom middle when centred. */
  anchorPoint: { left: number; top: number };
  centred?: boolean;
}) => {
  const shown = useHoldSettled(true);
  if (!shown) return null;

  return (
    <span
      className={cn(
        'pointer-events-none absolute max-w-48 -translate-y-full truncate rounded-full',
        'px-2 py-0.5 text-xs font-medium text-white shadow-resting',
        centred && '-translate-x-1/2',
      )}
      data-hand-tag={hand.name}
      style={{
        left: anchorPoint.left,
        top: anchorPoint.top,
        backgroundColor: inkLabelBackground(hand.color),
      }}
    >
      {hand.name}
    </span>
  );
};

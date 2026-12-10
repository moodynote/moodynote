import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import type { Size } from './sizing';

const NO_OVERFLOW: Size = { width: 0, height: 0 };

export type ContentMeasurement = { needed: Size; measuredAt: Size };

// Zero on an axis that fits. The ref's element is a flex column whose children never shrink:
// a shrunk flex item reports no overflow.
export const useContentSize = (
  box: Size,
): [RefObject<HTMLDivElement | null>, ContentMeasurement] => {
  const ref = useRef<HTMLDivElement | null>(null);
  const [measurement, setMeasurement] = useState<{ overflow: Size; measuredAt: Size }>({
    overflow: NO_OVERFLOW,
    measuredAt: box,
  });

  const boxRef = useRef(box);
  boxRef.current = box;

  const measure = useCallback(() => {
    const node = ref.current;
    if (node === null) return;

    const overflow = {
      width: Math.max(0, node.scrollWidth - node.clientWidth),
      height: Math.max(0, node.scrollHeight - node.clientHeight),
    };
    const measuredBox = boxRef.current;
    // An unchanged reading keeps the old object, or every render would measure and render again.
    setMeasurement((last) =>
      last.overflow.width === overflow.width &&
      last.overflow.height === overflow.height &&
      last.measuredAt.width === measuredBox.width &&
      last.measuredAt.height === measuredBox.height
        ? last
        : { overflow, measuredAt: measuredBox },
    );
  }, []);

  // ResizeObserver misses text growing inside a box of fixed size, so this measures every render.
  useLayoutEffect(measure);

  useEffect(() => {
    const node = ref.current;
    if (node === null || typeof ResizeObserver === 'undefined') return;

    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [measure]);

  return [
    ref,
    {
      needed: {
        width:
          measurement.overflow.width > 0
            ? measurement.measuredAt.width + measurement.overflow.width
            : 0,
        height:
          measurement.overflow.height > 0
            ? measurement.measuredAt.height + measurement.overflow.height
            : 0,
      },
      measuredAt: measurement.measuredAt,
    },
  ];
};

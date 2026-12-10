import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';

const DEPARTURE_TIMEOUT_MS = 600;

export const Presence = ({ present, children }: { present: boolean; children: ReactNode }) => {
  const [lastChildren, setLastChildren] = useState<ReactNode>(children);
  if (present && lastChildren !== children) setLastChildren(children);

  const [mounted, setMounted] = useState(present);
  if (present && !mounted) setMounted(true);

  const wrapperRef = useRef<HTMLDivElement>(null);
  // WebKit leaves the focus in an element made inert, so it is dropped by hand.
  useLayoutEffect(() => {
    const focused = document.activeElement;
    if (!present && focused instanceof HTMLElement && wrapperRef.current?.contains(focused)) {
      focused.blur();
    }
  }, [present]);

  useEffect(() => {
    if (present || !mounted) return undefined;
    const timer = window.setTimeout(() => setMounted(false), DEPARTURE_TIMEOUT_MS);
    return () => window.clearTimeout(timer);
  }, [present, mounted]);

  if (!mounted) return null;

  return (
    <div
      className="group/presence contents"
      // Not every assistive reader honours inert alone.
      aria-hidden={present ? undefined : true}
      data-state={present ? 'open' : 'closed'}
      inert={!present}
      ref={wrapperRef}
      onAnimationEnd={(event) => {
        if (!present && event.animationName.endsWith('-out')) setMounted(false);
      }}
    >
      {present ? children : lastChildren}
    </div>
  );
};

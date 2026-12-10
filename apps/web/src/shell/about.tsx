import { cn } from '@moodynote/ui';
import {
  useEffect,
  useId,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import { useTranslation } from 'react-i18next';

const HOVER_SHOW_DELAY_MS = 100;
const HOVER_HIDE_DELAY_MS = 150;

/** The caller's row must be positioned: the line is placed absolutely under it. */
export const Titled = ({
  name,
  about,
  children,
}: {
  name: string;
  about?: string | undefined;
  children: ReactNode;
}) => {
  const { t } = useTranslation();
  const lineId = useId();
  const markRef = useRef<HTMLButtonElement>(null);
  const lineRef = useRef<HTMLParagraphElement>(null);
  const hoverTimer = useRef<number | undefined>(undefined);
  const [isHovered, setIsHovered] = useState(false);
  const [isKeyboardFocused, setIsKeyboardFocused] = useState(false);
  const [isPinned, setIsPinned] = useState(false);
  const isOpen = isHovered || isKeyboardFocused || isPinned;

  useEffect(() => () => window.clearTimeout(hoverTimer.current), []);

  useEffect(() => {
    if (!isOpen) return undefined;
    const unpinOnOutsidePress = (event: PointerEvent) => {
      const { target } = event;
      if (!(target instanceof Node)) return;
      if (markRef.current?.contains(target) === true || lineRef.current?.contains(target) === true)
        return;
      setIsPinned(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      // Caught in the capture phase so the page's own Escape handler does not also run.
      event.stopPropagation();
      window.clearTimeout(hoverTimer.current);
      setIsHovered(false);
      setIsKeyboardFocused(false);
      setIsPinned(false);
    };
    window.addEventListener('pointerdown', unpinOnOutsidePress, true);
    window.addEventListener('keydown', closeOnEscape, true);
    return () => {
      window.removeEventListener('pointerdown', unpinOnOutsidePress, true);
      window.removeEventListener('keydown', closeOnEscape, true);
    };
  }, [isOpen]);

  useEffect(() => {
    if (isPinned || isKeyboardFocused) lineRef.current?.scrollIntoView({ block: 'nearest' });
  }, [isPinned, isKeyboardFocused]);

  if (about === undefined) return <div className="flex min-w-0 items-center">{children}</div>;

  // Touch fires pointerenter and pointerleave around every tap, so only a mouse hovers.
  const hoverHandler = (isEntering: boolean) => (event: ReactPointerEvent) => {
    if (event.pointerType !== 'mouse') return;
    window.clearTimeout(hoverTimer.current);
    hoverTimer.current = window.setTimeout(
      () => setIsHovered(isEntering),
      isEntering ? HOVER_SHOW_DELAY_MS : HOVER_HIDE_DELAY_MS,
    );
  };

  return (
    <div className="flex min-w-0 items-center gap-1.5">
      {children}
      <button
        aria-describedby={lineId}
        aria-label={t('common.about', { name })}
        className={cn(
          'group flex size-7 shrink-0 items-center justify-center rounded-full',
          'focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-accent',
        )}
        onBlur={(event) => {
          setIsKeyboardFocused(false);
          // relatedTarget is null when the press lands on something unfocusable, such as the line.
          if (event.relatedTarget !== null) setIsPinned(false);
        }}
        onClick={() => setIsPinned((wasPinned) => !wasPinned)}
        onFocus={(event) => setIsKeyboardFocused(event.currentTarget.matches(':focus-visible'))}
        onPointerEnter={hoverHandler(true)}
        onPointerLeave={hoverHandler(false)}
        ref={markRef}
        type="button"
      >
        <span
          aria-hidden
          className={cn(
            'flex size-[1.125rem] items-center justify-center rounded-full border',
            'text-[0.6875rem] font-semibold leading-none transition-colors',
            'group-hover:border-foreground-muted group-hover:text-foreground',
            isOpen
              ? 'border-foreground-muted text-foreground'
              : 'border-border-strong text-foreground-muted',
          )}
        >
          ?
        </span>
      </button>
      <p
        className={cn(
          'absolute left-0 top-full z-[var(--z-raised)] mt-1.5 w-max max-w-[min(100%,24rem)]',
          'rounded-panel bg-surface px-3.5 py-2.5 text-sm leading-relaxed text-foreground',
          'scroll-my-3 shadow-floating animate-menu-in',
        )}
        hidden={!isOpen}
        id={lineId}
        onPointerEnter={hoverHandler(true)}
        onPointerLeave={hoverHandler(false)}
        ref={lineRef}
        role="tooltip"
      >
        {about}
      </p>
    </div>
  );
};

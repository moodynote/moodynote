import {
  Fragment,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent,
  type ReactNode,
} from 'react';
import { cn } from '../lib/cn.js';

const PULL_SLOP_PX = 8;
const CLOSING_PULL_PX = 64;

/** A panel that rises from the foot of a phone, over the page. */
export const Sheet = ({
  open,
  onClose,
  label,
  closeLabel,
  seeThrough = false,
  children,
}: {
  open: boolean;
  onClose: () => void;
  label: string;
  closeLabel: string;
  /** Shows the page under an open sheet, whose buttons keep the pointer they hold. */
  seeThrough?: boolean;
  children: ReactNode;
}) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const pullStartY = useRef<number | null>(null);
  const hasPulled = useRef(false);
  // What it last held is still shown while it leaves.
  const [lastChildren, setLastChildren] = useState<ReactNode>(null);
  if (open && lastChildren !== children) setLastChildren(children);
  const [wasOpen, setWasOpen] = useState(false);
  const [openingCount, setOpeningCount] = useState(0);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setOpeningCount(openingCount + 1);
  }

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (dialog === null || !open) return undefined;
    dialog.showModal();

    return () => dialog.close();
  }, [open]);

  const pullOf = (event: PointerEvent): number =>
    pullStartY.current === null ? 0 : Math.max(0, event.clientY - pullStartY.current);

  const letGo = () => {
    pullStartY.current = null;
    dialogRef.current?.style.removeProperty('translate');
    dialogRef.current?.style.removeProperty('transition');
  };

  return (
    <dialog
      aria-label={label}
      className={cn(
        'pointer-events-none fixed inset-x-0 bottom-0 top-auto z-[var(--z-modal)] m-0 w-full max-w-none',
        'max-h-[85dvh] overflow-y-auto overscroll-contain rounded-t-surface bg-surface px-3.5',
        'pb-[max(1.25rem,env(safe-area-inset-bottom))] text-foreground shadow-floating outline-none',
        'translate-y-full transition-[translate,opacity,display,overlay] transition-discrete',
        'duration-200 ease-arrive open:pointer-events-auto open:translate-y-0',
        'starting:open:translate-y-full',
        'backdrop:bg-scrim backdrop:opacity-0 backdrop:transition-[opacity,display,overlay]',
        'backdrop:transition-discrete backdrop:duration-200 open:backdrop:opacity-100',
        'starting:open:backdrop:opacity-0',
        seeThrough && 'opacity-0 open:backdrop:opacity-0',
      )}
      // The backdrop is the dialog itself to a click, and its content is not.
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      onClose={onClose}
      // The shortcuts of the page under it must not hear these keys.
      onKeyDown={(event) => event.stopPropagation()}
      ref={dialogRef}
    >
      <button
        aria-label={closeLabel}
        className="group flex h-8 w-full touch-none items-center justify-center outline-none"
        // A pull ends in a click too.
        onClick={(event) => {
          const isFromKeyboard = event.detail === 0;
          if (isFromKeyboard || !hasPulled.current) onClose();
        }}
        onLostPointerCapture={letGo}
        onPointerDown={(event) => {
          pullStartY.current = event.clientY;
          hasPulled.current = false;
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={(event) => {
          if (pullStartY.current === null || dialogRef.current === null) return;
          hasPulled.current ||= pullOf(event) > PULL_SLOP_PX;
          dialogRef.current.style.transition = 'none';
          dialogRef.current.style.translate = `0 ${String(pullOf(event))}px`;
        }}
        onPointerUp={(event) => {
          if (pullOf(event) > CLOSING_PULL_PX) onClose();
        }}
        type="button"
      >
        <span
          aria-hidden
          className={cn(
            'h-1.25 w-10 rounded-full bg-border-strong group-focus-visible:outline-2',
            'group-focus-visible:outline-offset-2 group-focus-visible:outline-accent',
          )}
        />
      </button>
      {/* Every opening starts anew, whatever the last one was left at. */}
      <Fragment key={openingCount}>{open ? children : lastChildren}</Fragment>
    </dialog>
  );
};

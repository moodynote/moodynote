import { cn } from '@moodynote/ui';
import type { ButtonHTMLAttributes, Ref } from 'react';

/** Spreads every prop, as Radix injects its trigger wiring through them. */
export const MenuTriggerButton = ({
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { ref?: Ref<HTMLButtonElement> }) => (
  <button
    className={cn(
      'flex shrink-0 items-center rounded-item px-2 transition-colors hover:bg-surface-muted',
      'data-[state=open]:bg-surface-muted',
      'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
      className,
    )}
    type="button"
    {...props}
  />
);

export const Chevron = ({ className }: { className?: string }) => (
  <svg
    aria-hidden="true"
    className={cn('size-3.5 shrink-0 text-foreground-muted', className)}
    fill="none"
    stroke="currentColor"
    strokeLinecap="round"
    strokeLinejoin="round"
    strokeWidth={1.5}
    viewBox="0 0 24 24"
  >
    <path d="m7 10 5 5 5-5" />
  </svg>
);

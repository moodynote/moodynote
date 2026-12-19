import { cn } from '@moodynote/ui';
import type { ButtonHTMLAttributes } from 'react';

/** On a phone the dot grows, and takes the taps that land around it. */
export const SwatchDot = ({
  selected,
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { selected: boolean }) => (
  <button
    className={cn(
      'block size-5 shrink-0 rounded-full border transition-transform hover:scale-110',
      'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
      'max-sm:relative max-sm:size-7.5 max-sm:before:absolute max-sm:before:-inset-x-1',
      'max-sm:before:-inset-y-2',
      selected
        ? 'border-foreground max-sm:ring-2 max-sm:ring-accent max-sm:ring-offset-3 max-sm:ring-offset-surface'
        : 'border-border max-sm:border-border-strong',
      className,
    )}
    type="button"
    {...props}
  />
);

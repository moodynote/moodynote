import { cn } from '@moodynote/ui';
import type { ButtonHTMLAttributes } from 'react';

export const SwatchDot = ({
  selected,
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { selected: boolean }) => (
  <button
    className={cn(
      'block size-5 shrink-0 rounded-full border transition-transform hover:scale-110',
      'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
      selected ? 'border-foreground' : 'border-border',
      className,
    )}
    type="button"
    {...props}
  />
);

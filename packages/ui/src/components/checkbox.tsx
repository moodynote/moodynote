import type { InputHTMLAttributes, Ref } from 'react';
import { cn } from '../lib/cn.js';

export const Checkbox = ({
  label,
  hint,
  className,
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & {
  label: string;
  hint?: string;
  ref?: Ref<HTMLInputElement>;
}) => (
  <label className={cn('flex cursor-pointer items-start gap-3 text-sm', className)}>
    <input className="mt-1 size-4 accent-accent" type="checkbox" {...props} />
    <span>
      <span className="font-medium">{label}</span>
      {hint !== undefined && (
        <span className="mt-1 block leading-relaxed text-foreground-muted">{hint}</span>
      )}
    </span>
  </label>
);

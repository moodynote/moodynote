import { cva, type VariantProps } from 'class-variance-authority';
import { useId, type Ref, type SelectHTMLAttributes } from 'react';
import { cn } from '../lib/cn.js';

const selectVariants = cva(
  'w-full appearance-none bg-field text-foreground disabled:opacity-50 ' +
    'focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-accent',
  {
    variants: {
      size: {
        sm: 'h-8 rounded-full pl-3 pr-7 text-sm',
        md: 'h-11 rounded-control pl-4 pr-9 text-body',
      },
    },
    defaultVariants: { size: 'md' },
  },
);

const SelectChevron = ({ compact }: { compact: boolean }) => (
  <svg
    aria-hidden="true"
    className={cn(
      'pointer-events-none absolute top-1/2 -translate-y-1/2 text-foreground-muted',
      compact ? 'right-2 size-3.5' : 'right-3 size-4',
    )}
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

type LabelOrId =
  | {
      label: string;
      hideLabel?: boolean;
      id?: undefined;
    }
  | {
      id: string;
      label?: undefined;
      hideLabel?: undefined;
    };

export type SelectProps = Omit<SelectHTMLAttributes<HTMLSelectElement>, 'id' | 'size'> &
  VariantProps<typeof selectVariants> &
  LabelOrId & {
    error?: string | undefined;
    invalid?: boolean;
    hint?: string | undefined;
    ref?: Ref<HTMLSelectElement>;
  };

export const Select = ({
  label,
  hideLabel = false,
  id: givenId,
  error,
  invalid = false,
  hint,
  size,
  className,
  children,
  ...props
}: SelectProps) => {
  const ownId = useId();
  const id = givenId ?? ownId;
  const messageId = `${id}-note`;
  const message = error ?? hint;
  const isInvalid = invalid || error !== undefined;

  return (
    <div className="flex flex-col gap-1.5">
      {label !== undefined && (
        <label
          className={cn('px-1 text-sm text-foreground-muted', hideLabel && 'sr-only')}
          htmlFor={id}
        >
          {label}
        </label>
      )}
      <span className="relative flex">
        <select
          id={id}
          aria-describedby={message === undefined ? undefined : messageId}
          aria-invalid={isInvalid ? true : undefined}
          className={cn(
            selectVariants({ size }),
            isInvalid ? 'shadow-well-danger' : 'shadow-well',
            className,
          )}
          {...props}
        >
          {children}
        </select>
        <SelectChevron compact={size === 'sm'} />
      </span>
      {message !== undefined && (
        <p
          className={cn(
            'px-1 text-sm',
            error === undefined ? 'text-foreground-muted' : 'text-danger',
          )}
          id={messageId}
        >
          {message}
        </p>
      )}
    </div>
  );
};

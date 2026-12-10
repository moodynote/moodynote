import { useId, type InputHTMLAttributes, type Ref } from 'react';
import { cn } from '../lib/cn.js';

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

export type TextFieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'id'> &
  LabelOrId & {
    error?: string | undefined;
    invalid?: boolean;
    hint?: string | undefined;
    suffix?: string | undefined;
    ref?: Ref<HTMLInputElement>;
  };

export const TextField = ({
  label,
  hideLabel = false,
  id: givenId,
  error,
  invalid = false,
  hint,
  suffix,
  className,
  ...props
}: TextFieldProps) => {
  const ownId = useId();
  const id = givenId ?? ownId;
  const messageId = `${id}-note`;
  const suffixId = `${id}-suffix`;
  const message = error ?? hint;
  const isInvalid = invalid || error !== undefined;
  const describedByIds = [
    suffix === undefined ? null : suffixId,
    message === undefined ? null : messageId,
  ]
    .filter((part) => part !== null)
    .join(' ');

  const input = (
    <input
      id={id}
      aria-describedby={describedByIds === '' ? undefined : describedByIds}
      aria-invalid={isInvalid ? true : undefined}
      className={cn(
        'h-11 rounded-control bg-field px-4 text-body text-foreground',
        'placeholder:text-foreground-muted disabled:opacity-50',
        'focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-accent',
        isInvalid ? 'shadow-well-danger' : 'shadow-well',
        suffix !== undefined && 'w-30',
        className,
      )}
      {...props}
    />
  );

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
      {suffix === undefined ? (
        input
      ) : (
        <span className="flex items-center gap-2.5">
          {input}
          <span className="text-sm text-foreground-muted" id={suffixId}>
            {suffix}
          </span>
        </span>
      )}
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

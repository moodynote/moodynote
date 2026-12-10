import { cn } from '@moodynote/ui';

export const Avatar = ({
  name,
  url,
  className,
}: {
  name: string;
  url: string | null;
  className?: string;
}) =>
  url === null ? (
    <span
      aria-hidden
      className={cn(
        'flex shrink-0 select-none items-center justify-center rounded-full',
        'border border-border bg-surface font-display',
        className,
      )}
    >
      {[...name][0]?.toUpperCase() ?? '?'}
    </span>
  ) : (
    <img alt="" className={cn('shrink-0 rounded-full object-cover', className)} src={url} />
  );

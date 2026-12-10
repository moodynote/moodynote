import { cn, inkColor } from '@moodynote/ui';
import { IconGlyph } from '../board/canvas/icon-glyph';

export const WorkspaceFace = ({
  icon,
  tint,
  className,
}: {
  icon: string | null;
  tint: string | null | undefined;
  className?: string;
}) => (
  <span
    className={cn(
      'grid shrink-0 place-items-center rounded-tile',
      tint == null && 'bg-surface-muted text-foreground-muted',
      className,
    )}
    style={
      tint == null
        ? undefined
        : { background: `color-mix(in oklab, ${inkColor(tint)} 18%, var(--color-surface))` }
    }
  >
    <IconGlyph className="size-[62%]" name={icon} tint={tint} />
  </span>
);

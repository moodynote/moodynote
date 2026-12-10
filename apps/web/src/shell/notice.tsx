import { cn } from '@moodynote/ui';
import type { ComponentProps, CSSProperties, ReactNode } from 'react';

export const dottedGround: CSSProperties = {
  backgroundImage: 'radial-gradient(var(--color-canvas-dot) 1px, transparent 1px)',
  backgroundSize: '24px 24px',
};

export const GroundClearing = ({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) => (
  <div className={cn('bg-canvas shadow-[0_0_1.5rem_1.25rem_var(--color-canvas)]', className)}>
    {children}
  </div>
);

export const Notice = ({
  title,
  hint,
  children,
  ...mainProps
}: {
  title?: string;
  hint?: string;
  children?: ReactNode;
} & Omit<ComponentProps<'main'>, 'title' | 'className' | 'style' | 'children'>) => (
  <main
    className="min-h-full w-full bg-canvas px-[8vw] pb-18 pt-[9vh] [--color-field:var(--color-surface)]"
    style={dottedGround}
    {...mainProps}
  >
    {title !== undefined && (
      <h1 className="max-w-[16ch] font-display text-[clamp(2.5rem,6vw,4.5rem)] font-normal! leading-[0.95] tracking-[-0.02em]! [overflow-wrap:anywhere]">
        {title}
      </h1>
    )}
    {(hint !== undefined || children !== undefined) && (
      <GroundClearing className={cn('w-full max-w-[22.5rem]', title !== undefined && 'mt-8')}>
        {hint !== undefined && (
          <p className="text-body leading-relaxed text-foreground-muted">{hint}</p>
        )}
        {children !== undefined && (
          <div className={cn(hint !== undefined && 'mt-8')}>{children}</div>
        )}
      </GroundClearing>
    )}
  </main>
);

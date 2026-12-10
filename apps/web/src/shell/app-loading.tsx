import { cn } from '@moodynote/ui';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

const REVEAL_DELAY_MS = 250;
const DOT_STAGGER_MS = 180;

export const useDelayedReveal = (delayMs: number = REVEAL_DELAY_MS): boolean => {
  const [isRevealed, setIsRevealed] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setIsRevealed(true), delayMs);
    return () => clearTimeout(timer);
  }, [delayMs]);

  return isRevealed;
};

export const LoadingDots = () => (
  <span aria-hidden className="flex items-center gap-1.5">
    {[0, 1, 2].map((index) => (
      <span
        className="size-1.5 animate-pulse rounded-full bg-foreground-muted"
        key={index}
        style={{ animationDelay: `${index * DOT_STAGGER_MS}ms` }}
      />
    ))}
  </span>
);

export const InlineLoading = ({ label }: { label?: string }) => {
  const isRevealed = useDelayedReveal();

  return (
    <div
      aria-busy="true"
      className={cn(
        'flex flex-col items-center gap-4 py-8 transition-opacity duration-[var(--duration-reveal)]',
        isRevealed ? 'opacity-100' : 'opacity-0',
      )}
      role="status"
    >
      <LoadingDots />
      {label !== undefined && <span className="text-sm text-foreground-muted">{label}</span>}
    </div>
  );
};

export const AppLoading = ({ label }: { label?: string }) => {
  const { t } = useTranslation();
  const isRevealed = useDelayedReveal();

  return (
    <main
      aria-busy="true"
      aria-live="polite"
      className="grid min-h-full place-items-center bg-canvas p-8"
      role="status"
    >
      <div
        className={cn(
          'flex flex-col items-center gap-5 transition-opacity duration-[var(--duration-reveal)]',
          isRevealed ? 'opacity-100' : 'opacity-0',
        )}
      >
        <span className="font-display text-2xl tracking-tight text-foreground">
          {t('app.name')}
        </span>
        <LoadingDots />
        <span className="text-sm text-foreground-muted">{label ?? t('common.loading')}</span>
      </div>
    </main>
  );
};

import { Button, NOTE_PALETTE, cn, paperBackground } from '@moodynote/ui';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { NoteFold } from '../../shell/note-fold';
import { GroundClearing, dottedGround } from '../../shell/notice';
import { StillBoard } from './still-board';

export const AuthFrame = ({
  instanceName,
  title,
  titleShown = true,
  intro,
  notes,
  step,
  cardCount,
  wide = false,
  children,
}: {
  instanceName: string;
  title: string;
  titleShown?: boolean;
  intro?: string | undefined;
  notes?: ReactNode;
  step?: ReactNode;
  cardCount?: number;
  wide?: boolean;
  children: ReactNode;
}) => (
  <main
    className="relative isolate min-h-full w-full overflow-x-clip bg-canvas px-6 pb-18 pt-[clamp(3rem,13vh,9rem)] [--color-field:var(--color-surface)]"
    style={dottedGround}
  >
    <StillBoard count={cardCount} />

    <GroundClearing className="relative mx-auto w-fit max-w-[min(56rem,100%)] shadow-[0_0_3rem_2.5rem_var(--color-canvas)]">
      <p className="text-center font-display text-[clamp(2.75rem,6vw,4rem)] font-normal! leading-none tracking-[-0.02em]! [overflow-wrap:anywhere]">
        {instanceName}
      </p>
    </GroundClearing>

    <GroundClearing
      className={cn(
        'relative mx-auto mt-12 w-full shadow-[0_0_3rem_2.5rem_var(--color-canvas)]',
        wide ? 'max-w-[27.5rem]' : 'max-w-[22.5rem]',
      )}
    >
      <section>
        {step}
        <h1
          className={cn(
            'mb-7 text-center font-display text-[1.625rem] font-semibold leading-tight',
            !titleShown && 'sr-only',
          )}
        >
          {title}
        </h1>
        {children}
      </section>

      {(intro !== undefined || notes !== undefined) && (
        <aside className="mt-9 flex flex-col gap-4">
          {intro !== undefined && <AuthNote>{intro}</AuthNote>}
          {notes}
        </aside>
      )}
    </GroundClearing>
  </main>
);

const NOTE_PAPER = (NOTE_PALETTE[7] satisfies { name: 'grey'; hex: string }).hex;

export const AuthNote = ({
  children,
  tilt = -1,
  role,
}: {
  children: ReactNode;
  tilt?: number;
  role?: 'status' | 'alert';
}) => (
  <div
    className="relative w-full rounded-card rounded-br-none py-4 pl-4.5 pr-10 text-sm leading-relaxed shadow-resting"
    role={role}
    style={{ background: paperBackground(NOTE_PAPER), transform: `rotate(${String(tilt)}deg)` }}
  >
    {children}
    <NoteFold />
  </div>
);

export const ProviderButton = ({ href, provider }: { href: string; provider: string }) => {
  const { t } = useTranslation();
  return (
    <Button
      asChild
      className="h-auto min-h-11 w-full py-2.5 text-center leading-snug"
      variant="primary"
    >
      <a href={href}>{t('auth.withProvider', { provider })}</a>
    </Button>
  );
};

export const OrWithPassword = ({ open, onOpen }: { open: boolean; onOpen: () => void }) => {
  const { t } = useTranslation();
  return open ? (
    <p className="my-6 flex items-center gap-3 text-xs text-foreground-muted">
      <span aria-hidden className="h-px flex-1 bg-border" />
      {t('auth.orPassword')}
      <span aria-hidden className="h-px flex-1 bg-border" />
    </p>
  ) : (
    <p className="mt-6 text-center text-sm">
      <button
        className="text-foreground-muted underline underline-offset-2 transition-colors hover:text-foreground"
        onClick={onOpen}
        type="button"
      >
        {t('auth.usePassword')}
      </button>
    </p>
  );
};

export const StepMarker = ({ current, total }: { current: number; total: number }) => (
  <p className="mb-1.5 text-center text-sm text-foreground-muted">
    {current} / {total}
  </p>
);

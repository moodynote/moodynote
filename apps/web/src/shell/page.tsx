import { NOTE_PALETTE, cn, paperBackground } from '@moodynote/ui';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useTranslation } from 'react-i18next';
import { Titled } from './about';

const SAVED_NOTICE_MS = 4000;

// saveCount is 0 once the notice of the last save has gone.
const SavedContext = createContext<{ saveCount: number; showSavedNotice: () => void }>({
  saveCount: 0,
  showSavedNotice: () => undefined,
});

export const useSavedNotice = (): (() => void) => useContext(SavedContext).showSavedNotice;

export const Page = ({ children }: { children: ReactNode }) => {
  const [saveCount, setSaveCount] = useState(0);
  const noticeTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(noticeTimer.current), []);

  const showSavedNotice = useCallback(() => {
    window.clearTimeout(noticeTimer.current);
    setSaveCount((count) => count + 1);
    noticeTimer.current = window.setTimeout(() => setSaveCount(0), SAVED_NOTICE_MS);
  }, []);
  const contextValue = useMemo(
    () => ({ saveCount, showSavedNotice }),
    [saveCount, showSavedNotice],
  );

  return (
    <SavedContext.Provider value={contextValue}>
      <div className="min-w-0">{children}</div>
    </SavedContext.Provider>
  );
};

// The live region stays mounted and empty at rest, so every save is announced afresh.
const SavedNotice = () => {
  const { t } = useTranslation();
  const { saveCount } = useContext(SavedContext);

  return (
    <p className="text-[0.8125rem] text-accent" role="status">
      {saveCount > 0 && (
        <span className="animate-scrim-in" key={saveCount}>
          <svg
            aria-hidden
            className="mr-1.5 inline-block size-3.5 align-[-0.2em]"
            fill="none"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2.25}
            viewBox="0 0 24 24"
          >
            <path d="m5 12 4.5 4.5L19 7" />
          </svg>
          {t('common.saved')}
        </span>
      )}
    </p>
  );
};

export const PageHeader = ({
  title,
  count,
  about,
  action,
}: {
  title: string;
  count?: number | undefined;
  about?: string | undefined;
  action?: ReactNode;
}) => (
  <header className="relative flex flex-wrap items-baseline justify-between gap-4">
    <Titled about={about} name={title}>
      <h1 className="min-w-0 font-display text-4xl">{title}</h1>
      {count !== undefined && (
        <span className="ml-3 mt-2.5 text-sm tabular-nums text-foreground-muted">{count}</span>
      )}
    </Titled>
    <SavedNotice />
    {action !== undefined && <div className="self-center">{action}</div>}
  </header>
);

export const PageSection = ({
  title,
  about,
  action,
  children,
}: {
  title?: string;
  about?: string | undefined;
  action?: ReactNode;
  children: ReactNode;
}) => (
  <section className="page-section mt-9">
    {(title !== undefined || action !== undefined) && (
      <div className="relative flex flex-wrap items-baseline justify-between gap-4">
        {title !== undefined && (
          <Titled about={about} name={title}>
            <h2 className="font-display text-[1.375rem]">{title}</h2>
          </Titled>
        )}
        {action}
      </div>
    )}
    {children}
  </section>
);

const SLIP_PAPER = (NOTE_PALETTE[7] satisfies { name: 'grey'; hex: string }).hex;

export const EmptySlip = ({ children }: { children: ReactNode }) => (
  <div className="mt-6 flex">
    <p
      className="max-w-sm rounded-card px-5 py-3.5 text-sm leading-relaxed shadow-resting"
      style={{ background: paperBackground(SLIP_PAPER), transform: 'rotate(-0.8deg)' }}
    >
      {children}
    </p>
  </div>
);

export const InlinePanel = ({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) => (
  <div className={cn('mt-5 border-l-2 border-border-strong py-1 pl-5', className)}>{children}</div>
);

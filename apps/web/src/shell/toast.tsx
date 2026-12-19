import { cn } from '@moodynote/ui';
import { useEffect } from 'react';
import { create } from 'zustand';

export type Toast = {
  text: string;
  failed?: boolean;
  action?: { label: string; run: () => void };
};

const SHOWN_MS = 2600;
const SHOWN_LONGER_MS = 8000;

const useToasts = create<{ toast: (Toast & { id: number }) | null; hide: () => void }>((set) => ({
  toast: null,
  hide: () => set({ toast: null }),
}));

let lastToastId = 0;

export const showToast = (toast: Toast): void => {
  lastToastId += 1;
  useToasts.setState({ toast: { ...toast, id: lastToastId } });
};

export const ToastHost = () => {
  const toast = useToasts((state) => state.toast);
  const hide = useToasts((state) => state.hide);

  useEffect(() => {
    if (toast === null) return undefined;
    const needsLonger = toast.failed === true || toast.action !== undefined;
    const timer = window.setTimeout(hide, needsLonger ? SHOWN_LONGER_MS : SHOWN_MS);
    return () => window.clearTimeout(timer);
  }, [toast, hide]);

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-28 max-sm:bottom-40 z-[var(--z-popover)] flex justify-center px-4"
      role="status"
    >
      {toast !== null && (
        <div
          className="pointer-events-auto flex animate-panel-in items-center gap-3 rounded-group bg-surface px-4 py-2.5 text-sm shadow-floating"
          key={toast.id}
        >
          <span className={cn(toast.failed === true && 'text-danger')}>{toast.text}</span>
          {toast.action !== undefined && (
            <button
              className={cn(
                'rounded-item font-medium text-accent hover:underline',
                'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
              )}
              onClick={() => {
                hide();
                toast.action?.run();
              }}
              type="button"
            >
              {toast.action.label}
            </button>
          )}
        </div>
      )}
    </div>
  );
};

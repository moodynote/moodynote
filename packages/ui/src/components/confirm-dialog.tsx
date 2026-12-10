import * as AlertDialog from '@radix-ui/react-alert-dialog';
import type { ReactNode } from 'react';
import { cn } from '../lib/cn.js';
import { Button } from './button.js';

export type ConfirmDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: ReactNode;
  confirmLabel: string;
  cancelLabel: string;
  pending?: boolean;
  onConfirm: () => void;
};

export const ConfirmDialog = ({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  cancelLabel,
  pending = false,
  onConfirm,
}: ConfirmDialogProps) => (
  <AlertDialog.Root onOpenChange={onOpenChange} open={open}>
    <AlertDialog.Portal>
      <AlertDialog.Overlay className="fixed inset-0 z-[var(--z-scrim)] bg-scrim data-[state=closed]:animate-scrim-out data-[state=open]:animate-scrim-in" />

      <AlertDialog.Content
        // Centred by its margins: the arrival animation's transform would undo a translate.
        className={cn(
          'fixed inset-x-0 bottom-0 z-[var(--z-modal)] w-full bg-surface p-6 shadow-floating',
          'rounded-t-panel pb-[max(1.5rem,env(safe-area-inset-bottom))]',
          'sm:inset-0 sm:m-auto sm:h-fit sm:w-[28rem] sm:rounded-panel sm:pb-6',
          'data-[state=closed]:animate-dialog-out data-[state=open]:animate-dialog-in',
        )}
      >
        <AlertDialog.Title className="font-display text-xl">{title}</AlertDialog.Title>

        <AlertDialog.Description className="mt-3 text-sm leading-relaxed text-foreground-muted">
          {description}
        </AlertDialog.Description>

        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <AlertDialog.Cancel asChild>
            <Button className="w-full sm:w-auto" variant="ghost">
              {cancelLabel}
            </Button>
          </AlertDialog.Cancel>

          <Button
            // Not an AlertDialog.Action, which would close the dialog before the request answers.
            className="w-full sm:w-auto"
            disabled={pending}
            onClick={onConfirm}
            variant="danger"
          >
            {confirmLabel}
          </Button>
        </div>
      </AlertDialog.Content>
    </AlertDialog.Portal>
  </AlertDialog.Root>
);

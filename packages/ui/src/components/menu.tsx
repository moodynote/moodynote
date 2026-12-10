import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import { cn } from '../lib/cn.js';
import { buttonVariants } from './button.js';

// A ref, not state: onSelect writes it and onCloseAutoFocus reads it in the same close.
const ChoiceMadeContext = createContext<RefObject<boolean> | null>(null);

type Confirmation = {
  question: string;
  detail?: string | undefined;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: () => void;
};

const AskContext = createContext<((confirmation: Confirmation) => void) | null>(null);

export const Menu = ({
  trigger,
  children,
  align = 'start',
  className,
  onOpenChange,
}: {
  trigger: ReactNode;
  children: ReactNode;
  align?: 'start' | 'center' | 'end';
  className?: string;
  onOpenChange?: (open: boolean) => void;
}) => {
  const choiceMadeRef = useRef(false);
  const [isOpen, setOpenState] = useState(false);
  const onOpenChangeRef = useRef(onOpenChange);
  onOpenChangeRef.current = onOpenChange;
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const setOpen = useCallback((next: boolean) => {
    // Cleared on open, not on close: the question is still shown while the menu fades out.
    if (next) setConfirmation(null);
    setOpenState(next);
    onOpenChangeRef.current?.(next);
  }, []);
  const contentRef = useRef<HTMLDivElement>(null);

  // Radix hears outside presses on the document, which a floating panel's presses never reach.
  useEffect(() => {
    if (!isOpen) return undefined;
    const onPress = (event: PointerEvent) => {
      if (event.target instanceof Node && contentRef.current?.contains(event.target) === true)
        return;
      setOpen(false);
    };
    window.addEventListener('pointerdown', onPress, true);
    return () => window.removeEventListener('pointerdown', onPress, true);
  }, [isOpen, setOpen]);

  return (
    <DropdownMenu.Root onOpenChange={setOpen} open={isOpen}>
      <DropdownMenu.Trigger asChild>{trigger}</DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align={align}
          className={cn(
            'z-[var(--z-popover)] min-w-56 rounded-group bg-surface p-1 shadow-floating',
            'max-h-(--radix-dropdown-menu-content-available-height)',
            'overflow-y-auto overflow-x-hidden',
            'origin-[var(--radix-dropdown-menu-content-transform-origin)]',
            'data-[state=closed]:animate-menu-out data-[state=open]:animate-menu-in',
            'data-[side=top]:[--menu-shift:4px]',
            className,
          )}
          collisionPadding={8}
          // Stopped here, or the board under the menu would take this Escape as its own.
          onEscapeKeyDown={(event) => event.stopPropagation()}
          // After a choice the trigger is not refocused, or it would take the next Space as a press.
          onCloseAutoFocus={(event) => {
            if (!choiceMadeRef.current) return;
            choiceMadeRef.current = false;
            event.preventDefault();
          }}
          ref={contentRef}
          sideOffset={6}
        >
          <ChoiceMadeContext.Provider value={choiceMadeRef}>
            <AskContext.Provider value={setConfirmation}>
              {confirmation === null ? (
                children
              ) : (
                <Question confirmation={confirmation} className="w-60 p-2" focused />
              )}
            </AskContext.Provider>
          </ChoiceMadeContext.Provider>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
};

export const MenuItem = ({
  children,
  onSelect,
  icon,
  active = false,
  muted = false,
  danger = false,
  className,
  onKeyDown,
}: {
  children: ReactNode;
  onSelect: () => void;
  onKeyDown?: (event: KeyboardEvent<HTMLDivElement>) => void;
  className?: string;
  icon?: ReactNode;
  active?: boolean;
  muted?: boolean;
  danger?: boolean;
}) => {
  const choiceMadeRef = useContext(ChoiceMadeContext);

  return (
    <DropdownMenu.Item
      className={cn(
        'flex cursor-pointer items-baseline justify-between gap-3 rounded-item px-2.5 py-2 text-sm',
        'outline-none transition-colors data-[highlighted]:bg-surface-muted',
        active && 'bg-accent/10 text-accent',
        muted && 'text-foreground-muted data-[highlighted]:text-foreground',
        danger && 'text-danger',
        className,
      )}
      onKeyDown={onKeyDown}
      onSelect={() => {
        if (choiceMadeRef !== null) choiceMadeRef.current = true;
        onSelect();
      }}
    >
      {icon === undefined ? (
        children
      ) : (
        <span className="flex min-w-0 items-center gap-2.5">
          <span aria-hidden className="shrink-0 text-foreground-muted">
            {icon}
          </span>
          <span className="min-w-0 truncate">{children}</span>
        </span>
      )}
    </DropdownMenu.Item>
  );
};

export const MenuCheckItem = ({
  children,
  checked,
  onCheckedChange,
}: {
  children: ReactNode;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
}) => {
  const choiceMadeRef = useContext(ChoiceMadeContext);

  return (
    <DropdownMenu.CheckboxItem
      checked={checked}
      className={cn(
        'flex cursor-pointer items-center justify-between gap-3 rounded-item px-2.5 py-2 text-sm',
        'outline-none transition-colors data-[highlighted]:bg-surface-muted',
      )}
      onCheckedChange={(next) => {
        if (choiceMadeRef !== null) choiceMadeRef.current = true;
        onCheckedChange(next);
      }}
    >
      <span className="min-w-0 truncate">{children}</span>
      <span aria-hidden className="size-4 shrink-0 text-accent">
        <DropdownMenu.ItemIndicator>
          <svg
            className="size-4"
            fill="none"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            viewBox="0 0 24 24"
          >
            <path d="m5 12 4.5 4.5L19 7" />
          </svg>
        </DropdownMenu.ItemIndicator>
      </span>
    </DropdownMenu.CheckboxItem>
  );
};

const Question = ({
  confirmation,
  focused = false,
  className,
}: {
  confirmation: Confirmation;
  focused?: boolean;
  className?: string;
}) => {
  const cancelRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (focused) cancelRef.current?.focus();
  }, [focused]);
  const answerClassName =
    'outline-none data-[highlighted]:outline-2 data-[highlighted]:outline-offset-2 data-[highlighted]:outline-accent';

  return (
    <div className={className}>
      <DropdownMenu.Label className="text-sm text-foreground">
        {confirmation.question}
      </DropdownMenu.Label>
      {confirmation.detail !== undefined && (
        <p className="mt-0.5 truncate text-xs text-foreground-muted">{confirmation.detail}</p>
      )}
      <div className="mt-3 flex justify-end gap-2">
        <DropdownMenu.Item
          className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }), answerClassName)}
          onSelect={() => undefined}
          ref={cancelRef}
        >
          {confirmation.cancelLabel}
        </DropdownMenu.Item>
        <DropdownMenu.Item
          className={cn(buttonVariants({ variant: 'danger', size: 'sm' }), answerClassName)}
          onSelect={confirmation.onConfirm}
        >
          {confirmation.confirmLabel}
        </DropdownMenu.Item>
      </div>
    </div>
  );
};

export const ConfirmPopover = ({
  trigger,
  ...confirmation
}: Confirmation & {
  trigger: ReactNode;
}) => (
  <Menu align="end" className="w-64 min-w-0 p-3" trigger={trigger}>
    <Question confirmation={confirmation} />
  </Menu>
);

export const MenuAskItem = ({
  children,
  danger = false,
  ...confirmation
}: Confirmation & {
  children: ReactNode;
  danger?: boolean;
}) => {
  const ask = useContext(AskContext);

  return (
    <DropdownMenu.Item
      className={cn(
        'flex cursor-pointer items-baseline justify-between gap-3 rounded-item px-2.5 py-2 text-sm',
        'outline-none transition-colors data-[highlighted]:bg-surface-muted',
        danger && 'text-danger',
      )}
      onSelect={(event) => {
        if (ask === null) return;
        event.preventDefault();
        ask(confirmation);
      }}
    >
      {children}
    </DropdownMenu.Item>
  );
};

export const MenuSeparator = () => (
  <DropdownMenu.Separator className="mx-2 my-1 h-px bg-border" aria-hidden />
);

export const MenuGroup = ({ label, children }: { label: string; children: ReactNode }) => (
  <DropdownMenu.Group aria-label={label}>{children}</DropdownMenu.Group>
);

export const MenuChoice = ({
  label,
  value,
  children,
}: {
  label: string;
  value: string | undefined;
  children: ReactNode;
}) => (
  // Radix takes an undefined value as uncontrolled, so no choice is passed as an empty string.
  <DropdownMenu.RadioGroup aria-label={label} value={value ?? ''}>
    {children}
  </DropdownMenu.RadioGroup>
);

export const MenuChoiceItem = ({
  value,
  onSelect,
  aside,
  children,
}: {
  value: string;
  onSelect: () => void;
  aside?: ReactNode;
  children: ReactNode;
}) => {
  const choiceMadeRef = useContext(ChoiceMadeContext);

  return (
    <DropdownMenu.RadioItem
      className={cn(
        'group flex h-10 cursor-pointer items-center gap-2.5 rounded-item px-2.5 text-sm',
        'outline-none transition-colors data-[highlighted]:bg-surface-muted',
        'data-[state=checked]:bg-accent/10 data-[state=checked]:font-semibold',
        'data-[state=checked]:data-[highlighted]:bg-accent/15',
      )}
      onSelect={() => {
        if (choiceMadeRef !== null) choiceMadeRef.current = true;
        onSelect();
      }}
      value={value}
    >
      {children}
      <DropdownMenu.ItemIndicator className="shrink-0 text-accent">
        <svg
          aria-hidden
          className="size-4"
          fill="none"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={2}
          viewBox="0 0 24 24"
        >
          <path d="m5 12 4.5 4.5L19 7" />
        </svg>
      </DropdownMenu.ItemIndicator>
      {aside !== undefined && (
        <span
          className={cn(
            'shrink-0 text-xs font-normal text-foreground-muted',
            'group-data-[state=checked]:hidden',
          )}
        >
          {aside}
        </span>
      )}
    </DropdownMenu.RadioItem>
  );
};

export const MenuLabel = ({ children }: { children: ReactNode }) => (
  <DropdownMenu.Label className="px-2.5 pb-1 pt-2 text-xs font-semibold text-foreground-muted">
    {children}
  </DropdownMenu.Label>
);

import { Button, cn } from '@moodynote/ui';
import { useId, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '../lib/error-message';
import { Titled } from './about';

export const SettingGroup = ({ children }: { children: ReactNode }) => (
  <div className="setting-group mt-3 sm:mt-7">{children}</div>
);

export const Setting = ({
  name,
  about,
  labelsField = false,
  children,
}: {
  name: string;
  about?: string | undefined;
  /** When true, children must put the id on the field. */
  labelsField?: boolean;
  children: (id: string) => ReactNode;
}) => {
  const id = useId();
  const nameClasses = 'text-[0.8125rem] font-semibold sm:text-sm';

  return (
    <div
      className={cn(
        'relative flex flex-col gap-2 py-2.5',
        'sm:grid sm:min-h-16 sm:grid-cols-[11.5rem_minmax(0,1fr)] sm:items-start sm:gap-x-4',
      )}
    >
      <div className="flex sm:min-h-11 sm:items-center">
        <Titled about={about} name={name}>
          {labelsField ? (
            <label className={nameClasses} htmlFor={id}>
              {name}
            </label>
          ) : (
            <span className={nameClasses} id={id}>
              {name}
            </span>
          )}
        </Titled>
      </div>
      <div className="flex min-w-0 flex-col justify-center sm:min-h-11">{children(id)}</div>
    </div>
  );
};

export const SettingFoot = ({ children }: { children: ReactNode }) => (
  <div className="flex flex-col gap-4 py-2.5 sm:ml-[12.5rem]">{children}</div>
);

export const RowSave = ({ changed, pending }: { changed: boolean; pending: boolean }) => {
  const { t } = useTranslation();

  return (
    <Button
      className={cn('shrink-0', !changed && 'max-sm:hidden sm:invisible')}
      disabled={pending}
      type="submit"
      variant="primary"
    >
      {t('common.save')}
    </Button>
  );
};

export const RowFailure = ({
  error,
  fields,
}: {
  error: Error | null;
  fields: Record<string, string>;
}) => {
  const { t } = useTranslation();
  if (error === null || Object.keys(fields).length > 0) return null;

  return (
    <p className="mt-2 text-sm text-danger" role="alert">
      {errorMessage(error, t)}
    </p>
  );
};

/** Call at submit, while the Save button still exists; run the result once the save is answered. */
export const prepareFocusReturn = (form: HTMLFormElement | null): (() => void) => {
  const submitButton = document.activeElement;
  // Only a keyboard press: focusing a field after a tap would open a phone's keyboard.
  if (submitButton?.matches('button[type="submit"]:focus-visible') !== true) {
    return () => undefined;
  }

  return () => {
    const focusedElement = document.activeElement;
    if (
      focusedElement !== submitButton &&
      focusedElement !== document.body &&
      focusedElement !== null
    ) {
      return;
    }
    form?.querySelector('input')?.focus();
  };
};

import type { InstanceSettingsUpdate } from '@moodynote/shared-types';
import { TextField } from '@moodynote/ui';
import type { TFunction } from 'i18next';
import { useState, type FormEvent, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { fieldErrors } from '../../lib/error-message';
import { useRequiredFields } from '../../lib/use-required-fields';
import { useSavedNotice } from '../../shell/page';
import { prepareFocusReturn, RowFailure, RowSave, Setting } from '../../shell/setting';
import { useUpdateInstanceSettings } from './use-admin';

const validateNumber = (
  number: number,
  min: number,
  max: number | undefined,
  t: TFunction,
): string | undefined => {
  if (!Number.isInteger(number)) return t('validation.invalid');
  if (number < min) return t('validation.atLeast', { count: min });
  if (max !== undefined && number > max) return t('validation.atMost', { count: max });
  return undefined;
};

export const NumberSetting = ({
  name,
  about,
  unit,
  saved,
  min,
  max,
  errorField,
  patch,
}: {
  name: string;
  about?: string | undefined;
  unit: string;
  saved: number;
  min: number;
  max?: number | undefined;
  errorField: string;
  patch: (value: number) => InstanceSettingsUpdate;
}) => {
  const { t } = useTranslation();
  const showSavedNotice = useSavedNotice();
  const update = useUpdateInstanceSettings();
  const requiredFields = useRequiredFields();
  const [value, setValue] = useState(String(saved));

  const typed = value.trim();
  const number = Number(typed);
  const numberError = typed === '' ? undefined : validateNumber(number, min, max, t);
  const fields = fieldErrors(update.error, t);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (requiredFields.blocksSubmit(typed === '', numberError !== undefined) || number === saved)
      return;
    const returnFocus = prepareFocusReturn(requiredFields.formRef.current);
    update.mutate(patch(number), {
      onSuccess: () => {
        returnFocus();
        setValue(String(number));
        showSavedNotice();
      },
    });
  };

  const restore = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || value === String(saved)) return;
    event.preventDefault();
    setValue(String(saved));
    update.reset();
  };

  return (
    <Setting about={about} labelsField name={name}>
      {(id) => (
        <>
          <form
            className="flex items-start gap-3"
            noValidate
            onKeyDown={restore}
            onSubmit={submit}
            ref={requiredFields.formRef}
          >
            <TextField
              error={
                requiredFields.requiredError(typed === '') ??
                (requiredFields.hasBlockedSubmit ? numberError : undefined) ??
                fields[errorField]
              }
              id={id}
              inputMode="numeric"
              max={max}
              min={min}
              onChange={(event) => setValue(event.target.value)}
              required
              suffix={unit}
              type="number"
              value={value}
            />
            <RowSave changed={typed === '' || number !== saved} pending={update.isPending} />
          </form>
          <RowFailure error={update.error} fields={fields} />
        </>
      )}
    </Setting>
  );
};

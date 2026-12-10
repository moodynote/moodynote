import { Button, ConfirmDialog, TextField } from '@moodynote/ui';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage, fieldErrors } from '../../lib/error-message';
import { useRequiredFields } from '../../lib/use-required-fields';
import { Page, PageHeader } from '../../shell/page';
import { Setting, SettingGroup } from '../../shell/setting';
import { useSession } from '../auth/session-store';
import { useDeleteAccount, useExportTicket } from '../auth/use-auth';

export const DataScreen = () => {
  const { t } = useTranslation();
  const user = useSession((state) => state.user);

  return (
    <Page>
      <PageHeader title={t('account.dataTitle')} />

      <SettingGroup>
        <DownloadSetting />
      </SettingGroup>

      <SettingGroup>
        <DeleteSetting withPassword={user?.hasPassword !== false} />
      </SettingGroup>
    </Page>
  );
};

const DownloadSetting = () => {
  const { t } = useTranslation();
  const ticket = useExportTicket();

  const download = () =>
    ticket.mutate(undefined, {
      onSuccess: ({ address }) => {
        // A link streams the zip to disk, where a fetch would hold all of it in memory.
        const link = document.createElement('a');
        link.href = address;
        link.download = '';
        link.click();
      },
    });

  return (
    <Setting about={t('account.dataAbout')} name={t('account.data')}>
      {() => (
        <div>
          <Button
            className="max-sm:h-10 max-sm:px-4"
            disabled={ticket.isPending}
            onClick={download}
            size="sm"
            variant="secondary"
          >
            {ticket.isPending ? t('common.working') : t('account.downloadData')}
          </Button>
          {ticket.isError && (
            <p className="mt-2 text-sm text-danger" role="alert">
              {errorMessage(ticket.error, t)}
            </p>
          )}
        </div>
      )}
    </Setting>
  );
};

const DeleteSetting = ({ withPassword }: { withPassword: boolean }) => {
  const { t } = useTranslation();
  const deleteAccount = useDeleteAccount();
  const [confirmation, setConfirmation] = useState('');
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);

  const deleteFieldErrors = fieldErrors(deleteAccount.error, t);
  const requiredFields = useRequiredFields();
  const missingConfirmationError = requiredFields.requiredError(confirmation === '');
  const confirmationLabel = withPassword ? t('auth.password') : t('account.deleteEmail');

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (requiredFields.blocksSubmit(confirmation === '')) return;
    deleteAccount.reset();
    setIsConfirmOpen(true);
  };

  return (
    <Setting about={t('account.deleteAbout')} name={t('account.delete')}>
      {(id) => (
        <>
          <form noValidate onSubmit={submit} ref={requiredFields.formRef}>
            <div aria-labelledby={id} className="flex items-start gap-2" role="group">
              <div className="min-w-0 flex-1 sm:max-w-[22.5rem]">
                <TextField
                  autoComplete={withPassword ? 'current-password' : 'off'}
                  error={
                    missingConfirmationError ??
                    (withPassword ? deleteFieldErrors.password : deleteFieldErrors.email)
                  }
                  hideLabel
                  inputMode={withPassword ? undefined : 'email'}
                  label={confirmationLabel}
                  onChange={(event) => setConfirmation(event.target.value)}
                  placeholder={confirmationLabel}
                  required
                  type={withPassword ? 'password' : 'email'}
                  value={confirmation}
                />
              </div>
              <Button className="shrink-0" type="submit" variant="danger">
                {t('account.delete')}
              </Button>
            </div>

            {deleteAccount.isError &&
              !isConfirmOpen &&
              Object.keys(deleteFieldErrors).length === 0 && (
                <p className="mt-2 text-sm text-danger" role="alert">
                  {errorMessage(deleteAccount.error, t)}
                </p>
              )}
          </form>

          <ConfirmDialog
            cancelLabel={t('common.cancel')}
            confirmLabel={t('account.delete')}
            description={
              <>
                {t('account.deleteWarning')}
                {deleteAccount.error !== null && (
                  <span className="mt-3 block text-danger">
                    {errorMessage(deleteAccount.error, t)}
                  </span>
                )}
              </>
            }
            onConfirm={() =>
              deleteAccount.mutate(
                withPassword ? { password: confirmation } : { email: confirmation },
              )
            }
            onOpenChange={(open) => {
              if (!open) setIsConfirmOpen(false);
            }}
            open={isConfirmOpen}
            pending={deleteAccount.isPending}
            title={t('account.deleteTitle')}
          />
        </>
      )}
    </Setting>
  );
};

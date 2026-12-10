import { Button, cn } from '@moodynote/ui';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '../lib/error-message';
import { Notice } from './notice';

export const QueryError = ({
  error,
  onRetry,
  bare = false,
}: {
  error: unknown;
  onRetry?: () => void;
  bare?: boolean;
}) => {
  const { t } = useTranslation();

  return (
    <div className={cn('flex flex-col items-start gap-3', !bare && 'py-4')} role="alert">
      <p className="text-sm text-danger">{errorMessage(error, t)}</p>
      {onRetry !== undefined && (
        <Button onClick={onRetry} size="sm" variant="secondary">
          {t('common.retry')}
        </Button>
      )}
    </div>
  );
};

export const FullScreenQueryError = ({
  error,
  onRetry,
}: {
  error: unknown;
  onRetry?: () => void;
}) => (
  <Notice>
    <QueryError bare error={error} onRetry={onRetry} />
  </Notice>
);

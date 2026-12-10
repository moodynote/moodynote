import type { WorkspaceId } from '@moodynote/shared-types';
import { Button } from '@moodynote/ui';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Notice } from '../../shell/notice';
import { FullScreenQueryError } from '../../shell/query-error';
import type { GoneReason } from './board-gone';

const MESSAGE_KEYS = {
  deleted: { open: 'error.boardDeleted', arriving: 'error.boardMissing' },
  'no-access': { open: 'error.accessLost', arriving: 'error.accessMissing' },
} as const;

export const BoardUnavailable = ({
  reason,
  error,
  wasOpen,
  workspaceId,
}: {
  reason: GoneReason;
  error: unknown;
  wasOpen: boolean;
  workspaceId: WorkspaceId | undefined;
}) => {
  const { t } = useTranslation();
  const queryClient = useQueryClient();

  useEffect(() => {
    if (reason === 'no-access') void queryClient.invalidateQueries({ queryKey: ['workspaces'] });
  }, [reason, queryClient]);

  if (reason === 'failed') {
    return <FullScreenQueryError error={error} onRetry={() => window.location.reload()} />;
  }

  const messageKey = MESSAGE_KEYS[reason][wasOpen ? 'open' : 'arriving'];
  const target = reason === 'deleted' && workspaceId !== undefined ? `/w/${workspaceId}` : '/';

  return (
    <Notice data-gone={reason} hint={t(`${messageKey}.hint`)} title={t(`${messageKey}.title`)}>
      <Button asChild variant="primary">
        <Link to={target}>{t(`${messageKey}.action`)}</Link>
      </Button>
    </Notice>
  );
};

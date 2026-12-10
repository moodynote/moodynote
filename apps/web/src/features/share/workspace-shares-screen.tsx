import type { WorkspaceId, WorkspaceShareLink } from '@moodynote/shared-types';
import { MenuItem } from '@moodynote/ui';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router';
import { errorMessage } from '../../lib/error-message';
import { InlineLoading } from '../../shell/app-loading';
import { useCopy } from '../../shell/copy';
import {
  List,
  ListRow,
  RowAction,
  RowCell,
  RowActionOnHover,
  RowLine,
  RowMenu,
  RowName,
} from '../../shell/list';
import { useListWords } from '../../shell/list-words';
import { EmptySlip, Page, PageHeader, PageSection } from '../../shell/page';
import { QueryError } from '../../shell/query-error';
import { shareAddress, useRevokeShare, useWorkspaceShares } from './use-shares';

const LINK_COLUMNS =
  'grid-cols-[minmax(0,1fr)_2rem] sm:grid-cols-[minmax(0,1fr)_9rem_6.5rem_2.5rem]';

export const WorkspaceSharesScreen = () => {
  const { t } = useTranslation();
  const params = useParams<{ workspaceId: string }>();
  const workspaceId = params.workspaceId as WorkspaceId | undefined;
  const links = useWorkspaceShares(workspaceId);
  const revokeShare = useRevokeShare();

  return (
    <Page>
      <PageHeader
        about={t('share.settingsAbout')}
        count={links.data?.length}
        title={t('share.settingsTitle')}
      />

      {revokeShare.error !== null && (
        <p className="mt-5 px-1 text-sm text-danger" role="alert">
          {errorMessage(revokeShare.error, t)}
        </p>
      )}

      <PageSection>
        {links.isPending && <InlineLoading />}
        {links.isError && <QueryError error={links.error} onRetry={() => void links.refetch()} />}
        {links.isSuccess && links.data.length === 0 && <EmptySlip>{t('share.none')}</EmptySlip>}
        {links.isSuccess && links.data.length > 0 && (
          <List
            columnClasses={LINK_COLUMNS}
            head={[t('share.board'), t('share.made'), t('share.expires'), '']}
            label={t('share.live')}
          >
            {links.data.map((link) => (
              <LinkRow
                key={link.id}
                link={link}
                onRevoke={() => revokeShare.mutate({ boardId: link.boardId, id: link.id })}
              />
            ))}
          </List>
        )}
      </PageSection>
    </Page>
  );
};

const LinkRow = ({ link, onRevoke }: { link: WorkspaceShareLink; onRevoke: () => void }) => {
  const { t } = useTranslation();
  const words = useListWords();
  const copy = useCopy();
  const address = shareAddress(link);
  const made = words.by(link.createdBy, link.createdAt);
  const expiryDate = link.expiresAt === null ? null : new Date(link.expiresAt);
  const copyLink = () => copy(address);

  return (
    <ListRow>
      <RowName
        aside={link.hasPassword ? t('share.withPassword') : undefined}
        name={link.boardTitle}
      >
        <RowLine className="font-mono text-xs">{address.replace(/^https?:\/\//, '')}</RowLine>
        <RowLine className="sm:hidden">
          {expiryDate === null
            ? made
            : `${made} · ${t('share.until', { date: words.day(expiryDate, false) })}`}
        </RowLine>
      </RowName>

      <RowCell className="hidden text-foreground-muted sm:block" column={t('share.made')}>
        {made}
      </RowCell>

      <RowActionOnHover
        action={<RowAction onClick={copyLink}>{t('share.copyLink')}</RowAction>}
        className="hidden sm:block"
      >
        {expiryDate !== null && (
          <RowCell className="text-foreground-muted" column={t('share.expires')}>
            {words.day(expiryDate)}
          </RowCell>
        )}
      </RowActionOnHover>

      <RowMenu label={t('list.actions', { name: link.boardTitle })}>
        <MenuItem onSelect={copyLink}>{t('share.copyLink')}</MenuItem>
        {link.revocable && (
          <MenuItem danger onSelect={onRevoke}>
            {t('share.revoke')}
          </MenuItem>
        )}
      </RowMenu>
    </ListRow>
  );
};

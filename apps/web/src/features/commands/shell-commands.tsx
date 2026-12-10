import type { WorkspaceId } from '@moodynote/shared-types';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { useSession } from '../auth/session-store';
import { useCommands, type Command } from './commands';
import { KEYS } from './keys';
import { useKeysPanel } from './keys-panel';

export const ShellCommands = ({ workspaceId }: { workspaceId: WorkspaceId | undefined }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const role = useSession((state) => state.user?.globalRole);

  useCommands('shell', () => {
    const go = (id: string, label: string, path: string, keywords?: string): Command => ({
      id,
      group: 'go',
      label,
      keywords,
      run: () => void navigate(path),
    });
    const commands = [
      go('go-account', t('account.profile'), '/account', t('commands.words.account')),
      go('go-settings', t('settings.title'), '/settings', t('commands.words.settings')),
      go('go-api-keys', t('apiKeys.title'), '/account/keys', t('commands.words.apiKeys')),
      go('go-data', t('account.data'), '/account/data', t('commands.words.data')),
    ];
    if (workspaceId !== undefined) {
      commands.push(
        go(
          'go-workspace',
          t('workspace.settings'),
          `/w/${workspaceId}/settings`,
          t('commands.words.workspace'),
        ),
      );
    }
    if (role === 'super_admin' || role === 'owner') {
      commands.push(go('go-admin', t('admin.title'), '/admin', t('commands.words.admin')));
    }
    commands.push({
      id: 'keys',
      group: 'go',
      label: t('keys.title'),
      keys: KEYS.keys,
      run: () => useKeysPanel.getState().setOpen(true),
    });
    return commands;
  });

  return null;
};

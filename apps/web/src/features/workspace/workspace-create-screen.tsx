import {
  SYSTEM_TEMPLATES,
  boardSchema,
  emailSchema,
  inviteSentSchema,
  type InstanceSettings,
  type InviteSent,
  type SystemTemplate,
  type Workspace,
} from '@moodynote/shared-types';
import { Button, TextField, cn } from '@moodynote/ui';
import { useQueryClient } from '@tanstack/react-query';
import { lazy, Suspense, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { apiRequest } from '../../lib/api-client';
import { errorMessage, fieldErrors } from '../../lib/error-message';
import { InlineLoading } from '../../shell/app-loading';
import { useInstanceSettings } from '../admin/use-admin';
import { AuthFrame, AuthNote, StepMarker } from '../auth/auth-frame';
import { FIRST_RUN_STEPS } from '../auth/first-run-screen';
import { useSession } from '../auth/session-store';
import { useAuthCapabilities } from '../auth/use-auth';
import { useBoardIcon } from '../board/board-icon';
import { IconGlyph } from '../board/canvas/icon-glyph';
import { InviteField, type Invitee } from './invite-field';
import { useCreateWorkspace, useWorkspaces } from './use-workspaces';

const IconPicker = lazy(async () => ({
  default: (await import('../board/canvas/icon-picker')).IconPicker,
}));

const SETUP_STEP = 5;

export const WorkspaceCreateScreen = () => {
  const { t } = useTranslation();
  const workspaces = useWorkspaces();
  const capabilities = useAuthCapabilities();
  const globalRole = useSession((state) => state.user?.globalRole);

  const canCreate = globalRole === 'super_admin' || globalRole === 'owner';
  const instanceSettings = useInstanceSettings({ enabled: canCreate });
  const instanceName = capabilities.data?.instanceName ?? t('app.name');

  if (workspaces.isPending || (canCreate && instanceSettings.isPending)) return <InlineLoading />;

  if (!canCreate) {
    return (
      <AuthFrame
        instanceName={instanceName}
        notes={<AuthNote>{t('workspace.noAccessHint')}</AuthNote>}
        title={t('workspace.noAccessTitle')}
      >
        {null}
      </AuthFrame>
    );
  }

  return (
    <WorkspaceForm
      isFirstWorkspace={workspaces.isSuccess && workspaces.data.length === 0}
      instanceName={instanceName}
      isFirstRun={instanceSettings.data?.setupStep === 'workspace'}
    />
  );
};

type Outcome = { email: string; sent: InviteSent | null; error: unknown };

const WorkspaceForm = (props: {
  isFirstWorkspace: boolean;
  isFirstRun: boolean;
  instanceName: string;
}) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const create = useCreateWorkspace();
  // Read once at mount: creating the workspace changes both values.
  const [{ isFirstWorkspace, isFirstRun }] = useState(props);

  const [name, setName] = useState('');
  const [icon, setIcon] = useState<string | null>(null);
  const [color, setColor] = useState<string | null>(null);
  const [isPickingIcon, setIsPickingIcon] = useState(false);
  const [template, setTemplate] = useState<SystemTemplate | null>(null);
  const [people, setPeople] = useState<Invitee[]>([]);
  const [typed, setTyped] = useState('');
  const [typedError, setTypedError] = useState<string | undefined>(undefined);
  const [isInviting, setIsInviting] = useState(false);
  const [createdWithInvites, setCreatedWithInvites] = useState<{
    workspace: Workspace;
    outcomes: Outcome[];
  } | null>(null);

  const face = useBoardIcon(icon, name);
  const errorsByField = fieldErrors(create.error, t);

  const openWorkspace = (workspace: Workspace) => {
    void navigate(`/w/${workspace.id}`, { replace: true });
    if (isFirstRun) {
      queryClient.setQueryData<InstanceSettings>(['admin', 'instance'], (settings) =>
        settings === undefined ? settings : { ...settings, setupStep: 'you' },
      );
    }
    void queryClient.invalidateQueries({ queryKey: ['admin', 'instance'] });
  };

  const sendInvites = async (workspace: Workspace, invitees: Invitee[]): Promise<Outcome[]> => {
    const outcomes = await Promise.all(
      invitees.map(({ email, role }) =>
        apiRequest('/invites', {
          method: 'POST',
          body: { email, globalRole: 'member', workspace: { id: workspace.id, role } },
          schema: inviteSentSchema,
        }).then(
          (sent): Outcome => ({ email, sent, error: null }),
          (error: unknown): Outcome => ({ email, sent: null, error }),
        ),
      ),
    );
    void queryClient.invalidateQueries({ queryKey: ['admin', 'invites'] });
    return outcomes;
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    let invitees = people;
    if (isFirstRun && typed.trim() !== '') {
      const parsedEmail = emailSchema.safeParse(typed.trim());
      if (!parsedEmail.success) {
        setTypedError(t('validation.email'));
        return;
      }
      if (!people.some((person) => person.email === parsedEmail.data)) {
        invitees = [...people, { email: parsedEmail.data, role: 'editor' }];
      }
    }

    void create
      .mutateAsync({ name, ...(template === null ? {} : { template }) })
      .then(async (workspace) => {
        if (icon !== null || color !== null) {
          try {
            await apiRequest(`/boards/${workspace.rootBoardId}`, {
              method: 'PATCH',
              body: {
                ...(icon === null ? {} : { icon }),
                ...(color === null ? {} : { iconColor: color }),
              },
              schema: boardSchema,
            });
            await queryClient.invalidateQueries({ queryKey: ['workspaces'] });
          } catch {
            // A failed icon does not block the new workspace.
          }
        }
        if (invitees.length === 0) {
          openWorkspace(workspace);
          return;
        }
        setIsInviting(true);
        const outcomes = await sendInvites(workspace, invitees);
        setIsInviting(false);
        if (outcomes.every((outcome) => outcome.sent?.delivery === 'sent'))
          openWorkspace(workspace);
        else setCreatedWithInvites({ workspace, outcomes });
      })
      .catch(() => undefined);
  };

  const frameProps = {
    instanceName: props.instanceName,
    wide: true,
    ...(isFirstRun
      ? {
          cardCount: SETUP_STEP,
          step: <StepMarker current={SETUP_STEP} total={FIRST_RUN_STEPS} />,
        }
      : {}),
  };

  if (createdWithInvites !== null) {
    return (
      <AuthFrame {...frameProps} title={t('workspace.linksTitle')}>
        <ul className="flex flex-col">
          {createdWithInvites.outcomes.map((outcome) => (
            <InviteOutcome key={outcome.email} outcome={outcome} />
          ))}
        </ul>
        <Button
          className="mt-8 w-full"
          onClick={() => openWorkspace(createdWithInvites.workspace)}
          variant="primary"
        >
          {t('common.continue')}
        </Button>
      </AuthFrame>
    );
  }

  const isWorking = create.isPending || isInviting;

  return (
    <AuthFrame
      {...frameProps}
      title={isFirstWorkspace ? t('workspace.firstTitle') : t('workspace.createTitle')}
    >
      <form className="flex flex-col gap-6" noValidate onSubmit={submit}>
        <div className="flex items-end gap-2.5">
          <div className="relative flex flex-col gap-1.5">
            <span aria-hidden className="px-1 text-sm text-foreground-muted">
              {t('workspace.icon')}
            </span>
            <button
              aria-expanded={isPickingIcon}
              aria-label={t('workspace.iconLabel')}
              className={cn(
                'flex size-11 items-center justify-center rounded-control bg-field',
                'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
                isPickingIcon ? 'shadow-[inset_0_0_0_2px_var(--color-foreground)]' : 'shadow-well',
              )}
              onClick={() => setIsPickingIcon((value) => !value)}
              type="button"
            >
              <IconGlyph className="size-5 text-foreground-muted" name={face} tint={color} />
            </button>

            {isPickingIcon && (
              <div className="absolute left-0 top-full z-[var(--z-popover)] mt-2">
                <Suspense fallback={null}>
                  <IconPicker
                    color={color}
                    currentIcon={icon}
                    onClose={() => setIsPickingIcon(false)}
                    onColor={setColor}
                    onPick={(picked) => {
                      setIcon(picked);
                      setIsPickingIcon(false);
                    }}
                  />
                </Suspense>
              </div>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <TextField
              autoFocus
              error={errorsByField.name}
              label={t('workspace.name')}
              onChange={(event) => setName(event.target.value)}
              placeholder={t('workspace.namePlaceholder')}
              required
              value={name}
            />
          </div>
        </div>

        <fieldset>
          <legend className="mb-2 px-1 text-sm text-foreground-muted">
            {t('workspace.firstBoard')}
          </legend>
          <div className="flex flex-wrap gap-2">
            <TemplateOption
              chosen={template === null}
              label={t('templates.empty')}
              onChoose={() => setTemplate(null)}
            />
            {SYSTEM_TEMPLATES.map((key) => (
              <TemplateOption
                chosen={template === key}
                key={key}
                label={t(`templates.system.${key}`)}
                onChoose={() => setTemplate(key)}
              />
            ))}
          </div>
        </fieldset>

        {isFirstRun && (
          <InviteField
            error={typedError}
            onPeopleChange={setPeople}
            onTypedChange={(value) => {
              setTypedError(undefined);
              setTyped(value);
            }}
            people={people}
            typed={typed}
          />
        )}

        {create.isError && Object.keys(errorsByField).length === 0 && (
          <p className="text-sm text-danger" role="alert">
            {errorMessage(create.error, t)}
          </p>
        )}

        <div className="mt-2 flex items-center gap-3">
          {!isFirstWorkspace && (
            <Button onClick={() => void navigate(-1)} type="button" variant="ghost">
              {t('common.cancel')}
            </Button>
          )}
          <Button className="flex-1" disabled={isWorking} type="submit" variant="primary">
            {isWorking ? t('common.working') : t('workspace.create')}
          </Button>
        </div>
      </form>
    </AuthFrame>
  );
};

const TemplateOption = ({
  label,
  chosen,
  onChoose,
}: {
  label: string;
  chosen: boolean;
  onChoose: () => void;
}) => (
  <label
    className={cn(
      'relative flex h-9 cursor-pointer items-center rounded-full px-3.5 text-sm',
      'has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent',
      chosen ? 'bg-foreground text-canvas' : 'bg-field shadow-well',
    )}
  >
    <input
      checked={chosen}
      className="absolute inset-0 cursor-pointer appearance-none rounded-full opacity-0"
      name="first-board"
      onChange={onChoose}
      type="radio"
    />
    {label}
  </label>
);

const InviteOutcome = ({ outcome }: { outcome: Outcome }) => {
  const { t } = useTranslation();
  const [isCopied, setIsCopied] = useState(false);
  const [isClipboardRefused, setIsClipboardRefused] = useState(false);
  const { sent } = outcome;

  const copyLink = (link: string) =>
    void navigator.clipboard.writeText(link).then(
      () => setIsCopied(true),
      () => setIsClipboardRefused(true),
    );

  return (
    <li className="border-b border-border py-2 last:border-b-0">
      <div className="flex min-h-9 items-center justify-between gap-3">
        <span className="min-w-0 truncate text-body">{outcome.email}</span>
        {sent === null ? (
          <span className="text-right text-sm text-danger">{errorMessage(outcome.error, t)}</span>
        ) : sent.delivery === 'sent' ? (
          <span className="text-sm text-foreground-muted">{t('workspace.inviteSent')}</span>
        ) : (
          <Button onClick={() => copyLink(sent.link)} size="sm" variant="secondary">
            {isCopied ? t('admin.copied') : t('admin.copyLink')}
          </Button>
        )}
      </div>
      {isClipboardRefused && sent !== null && (
        <p className="mt-1 select-all break-all font-mono text-xs text-foreground-muted">
          {sent.link}
        </p>
      )}
    </li>
  );
};

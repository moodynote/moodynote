import { WORKSPACE_ROLES, emailSchema, type WorkspaceRole } from '@moodynote/shared-types';
import { cn } from '@moodynote/ui';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

export type Invitee = { email: string; role: WorkspaceRole };

const DEFAULT_INVITEE_ROLE: WorkspaceRole = 'editor';

// Blur makes no chip on purpose: the field would grow under the pointer heading for the button.
export const InviteField = ({
  people,
  typed,
  onPeopleChange,
  onTypedChange,
  error,
}: {
  people: readonly Invitee[];
  typed: string;
  onPeopleChange: (people: Invitee[]) => void;
  onTypedChange: (typed: string) => void;
  error: string | undefined;
}) => {
  const { t } = useTranslation();
  const id = useId();
  const [isInvalid, setIsInvalid] = useState(false);

  const addTypedChip = () => {
    const value = typed.trim();
    if (value === '') return;
    const parsedEmail = emailSchema.safeParse(value);
    if (!parsedEmail.success) {
      setIsInvalid(true);
      return;
    }
    if (!people.some((person) => person.email === parsedEmail.data)) {
      onPeopleChange([...people, { email: parsedEmail.data, role: DEFAULT_INVITEE_ROLE }]);
    }
    onTypedChange('');
  };

  const shownError = error ?? (isInvalid ? t('validation.email') : undefined);

  return (
    <div className="flex flex-col gap-1.5">
      <label className="px-1 text-sm text-foreground-muted" htmlFor={id}>
        {t('workspace.invite')}
      </label>
      <div
        className={cn(
          'flex min-h-11 flex-wrap items-center gap-1.5 rounded-control bg-field px-2 py-1.5',
          'has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent',
          shownError === undefined ? 'shadow-well' : 'shadow-well-danger',
        )}
      >
        {people.map((person) => (
          <span
            className="flex h-8 max-w-full items-center gap-1 rounded-full bg-surface-muted pl-3 pr-1 text-sm"
            key={person.email}
          >
            <span className="truncate">{person.email}</span>
            <select
              aria-label={t('workspace.inviteRole', { email: person.email })}
              className="h-6 rounded-full bg-surface px-1.5 text-xs font-semibold text-foreground focus-visible:outline-2 focus-visible:outline-accent"
              onChange={(event) =>
                onPeopleChange(
                  people.map((each) =>
                    each.email === person.email
                      ? { ...each, role: event.target.value as WorkspaceRole }
                      : each,
                  ),
                )
              }
              value={person.role}
            >
              {WORKSPACE_ROLES.map((role) => (
                <option key={role} value={role}>
                  {t(`role.${role}`)}
                </option>
              ))}
            </select>
            <button
              aria-label={t('workspace.inviteRemove', { email: person.email })}
              className="rounded-full px-1.5 text-foreground-muted hover:text-foreground"
              onClick={() => onPeopleChange(people.filter((each) => each.email !== person.email))}
              type="button"
            >
              ×
            </button>
          </span>
        ))}
        <input
          aria-describedby={shownError === undefined ? undefined : `${id}-note`}
          aria-invalid={shownError === undefined ? undefined : true}
          autoComplete="off"
          className="h-8 min-w-32 flex-1 bg-transparent px-1.5 text-body text-foreground outline-none placeholder:text-foreground-muted"
          id={id}
          onChange={(event) => {
            setIsInvalid(false);
            onTypedChange(event.target.value);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ',' || event.key === ' ') {
              if (event.key === 'Enter' && typed.trim() === '') return;
              event.preventDefault();
              addTypedChip();
            } else if (event.key === 'Backspace' && typed === '' && people.length > 0) {
              onPeopleChange(people.slice(0, -1));
            }
          }}
          placeholder={t('workspace.invitePlaceholder')}
          type="email"
          value={typed}
        />
      </div>
      {shownError !== undefined && (
        <p className="px-1 text-sm text-danger" id={`${id}-note`}>
          {shownError}
        </p>
      )}
    </div>
  );
};

import { cn } from '@moodynote/ui';
import { useTranslation } from 'react-i18next';
import { Avatar } from '../../shell/avatar';
import { useCommands } from '../commands/commands';
import { NOT_FOLLOWING } from './follow';
import { useFollowStore } from './follow-store';

const MAX_FACES = 4;

const countBadgeClass =
  'flex size-7 items-center justify-center rounded-full bg-surface-muted text-xs text-foreground-muted shadow-well';

export const PresentGlyph = () => (
  <svg
    aria-hidden="true"
    className="size-4"
    fill="none"
    stroke="currentColor"
    strokeLinecap="round"
    strokeLinejoin="round"
    strokeWidth={1.5}
    viewBox="0 0 24 24"
  >
    <rect height="13" rx="2" width="18" x="3" y="4" />
    <path d="M10.5 8.5v5l4-2.5z" />
    <path d="M12 17v3M8.5 20h7" />
  </svg>
);

export const StopGlyph = () => (
  <svg aria-hidden="true" className="size-4" fill="currentColor" viewBox="0 0 24 24">
    <rect height="12" rx="2" width="12" x="6" y="6" />
  </svg>
);

export const PresenceFaces = () => {
  const { t } = useTranslation();
  const people = useFollowStore((state) => state.people);
  const follow = useFollowStore((state) => state.follow);
  const setFollowState = useFollowStore((state) => state.set);

  const followedUserId = follow.kind === 'following' ? follow.userId : null;
  const shownPeople = people.slice(0, MAX_FACES);
  const hiddenCount = people.length - shownPeople.length;

  if (shownPeople.length === 0) return null;

  return (
    <div className="flex shrink-0 items-center -space-x-1.5">
      {shownPeople.map((person, index) => {
        const isFollowed = person.id === followedUserId;
        const buttonLabel = isFollowed
          ? t('follow.stopFollowing', { name: person.name })
          : t('follow.follow', { name: person.name });
        return (
          <button
            aria-label={buttonLabel}
            aria-pressed={isFollowed}
            className={cn(
              'rounded-full transition-transform hover:z-10 hover:-translate-y-0.5',
              'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
              index > 0 && 'max-sm:hidden',
            )}
            key={person.id}
            style={{ boxShadow: `0 0 0 2px ${person.color}` }}
            onClick={() =>
              setFollowState({
                follow: isFollowed
                  ? NOT_FOLLOWING
                  : { kind: 'following', userId: person.id, startedByPresentation: false },
              })
            }
            title={buttonLabel}
            type="button"
          >
            <Avatar
              className={cn('size-7 text-xs', isFollowed && 'bg-accent text-accent-foreground')}
              name={person.name}
              url={null}
            />
          </button>
        );
      })}
      {hiddenCount > 0 && (
        <span className={cn(countBadgeClass, 'max-sm:hidden')}>
          {t('follow.more', { count: hiddenCount })}
        </span>
      )}
      {people.length > 1 && (
        <span className={cn(countBadgeClass, 'sm:hidden')}>
          {t('follow.more', { count: people.length - 1 })}
        </span>
      )}
    </div>
  );
};

export const PresentButton = () => {
  const { t } = useTranslation();
  const isPresenting = useFollowStore((state) => state.presenting);
  const followerCount = useFollowStore((state) => state.followerCount);
  const setFollowState = useFollowStore((state) => state.set);

  const label = isPresenting
    ? followerCount > 0
      ? t('follow.stopPresentingWith', { count: followerCount })
      : t('follow.stopPresenting')
    : t('follow.present');
  const togglePresenting = () =>
    setFollowState(
      isPresenting ? { presenting: false } : { presenting: true, follow: NOT_FOLLOWING },
    );
  useCommands('bar-present', () => [
    {
      id: 'present',
      group: 'board',
      label: isPresenting ? t('follow.stopPresenting') : t('follow.present'),
      keywords: t('commands.words.present'),
      run: togglePresenting,
    },
  ]);

  return (
    <button
      aria-label={label}
      className={cn(
        'flex h-8 min-w-8 shrink-0 items-center justify-center gap-1.5 rounded-item px-2 text-sm',
        'transition-colors focus-visible:outline-2 focus-visible:outline-offset-2',
        'focus-visible:outline-accent max-sm:h-11 max-sm:min-w-11',
        isPresenting
          ? 'bg-accent/15 text-accent'
          : 'text-foreground-muted hover:bg-surface-muted hover:text-foreground max-sm:hidden',
      )}
      onClick={togglePresenting}
      title={label}
      type="button"
    >
      {isPresenting ? <StopGlyph /> : <PresentGlyph />}
      {isPresenting && followerCount > 0 && <span className="sm:hidden">{followerCount}</span>}
      <span className="max-sm:hidden">{label}</span>
    </button>
  );
};

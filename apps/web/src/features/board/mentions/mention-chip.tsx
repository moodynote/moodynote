import type { BoardId, MentionChar } from '@moodynote/shared-types';
import { cn } from '@moodynote/ui';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { Avatar } from '../../../shell/avatar';
import { resolveMention, useMentionDirectory, type Person } from './directory';

export const MentionChip = ({
  char,
  id,
  label,
}: {
  char: MentionChar;
  id: string;
  label: string;
}) => {
  const { t } = useTranslation();
  const directory = useMentionDirectory();
  const { name, person, gone } = resolveMention(directory, char, id, label);
  const [cardAnchor, setCardAnchor] = useState<DOMRect | null>(null);
  const { requestLastKnownName } = directory;
  useEffect(() => {
    if (gone) requestLastKnownName(char, id);
  }, [gone, requestLastKnownName, char, id]);

  if (gone) {
    return (
      <span
        className="rounded-sm px-0.5 text-foreground-muted"
        data-mention={char}
        data-mention-gone=""
        title={char === '@' ? t('mention.personGone') : t('mention.placeGone')}
      >
        {char}
        {name}
      </span>
    );
  }

  return (
    <>
      <span
        className={cn(
          'cursor-pointer rounded-sm px-0.5 font-medium text-accent',
          'bg-accent/10 transition-colors hover:bg-accent/20',
        )}
        data-mention={char}
        onClick={(event) => {
          event.stopPropagation();
          if (char === '#') directory.openBoard(id as BoardId);
          else setCardAnchor(event.currentTarget.getBoundingClientRect());
        }}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' && event.key !== ' ') return;
          event.preventDefault();
          event.currentTarget.click();
        }}
        role="button"
        tabIndex={-1}
      >
        {char}
        {name}
      </span>
      {cardAnchor !== null && person !== null && (
        <PersonCard
          anchor={cardAnchor}
          isMe={directory.me === person.id}
          onClose={() => setCardAnchor(null)}
          person={person}
        />
      )}
    </>
  );
};

const PersonCard = ({
  person,
  isMe,
  anchor,
  onClose,
}: {
  person: Person;
  isMe: boolean;
  anchor: DOMRect;
  onClose: () => void;
}) => {
  const { t } = useTranslation();
  const card = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onPress = (event: PointerEvent) => {
      if (event.target instanceof Node && card.current?.contains(event.target) === true) return;
      onClose();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      onClose();
    };
    window.addEventListener('pointerdown', onPress, true);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('wheel', onClose, { capture: true, passive: true });
    return () => {
      window.removeEventListener('pointerdown', onPress, true);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('wheel', onClose, true);
    };
  }, [onClose]);

  const width = 224;
  const left = Math.max(8, Math.min(anchor.left, window.innerWidth - width - 8));

  return createPortal(
    <div
      className="fixed z-[var(--z-popover)] flex items-center gap-3 rounded-panel bg-surface p-3 shadow-floating"
      data-person-card={person.id}
      // React bubbles events from a portal to the note or comment that opened it.
      onPointerDown={(event) => event.stopPropagation()}
      ref={card}
      role="dialog"
      aria-label={person.name}
      style={{ left, top: anchor.bottom + 6, width }}
    >
      <Avatar className="size-10 text-base" name={person.name} url={person.avatarUrl} />
      <div className="min-w-0">
        <p className="truncate text-sm font-medium">
          {person.name}
          {isMe && <span className="font-normal text-foreground-muted"> · {t('mention.you')}</span>}
        </p>
        <p className="text-xs text-foreground-muted">{t(`role.${person.role}`)}</p>
      </div>
    </div>,
    document.body,
  );
};

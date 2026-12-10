import type { MentionChar } from '@moodynote/shared-types';
import { cn } from '@moodynote/ui';
import { useImperativeHandle, useMemo, useState, type Ref } from 'react';
import { useTranslation } from 'react-i18next';
import { Avatar } from '../../../shell/avatar';
import { IconGlyph } from '../canvas/icon-glyph';
import { optionsFor, useMentionDirectory } from './directory';

export type MentionPickerHandle = { onKeyDown: (event: KeyboardEvent) => boolean };

export const MentionPicker = ({
  char,
  query,
  command,
  ref,
}: {
  char: MentionChar;
  query: string;
  command: (attrs: { id: string; label: string }) => void;
  ref?: Ref<MentionPickerHandle>;
}) => {
  const { t } = useTranslation();
  const directory = useMentionDirectory();
  const options = useMemo(() => optionsFor(directory, char, query), [directory, char, query]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [shownOptions, setShownOptions] = useState(options);
  if (shownOptions !== options) {
    setShownOptions(options);
    setActiveIndex(0);
  }

  const choose = (index: number) => {
    const option = options[index];
    if (option !== undefined) command({ id: option.id, label: option.label });
  };

  useImperativeHandle(ref, () => ({
    onKeyDown: (event) => {
      if (options.length === 0) return false;
      if (event.key === 'ArrowDown') {
        setActiveIndex((activeIndex + 1) % options.length);
        return true;
      }
      if (event.key === 'ArrowUp') {
        setActiveIndex((activeIndex - 1 + options.length) % options.length);
        return true;
      }
      if (event.key === 'Enter' || event.key === 'Tab') {
        choose(activeIndex);
        return true;
      }
      return false;
    },
  }));

  return (
    <div
      aria-label={char === '@' ? t('mention.people') : t('mention.places')}
      className="w-64 overflow-hidden rounded-group bg-surface p-1 shadow-floating"
      // React bubbles this press to the note, which would start a drag and capture the pointer.
      onPointerDown={(event) => event.stopPropagation()}
      role="listbox"
    >
      {options.length === 0 ? (
        <p className="px-3 py-2 text-sm text-foreground-muted">
          {char === '@' ? t('mention.noPeople') : t('mention.noPlaces')}
        </p>
      ) : (
        options.map((option, index) => (
          <button
            aria-selected={index === activeIndex}
            className={cn(
              'flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm',
              index === activeIndex && 'bg-surface-muted',
            )}
            key={option.id}
            onClick={() => choose(index)}
            onMouseDown={(event) => event.preventDefault()}
            onMouseEnter={() => setActiveIndex(index)}
            role="option"
            type="button"
          >
            {char === '@' ? (
              <Avatar className="size-5 text-[10px]" name={option.label} url={option.avatarUrl} />
            ) : (
              <IconGlyph
                className="size-4 shrink-0 text-foreground-muted"
                name={option.icon}
                tint={option.iconColor}
              />
            )}
            <span className="min-w-0 truncate">{option.label}</span>
          </button>
        ))
      )}
    </div>
  );
};

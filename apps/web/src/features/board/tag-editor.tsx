import { normalizeTag, normalizeTags } from '@moodynote/shared-types';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

export const TagEditor = ({
  tags,
  suggestions,
  onChange,
}: {
  tags: readonly string[];
  suggestions: readonly string[];
  onChange: (tags: string[]) => void;
}) => {
  const { t } = useTranslation();
  const [typed, setTyped] = useState('');

  const addTag = (value: string) => {
    const next = normalizeTags([...tags, value]);
    if (next.length !== tags.length) onChange(next);
    setTyped('');
  };
  const typedPrefix = normalizeTag(typed);
  const offered = suggestions
    .filter((tag) => !tags.includes(tag) && tag.startsWith(typedPrefix))
    .slice(0, 6);

  return (
    <div
      aria-label={t('tags.edit')}
      className="flex w-72 max-w-full flex-col gap-1.5 p-1"
      role="group"
    >
      <div className="flex flex-wrap items-center gap-1">
        {tags.map((tag) => (
          <span
            className="flex items-center gap-0.5 rounded-full bg-surface-muted py-0.5 pl-2 pr-0.5 text-xs text-foreground"
            data-tag={tag}
            key={tag}
          >
            {tag}
            <button
              aria-label={t('tags.remove', { tag })}
              className="rounded-full px-1 text-foreground-muted hover:text-foreground"
              onClick={() => onChange(tags.filter((entry) => entry !== tag))}
              type="button"
            >
              ×
            </button>
          </span>
        ))}
        <input
          aria-label={t('tags.add')}
          className="h-7 min-w-24 flex-1 rounded-control bg-field px-2 text-xs text-foreground shadow-well outline-none placeholder:text-foreground-muted focus-visible:outline-2 focus-visible:outline-accent"
          onChange={(event) => setTyped(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ',') {
              event.preventDefault();
              if (typedPrefix !== '') addTag(typed);
            } else if (event.key === 'Backspace' && typed === '' && tags.length > 0) {
              onChange(tags.slice(0, -1));
            }
          }}
          placeholder={t('tags.add')}
          value={typed}
        />
      </div>
      {offered.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {offered.map((tag) => (
            <button
              className="rounded-full border border-border px-2 py-0.5 text-xs text-foreground-muted hover:text-foreground"
              key={tag}
              onClick={() => addTag(tag)}
              type="button"
            >
              + {tag}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

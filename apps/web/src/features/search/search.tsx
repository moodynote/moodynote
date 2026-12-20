import {
  searchResultSchema,
  searchWords,
  workspaceTagsSchema,
  type SearchBoard,
  type SearchCard,
  type WorkspaceId,
} from '@moodynote/shared-types';
import { Presence, cn } from '@moodynote/ui';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { create } from 'zustand';
import { apiRequest } from '../../lib/api-client';
import { COMMAND_GROUPS, matchCommands, offeredCommands, type Command } from '../commands/commands';
import { KEYS, isApple, keysText } from '../commands/keys';
import { KeyCaps } from '../commands/keys-panel';

export const useSearchPanel = create<{ open: boolean; setOpen: (open: boolean) => void }>(
  (setState) => ({
    open: false,
    setOpen: (open) => setState({ open }),
  }),
);

export const useWorkspaceTags = (workspaceId: WorkspaceId | undefined) =>
  useQuery({
    queryKey: ['tags', workspaceId],
    enabled: workspaceId !== undefined,
    queryFn: ({ signal }) =>
      apiRequest(`/workspaces/${workspaceId ?? ''}/tags`, { schema: workspaceTagsSchema, signal }),
    select: (response) => response.tags.map((entry) => entry.tag),
  });

const useSearch = (
  workspaceId: WorkspaceId | undefined,
  query: string,
  tags: readonly string[],
) => {
  const hasSearchTerms = searchWords(query).length > 0 || tags.length > 0;
  return useQuery({
    queryKey: ['search', workspaceId, query, tags],
    enabled: hasSearchTerms && workspaceId !== undefined,
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) =>
      apiRequest(
        `/workspaces/${workspaceId ?? ''}/search?${new URLSearchParams({ q: query, tags: tags.join(',') }).toString()}`,
        { schema: searchResultSchema, signal },
      ),
  });
};

const useDebouncedValue = <T,>(value: T, delay: number): T => {
  const [debouncedValue, setDebouncedValue] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedValue(value), delay);
    return () => window.clearTimeout(timer);
  }, [value, delay]);
  return debouncedValue;
};

const Glass = () => (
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
    <circle cx="11" cy="11" r="6.5" />
    <path d="m20 20-4.4-4.4" />
  </svg>
);

type Row =
  | { kind: 'command'; command: Command }
  | { kind: 'board'; board: SearchBoard }
  | { kind: 'card'; card: SearchCard };

type Section = { key: string; title: string; rows: Row[] };

const HEADING_CLASS_NAME =
  'truncate px-2 py-1 text-xs uppercase tracking-wide text-foreground-muted';

export const Search = ({ workspaceId }: { workspaceId: WorkspaceId | undefined }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const isOpen = useSearchPanel((state) => state.open);
  const setOpen = useSearchPanel((state) => state.setOpen);
  const [query, setQuery] = useState('');
  const [chosenTags, setChosenTags] = useState<string[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const field = useRef<HTMLInputElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const toggleButton = useRef<HTMLButtonElement>(null);
  const listId = useId();
  const debouncedQuery = useDebouncedValue(query, 200);
  const tagsQuery = useWorkspaceTags(isOpen ? workspaceId : undefined);
  const results = useSearch(workspaceId, debouncedQuery, chosenTags);
  const hasSearchTerms = searchWords(debouncedQuery).length > 0 || chosenTags.length > 0;
  const isSearching = hasSearchTerms && workspaceId !== undefined;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setOpen(!useSearchPanel.getState().open);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      setOpen(false);
    };
  }, [setOpen]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onPress = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (
        panel.current?.contains(target) === true ||
        toggleButton.current?.contains(target) === true
      )
        return;
      setOpen(false);
    };
    document.addEventListener('pointerdown', onPress, true);
    return () => document.removeEventListener('pointerdown', onPress, true);
  }, [isOpen]);

  const { refetch } = results;
  const { refetch: refetchTags } = tagsQuery;
  useEffect(() => {
    if (!isOpen) return;
    setActiveIndex(0);
    field.current?.focus();
    // refetch ignores the query's enabled flag, so it is guarded by hand.
    if (workspaceId !== undefined) void refetchTags();
    if (isSearching) void refetch();
  }, [isOpen]);

  // Commands come first: server results arrive later and would shift them under the highlight.
  const commands = isOpen && chosenTags.length === 0 ? matchCommands(offeredCommands(), query) : [];
  const cardsByBoard = new Map<string, SearchCard[]>();
  for (const card of isSearching ? (results.data?.cards ?? []) : []) {
    cardsByBoard.set(card.boardId, [...(cardsByBoard.get(card.boardId) ?? []), card]);
  }
  const sections: Section[] = [
    ...COMMAND_GROUPS.map((group) => ({
      key: group,
      title: t(`commands.group.${group}`),
      rows: commands
        .filter((command) => command.group === group)
        .map((command): Row => ({ kind: 'command', command })),
    })),
    {
      key: 'boards',
      title: t('search.boards'),
      rows: (isSearching ? (results.data?.boards ?? []) : []).map((board): Row => ({
        kind: 'board',
        board,
      })),
    },
    ...[...cardsByBoard.entries()].map(([boardId, cards]) => ({
      key: `cards-${boardId}`,
      title: cards[0]?.boardTitle ?? '',
      rows: cards.map((card): Row => ({ kind: 'card', card })),
    })),
  ].filter((section) => section.rows.length > 0);
  const rows = sections.flatMap((section) => section.rows);
  const highlightedIndex = rows.length === 0 ? -1 : Math.min(activeIndex, rows.length - 1);
  const rowId = (index: number) => `${listId}-${String(index)}`;
  const foundNothing =
    hasSearchTerms &&
    rows.length === 0 &&
    (workspaceId === undefined || results.data !== undefined);

  useEffect(() => {
    if (isOpen && highlightedIndex >= 0)
      document.getElementById(rowId(highlightedIndex))?.scrollIntoView({ block: 'nearest' });
  }, [isOpen, highlightedIndex]);

  const run = (row: Row) => {
    setOpen(false);
    if (row.kind === 'command') row.command.run();
    else if (workspaceId === undefined) return;
    else if (row.kind === 'board') void navigate(`/w/${workspaceId}/b/${row.board.id}`);
    else void navigate(`/w/${workspaceId}/b/${row.card.boardId}?focus=${row.card.id}`);
  };

  const renderContent = (row: Row): ReactNode => {
    if (row.kind === 'command') {
      return (
        <>
          <span className="min-w-0 flex-1 truncate text-sm">{row.command.label}</span>
          {row.command.keys !== undefined && <KeyCaps keys={row.command.keys} />}
        </>
      );
    }
    if (row.kind === 'board') {
      return (
        <>
          <span className="min-w-0 flex-1 truncate text-sm">{row.board.title}</span>
          <Tags tags={row.board.tags} />
        </>
      );
    }
    return (
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="line-clamp-2 text-sm text-foreground">
          {row.card.text === ''
            ? t(`elementType.${row.card.type}`, { defaultValue: row.card.type })
            : row.card.text}
        </span>
        <Tags tags={row.card.tags} />
      </span>
    );
  };

  const dataAttributesOf = (row: Row): Record<string, string> =>
    row.kind === 'command'
      ? { 'data-command': row.command.id }
      : row.kind === 'board'
        ? { 'data-search-board': row.board.id }
        : { 'data-search-card': row.card.id };

  let nextRowIndex = 0;
  const placeholder = t(workspaceId === undefined ? 'search.actions' : 'search.placeholder');

  return (
    <>
      <button
        aria-expanded={isOpen}
        ref={toggleButton}
        aria-label={t('search.open')}
        className={cn(
          'flex h-8 min-w-8 shrink-0 items-center justify-center gap-1.5 rounded-item px-2 text-sm',
          'transition-colors focus-visible:outline-2 focus-visible:outline-offset-2',
          'focus-visible:outline-accent max-sm:size-11 max-sm:rounded-control max-sm:[&_svg]:size-6',
          isOpen
            ? 'bg-accent/15 text-accent'
            : 'text-foreground-muted hover:bg-surface-muted hover:text-foreground',
        )}
        onClick={() => setOpen(!isOpen)}
        title={t('search.shortcut', { keys: keysText(KEYS.palette, isApple()) })}
        type="button"
      >
        <Glass />
        <span className="max-md:hidden">{t('search.open')}</span>
      </button>

      <Presence present={isOpen}>
        {isOpen && (
          <div
            aria-label={t('search.open')}
            className={cn(
              'fixed left-1/2 top-16 z-[var(--z-chrome)] flex max-h-[min(70vh,36rem)] w-[min(40rem,calc(100vw-2rem))]',
              '-translate-x-1/2 animate-panel-in flex-col rounded-panel bg-surface shadow-floating',
              'group-data-[state=closed]/presence:animate-panel-out',
            )}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.stopPropagation();
                setOpen(false);
              }
            }}
            ref={panel}
            role="dialog"
          >
            <form
              className="flex items-center gap-2 border-b border-border px-4 py-3"
              onSubmit={(event) => {
                event.preventDefault();
                const row = highlightedIndex >= 0 ? rows[highlightedIndex] : undefined;
                if (row !== undefined) run(row);
              }}
            >
              <Glass />
              <input
                aria-activedescendant={highlightedIndex >= 0 ? rowId(highlightedIndex) : undefined}
                aria-autocomplete="list"
                aria-controls={listId}
                aria-expanded={rows.length > 0}
                aria-label={placeholder}
                className="min-w-0 flex-1 bg-transparent text-body text-foreground outline-none placeholder:text-foreground-muted"
                onChange={(event) => {
                  setQuery(event.target.value);
                  setActiveIndex(0);
                }}
                onKeyDown={(event) => {
                  if (rows.length === 0) return;
                  if (event.key === 'ArrowDown') {
                    event.preventDefault();
                    setActiveIndex((highlightedIndex + 1) % rows.length);
                  } else if (event.key === 'ArrowUp') {
                    event.preventDefault();
                    setActiveIndex((highlightedIndex - 1 + rows.length) % rows.length);
                  }
                }}
                placeholder={placeholder}
                ref={field}
                role="combobox"
                value={query}
              />
            </form>

            {(tagsQuery.data?.length ?? 0) > 0 && (
              <div
                aria-label={t('search.tags')}
                className="flex flex-wrap gap-1 border-b border-border px-4 py-2"
                role="group"
              >
                {(tagsQuery.data ?? []).slice(0, 24).map((tag) => {
                  const isChosen = chosenTags.includes(tag);
                  return (
                    <button
                      aria-pressed={isChosen}
                      className={cn(
                        'rounded-full px-2 py-0.5 text-xs transition-colors',
                        isChosen
                          ? 'bg-accent/15 text-accent'
                          : 'bg-surface-muted text-foreground-muted hover:text-foreground',
                      )}
                      key={tag}
                      onClick={() => {
                        setChosenTags((currentTags) =>
                          isChosen
                            ? currentTags.filter((entry) => entry !== tag)
                            : [...currentTags, tag],
                        );
                        setActiveIndex(0);
                        field.current?.focus();
                      }}
                      type="button"
                    >
                      {tag}
                    </button>
                  );
                })}
              </div>
            )}

            <div className="min-h-0 overflow-y-auto px-2 py-2">
              {foundNothing && (
                <p className="px-2 py-3 text-sm text-foreground-muted">{t('search.empty')}</p>
              )}
              <div aria-label={t('search.open')} id={listId} role="listbox">
                {sections.map((section) => (
                  <div
                    aria-labelledby={`${listId}-${section.key}`}
                    className="pb-2"
                    key={section.key}
                    role="group"
                  >
                    <div className={HEADING_CLASS_NAME} id={`${listId}-${section.key}`}>
                      {section.title}
                    </div>
                    {section.rows.map((row) => {
                      const index = nextRowIndex++;
                      return (
                        <div
                          aria-selected={index === highlightedIndex}
                          className={cn(
                            'flex w-full cursor-pointer items-center gap-2 rounded-item px-2 py-1.5 text-left',
                            index === highlightedIndex && 'bg-surface-muted',
                          )}
                          id={rowId(index)}
                          key={rowId(index)}
                          onClick={() => run(row)}
                          onMouseMove={() => {
                            if (index !== highlightedIndex) setActiveIndex(index);
                          }}
                          onPointerDown={(event) => event.preventDefault()}
                          role="option"
                          {...dataAttributesOf(row)}
                        >
                          {renderContent(row)}
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </Presence>
    </>
  );
};

const Tags = ({ tags }: { tags: readonly string[] }) =>
  tags.length === 0 ? null : (
    <span className="flex flex-wrap gap-1">
      {tags.map((tag) => (
        <span
          className="rounded-full bg-surface-muted px-1.5 text-[11px] text-foreground-muted"
          key={tag}
        >
          {tag}
        </span>
      ))}
    </span>
  );

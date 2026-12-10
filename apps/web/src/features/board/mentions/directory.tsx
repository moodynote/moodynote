import {
  mentionNamesSchema,
  type BoardId,
  type MentionChar,
  type MentionNames,
  type UserId,
  type WorkspaceId,
  type WorkspaceRole,
} from '@moodynote/shared-types';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import { apiRequest } from '../../../lib/api-client';

export type Person = {
  id: UserId;
  name: string;
  avatarUrl: string | null;
  role: WorkspaceRole;
};

export type Place = {
  id: BoardId;
  title: string;
  icon: string | null;
  iconColor: string | null;
};

export type LiveDirectory = {
  people: ReadonlyMap<string, Person>;
  places: ReadonlyMap<string, Place>;
  isLoaded: Record<MentionChar, boolean>;
  me: UserId | null;
  openBoard: (id: BoardId) => void;
  refreshPeople: () => void;
};

export type MentionDirectory = LiveDirectory & {
  lastNames: MentionNames;
  requestLastKnownName: (char: MentionChar, id: string) => void;
};

const EMPTY_DIRECTORY: MentionDirectory = {
  people: new Map(),
  places: new Map(),
  isLoaded: { '@': false, '#': false },
  me: null,
  openBoard: () => undefined,
  refreshPeople: () => undefined,
  lastNames: { people: {}, places: {} },
  requestLastKnownName: () => undefined,
};

const DirectoryContext = createContext<MentionDirectory>(EMPTY_DIRECTORY);

// The API takes at most this many ids of each kind in one request.
const MAX_IDS_PER_KIND = 100;

export const MentionDirectoryProvider = ({
  value,
  workspaceId,
  children,
}: {
  value: LiveDirectory;
  workspaceId: WorkspaceId | undefined;
  children: ReactNode;
}) => {
  const [asked, setAsked] = useState<Record<MentionChar, ReadonlySet<string>>>({
    '@': new Set(),
    '#': new Set(),
  });
  const requestLastKnownName = useCallback((char: MentionChar, id: string) => {
    setAsked((before) =>
      before[char].has(id) ? before : { ...before, [char]: new Set(before[char]).add(id) },
    );
  }, []);
  const personIds = [...asked['@']].sort().slice(0, MAX_IDS_PER_KIND);
  const placeIds = [...asked['#']].sort().slice(0, MAX_IDS_PER_KIND);
  const namesQuery = useQuery({
    queryKey: ['mention-names', workspaceId, personIds, placeIds],
    enabled: workspaceId !== undefined && personIds.length + placeIds.length > 0,
    queryFn: ({ signal }) =>
      apiRequest(
        `/workspaces/${workspaceId ?? ''}/mention-names?people=${personIds.join(',')}&places=${placeIds.join(',')}`,
        { schema: mentionNamesSchema, signal },
      ),
    placeholderData: keepPreviousData,
  });
  const shownNames = useRef<MentionNames>({ people: {}, places: {} });
  useEffect(() => {
    for (const [id, person] of value.people) shownNames.current.people[id] = person.name;
    for (const [id, place] of value.places) shownNames.current.places[id] = place.title;
  }, [value.people, value.places]);
  const lastNames = namesQuery.data;
  const directory = useMemo<MentionDirectory>(
    () => ({
      ...value,
      requestLastKnownName,
      lastNames: {
        people: { ...shownNames.current.people, ...lastNames?.people },
        places: { ...shownNames.current.places, ...lastNames?.places },
      },
    }),
    [value, requestLastKnownName, lastNames],
  );
  return <DirectoryContext value={directory}>{children}</DirectoryContext>;
};

export const useMentionDirectory = (): MentionDirectory => useContext(DirectoryContext);

// TipTap builds extensions once with the editor, so they read the directory through a ref.
export const useMentionDirectoryRef = (): RefObject<MentionDirectory> => {
  const directory = useMentionDirectory();
  const ref = useRef(directory);
  useEffect(() => {
    ref.current = directory;
  }, [directory]);
  return ref;
};

export const resolveMention = (
  directory: MentionDirectory,
  char: MentionChar,
  id: string,
  label: string,
): { name: string; person: Person | null; place: Place | null; gone: boolean } => {
  const person = char === '@' ? (directory.people.get(id) ?? null) : null;
  const place = char === '#' ? (directory.places.get(id) ?? null) : null;
  const gone = person === null && place === null && directory.isLoaded[char];
  const lastName = gone ? directory.lastNames[char === '@' ? 'people' : 'places'][id] : undefined;
  return { name: person?.name ?? place?.title ?? lastName ?? label, person, place, gone };
};

const foldCaseAndAccents = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

export const matching = <T,>(
  entries: readonly T[],
  nameOf: (entry: T) => string,
  query: string,
  limit = 8,
): T[] => {
  const wanted = foldCaseAndAccents(query.trim());
  if (wanted === '') return entries.slice(0, limit);
  const rank = (entry: T): number => {
    const name = foldCaseAndAccents(nameOf(entry));
    if (name.startsWith(wanted)) return 0;
    if (name.split(/\s+/).some((word) => word.startsWith(wanted))) return 1;
    return name.includes(wanted) ? 2 : -1;
  };
  return entries
    .map((entry, order) => ({ entry, order, rank: rank(entry) }))
    .filter((ranked) => ranked.rank >= 0)
    .sort((a, b) => a.rank - b.rank || a.order - b.order)
    .slice(0, limit)
    .map((ranked) => ranked.entry);
};

export type MentionOption = {
  id: string;
  label: string;
  avatarUrl: string | null;
  icon: string | null;
  iconColor: string | null;
};

export const optionsFor = (
  directory: MentionDirectory,
  char: MentionChar,
  query: string,
): MentionOption[] =>
  char === '@'
    ? matching([...directory.people.values()], (person) => person.name, query).map((person) => ({
        id: person.id,
        label: person.name,
        avatarUrl: person.avatarUrl,
        icon: null,
        iconColor: null,
      }))
    : matching([...directory.places.values()], (place) => place.title, query).map((place) => ({
        id: place.id,
        label: place.title,
        avatarUrl: null,
        icon: place.icon,
        iconColor: place.iconColor,
      }));

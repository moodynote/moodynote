import { searchWords } from '@moodynote/shared-types';
import { useEffect, useRef } from 'react';
import type { Keys } from './keys';

export const COMMAND_GROUPS = ['add', 'tools', 'edit', 'view', 'board', 'go'] as const;
export type CommandGroup = (typeof COMMAND_GROUPS)[number];

export type Command = {
  id: string;
  group: CommandGroup;
  label: string;
  keywords?: string;
  keys?: Keys;
  run: () => void;
};

type Source = { current: () => readonly Command[] };

const sources = new Map<string, Source>();

export const useCommands = (sourceId: string, getCommands: () => readonly Command[]): void => {
  const latest = useRef(getCommands);
  latest.current = getCommands;

  useEffect(() => {
    sources.set(sourceId, latest);
    return () => {
      sources.delete(sourceId);
    };
  }, [sourceId]);
};

export const offeredCommands = (): Command[] => {
  const all = [...sources.values()].flatMap((source) => source.current());
  return COMMAND_GROUPS.flatMap((group) => all.filter((command) => command.group === group));
};

const wordsOf = (text: string): string[] =>
  text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word.length > 0);

export const matchCommands = (commands: readonly Command[], query: string): Command[] => {
  const queryWords = searchWords(query);
  return commands.filter((command) => {
    const commandWords = wordsOf(`${command.label} ${command.keywords ?? ''}`);
    return queryWords.every((word) => commandWords.some((candidate) => candidate.startsWith(word)));
  });
};

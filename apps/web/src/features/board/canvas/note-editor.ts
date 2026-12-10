import { useEffect, useSyncExternalStore } from 'react';
import type { NoteElement } from './note-element';

type NoteEditor = typeof NoteElement;

let editor: NoteEditor | null = null;
let loadPromise: Promise<void> | null = null;
const listeners = new Set<() => void>();

// Call before a note opens: an editor fetched on opening drops the first keys typed into it.
export const loadNoteEditor = (): void => {
  loadPromise ??= import('./note-element').then(
    (module) => {
      editor = module.NoteElement;
      for (const listener of listeners) listener();
    },
    () => {
      loadPromise = null;
    },
  );
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

const subscribeToNothing = () => () => undefined;

export const useNoteEditor = (open: boolean): NoteEditor | null => {
  useEffect(loadNoteEditor, [open]);
  return useSyncExternalStore(open ? subscribe : subscribeToNothing, () => (open ? editor : null));
};

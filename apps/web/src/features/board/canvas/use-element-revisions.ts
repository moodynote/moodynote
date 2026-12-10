import { getElements } from '@moodynote/board-doc';
import type { ElementId } from '@moodynote/shared-types';
import { useEffect, useRef } from 'react';
import type * as Y from 'yjs';

export const touchedBy = (
  events: readonly { path: readonly (string | number)[]; keysChanged?: ReadonlySet<string> }[],
  isTop: (event: { path: readonly (string | number)[] }) => boolean,
): Set<string> => {
  const touched = new Set<string>();
  for (const event of events) {
    if (isTop(event)) for (const key of event.keysChanged ?? []) touched.add(key);
    else if (typeof event.path[0] === 'string') touched.add(event.path[0]);
  }
  return touched;
};

export const useElementRevisions = (doc: Y.Doc | null): ((id: ElementId) => number) => {
  const revisions = useRef(new Map<string, number>());

  useEffect(() => {
    revisions.current = new Map();
    if (doc === null) return undefined;
    const elements = getElements(doc);
    const onChange = (events: Y.YEvent<Y.AbstractType<unknown>>[]) => {
      const touched = touchedBy(events, (event) => event.path.length === 0);
      for (const id of touched) revisions.current.set(id, (revisions.current.get(id) ?? 0) + 1);
    };
    elements.observeDeep(onChange);
    return () => elements.unobserveDeep(onChange);
  }, [doc]);

  return (id) => revisions.current.get(id) ?? 0;
};

import type { BoardId } from '@moodynote/shared-types';
import { useCallback, useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import type * as Y from 'yjs';
import type { CanvasElement } from '../board/canvas/elements';
import { sendBoardPictures } from './board-pictures';
import { canExport } from './snapshot';

export const useBoardPictures = ({
  boardId,
  doc,
  world,
  drawn,
  active,
}: {
  boardId: BoardId | undefined;
  doc: Y.Doc | null;
  world: RefObject<HTMLElement | null>;
  drawn: RefObject<{ elements: readonly CanvasElement[]; scale: number }>;
  active: boolean;
}): void => {
  const isExportSupported = useRef(false);
  useEffect(() => {
    let isCurrent = true;
    void canExport().then((answer) => {
      if (isCurrent) isExportSupported.current = answer;
    });
    return () => {
      isCurrent = false;
    };
  }, []);

  const hasLocalChanges = useRef(false);
  useEffect(() => {
    if (doc === null) return undefined;
    const onUpdate = (_: Uint8Array, __: unknown, ___: Y.Doc, transaction: Y.Transaction) => {
      if (transaction.local) hasLocalChanges.current = true;
    };
    doc.on('update', onUpdate);
    return () => doc.off('update', onUpdate);
  }, [doc]);

  const latestProps = useRef({ boardId, active });
  latestProps.current = { boardId, active };

  const sendIfChanged = useCallback(() => {
    const { boardId: id, active: isActive } = latestProps.current;
    const worldElement = world.current;
    if (
      !hasLocalChanges.current ||
      !isActive ||
      !isExportSupported.current ||
      worldElement === null ||
      id === undefined
    )
      return;
    hasLocalChanges.current = false;
    const { elements, scale } = drawn.current;
    sendBoardPictures(id, worldElement, scale, elements).catch(() => undefined);
  }, [world, drawn]);

  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') sendIfChanged();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [sendIfChanged]);

  // A layout effect's cleanup runs before React takes the board's elements off the page.
  useLayoutEffect(() => sendIfChanged, [sendIfChanged]);
};

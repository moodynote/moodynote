import { getElements } from '@moodynote/board-doc';
import { defaultDeleteFilter, defaultProtectedNodes, ySyncPluginKey } from '@tiptap/y-tiptap';
import * as Y from 'yjs';

const CAPTURE_TIMEOUT_MS = 500;

export const holdSteps = (history: Y.UndoManager): void => {
  // Stop capturing first, or the gesture merges into the previous step.
  history.stopCapturing();
  history.captureTimeout = Number.POSITIVE_INFINITY;
};

export const releaseSteps = (history: Y.UndoManager): void => {
  history.captureTimeout = CAPTURE_TIMEOUT_MS;
  history.stopCapturing();
};

export const createHistory = (doc: Y.Doc): Y.UndoManager =>
  new Y.UndoManager(getElements(doc), {
    captureTimeout: CAPTURE_TIMEOUT_MS,
    // Null is this client's canvas actions, ySyncPluginKey its typing; remote updates stay untracked.
    trackedOrigins: new Set([null, ySyncPluginKey]),
    // Copied from y-tiptap, which sets these only on an undo manager it builds itself.
    deleteFilter: (item) => defaultDeleteFilter(item, defaultProtectedNodes),
    captureTransaction: (transaction) => transaction.meta.get('addToHistory') !== false,
  });

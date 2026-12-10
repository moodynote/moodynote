import { HocuspocusProvider } from '@hocuspocus/provider';
import type { BoardId } from '@moodynote/shared-types';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Awareness } from 'y-protocols/awareness';
import * as Y from 'yjs';
import { refreshSession } from '../auth/refresh';
import { currentAccessToken } from '../auth/session-store';
import { createHistory, holdSteps, releaseSteps } from './canvas/history';
import { movedIn, presentationIn } from './follow';
import { useFollowStore } from './follow-store';
import {
  INITIAL_TRANSPORT,
  RECONNECT,
  boardsChangedIn,
  commentsChangedOn,
  notificationsChangedIn,
  readTransport,
  reduceTransport,
  refusalReasonOf,
  type Transport,
  type TransportEvent,
} from './transport-status';

export type BoardDocState = {
  doc: Y.Doc | null;
  awareness: Awareness | null;
  send: ((payload: string) => void) | null;
  docRevision: number;
  status: 'loading' | 'ready' | 'error';
  error: unknown;
  saveError: unknown;
  retrySave: () => void;
  isSaving: boolean;
  // Null until the socket has been let in.
  writable: boolean | null;
  canUndo: boolean;
  canRedo: boolean;
  undo: () => void;
  redo: () => void;
  endStep: () => void;
};

type DocState = Omit<BoardDocState, 'doc' | 'undo' | 'redo' | 'endStep' | 'retrySave'>;

const IDLE: DocState = {
  awareness: null,
  send: null,
  docRevision: 0,
  status: 'loading',
  error: null,
  saveError: null,
  isSaving: false,
  writable: null,
  canUndo: false,
  canRedo: false,
};

const realtimeUrl = (): string =>
  `${window.location.protocol === 'https:' ? 'wss' : 'ws'}://${window.location.host}/realtime`;

export const useBoardDoc = (boardId: BoardId | undefined): BoardDocState => {
  const docRef = useRef<Y.Doc | null>(null);
  const historyRef = useRef<Y.UndoManager | null>(null);
  const [state, setState] = useState<DocState>(IDLE);
  const queryClient = useQueryClient();

  const undo = useCallback(() => historyRef.current?.undo(), []);
  const redo = useCallback(() => historyRef.current?.redo(), []);
  const endStep = useCallback(() => historyRef.current?.stopCapturing(), []);
  const reconnectRef = useRef<() => void>(() => undefined);
  const retrySave = useCallback(() => reconnectRef.current(), []);

  useEffect(() => {
    if (boardId === undefined) return undefined;

    let cancelled = false;
    let history: Y.UndoManager | null = null;
    let transport: Transport = INITIAL_TRANSPORT;
    let hasRefreshedToken = false;
    // The provider ignores connect() until the socket it was asked to close has closed.
    let reconnectAfterClose = false;

    const doc = new Y.Doc();

    const startGesture = () => {
      if (history !== null) holdSteps(history);
    };

    const endGesture = () => {
      if (history !== null) releaseSteps(history);
    };

    const applyTransportEvent = (event: TransportEvent) => {
      transport = reduceTransport(transport, event);
      if (cancelled) return;
      const reading = readTransport(transport);
      setState((previous) => ({
        ...previous,
        ...reading,
        docRevision:
          reading.status === 'ready' && previous.docRevision === 0 ? 1 : previous.docRevision,
      }));
    };

    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (transport.unsynced === 0 || transport.writable === false) return;
      event.preventDefault();
    };

    const bumpVersion = () => {
      if (cancelled) return;
      setState((previous) => ({ ...previous, docRevision: previous.docRevision + 1 }));
    };
    // A remote drag arrives once per pointer move, more often than a frame can render.
    let pendingFrame: number | null = null;
    const onUpdate = (_update: Uint8Array, origin: unknown) => {
      if (cancelled) return;
      if (origin !== provider) {
        bumpVersion();
        return;
      }
      if (pendingFrame !== null) return;
      pendingFrame = window.requestAnimationFrame(() => {
        pendingFrame = null;
        bumpVersion();
      });
    };

    const onStackChange = () => {
      if (cancelled || history === null) return;
      const { undoStack, redoStack } = history;
      setState((previous) => ({
        ...previous,
        canUndo: undoStack.length > 0,
        canRedo: redoStack.length > 0,
      }));
    };

    setState(IDLE);

    const provider = new HocuspocusProvider({
      url: realtimeUrl(),
      name: boardId,
      document: doc,
      // A function, so every reconnect presents the current token.
      token: () => currentAccessToken() ?? '',
      onStatus: ({ status }) => applyTransportEvent({ type: 'connection', connection: status }),
      onDisconnect: () => {
        if (!reconnectAfterClose || cancelled) return;
        reconnectAfterClose = false;
        void provider.connect();
      },
      onUnsyncedChanges: ({ number }) => applyTransportEvent({ type: 'unsynced', count: number }),
      onStateless: ({ payload }) => {
        if (cancelled) return;
        const presentation = presentationIn(payload);
        if (presentation !== undefined) {
          useFollowStore.getState().hearPresentation(presentation);
          return;
        }
        const moved = movedIn(payload);
        if (moved !== null) {
          useFollowStore.getState().hearMoved(moved);
          return;
        }
        if (notificationsChangedIn(payload)) {
          void queryClient.invalidateQueries({ queryKey: ['notifications'] });
          return;
        }
        const commentedBoardId = commentsChangedOn(payload);
        if (commentedBoardId !== null) {
          void queryClient.invalidateQueries({ queryKey: ['comments', commentedBoardId] });
          return;
        }
        const workspaceId = boardsChangedIn(payload);
        if (workspaceId === null) return;
        void queryClient.invalidateQueries({ queryKey: ['boards', workspaceId] });
        void queryClient.invalidateQueries({ queryKey: ['board'] });
        void queryClient.invalidateQueries({ queryKey: ['breadcrumb'] });
        void queryClient.invalidateQueries({ queryKey: ['workspaces'] });
      },
      onSynced: ({ state: isSynced }) => {
        if (!isSynced || cancelled) return;
        // Created after the first sync, so the first undo cannot strip away the loaded board.
        if (history === null) {
          history = createHistory(doc);
          history.on('stack-item-added', onStackChange);
          history.on('stack-item-popped', onStackChange);
          historyRef.current = history;
        } else {
          void queryClient.invalidateQueries({ queryKey: ['workspaces'] });
          void queryClient.invalidateQueries({ queryKey: ['comments', boardId] });
        }
        applyTransportEvent({ type: 'synced' });
      },
      onAuthenticated: ({ scope }) => {
        hasRefreshedToken = false;
        applyTransportEvent({ type: 'authenticated', writable: scope === 'read-write' });
        // The realtime service keeps who presents only in memory, so it is said on every connect.
        const { presenting, asked, set: setFollow } = useFollowStore.getState();
        if (presenting || asked === 'off') {
          setFollow({ asked: presenting ? 'on' : 'off' });
          provider.sendStateless(JSON.stringify({ type: 'present', on: presenting }));
        }
      },
      onAuthenticationFailed: ({ reason }) => {
        const refusal = refusalReasonOf(reason);
        if (refusal !== 'unauthorized' || hasRefreshedToken) {
          applyTransportEvent({ type: 'refused', reason: refusal });
          return;
        }
        hasRefreshedToken = true;
        void refreshSession().then((token) => {
          if (cancelled) return;
          if (token === null) {
            applyTransportEvent({ type: 'refused', reason: 'unauthorized' });
            return;
          }
          // The provider keeps the socket open after a refusal, so it is closed here to reconnect.
          reconnectAfterClose = true;
          provider.disconnect();
        });
      },
    });

    provider.configuration.websocketProvider.setConfiguration(RECONNECT);

    reconnectRef.current = () => {
      void provider.connect();
    };
    setState((previous) => ({
      ...previous,
      awareness: provider.awareness,
      send: (payload: string) => provider.sendStateless(payload),
    }));

    doc.on('update', onUpdate);
    // Capture phase: elements stop a press from bubbling, and React stops the native event with it.
    window.addEventListener('pointerdown', startGesture, true);
    window.addEventListener('pointerup', endGesture, true);
    window.addEventListener('pointercancel', endGesture, true);
    window.addEventListener('blur', endGesture);
    window.addEventListener('beforeunload', onBeforeUnload);
    docRef.current = doc;

    return () => {
      cancelled = true;
      if (pendingFrame !== null) window.cancelAnimationFrame(pendingFrame);
      doc.off('update', onUpdate);
      window.removeEventListener('pointerdown', startGesture, true);
      window.removeEventListener('pointerup', endGesture, true);
      window.removeEventListener('pointercancel', endGesture, true);
      window.removeEventListener('blur', endGesture);
      window.removeEventListener('beforeunload', onBeforeUnload);
      history?.destroy();
      provider.destroy();
      doc.destroy();
      docRef.current = null;
      historyRef.current = null;
      reconnectRef.current = () => undefined;
    };
  }, [boardId, queryClient]);

  return { doc: docRef.current, undo, redo, endStep, retrySave, ...state };
};

import {
  boardsChangedMessageSchema,
  commentsChangedMessageSchema,
  hasWorkspaceRole,
  notificationsChangedMessageSchema,
  type BoardId,
  type WorkspaceId,
  type WorkspaceRole,
} from '@moodynote/shared-types';
import { ApiRequestError } from '../../lib/api-client';

export type Connection = 'connecting' | 'connected' | 'disconnected';

export type RefusalReason = 'unauthorized' | 'forbidden' | 'not-found' | 'unavailable';

export type Transport = {
  hasSynced: boolean;
  connection: Connection;
  // Unacknowledged local changes as the provider counts them, sync handshake included.
  unsynced: number;
  refusal: RefusalReason | null;
  // Null until the server has said, when it let the client in.
  writable: boolean | null;
};

export const INITIAL_TRANSPORT: Transport = {
  hasSynced: false,
  connection: 'connecting',
  unsynced: 0,
  refusal: null,
  writable: null,
};

export type TransportEvent =
  | { type: 'synced' }
  | { type: 'connection'; connection: Connection }
  | { type: 'unsynced'; count: number }
  | { type: 'refused'; reason: RefusalReason }
  | { type: 'authenticated'; writable: boolean };

export const reduceTransport = (transport: Transport, event: TransportEvent): Transport => {
  switch (event.type) {
    case 'synced':
      return transport.hasSynced ? transport : { ...transport, hasSynced: true };
    case 'connection':
      return { ...transport, connection: event.connection };
    case 'unsynced':
      return { ...transport, unsynced: event.count };
    case 'refused':
      return { ...transport, refusal: event.reason };
    case 'authenticated':
      return { ...transport, writable: event.writable };
  }
};

// The retry library rejects a delay below minDelay, and the socket then never reopens.
export const RECONNECT = { delay: 200, minDelay: 200 } as const;

const REFUSAL_ERRORS: Record<RefusalReason, ApiRequestError> = {
  unauthorized: new ApiRequestError(401, {
    code: 'AUTHENTICATION_REQUIRED',
    message: 'The board refused the session',
  }),
  forbidden: new ApiRequestError(403, {
    code: 'WORKSPACE_ROLE_INSUFFICIENT',
    message: 'No access to this board',
  }),
  'not-found': new ApiRequestError(404, { code: 'BOARD_NOT_FOUND', message: 'No such board' }),
  unavailable: new ApiRequestError(503, {
    code: 'INTERNAL_ERROR',
    message: 'The realtime service could not reach the API',
  }),
};

export class OfflineError extends Error {
  constructor() {
    super('Changes are waiting for the connection to come back');
    this.name = 'OfflineError';
  }
}

export type TransportReading = {
  status: 'loading' | 'ready' | 'error';
  error: unknown;
  isSaving: boolean;
  saveError: unknown;
  writable: boolean | null;
};

export const readTransport = ({
  hasSynced,
  connection,
  unsynced,
  refusal,
  writable,
}: Transport): TransportReading => {
  if (refusal !== null) {
    return {
      status: 'error',
      error: REFUSAL_ERRORS[refusal],
      isSaving: false,
      saveError: null,
      writable,
    };
  }
  if (!hasSynced)
    return { status: 'loading', error: null, isSaving: false, saveError: null, writable };

  // The provider never counts down an update the server answered as not applied.
  const hasUnsentChanges = unsynced > 0 && writable !== false;
  const isOnline = connection === 'connected';
  return {
    status: 'ready',
    error: null,
    isSaving: hasUnsentChanges && isOnline,
    saveError: hasUnsentChanges && !isOnline ? new OfflineError() : null,
    writable,
  };
};

export const isReadOnly = (writable: boolean | null, role: WorkspaceRole | null): boolean =>
  writable === null ? role !== null && !hasWorkspaceRole(role, 'editor') : !writable;

export const refusalReasonOf = (reason: string): RefusalReason =>
  reason === 'unauthorized' || reason === 'forbidden' || reason === 'not-found'
    ? reason
    : 'unavailable';

export const boardsChangedIn = (payload: string): WorkspaceId | null => {
  try {
    const parsed = boardsChangedMessageSchema.safeParse(JSON.parse(payload));
    return parsed.success ? parsed.data.workspaceId : null;
  } catch {
    return null;
  }
};

export const commentsChangedOn = (payload: string): BoardId | null => {
  try {
    const parsed = commentsChangedMessageSchema.safeParse(JSON.parse(payload));
    return parsed.success ? parsed.data.boardId : null;
  } catch {
    return null;
  }
};

export const notificationsChangedIn = (payload: string): boolean => {
  try {
    return notificationsChangedMessageSchema.safeParse(JSON.parse(payload)).success;
  } catch {
    return false;
  }
};

import type { Server } from 'node:http';
import { setTimeout as wait } from 'node:timers/promises';
import type { realtimePass } from './realtime-pass';

// Well inside the ten seconds Docker gives a container before it kills it.
const STORE_WINDOW_MS = 3_000;

type Shutdown = {
  realtime: Pick<ReturnType<typeof realtimePass>, 'stop'>;
  internalServer: Server;
  closeApp: () => Promise<void>;
  storeWindowMs?: number;
};

export const shutDownInOrder = async ({
  realtime,
  internalServer,
  closeApp,
  storeWindowMs = STORE_WINDOW_MS,
}: Shutdown): Promise<void> => {
  realtime.stop();
  // The realtime service stores a board when its last socket goes, through the internal port.
  await wait(storeWindowMs);
  await new Promise((resolve) => internalServer.close(resolve));
  await closeApp();
};

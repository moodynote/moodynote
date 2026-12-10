import { useRef, useState } from 'react';

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- each takes its own caller's arguments
type Callbacks = Record<string, (...args: any[]) => unknown>;

// Only the names given on the first render are kept.
export const useSteady = <T extends Callbacks>(callbacks: T): T => {
  const latestCallbacks = useRef(callbacks);
  latestCallbacks.current = callbacks;
  const [steadyCallbacks] = useState(
    () =>
      Object.fromEntries(
        Object.keys(callbacks).map((name) => [
          name,
          (...args: unknown[]) => latestCallbacks.current[name]?.(...args),
        ]),
      ) as T,
  );
  return steadyCallbacks;
};

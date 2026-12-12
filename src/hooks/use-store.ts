// Minimal external-store binding. Subscribes on mount, forces a re-render when the store
// notifies, and returns a snapshot. Deliberately does not use useSyncExternalStore so the
// app does not depend on a specific React minor version.

export type Subscribe = (listener: () => void) => () => void;

export function useStore<T>(subscribe: Subscribe, getSnapshot: () => T): T {
  const [, setVersion] = React.useState(0);

  React.useEffect(() => subscribe(() => setVersion((version) => version + 1)), [subscribe]);

  return getSnapshot();
}

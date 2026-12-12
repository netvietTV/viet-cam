// Data-loading hook: renders loading → data | error, and exposes reload() for retries.

import { errorMessage } from '../lib/api.ts';

export interface LoadState<T> {
  data: T | null;
  error: string;
  loading: boolean;
}

export interface LoadResult<T> extends LoadState<T> {
  reload: () => void;
}

export function useLoad<T>(loader: () => Promise<T>, deps: unknown[] = []): LoadResult<T> {
  const [state, setState] = React.useState<LoadState<T>>({ data: null, error: '', loading: true });
  const [nonce, setNonce] = React.useState(0);

  React.useEffect(() => {
    let alive = true;
    setState((previous) => ({ data: previous.data, error: '', loading: true }));

    loader()
      .then((data) => {
        if (alive) setState({ data, error: '', loading: false });
      })
      .catch((error) => {
        if (alive) setState({ data: null, error: errorMessage(error), loading: false });
      });

    return () => {
      alive = false;
    };
  }, [...deps, nonce]);

  return { ...state, reload: () => setNonce((value) => value + 1) };
}

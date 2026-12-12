// Hash router — mirrors the pre-migration routing table while keeping the file layout of
// a Next.js App Router project (one module per route under src/app/<segment>/page.tsx).
// Deep links must stay hash-based: the app is served as a static shell by the Worker.

export interface RouteInfo {
  /** Raw hash without the leading '#', e.g. "/danh-muc/dien-tu?sort=newest". */
  hash: string;
  /** Path portion, e.g. "/danh-muc/dien-tu". */
  path: string;
  /** Parsed hash query string. */
  query: Record<string, string>;
}

export function parseHash(): RouteInfo {
  const raw = location.hash.replace(/^#/, '') || '/';
  const [path, queryString] = raw.split('?');
  const query: Record<string, string> = {};
  try {
    new URLSearchParams(queryString || '').forEach((value, key) => {
      query[key] = value;
    });
  } catch (_) {
    /* ignore malformed query */
  }
  return { hash: raw, path: path || '/', query };
}

export function useHashRoute(): RouteInfo {
  const [route, setRoute] = React.useState<RouteInfo>(parseHash);

  React.useEffect(() => {
    const onChange = () => setRoute(parseHash());
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);

  return route;
}

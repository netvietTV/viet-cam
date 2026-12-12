// Router theo đường dẫn thật (History API) — URL sạch, không còn dấu "#".
//   /san-pham/gao-st25   thay cho   /#/san-pham/gao-st25
// Link cũ dạng "/..." (đã chia sẻ, mã QR đã in trên túi gạo) vẫn mở được: migrateHashUrl()
// đổi chúng sang đường dẫn mới khi trang tải.

export interface RouteInfo {
  /** Đường dẫn + query, vd. "/danh-muc/gao-dac-san?sort=newest" — dùng làm khoá render. */
  href: string;
  /** Phần đường dẫn, vd. "/danh-muc/gao-dac-san". */
  path: string;
  /** Query đã tách. */
  query: Record<string, string>;
}

const NAVIGATE_EVENT = 'vietcam:navigate';

function parseQuery(search: string): Record<string, string> {
  const query: Record<string, string> = {};
  try {
    new URLSearchParams(search).forEach((value, key) => {
      query[key] = value;
    });
  } catch (_) {
    /* query hỏng → bỏ qua */
  }
  return query;
}

export function currentRoute(): RouteInfo {
  const path = location.pathname.replace(/\/+$/, '') || '/';
  return { href: path + location.search, path, query: parseQuery(location.search) };
}

/** Chuẩn hoá đích: chấp nhận cả "/x", "/x" (cách viết cũ) lẫn "/x". */
export function normalizeTarget(to: string): string {
  let target = String(to || '/');
  if (target.startsWith('/#/')) target = target.slice(2);
  else if (target.startsWith('#/')) target = target.slice(1);
  else if (target === '#' || target === '/#') target = '/';
  return target.startsWith('/') ? target : '/' + target;
}

export function navigate(to: string, options: { replace?: boolean } = {}): void {
  const target = normalizeTarget(to);
  const current = location.pathname + location.search;
  if (target === current) {
    // Bấm lại đúng trang đang xem = tải lại nội dung trang (giữ hành vi của bản cũ).
    window.dispatchEvent(new Event('vietcam:refresh'));
    return;
  }
  if (options.replace) history.replaceState(null, '', target);
  else history.pushState(null, '', target);
  window.dispatchEvent(new Event(NAVIGATE_EVENT));
}

/** Link cũ "/abc?x=1" → "/abc?x=1" (không thêm bước vào lịch sử). */
export function migrateHashUrl(): void {
  if (location.hash.startsWith('#/')) {
    history.replaceState(null, '', normalizeTarget(location.hash));
  }
}

export function subscribeRoute(listener: () => void): () => void {
  window.addEventListener('popstate', listener);
  window.addEventListener(NAVIGATE_EVENT, listener);
  return () => {
    window.removeEventListener('popstate', listener);
    window.removeEventListener(NAVIGATE_EVENT, listener);
  };
}

export function useRoute(): RouteInfo {
  const [route, setRoute] = React.useState<RouteInfo>(currentRoute);
  React.useEffect(() => subscribeRoute(() => setRoute(currentRoute())), []);
  return route;
}

/**
 * Bắt click vào <a href="/..."> để chuyển trang không tải lại.
 * `owns(path)` cho biết đường dẫn có thuộc ứng dụng này không: trang bán hàng và trang
 * quản trị là hai ứng dụng riêng, link sang ứng dụng kia phải tải trang bình thường.
 */
export function interceptLinks(owns: (path: string) => boolean): () => void {
  const onClick = (event: MouseEvent) => {
    if (event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const anchor = (event.target as Element | null)?.closest?.('a');
    if (!anchor) return;
    if (anchor.target && anchor.target !== '_self') return;
    if (anchor.hasAttribute('download')) return;

    const raw = anchor.getAttribute('href') || '';
    if (!raw || raw.startsWith('mailto:') || raw.startsWith('tel:')) return;
    if (raw === '#') return; // link chỉ để gắn onClick
    const legacyHash = raw.startsWith('#/') || raw.startsWith('/#/');
    const url = legacyHash ? new URL(normalizeTarget(raw), location.origin) : new URL(anchor.href);
    if (url.origin !== location.origin) return;
    if (!legacyHash && url.hash && url.pathname === location.pathname && url.search === location.search) return; // neo trong trang
    if (url.pathname.startsWith('/api/') || !owns(url.pathname)) return;

    event.preventDefault();
    navigate(url.pathname + url.search);
  };
  document.addEventListener('click', onClick);
  return () => document.removeEventListener('click', onClick);
}

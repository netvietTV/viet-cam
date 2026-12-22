// Root layout — the shell that used to live in index.html (topbar, header, catnav, footer)
// plus the route outlet that used to be renderRoute() in src/app.js.

import { Header } from '../components/header.tsx';
import { Footer } from '../components/footer.tsx';
import { Toasts } from '../components/toasts.tsx';
import { FloatingDock } from '../components/floating-dock.tsx';
import { LoadingRow } from '../components/loading-row.tsx';
import { ErrorBoundary } from '../components/error-boundary.tsx';
import { RouteView } from './routes.tsx';
import { useRoute, subscribeRoute } from '../lib/router.ts';
import { captureRef, trackRefClick } from '../features/affiliate/ref.ts';
import { getSession, refreshSession } from '../features/auth/store.ts';

export function RootLayout() {
  const route = useRoute();
  const [version, setVersion] = React.useState(0);
  const [booted, setBooted] = React.useState(false);

  // boot(): capture the affiliate ref, then resolve the session before rendering a page
  // (checkout / orders / account gate their UI on it).
  React.useEffect(() => {
    let alive = true;
    captureRef();
    trackRefClick();

    (async () => {
      await refreshSession();
      if (!getSession().loaded) await refreshSession(true);
      if (alive) setBooted(true);
    })();

    return () => {
      alive = false;
    };
  }, []);

  // vietcam:refresh = "re-run the current page" (kept from the previous build so admin/affiliate/
  // account flows behave identically); mỗi lần chuyển trang cũng bắt lại mã giới thiệu ?ref=.
  React.useEffect(() => {
    const onRefresh = () => setVersion((value) => value + 1);
    window.addEventListener('vietcam:refresh', onRefresh);
    const unsubscribe = subscribeRoute(() => {
      captureRef();
      trackRefClick();
    });
    return () => {
      window.removeEventListener('vietcam:refresh', onRefresh);
      unsubscribe();
    };
  }, []);

  React.useEffect(() => {
    window.scrollTo(0, 0);
  }, [route.href, version]);

  const pageKey = route.href + ':' + version;
  // Khu quản trị đã tách thành ứng dụng riêng ở /admin (admin.html), không render ở đây.
  // /bao-hiem là trang poster toàn màn hình (không header/footer) — dùng để chia sẻ và in dán tại cửa hàng.
  // Giấy chứng nhận bảo hiểm cũng toàn màn hình để in khổ A4 gọn gàng.
  const standalone = route.path === '/bao-hiem' || route.path.startsWith('/bao-hiem/giay-chung-nhan/') || route.path.startsWith('/bao-hiem/ban-yeu-cau/');

  return (
    <>
      {standalone ? null : <Header path={route.path} />}
      <main id="app">
        {booted ? (
          <ErrorBoundary key={pageKey}>
            <RouteView route={route} />
          </ErrorBoundary>
        ) : (
          <LoadingRow text="Đang tải Việt Cam…" />
        )}
      </main>
      {standalone ? null : <Footer />}
      {booted ? <FloatingDock path={route.path} /> : null}
      <Toasts />
    </>
  );
}

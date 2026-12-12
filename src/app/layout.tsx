// Root layout — the shell that used to live in index.html (topbar, header, catnav, footer)
// plus the route outlet that used to be renderRoute() in src/app.js.

import { Header } from '../components/header.tsx';
import { Footer } from '../components/footer.tsx';
import { Toasts } from '../components/toasts.tsx';
import { LoadingRow } from '../components/loading-row.tsx';
import { PageError } from '../components/page-error.tsx';
import { RouteView } from './routes.tsx';
import { useHashRoute } from '../hooks/use-hash-route.ts';
import { captureRef, trackRefClick } from '../features/affiliate/ref.ts';
import { getSession, refreshSession } from '../features/auth/store.ts';

class ErrorBoundary extends React.Component {
  constructor(props: any) {
    super(props);
    (this as any).state = { error: null };
  }

  static getDerivedStateFromError(error: any) {
    return { error };
  }

  componentDidCatch(error: any) {
    console.error('[vietcam] render error: ' + String((error && error.message) || error));
  }

  render() {
    const state = (this as any).state;
    if (state && state.error) {
      return <PageError message={(state.error && state.error.message) || 'Vui lòng thử lại.'} />;
    }
    return (this as any).props.children;
  }
}

export function RootLayout() {
  const route = useHashRoute();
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
  // account flows behave identically); hashchange also re-captures the affiliate ref.
  React.useEffect(() => {
    const onRefresh = () => setVersion((value) => value + 1);
    const onHashChange = () => {
      captureRef();
      trackRefClick();
    };
    window.addEventListener('vietcam:refresh', onRefresh);
    window.addEventListener('hashchange', onHashChange);
    return () => {
      window.removeEventListener('vietcam:refresh', onRefresh);
      window.removeEventListener('hashchange', onHashChange);
    };
  }, []);

  React.useEffect(() => {
    window.scrollTo(0, 0);
  }, [route.hash, version]);

  const pageKey = route.hash + ':' + version;
  // Khu quản trị là một ứng dụng riêng (sidebar + topbar của dashboard) nên không bọc
  // header/footer của trang bán hàng.
  const standalone = route.path === '/quan-tri';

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
      <Toasts />
    </>
  );
}

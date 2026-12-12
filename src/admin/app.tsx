// Ứng dụng quản trị (/admin) — tách khỏi trang bán hàng: HTML riêng (admin.html), phiên đăng
// nhập riêng, trang đăng nhập riêng.
//   /admin/login?next=…   → trang đăng nhập
//   /admin                → tổng quan
//   /admin/<phân-hệ>      → san-pham, don-hang, ton-kho…

import { LoadingRow } from '../components/loading-row.tsx';
import { Toasts } from '../components/toasts.tsx';
import { DialogHost } from '../features/admin/ui.tsx';
import { ErrorBoundary } from '../components/error-boundary.tsx';
import { useStore } from '../hooks/use-store.ts';
import { getSession, refreshSession, subscribeSession } from '../features/auth/store.ts';
import { BRAND } from '../lib/brand.ts';
import { navigate, useRoute } from '../lib/router.ts';
import { AdminLogin, safeAdminNext } from './login.tsx';
import { AdminShell } from './shell.tsx';

export function AdminApp() {
  const route = useRoute();
  const session = useStore(subscribeSession, getSession);
  const [booted, setBooted] = React.useState(false);
  const [version, setVersion] = React.useState(0);

  React.useEffect(() => {
    let alive = true;
    refreshSession(true).finally(() => {
      if (alive) setBooted(true);
    });
    const onRefresh = () => setVersion((value) => value + 1);
    window.addEventListener('vietcam:refresh', onRefresh);
    return () => {
      alive = false;
      window.removeEventListener('vietcam:refresh', onRefresh);
    };
  }, []);

  const isLogin = route.path === '/admin/login';
  const authorized = session.loaded && session.isAdmin;

  // Điều hướng theo quyền: chưa đăng nhập → /admin/login; đã đăng nhập mà mở /admin/login → vào trong.
  React.useEffect(() => {
    if (!booted) return;
    if (!isLogin && !authorized) {
      navigate('/admin/login' + (route.path !== '/admin' ? '?next=' + encodeURIComponent(route.href) : ''), {
        replace: true,
      });
    } else if (isLogin && authorized) {
      navigate(safeAdminNext(route.query.next), { replace: true });
    }
  }, [booted, isLogin, authorized, route.href]);

  React.useEffect(() => {
    if (!isLogin) document.title = 'Quản trị — ' + BRAND.name;
    window.scrollTo(0, 0);
  }, [route.href, version, isLogin]);

  let content;
  if (!booted) content = <LoadingRow text="Đang kiểm tra phiên đăng nhập…" />;
  else if (isLogin) content = authorized ? <LoadingRow text="Đang mở trang quản trị…" /> : <AdminLogin next={route.query.next} />;
  else if (!authorized) content = <LoadingRow text="Đang chuyển tới trang đăng nhập…" />;
  else {
    const moduleKey = route.path.split('/')[2] || 'dashboard';
    content = (
      <ErrorBoundary key={route.href + ':' + version}>
        <AdminShell moduleKey={moduleKey} query={route.query} user={session.user} />
      </ErrorBoundary>
    );
  }

  return (
    <>
      {content}
      <Toasts />
      <DialogHost />
    </>
  );
}

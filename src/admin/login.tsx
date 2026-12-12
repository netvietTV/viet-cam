// Trang đăng nhập riêng của khu quản trị (/admin/login) — tách hẳn khỏi đăng nhập của khách.
// Tài khoản không có quyền quản trị bị từ chối ngay tại đây, không vào được dashboard.

import { Icon } from '../components/icon.tsx';
import { BrandMark } from '../components/brand-logo.tsx';
import { login, logout } from '../features/auth/store.ts';
import { BRAND } from '../lib/brand.ts';
import { navigate } from '../lib/router.ts';

/** Chỉ cho quay lại đường dẫn bên trong /admin. */
export function safeAdminNext(next: string | undefined): string {
  if (!next) return '/admin';
  if (next === '/admin' || (next.startsWith('/admin/') && !next.startsWith('/admin/login'))) return next;
  return '/admin';
}

export function AdminLogin({ next }: { next?: string }) {
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [showPassword, setShowPassword] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState('');

  React.useEffect(() => {
    document.title = 'Đăng nhập quản trị — ' + BRAND.name;
  }, []);

  const onSubmit = async (event: any) => {
    event.preventDefault();
    if (busy) return;
    setError('');
    if (!email.trim() || !password) {
      setError('Vui lòng nhập email và mật khẩu.');
      return;
    }
    setBusy(true);
    try {
      const session = await login(email.trim(), password);
      if (!session.isAdmin) {
        logout();
        setError('Tài khoản này không có quyền quản trị.');
        setBusy(false);
        return;
      }
      navigate(safeAdminNext(next), { replace: true });
    } catch (err: any) {
      setError((err && err.message) || 'Đăng nhập không thành công, vui lòng thử lại.');
      setBusy(false);
    }
  };

  return (
    <div className="adm-login">
      <aside className="adm-login-brand">
        <div className="adm-login-brand-top">
          <BrandMark size={44} tile />
          <div>
            <b>{BRAND.name}</b>
            <span>Admin console</span>
          </div>
        </div>
        <div className="adm-login-brand-copy">
          <h2>Quản trị cửa hàng gạo Việt Cam</h2>
          <p>Sản phẩm, tồn kho, đơn hàng, vận chuyển, chương trình bảo hiểm và báo cáo — một nơi duy nhất.</p>
          <ul>
            <li><Icon name="package" size={16} /> Catalogue &amp; tồn kho theo thời gian thực</li>
            <li><Icon name="shopping-cart" size={16} /> Xử lý đơn hàng và vận đơn</li>
            <li><Icon name="shield-check" size={16} /> Cấp &amp; theo dõi suất bảo hiểm</li>
            <li><Icon name="chart-column-increasing" size={16} /> Báo cáo doanh thu, đối soát</li>
          </ul>
        </div>
        <div className="adm-login-brand-foot">© {new Date().getFullYear()} {BRAND.name} · Growing values together</div>
      </aside>

      <main className="adm-login-main">
        <form className="adm-login-card" onSubmit={onSubmit} noValidate>
          <div className="adm-login-mobile-brand">
            <BrandMark size={36} tile />
            <b>{BRAND.name} Admin</b>
          </div>
          <h1>Đăng nhập quản trị</h1>
          <p className="muted">Chỉ dành cho nhân sự vận hành được cấp quyền.</p>

          {error ? (
            <div className="adm-login-error" role="alert">
              <Icon name="circle-alert" size={16} /> {error}
            </div>
          ) : null}

          <label className="adm-login-field">
            <span>Email</span>
            <div className="adm-login-input">
              <Icon name="mail" size={16} />
              <input
                type="email"
                autoComplete="username"
                placeholder="ten@congty.vn"
                value={email}
                onChange={(e: any) => setEmail(e.target.value)}
                autoFocus
              />
            </div>
          </label>

          <label className="adm-login-field">
            <span>Mật khẩu</span>
            <div className="adm-login-input">
              <Icon name="lock" size={16} />
              <input
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                placeholder="••••••••"
                value={password}
                onChange={(e: any) => setPassword(e.target.value)}
              />
              <button
                type="button"
                className="adm-login-eye"
                onClick={() => setShowPassword(!showPassword)}
                aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
              >
                <Icon name={showPassword ? 'eye-off' : 'eye'} size={16} />
              </button>
            </div>
          </label>

          <button className="btn adm-login-submit" type="submit" disabled={busy}>
            {busy ? 'Đang đăng nhập…' : 'Đăng nhập'}
            {busy ? null : <Icon name="arrow-right" size={16} />}
          </button>

          <p className="tiny muted adm-login-help">
            Quên mật khẩu? Liên hệ quản trị viên hệ thống để được cấp lại.
          </p>
          <a className="tiny adm-login-back" href="/">
            <Icon name="arrow-left" size={14} /> Về trang cửa hàng
          </a>
        </form>
      </main>
    </div>
  );
}

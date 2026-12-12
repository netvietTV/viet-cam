import { Icon } from '../../components/icon.tsx';
import { useStore } from '../../hooks/use-store.ts';
import { getSession, login, logout, signup, subscribeSession } from '../../features/auth/store.ts';
import { toast } from '../../features/toast/store.ts';
import { errorMessage } from '../../lib/api.ts';
import { initials, navigate, refreshApp } from '../../lib/format.ts';
import { BrandFull } from '../../components/brand-logo.tsx';
import { BRAND, HOTLINE_HREF } from '../../lib/brand.ts';
import type { PageProps, PublicUser } from '../../types/index.ts';

/** Sau khi đăng nhập/đăng ký: chuyển trang một lần (cùng trang → navigate() tự tải lại nội dung). */
function afterAuth(next: string): void {
  // Chỉ nhận đường dẫn nội bộ của trang bán hàng — không cho ?next= dẫn ra ngoài.
  const target = next && next.startsWith('/') && !next.startsWith('//') ? next : '/tai-khoan';
  navigate(target);
}

function LoginForm({ next, onSwitch }: { next: string; onSwitch: () => void }) {
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [error, setError] = React.useState('');
  const [busy, setBusy] = React.useState(false);

  const submit = async (event: any) => {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      await login(email.trim(), password);
      toast('Đăng nhập thành công', 'ok');
      afterAuth(next);
    } catch (loginError) {
      setError(errorMessage(loginError));
      setBusy(false);
    }
  };

  return (
    <div data-auth-panel="login">
      <form id="login-form" style={{ display: 'grid', gap: 12 }} onSubmit={submit}>
        <div className="field">
          <label htmlFor="login-email">Email</label>
          <input
            className="input"
            id="login-email"
            type="email"
            placeholder="email@example.com"
            autoComplete="email"
            value={email}
            onChange={(event: any) => setEmail(event.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="login-password">Mật khẩu</label>
          <input
            className="input"
            id="login-password"
            type="password"
            placeholder="••••••"
            autoComplete="current-password"
            value={password}
            onChange={(event: any) => setPassword(event.target.value)}
          />
        </div>
        <div className={'form-error' + (error ? '' : ' hide')} id="login-error">
          {error}
        </div>
        <button className="btn btn-block btn-lg" type="submit" disabled={busy}>
          {busy ? 'Đang đăng nhập…' : 'Đăng nhập'}
        </button>
      </form>
      <p className="tiny muted center" style={{ marginTop: 12 }}>
        Chưa có tài khoản?{' '}
        <a
          href="#"
          onClick={(event: any) => {
            event.preventDefault();
            onSwitch();
          }}
          style={{ color: 'var(--blue)', fontWeight: 600 }}
        >
          Đăng ký ngay
        </a>
      </p>
    </div>
  );
}

function SignupForm({ next, onSwitch }: { next: string; onSwitch: () => void }) {
  const [name, setName] = React.useState('');
  const [email, setEmail] = React.useState('');
  const [phone, setPhone] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [error, setError] = React.useState('');
  const [busy, setBusy] = React.useState(false);

  const submit = async (event: any) => {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      await signup({ name: name.trim(), email: email.trim(), phone: phone.trim(), password });
      toast('Tạo tài khoản thành công', 'ok');
      afterAuth(next);
    } catch (signupError) {
      setError(errorMessage(signupError));
      setBusy(false);
    }
  };

  return (
    <div data-auth-panel="signup">
      <form id="signup-form" style={{ display: 'grid', gap: 12 }} onSubmit={submit}>
        <div className="field">
          <label htmlFor="su-name">Họ và tên</label>
          <input
            className="input"
            id="su-name"
            placeholder="Nguyễn Văn A"
            autoComplete="name"
            value={name}
            onChange={(event: any) => setName(event.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="su-email">Email</label>
          <input
            className="input"
            id="su-email"
            type="email"
            placeholder="email@example.com"
            autoComplete="email"
            value={email}
            onChange={(event: any) => setEmail(event.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="su-phone">Số điện thoại</label>
          <input
            className="input"
            id="su-phone"
            placeholder="0912345678"
            inputMode="tel"
            autoComplete="tel"
            value={phone}
            onChange={(event: any) => setPhone(event.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="su-password">Mật khẩu</label>
          <input
            className="input"
            id="su-password"
            type="password"
            placeholder="Tối thiểu 6 ký tự"
            autoComplete="new-password"
            value={password}
            onChange={(event: any) => setPassword(event.target.value)}
          />
        </div>
        <div className={'form-error' + (error ? '' : ' hide')} id="signup-error">
          {error}
        </div>
        <button className="btn btn-block btn-lg" type="submit" disabled={busy}>
          {busy ? 'Đang tạo tài khoản…' : 'Tạo tài khoản'}
        </button>
      </form>
      <p className="tiny muted center" style={{ marginTop: 12 }}>
        Đã có tài khoản?{' '}
        <a
          href="#"
          onClick={(event: any) => {
            event.preventDefault();
            onSwitch();
          }}
          style={{ color: 'var(--blue)', fontWeight: 600 }}
        >
          Đăng nhập
        </a>
      </p>
    </div>
  );
}

function AuthCard({ initialTab, next }: { initialTab: string; next: string }) {
  const [tab, setTab] = React.useState(initialTab === 'signup' ? 'signup' : 'login');

  return (
    <div className="container page">
      <div className="auth-shell">
        <div className="card pad" style={{ display: 'grid', gap: 16 }}>
          <div className="center" style={{ display: 'grid', gap: 6, justifyItems: 'center' }}>
            <BrandFull width={196} />
            <h1 style={{ fontSize: 20 }}>{tab === 'signup' ? 'Tạo tài khoản Việt Cam' : 'Đăng nhập Việt Cam'}</h1>
            <p className="tiny muted">Mua gạo, theo dõi đơn hàng và tham gia chương trình KOC</p>
          </div>

          <div className="tab-switch">
            <button type="button" data-auth-tab="login" className={tab === 'login' ? 'active' : undefined} onClick={() => setTab('login')}>
              Đăng nhập
            </button>
            <button type="button" data-auth-tab="signup" className={tab === 'signup' ? 'active' : undefined} onClick={() => setTab('signup')}>
              Đăng ký
            </button>
          </div>

          <div className={tab === 'login' ? undefined : 'hide'}>
            <LoginForm next={next} onSwitch={() => setTab('signup')} />
          </div>
          <div className={tab === 'signup' ? undefined : 'hide'}>
            <SignupForm next={next} onSwitch={() => setTab('login')} />
          </div>

          <div className="divider-text">hoặc</div>
          <a className="btn btn-ghost btn-block" href="/affiliate">
            <Icon name="users" size={16} /> Tham gia KOC / Cộng tác viên
          </a>
          <p className="tiny muted center">
            Bằng việc tiếp tục, bạn đồng ý với{' '}
            <a href="/trang/dieu-khoan" style={{ color: 'var(--blue)' }}>
              điều khoản sử dụng
            </a>{' '}
            của Việt Cam.
          </p>
        </div>
      </div>
    </div>
  );
}

function AccountPanel({ user }: { user: PublicUser }) {
  const onLogout = () => {
    logout();
    toast('Đã đăng xuất', '');
    navigate('/');
  };

  return (
    <div className="container page">
      <nav className="breadcrumb">
        <a href="/">Trang chủ</a> <span>/</span> <span>Tài khoản</span>
      </nav>
      <div className="checkout-grid">
        <div style={{ display: 'grid', gap: 14 }}>
          <section className="card pad" style={{ display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap' }}>
            <span className="review-avatar" style={{ width: 54, height: 54, fontSize: 19 }}>
              {initials(user.name)}
            </span>
            <div style={{ flex: 1, minWidth: 200 }}>
              <h1 style={{ fontSize: 19 }}>{user.name}</h1>
              <p className="tiny muted">{user.email + (user.phone ? ' · ' + user.phone : '')}</p>
            </div>
            <button className="btn btn-ghost btn-sm" type="button" onClick={onLogout}>
              Đăng xuất
            </button>
          </section>

          <section className="card pad" style={{ display: 'grid', gap: 10 }}>
            <b style={{ fontSize: 15 }}>Mua sắm của tôi</b>
            <div className="grid-3">
              <a className="cat-tile" href="/don-hang">
                <span className="ico" style={{ background: '#fde9e7', color: 'var(--red)' }}>
                  <Icon name="package" size={20} />
                </span>
                <span>Đơn hàng</span>
              </a>
              <a className="cat-tile" href="/gio-hang">
                <span className="ico" style={{ background: 'var(--blue-50)', color: 'var(--blue)' }}>
                  <Icon name="shopping-cart" size={20} />
                </span>
                <span>Giỏ hàng</span>
              </a>
              <a className="cat-tile" href="/affiliate">
                <span className="ico" style={{ background: 'var(--green-50)', color: 'var(--green)' }}>
                  <Icon name="trending-up" size={20} />
                </span>
                <span>KOC / Affiliate</span>
              </a>
            </div>
          </section>

          <section className="card pad" style={{ display: 'grid', gap: 8 }}>
            <b style={{ fontSize: 15 }}>Hỗ trợ</b>
            <p className="tiny muted">
              Hotline <a href={HOTLINE_HREF}>{BRAND.hotline}</a> · Email <a href={'mailto:' + BRAND.email}>{BRAND.email}</a> · Hỗ trợ{' '}
              {BRAND.workHours}
            </p>
            <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
              <a className="btn btn-ghost btn-sm" href="/trang/tro-giup">
                Trung tâm trợ giúp
              </a>
              <a className="btn btn-ghost btn-sm" href="/trang/doi-tra">
                Chính sách đổi trả
              </a>
            </div>
          </section>
        </div>

        <aside style={{ display: 'grid', gap: 14 }}>
          <section className="card pad" style={{ display: 'grid', gap: 10 }}>
            <b style={{ fontSize: 15 }}>Chương trình KOC</b>
            {user.isAffiliate ? (
              <>
                <p className="tiny muted">Mã giới thiệu của bạn</p>
                <div className="refbox">
                  <code>{user.refCode}</code>
                  <a className="btn btn-sm" href="/affiliate">
                    Dashboard
                  </a>
                </div>
                <p className="tiny muted">
                  Hoa hồng hiện tại: <b style={{ color: 'var(--red)' }}>{user.commissionRate + '%'}</b> mỗi đơn hàng.
                </p>
              </>
            ) : (
              <>
                <p className="tiny muted">Chia sẻ link sản phẩm và nhận hoa hồng tới 12% mỗi đơn hàng thành công.</p>
                <a className="btn btn-block" href="/affiliate">
                  Đăng ký ngay
                </a>
              </>
            )}
          </section>

          <section className="card pad" style={{ display: 'grid', gap: 8 }}>
            <b style={{ fontSize: 15 }}>Ưu đãi thành viên</b>
            <ul className="tiny muted" style={{ display: 'grid', gap: 6, lineHeight: 1.6 }}>
              <li>• Freeship cho đơn từ 500.000₫</li>
              <li>• Đổi trả miễn phí trong 30 ngày</li>
              <li>• Ưu tiên xử lý đơn trong Flash Sale</li>
            </ul>
          </section>
        </aside>
      </div>
    </div>
  );
}

export default function AccountPage({ params, query }: PageProps) {
  const session = useStore(subscribeSession, getSession);

  if (session.user) return <AccountPanel user={session.user} />;

  const tab = params.tab === 'signup' ? 'signup' : 'login';
  return <AuthCard initialTab={tab} next={query.next || ''} />;
}

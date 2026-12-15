import { Icon } from '../../components/icon.tsx';
import { useStore } from '../../hooks/use-store.ts';
import { getSession, login, logout, signup, subscribeSession } from '../../features/auth/store.ts';
import { toast } from '../../features/toast/store.ts';
import { errorMessage } from '../../lib/api.ts';
import { initials, navigate, refreshApp } from '../../lib/format.ts';
import { BrandFull } from '../../components/brand-logo.tsx';
import { BRAND, HOTLINE_HREF } from '../../lib/brand.ts';
import { AccountPanel } from './panel.tsx';
import type { PageProps } from '../../types/index.ts';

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
    <div className="container page acc-page">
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
            <a href="/dieu-khoan-su-dung" style={{ color: 'var(--blue)' }}>
              điều khoản sử dụng
            </a>{' '}
            của Việt Cam.
          </p>
        </div>
      </div>
    </div>
  );
}

export default function AccountPage({ params, query }: PageProps) {
  const session = useStore(subscribeSession, getSession);

  if (session.user) return <AccountPanel user={session.user} initialTab={query.muc} />;

  const tab = params.tab === 'signup' ? 'signup' : 'login';
  return <AuthCard initialTab={tab} next={query.next || ''} />;
}

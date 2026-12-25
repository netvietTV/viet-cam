import { Icon } from '../../components/icon.tsx';
import { useStore } from '../../hooks/use-store.ts';
import { getSession, login, logout, signup, subscribeSession } from '../../features/auth/store.ts';
import { toast } from '../../features/toast/store.ts';
import { errorMessage } from '../../lib/api.ts';
import { initials, navigate, refreshApp } from '../../lib/format.ts';
import { BrandMark } from '../../components/brand-logo.tsx';
import { BRAND, HOTLINE_HREF } from '../../lib/brand.ts';
import { AccountPanel } from './panel.tsx';
import type { PageProps } from '../../types/index.ts';

/** Sau khi đăng nhập/đăng ký: chuyển trang một lần (cùng trang → navigate() tự tải lại nội dung). */
function afterAuth(next: string): void {
  // Chỉ nhận đường dẫn nội bộ của trang bán hàng — không cho ?next= dẫn ra ngoài.
  const target = next && next.startsWith('/') && !next.startsWith('//') ? next : '/tai-khoan';
  navigate(target);
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_RE = /^(0|\+84)(3|5|7|8|9)\d{8}$/;

/** Ô mật khẩu có nút hiện/ẩn và cảnh báo Caps Lock. */
function PasswordInput(props: { id: string; value: string; onChange: (v: string) => void; placeholder: string; autoComplete: string; invalid?: boolean }) {
  const [show, setShow] = React.useState(false);
  const [caps, setCaps] = React.useState(false);
  const onKey = (event: any) => setCaps(!!(event.getModifierState && event.getModifierState('CapsLock')));
  return (
    <>
      <div className={'au-pass' + (props.invalid ? ' invalid' : '')}>
        <input
          className="input"
          id={props.id}
          type={show ? 'text' : 'password'}
          placeholder={props.placeholder}
          autoComplete={props.autoComplete}
          value={props.value}
          aria-invalid={props.invalid ? true : undefined}
          onKeyUp={onKey}
          onKeyDown={onKey}
          onChange={(event: any) => props.onChange(event.target.value)}
        />
        <button type="button" className="au-eye" aria-label={show ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'} onClick={() => setShow((v) => !v)}>
          <Icon name={show ? 'eye-off' : 'eye'} size={17} />
        </button>
      </div>
      {caps ? (
        <span className="au-caps">
          <Icon name="triangle-alert" size={13} /> Caps Lock đang bật
        </span>
      ) : null}
    </>
  );
}

/** Mức độ mạnh của mật khẩu — chỉ để gợi ý; điều kiện bắt buộc do server kiểm tra (tối thiểu 8 ký tự). */
function StrengthMeter({ value }: { value: string }) {
  if (!value) return null;
  let score = 0;
  if (value.length >= 8) score++;
  if (value.length >= 12) score++;
  if (/[a-z]/.test(value) && /[A-Z]/.test(value)) score++;
  if (/\d/.test(value)) score++;
  if (/[^A-Za-z0-9]/.test(value)) score++;
  const level = value.length < 8 ? 0 : score <= 2 ? 1 : score <= 3 ? 2 : 3;
  const labels = ['Chưa đủ 8 ký tự', 'Yếu', 'Khá', 'Mạnh'];
  return (
    <div className={'au-meter l' + level}>
      <div>
        <i />
        <i />
        <i />
      </div>
      <span>{labels[level]}</span>
    </div>
  );
}

function FieldError({ text }: { text?: string }) {
  return text ? <span className="au-field-err">{text}</span> : null;
}

function LoginForm({ next, onSwitch }: { next: string; onSwitch: () => void }) {
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [error, setError] = React.useState('');
  const [errs, setErrs] = React.useState<Record<string, string>>({});
  const [busy, setBusy] = React.useState(false);

  const submit = async (event: any) => {
    event.preventDefault();
    setError('');
    const found: Record<string, string> = {};
    if (!EMAIL_RE.test(email.trim())) found.email = 'Vui lòng nhập email hợp lệ';
    if (!password) found.password = 'Vui lòng nhập mật khẩu';
    setErrs(found);
    if (Object.keys(found).length) return;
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
      <form id="login-form" className="au-form" onSubmit={submit} noValidate>
        <div className="field">
          <label htmlFor="login-email">Email</label>
          <input
            className={'input' + (errs.email ? ' invalid' : '')}
            id="login-email"
            type="email"
            placeholder="email@example.com"
            autoComplete="email"
            value={email}
            onChange={(event: any) => setEmail(event.target.value)}
          />
          <FieldError text={errs.email} />
        </div>
        <div className="field">
          <label htmlFor="login-password">Mật khẩu</label>
          <PasswordInput id="login-password" value={password} onChange={setPassword} placeholder="Nhập mật khẩu" autoComplete="current-password" invalid={!!errs.password} />
          <FieldError text={errs.password} />
        </div>
        <div className={'form-error' + (error ? '' : ' hide')} id="login-error">
          {error}
        </div>
        <button className="btn btn-block btn-lg" type="submit" disabled={busy}>
          {busy ? 'Đang đăng nhập…' : 'Đăng nhập'}
        </button>
      </form>
      <p className="au-switch">
        Chưa có tài khoản?{' '}
        <a
          href="#"
          onClick={(event: any) => {
            event.preventDefault();
            onSwitch();
          }}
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
  const [errs, setErrs] = React.useState<Record<string, string>>({});
  const [busy, setBusy] = React.useState(false);

  const submit = async (event: any) => {
    event.preventDefault();
    setError('');
    const found: Record<string, string> = {};
    if (name.trim().length < 2) found.name = 'Vui lòng nhập họ tên (ít nhất 2 ký tự)';
    if (!EMAIL_RE.test(email.trim())) found.email = 'Vui lòng nhập email hợp lệ';
    const tel = phone.replace(/[\s.()-]/g, '');
    if (tel && !PHONE_RE.test(tel)) found.phone = 'Số điện thoại không hợp lệ (10 số, bắt đầu bằng 03/05/07/08/09)';
    if (password.length < 8) found.password = 'Mật khẩu cần tối thiểu 8 ký tự';
    setErrs(found);
    if (Object.keys(found).length) return;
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
      <form id="signup-form" className="au-form" onSubmit={submit} noValidate>
        <div className="field">
          <label htmlFor="su-name">Họ và tên</label>
          <input
            className={'input' + (errs.name ? ' invalid' : '')}
            id="su-name"
            placeholder="Nguyễn Văn A"
            autoComplete="name"
            value={name}
            onChange={(event: any) => setName(event.target.value)}
          />
          <FieldError text={errs.name} />
        </div>
        <div className="au-two">
          <div className="field">
            <label htmlFor="su-email">Email</label>
            <input
              className={'input' + (errs.email ? ' invalid' : '')}
              id="su-email"
              type="email"
              placeholder="email@example.com"
              autoComplete="email"
              value={email}
              onChange={(event: any) => setEmail(event.target.value)}
            />
            <FieldError text={errs.email} />
          </div>
          <div className="field">
            <label htmlFor="su-phone">Số điện thoại</label>
            <input
              className={'input' + (errs.phone ? ' invalid' : '')}
              id="su-phone"
              placeholder="0912345678"
              inputMode="tel"
              autoComplete="tel"
              value={phone}
              onChange={(event: any) => setPhone(event.target.value)}
            />
            <FieldError text={errs.phone} />
          </div>
        </div>
        <div className="field">
          <label htmlFor="su-password">Mật khẩu</label>
          <PasswordInput id="su-password" value={password} onChange={setPassword} placeholder="Tối thiểu 8 ký tự" autoComplete="new-password" invalid={!!errs.password} />
          <StrengthMeter value={password} />
          <FieldError text={errs.password} />
        </div>
        <div className={'form-error' + (error ? '' : ' hide')} id="signup-error">
          {error}
        </div>
        <button className="btn btn-block btn-lg" type="submit" disabled={busy}>
          {busy ? 'Đang tạo tài khoản…' : 'Tạo tài khoản'}
        </button>
      </form>
      <p className="au-switch">
        Đã có tài khoản?{' '}
        <a
          href="#"
          onClick={(event: any) => {
            event.preventDefault();
            onSwitch();
          }}
        >
          Đăng nhập
        </a>
      </p>
    </div>
  );
}

const PERKS: { icon: string; title: string; sub: string }[] = [
  { icon: 'package-search', title: 'Theo dõi đơn hàng', sub: 'Xem trạng thái, lịch sử mua và hoá đơn mọi lúc.' },
  { icon: 'shield-check', title: 'Nhận suất bảo hiểm', sub: 'Mua từ 10kg gạo (gạo tím than: từ 1 túi) được tặng bảo hiểm.' },
  { icon: 'map-pin', title: 'Lưu sổ địa chỉ', sub: 'Đặt lại nhanh, không phải nhập lại thông tin.' },
];

function AuthCard({ initialTab, next }: { initialTab: string; next: string }) {
  const [tab, setTab] = React.useState(initialTab === 'signup' ? 'signup' : 'login');

  return (
    <div className="container page">
      <div className="au-shell">
        <aside className="au-aside">
          <a href="/" className="au-logo" aria-label="Trang chủ Việt Cam">
            <BrandMark size={40} tile />
            <span>
              <b>VIỆT CAM</b>
              <small>Gạo ngon mỗi nhà</small>
            </span>
          </a>
          <h2>{tab === 'signup' ? 'Trở thành khách hàng thân thiết' : 'Chào mừng anh/chị quay lại'}</h2>
          <p>Mua gạo, theo dõi đơn hàng và tham gia chương trình KOC cùng Việt Cam.</p>
          <ul className="au-perks">
            {PERKS.map((p) => (
              <li key={p.title}>
                <span>
                  <Icon name={p.icon} size={18} />
                </span>
                <div>
                  <b>{p.title}</b>
                  <small>{p.sub}</small>
                </div>
              </li>
            ))}
          </ul>
          <a className="au-hotline" href={HOTLINE_HREF}>
            <Icon name="phone" size={15} /> Cần hỗ trợ? {BRAND.hotline}
          </a>
        </aside>

        <div className="au-main">
          <h1>{tab === 'signup' ? 'Tạo tài khoản Việt Cam' : 'Đăng nhập Việt Cam'}</h1>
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
          <p className="au-legal">
            <Icon name="lock" size={12} /> Thông tin được mã hoá và bảo mật. Bằng việc tiếp tục, bạn đồng ý với{' '}
            <a href="/dieu-khoan-su-dung">điều khoản sử dụng</a> của Việt Cam.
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

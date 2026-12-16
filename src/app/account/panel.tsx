// Trang Tài khoản của khách (GĐ2): Tổng quan · Hồ sơ · Sổ địa chỉ · Bảo mật. Dữ liệu từ /api/account/*
// và /api/auth/sessions — không có dữ liệu giả. Trang nằm sau đăng nhập, đã chặn index (robots.txt).

import { Icon } from '../../components/icon.tsx';
import { LoadingRow } from '../../components/loading-row.tsx';
import { PageError } from '../../components/page-error.tsx';
import { useLoad } from '../../hooks/use-load.ts';
import { logout, patchSessionUser } from '../../features/auth/store.ts';
import { toast } from '../../features/toast/store.ts';
import { errorMessage } from '../../lib/api.ts';
import { formatDate, initials, navigate } from '../../lib/format.ts';
import { money } from '../../lib/money.ts';
import { AvatarEditor, UserAvatar } from '../../components/avatar.tsx';
import { BRAND, HOTLINE_HREF } from '../../lib/brand.ts';
import { PROVINCES } from '../../constants/index.ts';
import {
  addAddress,
  changePassword,
  deleteAddress,
  fetchProfile,
  saveProfile,
  setDefaultAddress,
  updateAddress,
} from '../../services/account.ts';
import { fetchMySessions, revokeMySession, revokeOtherSessions } from '../../services/auth.ts';
import { fetchMyApplications } from '../../services/partners.ts';
import type { MyApplications } from '../../services/partners.ts';
import { fetchMyCredit } from '../../services/credit.ts';
import type { MyCredit } from '../../services/credit.ts';
import type { Address, AddressInput, ProfileResponse } from '../../services/account.ts';
import type { SessionInfo } from '../../services/auth.ts';
import type { PublicUser } from '../../types/index.ts';
import { InsuranceSection, KocSection, OrdersSection, QuotesSection } from './sections.tsx';

type Tab = 'tong-quan' | 'don-hang' | 'bao-gia' | 'bao-hiem' | 'koc' | 'ho-so' | 'dia-chi' | 'bao-mat';
const TABS: Array<{ key: Tab; label: string; icon: string }> = [
  { key: 'tong-quan', label: 'Tổng quan', icon: 'layout-dashboard' },
  { key: 'don-hang', label: 'Đơn hàng của tôi', icon: 'package' },
  { key: 'bao-gia', label: 'Báo giá của tôi', icon: 'file-text' },
  { key: 'bao-hiem', label: 'Bảo hiểm của tôi', icon: 'shield-plus' },
  { key: 'koc', label: 'KOC / Cộng tác viên', icon: 'users' },
  { key: 'ho-so', label: 'Hồ sơ', icon: 'user-round' },
  { key: 'dia-chi', label: 'Sổ địa chỉ', icon: 'map-pin' },
  { key: 'bao-mat', label: 'Bảo mật & thiết bị', icon: 'shield-check' },
];

function onLogout() {
  logout();
  toast('Đã đăng xuất', '');
  navigate('/');
}

// ------------------------------------------------------------------ Tổng quan

/** Hồ sơ hợp tác (khách sỉ / đại lý / NPP) gần nhất của tài khoản — chi tiết và form ở /dang-ky-dai-ly. */
function PartnerCard() {
  const [data, setData] = React.useState<MyApplications | null>(null);
  React.useEffect(() => {
    let alive = true;
    fetchMyApplications().then((d) => alive && setData(d)).catch(() => null);
    return () => { alive = false; };
  }, []);
  if (!data) return null;
  const latest = data.applications[0];
  return (
    <section className="card pad acc-card">
      <header className="acc-card-head">
        <h2>Hợp tác kinh doanh</h2>
        <a className="btn btn-ghost btn-sm" href="/dang-ky-dai-ly">{latest ? 'Xem hồ sơ' : 'Đăng ký hợp tác'}</a>
      </header>
      {data.partnerRoles.length ? (
        <p className="acc-address">Tài khoản đang có quyền <b>{data.partnerRoles.map((r) => r.label).join(', ')}</b>.</p>
      ) : null}
      {latest ? (
        <p className="acc-address">
          Hồ sơ <b>{latest.code}</b> · {latest.approvedTypeLabel || latest.requestedTypeLabel} ·{' '}
          <span className={'pa-badge pa-badge-' + latest.status}>{latest.statusLabel}</span>
          {latest.reviewNote && latest.status !== 'pending' ? <><br /><span className="tiny muted">Ghi chú: {latest.reviewNote}</span></> : null}
        </p>
      ) : (
        <p className="tiny muted">Có cửa hàng, bếp ăn hoặc muốn phân phối gạo Việt Cam? Gửi hồ sơ để trở thành khách mua sỉ, đại lý hoặc nhà phân phối.</p>
      )}
    </section>
  );
}

/** Chính sách mua hàng công nợ (đã duyệt) và hồ sơ gần nhất — chi tiết và form ở /dang-ky-cong-no. */
function CreditCard() {
  const [data, setData] = React.useState<MyCredit | null>(null);
  React.useEffect(() => {
    let alive = true;
    fetchMyCredit().then((d) => alive && setData(d)).catch(() => null);
    return () => { alive = false; };
  }, []);
  if (!data) return null;
  const latest = data.applications[0];
  const profile = data.profile;
  return (
    <section className="card pad acc-card" id="acc-credit">
      <header className="acc-card-head">
        <h2>Mua hàng công nợ</h2>
        <a className="btn btn-ghost btn-sm" href="/dang-ky-cong-no">{profile ? 'Xem công nợ' : latest ? 'Xem hồ sơ' : 'Đăng ký'}</a>
      </header>
      {profile ? (
        <p className="acc-address">
          Hạn mức <b>{money(profile.creditLimit)}</b> · thanh toán trong <b>{profile.termDays} ngày</b> ·{' '}
          <span className={'pa-badge pa-badge-' + (profile.status === 'active' ? 'approved' : 'rejected')}>{profile.statusLabel}</span>
        </p>
      ) : null}
      {profile && data.ledger ? (
        <p className="acc-address" id="acc-credit-ledger">
          Đang nợ <b>{money(data.ledger.outstanding)}</b> · còn lại <b>{money(data.ledger.available)}</b>
          {data.ledger.overdueCount > 0 ? (
            <><br /><span className="cr-warn-inline">{'Có ' + data.ledger.overdueCount + ' khoản quá hạn (' + money(data.ledger.overdue) + ') — vui lòng thanh toán để tiếp tục đặt hàng công nợ.'}</span></>
          ) : null}
        </p>
      ) : null}
      {latest ? (
        <p className="acc-address">
          Hồ sơ <b>{latest.code}</b> ·{' '}
          <span className={'pa-badge cr-badge-' + latest.status}>{latest.statusLabel}</span>
          {latest.status === 'needs_info' ? <><br /><span className="tiny">Việt Cam đề nghị bổ sung: {latest.reviewNote}</span></> : null}
        </p>
      ) : (
        <p className="tiny muted">Khách sỉ, đại lý, nhà phân phối hoặc doanh nghiệp có nhu cầu mua hàng theo công nợ có thể gửi hồ sơ để Việt Cam xét duyệt.</p>
      )}
    </section>
  );
}

function Overview({ user, data, go }: { user: PublicUser; data: ProfileResponse; go: (tab: Tab) => void }) {
  const { profile, stats, addresses } = data;
  const fallbackAddress = addresses.find((a) => a.isDefault);
  return (
    <div className="acc-stack">
      <div className="acc-stats">
        <div className="acc-stat">
          <i className="acc-stat-ico red"><Icon name="package" size={18} /></i>
          <span>Đơn hàng</span>
          <b>{stats.orders}</b>
          <button type="button" className="link-btn acc-stat-link" onClick={() => go('don-hang')}>Xem lịch sử mua hàng →</button>
        </div>
        <div className="acc-stat">
          <i className="acc-stat-ico green"><Icon name="wallet" size={18} /></i>
          <span>Tổng chi tiêu</span>
          <b>{money(stats.spend)}</b>
          <small>{stats.lastOrder ? 'Đơn gần nhất ' + formatDate(stats.lastOrder) : 'Chưa có đơn hàng'}</small>
        </div>
        <div className="acc-stat">
          <i className="acc-stat-ico blue"><Icon name="badge-check" size={18} /></i>
          <span>Loại tài khoản</span>
          <b className="acc-stat-text">{profile.typeLabel}</b>
          <small>Thành viên từ {formatDate(profile.createdAt)}</small>
        </div>
      </div>

      <section className="card pad acc-card">
        <header className="acc-card-head">
          <h2>Thông tin giao hàng mặc định</h2>
          <button className="btn btn-ghost btn-sm" type="button" onClick={() => go('dia-chi')}>Quản lý sổ địa chỉ</button>
        </header>
        {fallbackAddress ? (
          <p className="acc-address">
            <b>{fallbackAddress.recipient}</b> · {fallbackAddress.phone}
            <br />
            {fallbackAddress.fullText}
          </p>
        ) : (
          <p className="tiny muted">Bạn chưa lưu địa chỉ nào. Lưu sẵn để thanh toán nhanh hơn ở lần mua sau.</p>
        )}
      </section>

      <PartnerCard />
      <CreditCard />

      <div className="acc-two">
        <section className="card pad acc-card">
          <h2>Chương trình KOC</h2>
          {user.isAffiliate ? (
            <>
              <p className="tiny muted">Mã giới thiệu của bạn</p>
              <div className="refbox">
                <code>{user.refCode}</code>
                <a className="btn btn-sm" href="/affiliate">Dashboard</a>
              </div>
              <p className="tiny muted">
                Hoa hồng hiện tại: <b style={{ color: 'var(--red)' }}>{user.commissionRate + '%'}</b> mỗi đơn hàng.
              </p>
            </>
          ) : (
            <>
              <p className="tiny muted">Chia sẻ link sản phẩm và nhận hoa hồng cho mỗi đơn hàng thành công.</p>
              <a className="btn btn-sm" href="/affiliate">Tìm hiểu chương trình</a>
            </>
          )}
        </section>
        <section className="card pad acc-card">
          <h2>Hỗ trợ</h2>
          <p className="tiny muted">
            Hotline <a href={HOTLINE_HREF}>{BRAND.hotline}</a> · Email <a href={'mailto:' + BRAND.email}>{BRAND.email}</a>
            <br />
            {BRAND.workHours}
          </p>
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <a className="btn btn-ghost btn-sm" href="/tro-giup">Trung tâm trợ giúp</a>
            <a className="btn btn-ghost btn-sm" href="/chinh-sach-doi-tra">Chính sách đổi trả</a>
          </div>
        </section>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ Hồ sơ

function ProfileForm({ data, onSaved }: { data: ProfileResponse; onSaved: (next: ProfileResponse) => void }) {
  const p = data.profile;
  const [form, setForm] = React.useState({
    name: p.name,
    phone: p.phone,
    customerType: p.customerType,
    companyName: p.companyName,
    taxCode: p.taxCode,
  });
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState('');
  const field = (key: keyof typeof form) => ({
    value: form[key],
    onChange: (event: any) => setForm((current) => ({ ...current, [key]: event.target.value })),
  });
  const approved = ['wholesale', 'agent', 'distributor'].includes(p.type);

  const submit = async (event: any) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      const next = await saveProfile(form);
      patchSessionUser({ name: next.profile.name, phone: next.profile.phone });
      onSaved(next);
      toast('Đã lưu hồ sơ', 'ok');
    } catch (saveError) {
      setError(errorMessage(saveError));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className="card pad acc-card acc-form" onSubmit={submit} noValidate>
      <header className="acc-card-head">
        <h2>Hồ sơ của tôi</h2>
        <span className={'chip ' + (approved ? 'chip-green' : 'chip-blue')}>{p.typeLabel}</span>
      </header>

      <div className="field">
        <span className="label-text">Bạn mua hàng với tư cách</span>
        <div className="acc-type" role="radiogroup" aria-label="Loại khách hàng">
          {([['individual', 'Cá nhân', 'Mua cho gia đình, cá nhân'], ['business', 'Doanh nghiệp', 'Cần hoá đơn công ty']] as const).map(
            ([value, title, hint]) => (
              <label key={value} className={'acc-type-opt' + (form.customerType === value ? ' on' : '')}>
                <input
                  type="radio"
                  name="customerType"
                  value={value}
                  checked={form.customerType === value}
                  onChange={() => setForm((current) => ({ ...current, customerType: value }))}
                />
                <span>
                  <b>{title}</b>
                  <small>{hint}</small>
                </span>
              </label>
            ),
          )}
        </div>
      </div>

      <div className="grid-2">
        <div className="field">
          <label htmlFor="pf-name">Họ và tên</label>
          <input className="input" id="pf-name" autoComplete="name" maxLength={80} {...field('name')} />
        </div>
        <div className="field">
          <label htmlFor="pf-phone">Số điện thoại</label>
          <input className="input" id="pf-phone" type="tel" autoComplete="tel" inputMode="tel" maxLength={15} {...field('phone')} />
        </div>
      </div>
      <div className="field">
        <label htmlFor="pf-email">Email đăng nhập</label>
        <input className="input" id="pf-email" value={p.email} disabled />
        <span className="hint">Email là tên đăng nhập nên không đổi tại đây. Cần đổi, vui lòng liên hệ hotline.</span>
      </div>

      {form.customerType === 'business' ? (
        <div className="grid-2">
          <div className="field">
            <label htmlFor="pf-company">Tên doanh nghiệp</label>
            <input className="input" id="pf-company" autoComplete="organization" maxLength={160} {...field('companyName')} />
          </div>
          <div className="field">
            <label htmlFor="pf-tax">Mã số thuế</label>
            <input className="input" id="pf-tax" inputMode="numeric" maxLength={14} placeholder="10 số" {...field('taxCode')} />
          </div>
        </div>
      ) : (
        <div className="field">
          <label htmlFor="pf-tax">Mã số thuế cá nhân <span className="muted">(nếu có)</span></label>
          <input className="input" id="pf-tax" inputMode="numeric" maxLength={14} {...field('taxCode')} />
        </div>
      )}

      {!approved ? (
        <p className="acc-note">
          <Icon name="info" size={15} />
          <span>
            Muốn trở thành <b>khách mua sỉ, đại lý hoặc nhà phân phối</b>? Tài khoản chỉ được nâng cấp sau khi Việt Cam duyệt hồ sơ —{' '}
            <a href="/dang-ky-dai-ly">gửi hồ sơ đăng ký hợp tác</a> hoặc gọi <a href={HOTLINE_HREF}>{BRAND.hotline}</a>.
          </span>
        </p>
      ) : null}

      {error ? <div className="form-error">{error}</div> : null}
      <div>
        <button className="btn" type="submit" disabled={saving}>{saving ? 'Đang lưu…' : 'Lưu hồ sơ'}</button>
      </div>
    </form>
  );
}

// ------------------------------------------------------------------ Sổ địa chỉ

const EMPTY_ADDRESS: AddressInput = { label: '', recipient: '', phone: '', province: '', district: '', ward: '', detail: '', isDefault: false };

function AddressForm({ initial, onCancel, onSaved, first }: {
  initial: Address | null;
  first: boolean;
  onCancel: () => void;
  onSaved: (addresses: Address[]) => void;
}) {
  const [form, setForm] = React.useState<AddressInput>(() =>
    initial
      ? { label: initial.label, recipient: initial.recipient, phone: initial.phone, province: initial.province, district: initial.district, ward: initial.ward, detail: initial.detail, isDefault: initial.isDefault }
      : { ...EMPTY_ADDRESS, isDefault: first },
  );
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState('');
  const field = (key: keyof AddressInput) => ({
    value: form[key] as string,
    onChange: (event: any) => setForm((current) => ({ ...current, [key]: event.target.value })),
  });

  const submit = async (event: any) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      const result = initial ? await updateAddress(initial.id, form) : await addAddress(form);
      toast(initial ? 'Đã cập nhật địa chỉ' : 'Đã thêm địa chỉ', 'ok');
      onSaved(result.addresses);
    } catch (saveError) {
      setError(errorMessage(saveError));
      setSaving(false);
    }
  };

  return (
    <form className="card pad acc-card acc-form" onSubmit={submit} noValidate id="address-form">
      <h2>{initial ? 'Sửa địa chỉ' : 'Thêm địa chỉ mới'}</h2>
      <div className="grid-2">
        <div className="field">
          <label htmlFor="ad-recipient">Người nhận</label>
          <input className="input" id="ad-recipient" autoComplete="name" maxLength={80} {...field('recipient')} />
        </div>
        <div className="field">
          <label htmlFor="ad-phone">Số điện thoại</label>
          <input className="input" id="ad-phone" type="tel" inputMode="tel" autoComplete="tel" maxLength={15} {...field('phone')} />
        </div>
      </div>
      <div className="grid-3 acc-grid-3">
        <div className="field">
          <label htmlFor="ad-province">Tỉnh / Thành phố</label>
          <input className="input" id="ad-province" list="acc-province-list" {...field('province')} />
          <datalist id="acc-province-list">
            {PROVINCES.map((province) => <option value={province} key={province}></option>)}
          </datalist>
        </div>
        <div className="field">
          <label htmlFor="ad-district">Quận / Huyện</label>
          <input className="input" id="ad-district" {...field('district')} />
        </div>
        <div className="field">
          <label htmlFor="ad-ward">Phường / Xã</label>
          <input className="input" id="ad-ward" {...field('ward')} />
        </div>
      </div>
      <div className="field">
        <label htmlFor="ad-detail">Số nhà, tên đường</label>
        <input className="input" id="ad-detail" autoComplete="street-address" maxLength={200} {...field('detail')} />
      </div>
      <div className="acc-form-foot">
        <div className="acc-chips" role="group" aria-label="Loại địa chỉ">
          {['Nhà riêng', 'Công ty', 'Cửa hàng'].map((label) => (
            <button
              key={label}
              type="button"
              className={'acc-chip' + (form.label === label ? ' on' : '')}
              onClick={() => setForm((current) => ({ ...current, label: current.label === label ? '' : label }))}
            >
              {label}
            </button>
          ))}
        </div>
        <label className="acc-check">
          <input
            type="checkbox"
            checked={form.isDefault}
            disabled={first || (!!initial && initial.isDefault)}
            onChange={(event: any) => setForm((current) => ({ ...current, isDefault: event.target.checked }))}
          />
          Đặt làm địa chỉ mặc định
        </label>
      </div>
      {error ? <div className="form-error">{error}</div> : null}
      <div className="row" style={{ gap: 8 }}>
        <button className="btn" type="submit" disabled={saving}>{saving ? 'Đang lưu…' : 'Lưu địa chỉ'}</button>
        <button className="btn btn-ghost" type="button" onClick={onCancel}>Huỷ</button>
      </div>
    </form>
  );
}

function AddressBook({ addresses, onChange }: { addresses: Address[]; onChange: (next: Address[]) => void }) {
  const [editing, setEditing] = React.useState<Address | 'new' | null>(addresses.length ? null : 'new');
  const [busy, setBusy] = React.useState('');
  const [confirming, setConfirming] = React.useState('');

  const act = async (id: string, task: () => Promise<{ addresses: Address[] }>, message: string) => {
    setBusy(id);
    try {
      const result = await task();
      onChange(result.addresses);
      toast(message, 'ok');
    } catch (actError) {
      toast(errorMessage(actError), 'err');
    } finally {
      setBusy('');
    }
  };

  if (editing) {
    return (
      <AddressForm
        initial={editing === 'new' ? null : editing}
        first={!addresses.length}
        onCancel={() => setEditing(null)}
        onSaved={(next) => {
          onChange(next);
          setEditing(null);
        }}
      />
    );
  }

  return (
    <section className="card pad acc-card">
      <header className="acc-card-head">
        <h2>Sổ địa chỉ <span className="muted tiny">({addresses.length}/10)</span></h2>
        {addresses.length < 10 ? (
          <button className="btn btn-sm" type="button" id="add-address" onClick={() => setEditing('new')}>
            <Icon name="plus" size={14} /> Thêm địa chỉ
          </button>
        ) : null}
      </header>
      {!addresses.length ? <p className="tiny muted">Chưa có địa chỉ nào.</p> : null}
      <ul className="acc-addresses">
        {addresses.map((address) => (
          <li key={address.id} className={address.isDefault ? 'is-default' : ''}>
            <div>
              <p>
                <b>{address.recipient}</b> · {address.phone}
                {address.label ? <span className="chip chip-blue" style={{ marginLeft: 8 }}>{address.label}</span> : null}
                {address.isDefault ? <span className="chip chip-green" style={{ marginLeft: 6 }}>Mặc định</span> : null}
              </p>
              <p className="tiny muted">{address.fullText}</p>
            </div>
            <div className="acc-address-actions">
              <button className="btn btn-ghost btn-sm" type="button" disabled={busy === address.id} onClick={() => setEditing(address)}>Sửa</button>
              {!address.isDefault ? (
                <button className="btn btn-ghost btn-sm" type="button" disabled={busy === address.id} onClick={() => act(address.id, () => setDefaultAddress(address.id), 'Đã đặt làm mặc định')}>
                  Đặt mặc định
                </button>
              ) : null}
              {confirming === address.id ? (
                <>
                  <button
                    className="btn btn-sm acc-danger"
                    type="button"
                    disabled={busy === address.id}
                    onClick={() => { setConfirming(''); act(address.id, () => deleteAddress(address.id), 'Đã xoá địa chỉ'); }}
                  >
                    Xác nhận xoá
                  </button>
                  <button className="btn btn-ghost btn-sm" type="button" onClick={() => setConfirming('')}>Không</button>
                </>
              ) : (
                <button className="btn btn-ghost btn-sm" type="button" disabled={busy === address.id} onClick={() => setConfirming(address.id)}>
                  Xoá
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

// ------------------------------------------------------------------ Bảo mật

function PasswordForm() {
  const [form, setForm] = React.useState({ current: '', next: '', confirm: '' });
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState('');

  const submit = async (event: any) => {
    event.preventDefault();
    setError('');
    if (form.next.length < 8) return setError('Mật khẩu mới cần ít nhất 8 ký tự');
    if (form.next !== form.confirm) return setError('Nhập lại mật khẩu mới chưa khớp');
    setSaving(true);
    try {
      const result = await changePassword(form.current, form.next);
      setForm({ current: '', next: '', confirm: '' });
      toast(
        'Đã đổi mật khẩu' + (result.revokedSessions ? ' · đăng xuất ' + result.revokedSessions + ' thiết bị khác' : ''),
        'ok',
      );
    } catch (saveError) {
      setError(errorMessage(saveError));
    } finally {
      setSaving(false);
    }
  };

  const field = (key: keyof typeof form, id: string, label: string, auto: string) => (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input
        className="input"
        id={id}
        type="password"
        autoComplete={auto}
        value={form[key]}
        onChange={(event: any) => setForm((current) => ({ ...current, [key]: event.target.value }))}
      />
    </div>
  );

  return (
    <form className="card pad acc-card acc-form" onSubmit={submit} noValidate>
      <h2>Đổi mật khẩu</h2>
      {field('current', 'pw-current', 'Mật khẩu hiện tại', 'current-password')}
      <div className="grid-2">
        {field('next', 'pw-next', 'Mật khẩu mới (ít nhất 8 ký tự)', 'new-password')}
        {field('confirm', 'pw-confirm', 'Nhập lại mật khẩu mới', 'new-password')}
      </div>
      <p className="tiny muted">Sau khi đổi, các thiết bị khác sẽ bị đăng xuất. Thiết bị này vẫn giữ đăng nhập.</p>
      {error ? <div className="form-error">{error}</div> : null}
      <div>
        <button className="btn" type="submit" disabled={saving}>{saving ? 'Đang lưu…' : 'Đổi mật khẩu'}</button>
      </div>
    </form>
  );
}

function deviceIcon(device: string): string {
  return /iphone|android|mobile/i.test(device) ? 'smartphone' : /ipad|tablet/i.test(device) ? 'tablet' : 'monitor';
}

function Devices() {
  const { data, error, loading, reload } = useLoad<{ sessions: SessionInfo[] }>(() => fetchMySessions(), []);
  const [busy, setBusy] = React.useState('');

  const revoke = async (session: SessionInfo) => {
    setBusy(session.id);
    try {
      const result = await revokeMySession(session.id);
      if (result.current) {
        onLogout();
        return;
      }
      toast('Đã đăng xuất thiết bị', 'ok');
      reload();
    } catch (revokeError) {
      toast(errorMessage(revokeError), 'err');
    } finally {
      setBusy('');
    }
  };

  const revokeOthers = async () => {
    setBusy('others');
    try {
      const result = await revokeOtherSessions();
      toast('Đã đăng xuất ' + result.revoked + ' thiết bị khác', 'ok');
      reload();
    } catch (revokeError) {
      toast(errorMessage(revokeError), 'err');
    } finally {
      setBusy('');
    }
  };

  const shop = data ? data.sessions.filter((s) => s.audience === 'shop') : [];
  return (
    <section className="card pad acc-card">
      <header className="acc-card-head">
        <h2>Thiết bị đang đăng nhập</h2>
        {shop.length > 1 ? (
          <button className="btn btn-ghost btn-sm" type="button" id="revoke-others" disabled={busy === 'others'} onClick={revokeOthers}>
            Đăng xuất các thiết bị khác
          </button>
        ) : null}
      </header>
      {loading && !data ? <LoadingRow text="Đang tải…" /> : null}
      {error ? <p className="form-error">{error}</p> : null}
      <ul className="acc-devices">
        {shop.map((session) => (
          <li key={session.id}>
            <span className="acc-device-ico"><Icon name={deviceIcon(session.device)} size={18} /></span>
            <div>
              <b>{session.device || 'Thiết bị không xác định'}</b>
              {session.current ? <span className="chip chip-green" style={{ marginLeft: 8 }}>Thiết bị này</span> : null}
              <p className="tiny muted">
                Hoạt động {formatDate(session.lastUsedAt || session.createdAt, true)} · đăng nhập {formatDate(session.createdAt)}
              </p>
            </div>
            <button className="btn btn-ghost btn-sm" type="button" disabled={busy === session.id} onClick={() => revoke(session)}>
              Đăng xuất
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

// ------------------------------------------------------------------ Khung trang

function readTab(value: string | undefined): Tab {
  return TABS.some((t) => t.key === value) ? (value as Tab) : 'tong-quan';
}

export function AccountPanel({ user, initialTab }: { user: PublicUser; initialTab?: string }) {
  const [tab, setTab] = React.useState<Tab>(readTab(initialTab));
  const { data, error, loading, reload } = useLoad<ProfileResponse>(() => fetchProfile(), []);
  const [local, setLocal] = React.useState<ProfileResponse | null>(null);
  const [editAvatar, setEditAvatar] = React.useState(false);
  React.useEffect(() => { if (data) setLocal(data); }, [data]);

  const go = (next: Tab) => {
    setTab(next);
    const url = next === 'tong-quan' ? '/tai-khoan' : '/tai-khoan?muc=' + next;
    window.history.replaceState(window.history.state, '', url);
    window.scrollTo({ top: 0 });
  };

  const view = local || data;
  const current = TABS.find((t) => t.key === tab) || TABS[0];

  return (
    <div className="container page">
      <nav className="breadcrumb" aria-label="Breadcrumb">
        <a href="/">Trang chủ</a> <span>/</span> <a href="/tai-khoan">Tài khoản</a>
        {tab !== 'tong-quan' ? <><span>/</span> <span>{current.label}</span></> : null}
      </nav>
      <section className="acc-hero">
        <button type="button" className="acc-avatar-btn" id="acc-avatar" onClick={() => setEditAvatar(true)} aria-label="Đổi ảnh đại diện">
          <UserAvatar user={user} size={64} />
          <span className="acc-avatar-cam"><Icon name="camera" size={12} /></span>
        </button>
        <div className="acc-hero-text">
          <span className="acc-hero-kicker">Tài khoản Việt Cam</span>
          <h1>{'Xin chào, ' + user.name}</h1>
          <p>
            {user.email}
            {view ? <span className="acc-hero-chip">{view.profile.typeLabel}</span> : null}
          </p>
        </div>
        <div className="acc-hero-cta">
          <a className="btn btn-gold btn-sm" href="/danh-muc/all"><Icon name="shopping-bag" size={15} /> Mua gạo</a>
          <button className="btn btn-ghost-light btn-sm" type="button" onClick={() => go('don-hang')}><Icon name="package" size={15} /> Đơn hàng</button>
        </div>
      </section>
      <div className="acc-layout">
        <aside className="acc-side">
          <nav className="acc-nav card" aria-label="Mục tài khoản">
            <span className="acc-nav-group">Mua sắm</span>
            <button type="button" className={'acc-nav-item' + (tab === 'tong-quan' ? ' on' : '')} aria-current={tab === 'tong-quan' ? 'page' : undefined} onClick={() => go('tong-quan')}>
              <Icon name="layout-dashboard" size={17} /> Tổng quan
            </button>
            <button type="button" className={'acc-nav-item' + (tab === 'don-hang' ? ' on' : '')} aria-current={tab === 'don-hang' ? 'page' : undefined} onClick={() => go('don-hang')}>
              <Icon name="package" size={17} /> Đơn hàng của tôi
            </button>
            <button type="button" className={'acc-nav-item' + (tab === 'bao-gia' ? ' on' : '')} aria-current={tab === 'bao-gia' ? 'page' : undefined} onClick={() => go('bao-gia')}>
              <Icon name="file-text" size={17} /> Báo giá của tôi
            </button>
            <button type="button" className={'acc-nav-item' + (tab === 'dia-chi' ? ' on' : '')} aria-current={tab === 'dia-chi' ? 'page' : undefined} onClick={() => go('dia-chi')}>
              <Icon name="map-pin" size={17} /> Sổ địa chỉ
            </button>
            <span className="acc-nav-group">Chương trình</span>
            <button type="button" className={'acc-nav-item' + (tab === 'koc' ? ' on' : '')} aria-current={tab === 'koc' ? 'page' : undefined} onClick={() => go('koc')}>
              <Icon name="users" size={17} /> KOC / Cộng tác viên
            </button>
            <button type="button" className={'acc-nav-item' + (tab === 'bao-hiem' ? ' on' : '')} aria-current={tab === 'bao-hiem' ? 'page' : undefined} onClick={() => go('bao-hiem')}>
              <Icon name="shield-plus" size={17} /> Bảo hiểm của tôi
            </button>
            <span className="acc-nav-group">Tài khoản &amp; bảo mật</span>
            <button type="button" className={'acc-nav-item' + (tab === 'ho-so' ? ' on' : '')} aria-current={tab === 'ho-so' ? 'page' : undefined} onClick={() => go('ho-so')}>
              <Icon name="user-round" size={17} /> Hồ sơ
            </button>
            <button type="button" className={'acc-nav-item' + (tab === 'bao-mat' ? ' on' : '')} aria-current={tab === 'bao-mat' ? 'page' : undefined} onClick={() => go('bao-mat')}>
              <Icon name="shield-check" size={17} /> Bảo mật &amp; thiết bị
            </button>
            <button className="acc-nav-item acc-logout" type="button" onClick={onLogout}><Icon name="log-out" size={17} /> Đăng xuất</button>
          </nav>
          <div className="acc-help">
            <Icon name="headset" size={22} />
            <b>Cần hỗ trợ?</b>
            <span>{BRAND.workHours}</span>
            <a href={HOTLINE_HREF}><Icon name="phone" size={14} /> {BRAND.hotline}</a>
          </div>
        </aside>

        <main className="acc-main">
          {loading && !view ? <LoadingRow text="Đang tải tài khoản…" /> : null}
          {error && !view ? <PageError message={error} /> : null}
          {view ? (
            tab === 'tong-quan' ? (
              <Overview user={user} data={view} go={go} />
            ) : tab === 'don-hang' ? (
              <OrdersSection />
            ) : tab === 'bao-gia' ? (
              <QuotesSection />
            ) : tab === 'bao-hiem' ? (
              <InsuranceSection />
            ) : tab === 'koc' ? (
              <KocSection />
            ) : tab === 'ho-so' ? (
              <ProfileForm data={view} onSaved={setLocal} />
            ) : tab === 'dia-chi' ? (
              <AddressBook addresses={view.addresses} onChange={(addresses) => setLocal({ ...view, addresses })} />
            ) : (
              <div className="acc-stack">
                <PasswordForm />
                <Devices />
              </div>
            )
          ) : null}
        </main>
      </div>
      {editAvatar ? <AvatarEditor user={user} onClose={() => setEditAvatar(false)} /> : null}
    </div>
  );
}

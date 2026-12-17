// Trang Đăng ký đối tác (/dang-ky-dai-ly): giới thiệu 3 hình thức hợp tác + form hồ sơ.
// Hồ sơ gắn với tài khoản đang đăng nhập; chỉ khi Việt Cam DUYỆT, tài khoản đó mới được cấp vai trò
// khách mua sỉ / đại lý / nhà phân phối (server/routes/admin/partners.js). Trang này không hứa hẹn
// chiết khấu, hạn mức hay công nợ — các chính sách đó được trao đổi và duyệt riêng.
// Lần tải đầu server dựng sẵn HTML cho Google (server/seo.js · partnerPage).

import { Icon } from '../../components/icon.tsx';
import { CreditInsuranceBand } from '../../components/credit-insurance.tsx';
import { useStore } from '../../hooks/use-store.ts';
import { getSession, subscribeSession } from '../../features/auth/store.ts';
import { toast } from '../../features/toast/store.ts';
import { errorMessage } from '../../lib/api.ts';
import { BRAND, HOTLINE_HREF } from '../../lib/brand.ts';
import { formatDate } from '../../lib/format.ts';
import { setSeo } from '../../lib/seo.ts';
import { PROVINCES } from '../../constants/index.ts';
import { fetchProfile } from '../../services/account.ts';
import {
  PARTNER_OPTIONS,
  cancelApplication,
  fetchMyApplications,
  submitApplication,
} from '../../services/partners.ts';
import type { ApplicationInput, MyApplications, PartnerApplication, PartnerType } from '../../services/partners.ts';
import type { PageProps } from '../../types/index.ts';

const PATH = '/dang-ky-dai-ly';

const STEPS = [
  { icon: 'user-plus', title: 'Đăng nhập tài khoản', text: 'Hồ sơ được gắn với tài khoản Việt Cam của bạn để theo dõi kết quả.' },
  { icon: 'file-text', title: 'Gửi hồ sơ', text: 'Điền thông tin cửa hàng, khu vực kinh doanh và nhu cầu nhập hàng.' },
  { icon: 'phone-call', title: 'Việt Cam liên hệ', text: 'Bộ phận kinh doanh xem xét hồ sơ và liên hệ để trao đổi chính sách hợp tác.' },
  { icon: 'badge-check', title: 'Nhận kết quả', text: 'Kết quả duyệt hiển thị ngay trong tài khoản và trên trang này.' },
];

function emptyForm(type: PartnerType): ApplicationInput {
  return {
    requestedType: type, legalName: '', storeName: '', representative: '', phone: '', email: '',
    businessAddress: '', province: '', taxCode: '', businessArea: '', demand: '', monthlyKg: '', note: '',
  };
}

function StatusCard({ app, onCancel, busy }: { app: PartnerApplication; onCancel: () => void; busy: boolean }) {
  const tone = app.status === 'approved' ? 'ok' : app.status === 'pending' ? 'wait' : 'off';
  return (
    <div className={'pa-status pa-status-' + tone} role="status">
      <div className="pa-status-head">
        <Icon name={app.status === 'approved' ? 'badge-check' : app.status === 'pending' ? 'hourglass' : 'circle-alert'} size={22} />
        <div>
          <b>{'Hồ sơ ' + app.code + ' · ' + app.statusLabel}</b>
          <small>
            {(app.approvedTypeLabel || app.requestedTypeLabel) + ' · gửi ngày ' + formatDate(app.createdAt)}
            {app.reviewedAt ? ' · xử lý ngày ' + formatDate(app.reviewedAt) : ''}
          </small>
        </div>
      </div>
      {app.status === 'pending' ? (
        <p>Việt Cam đang xem xét hồ sơ và sẽ liên hệ qua số {app.phone}. Bạn có thể rút hồ sơ nếu muốn sửa thông tin và gửi lại.</p>
      ) : null}
      {app.status === 'approved' ? (
        <p>Tài khoản của bạn đã được cấp quyền <b>{app.approvedTypeLabel}</b>. Chính sách giá và điều kiện hợp tác sẽ được bộ phận kinh doanh trao đổi trực tiếp.</p>
      ) : null}
      {app.reviewNote && app.status !== 'pending' ? <p className="pa-review"><b>Ghi chú từ Việt Cam:</b> {app.reviewNote}</p> : null}
      {app.status === 'pending' ? (
        <button type="button" className="btn btn-outline btn-sm" onClick={onCancel} disabled={busy}>
          {busy ? 'Đang rút…' : 'Rút hồ sơ'}
        </button>
      ) : null}
    </div>
  );
}

function ApplicationForm({ initial, roles, onDone }: { initial: ApplicationInput; roles: PartnerType[]; onDone: (app: PartnerApplication) => void }) {
  const [form, setForm] = React.useState<ApplicationInput>(initial);
  const [error, setError] = React.useState('');
  const [saving, setSaving] = React.useState(false);
  const field = (key: keyof ApplicationInput) => ({
    value: form[key],
    onChange: (e: any) => setForm({ ...form, [key]: e.target.value }),
  });

  const submit = async (event: Event) => {
    event.preventDefault();
    setError('');
    setSaving(true);
    try {
      const res = await submitApplication(form);
      toast('Đã gửi hồ sơ ' + res.application.code, 'ok');
      onDone(res.application);
    } catch (submitError) {
      setError(errorMessage(submitError));
      setSaving(false);
    }
  };

  return (
    <form className="card pad acc-form pa-form" onSubmit={submit} noValidate aria-labelledby="pa-form-h">
      <h2 id="pa-form-h">Hồ sơ đăng ký hợp tác</h2>
      <fieldset className="pa-types">
        <legend className="label-text">Hình thức hợp tác</legend>
        {PARTNER_OPTIONS.map((opt) => {
          const owned = roles.includes(opt.key);
          return (
            <label key={opt.key} className={'acc-type-opt' + (form.requestedType === opt.key ? ' on' : '') + (owned ? ' is-owned' : '')}>
              <input
                type="radio"
                name="requestedType"
                value={opt.key}
                checked={form.requestedType === opt.key}
                disabled={owned}
                onChange={() => setForm({ ...form, requestedType: opt.key })}
              />
              <span>
                <b>{opt.label}{owned ? ' · đã có' : ''}</b>
                <small>{opt.hint}</small>
              </span>
            </label>
          );
        })}
      </fieldset>

      <div className="grid-2">
        <div className="field">
          <label htmlFor="pa-legal">Tên cá nhân / doanh nghiệp *</label>
          <input className="input" id="pa-legal" autoComplete="organization" maxLength={160} required {...field('legalName')} />
        </div>
        <div className="field">
          <label htmlFor="pa-store">Tên cửa hàng *</label>
          <input className="input" id="pa-store" maxLength={160} required {...field('storeName')} />
        </div>
        <div className="field">
          <label htmlFor="pa-rep">Người đại diện *</label>
          <input className="input" id="pa-rep" autoComplete="name" maxLength={80} required {...field('representative')} />
        </div>
        <div className="field">
          <label htmlFor="pa-tax">Mã số thuế</label>
          <input className="input" id="pa-tax" inputMode="numeric" maxLength={14} placeholder="Nếu có" {...field('taxCode')} />
        </div>
        <div className="field">
          <label htmlFor="pa-phone">Số điện thoại *</label>
          <input className="input" id="pa-phone" type="tel" inputMode="tel" autoComplete="tel" maxLength={15} required {...field('phone')} />
        </div>
        <div className="field">
          <label htmlFor="pa-email">Email *</label>
          <input className="input" id="pa-email" type="email" autoComplete="email" maxLength={160} required {...field('email')} />
        </div>
      </div>
      <div className="field">
        <label htmlFor="pa-address">Địa chỉ kinh doanh *</label>
        <input className="input" id="pa-address" autoComplete="street-address" maxLength={240} required placeholder="Số nhà, đường, phường/xã" {...field('businessAddress')} />
      </div>
      <div className="grid-2">
        <div className="field">
          <label htmlFor="pa-province">Tỉnh / Thành phố *</label>
          <select className="input" id="pa-province" required {...field('province')}>
            <option value="">Chọn tỉnh / thành phố</option>
            {PROVINCES.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="pa-area">Khu vực kinh doanh *</label>
          <input className="input" id="pa-area" maxLength={240} required placeholder="VD: Quận 12, Hóc Môn" {...field('businessArea')} />
        </div>
      </div>
      <div className="field">
        <label htmlFor="pa-demand">Nhu cầu nhập hàng *</label>
        <textarea className="input" id="pa-demand" rows={4} maxLength={1500} required
          placeholder="Loại gạo quan tâm, quy cách túi, tần suất nhập, kênh bán hiện tại…" {...field('demand')} />
      </div>
      <div className="grid-2">
        <div className="field">
          <label htmlFor="pa-kg">Sản lượng dự kiến (kg / tháng)</label>
          <input className="input" id="pa-kg" type="number" min={0} step={1} inputMode="numeric" {...field('monthlyKg')} />
        </div>
        <div className="field">
          <label htmlFor="pa-note">Ghi chú thêm</label>
          <input className="input" id="pa-note" maxLength={1000} {...field('note')} />
        </div>
      </div>
      {error ? <p className="field-error" role="alert">{error}</p> : null}
      <div className="acc-form-foot">
        <small className="muted">Việt Cam chỉ dùng thông tin này để xét duyệt và liên hệ hợp tác.</small>
        <button className="btn" type="submit" disabled={saving}>
          {saving ? 'Đang gửi…' : 'Gửi hồ sơ'}
        </button>
      </div>
    </form>
  );
}

function ApplyArea() {
  const session = useStore(subscribeSession, getSession);
  const user = session.user;
  const [mine, setMine] = React.useState<MyApplications | null>(null);
  const [initial, setInitial] = React.useState<ApplicationInput | null>(null);
  const [error, setError] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [showForm, setShowForm] = React.useState(false);

  React.useEffect(() => {
    if (!user) return;
    let alive = true;
    Promise.all([fetchMyApplications(), fetchProfile().catch(() => null)])
      .then(([apps, profile]) => {
        if (!alive) return;
        setMine(apps);
        const owned = apps.partnerRoles.map((r) => r.key);
        const type = (['agent', 'wholesale', 'distributor'] as PartnerType[]).find((t) => !owned.includes(t)) || 'agent';
        const base = emptyForm(type);
        if (profile) {
          const p = profile.profile;
          base.legalName = p.companyName || p.name || '';
          base.representative = p.name || '';
          base.phone = p.phone || '';
          base.email = p.email || '';
          base.taxCode = p.taxCode || '';
          const addr = profile.addresses.find((a) => a.isDefault);
          if (addr) {
            base.businessAddress = [addr.detail, addr.ward, addr.district].filter(Boolean).join(', ');
            if (PROVINCES.includes(addr.province)) base.province = addr.province;
          }
        }
        setInitial(base);
      })
      .catch((loadError) => alive && setError(errorMessage(loadError)));
    return () => { alive = false; };
  }, [user && user.id]);

  if (!session.loaded) return <div className="card pad pa-cta"><div className="spinner" /></div>;
  if (!user) {
    return (
      <div className="card pad pa-cta">
        <Icon name="lock-keyhole" size={28} />
        <h2>Đăng nhập để gửi hồ sơ</h2>
        <p>Hồ sơ được gắn với tài khoản Việt Cam để bạn theo dõi kết quả duyệt. Chưa có tài khoản? Tạo miễn phí trong 1 phút.</p>
        <div className="dl-actions">
          <a className="btn" href={'/dang-nhap?next=' + encodeURIComponent(PATH)}>Đăng nhập</a>
          <a className="btn btn-outline" href={'/dang-ky?next=' + encodeURIComponent(PATH)}>Tạo tài khoản</a>
        </div>
      </div>
    );
  }
  if (error) return <div className="card pad pa-cta"><p className="field-error">{error}</p></div>;
  if (!mine || !initial) return <div className="card pad pa-cta"><div className="spinner" /></div>;

  const latest = mine.applications[0];
  const pending = mine.applications.find((a) => a.status === 'pending');
  const owned = mine.partnerRoles.map((r) => r.key);
  const allOwned = owned.length >= 3;

  const cancel = async () => {
    if (!pending) return;
    setBusy(true);
    try {
      setMine(await cancelApplication(pending.id));
      toast('Đã rút hồ sơ ' + pending.code, '');
    } catch (cancelError) {
      toast(errorMessage(cancelError), 'err');
    }
    setBusy(false);
  };

  const formVisible = !pending && !allOwned && (showForm || !latest || latest.status !== 'approved');

  return (
    <div className="pa-apply">
      {owned.length ? (
        <p className="acc-note">
          <Icon name="badge-check" size={16} />
          <span>Tài khoản đang có quyền: <b>{mine.partnerRoles.map((r) => r.label).join(', ')}</b>.</span>
        </p>
      ) : null}
      {latest ? <StatusCard app={pending || latest} onCancel={cancel} busy={busy} /> : null}
      {!pending && !allOwned && latest && latest.status === 'approved' && !showForm ? (
        <button type="button" className="btn btn-outline" onClick={() => setShowForm(true)}>Đăng ký thêm hình thức khác</button>
      ) : null}
      {formVisible ? (
        <ApplicationForm
          initial={initial}
          roles={owned}
          onDone={(app) => setMine({ ...mine, applications: [app, ...mine.applications] })}
        />
      ) : null}
    </div>
  );
}

export default function PartnerPage(_props: PageProps) {
  React.useEffect(() => {
    setSeo({
      title: 'Đăng ký đại lý, nhà phân phối gạo Việt Cam | Việt Cam',
      description: 'Đăng ký trở thành khách mua sỉ, đại lý hoặc nhà phân phối gạo Việt Cam (ST25, Nàng Hoa 9, Tím Than). Gửi hồ sơ trực tuyến, Việt Cam liên hệ trao đổi chính sách hợp tác.',
      image: '/images/dai-ly-dang-ky.jpg',
      path: PATH,
    });
  }, []);

  return (
    <div className="ip pa-page">
      <header className="ip-hero ip-hero-dai-ly dl-art dl-art-pallet">
        <img className="ip-hero-img" src="/images/dai-ly-dang-ky.jpg" alt="Hợp tác phân phối gạo Việt Cam" width={2400} height={760} fetchPriority="high" />
        <div className="ip-hero-shade" />
        <div className="container ip-hero-inner">
          <nav className="ip-crumbs" aria-label="Breadcrumb">
            <a href="/">Trang chủ</a>
            <Icon name="chevron-right" size={13} />
            <a href="/dai-ly">Đại lý</a>
            <Icon name="chevron-right" size={13} />
            <span aria-current="page">Đăng ký hợp tác</span>
          </nav>
          <span className="ip-kicker">Hợp tác cùng Việt Cam</span>
          <h1>Đăng ký đại lý, nhà phân phối gạo Việt Cam</h1>
          <p className="ip-lead">
            Dành cho cửa hàng, bếp ăn, đại lý và nhà phân phối muốn kinh doanh gạo Việt Cam. Gửi hồ sơ trực tuyến — Việt Cam xem xét và liên hệ trao đổi chính sách hợp tác.
          </p>
        </div>
      </header>

      <div className="container pa-body">
        <CreditInsuranceBand id="pa-insurance" />
        <section aria-labelledby="pa-types-h">
          <h2 id="pa-types-h" className="pa-h2">Ba hình thức hợp tác</h2>
          <div className="pa-type-grid">
            {PARTNER_OPTIONS.map((opt) => (
              <article key={opt.key} className="pa-type-card">
                <Icon name={opt.key === 'wholesale' ? 'package' : opt.key === 'agent' ? 'store' : 'truck'} size={26} />
                <h3>{opt.label}</h3>
                <p>{opt.hint}.</p>
              </article>
            ))}
          </div>
        </section>

        <section aria-labelledby="pa-steps-h">
          <h2 id="pa-steps-h" className="pa-h2">Quy trình đăng ký</h2>
          <ol className="pa-steps">
            {STEPS.map((step, i) => (
              <li key={step.title}>
                <span className="pa-step-num">{i + 1}</span>
                <div>
                  <h3>{step.title}</h3>
                  <p>{step.text}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section className="pa-grid" aria-label="Gửi hồ sơ">
          <ApplyArea />
          <aside className="pa-aside">
            <div className="card pad">
              <h2 className="pa-h3">Cần tư vấn trước?</h2>
              <p>Gọi bộ phận kinh doanh Việt Cam để được giải đáp về sản phẩm và hình thức hợp tác.</p>
              <a className="btn btn-block" href={HOTLINE_HREF}><Icon name="phone" size={15} /> {'Gọi ' + BRAND.hotline}</a>
            </div>
            <div className="card pad">
              <h2 className="pa-h3">Lưu ý</h2>
              <ul className="pa-notes">
                <li>Mỗi tài khoản chỉ có một hồ sơ chờ duyệt tại một thời điểm.</li>
                <li>Quyền đối tác chỉ được cấp sau khi Việt Cam duyệt hồ sơ.</li>
                <li>Giá sỉ, chiết khấu và điều kiện thanh toán được trao đổi và xác nhận riêng.</li>
              </ul>
              <a className="pa-link" href="/dai-ly">Xem hệ thống đại lý hiện có →</a>
            </div>
          </aside>
        </section>
      </div>
    </div>
  );
}

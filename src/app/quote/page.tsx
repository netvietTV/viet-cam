// Yêu cầu báo giá (GĐ4 mục 3B):
//   /yeu-cau-bao-gia   trang giới thiệu + form gửi yêu cầu (server/seo.js · quoteRequestPage dựng sẵn cho Google)
//                      ?sp=<mã SP>&sl=<số túi> điền sẵn 1 sản phẩm · ?tu=gio-hang lấy từ giỏ hàng
//   /bao-gia           báo giá của tôi (noindex)
//   /bao-gia/:code     chi tiết: đồng ý → tạo đơn hàng, từ chối, huỷ yêu cầu (noindex)
// Khách chỉ gửi sản phẩm, số lượng, địa điểm giao và ghi chú — đơn giá do Việt Cam lập.

import { DatePicker } from '../../components/date-picker.tsx';
import { Icon } from '../../components/icon.tsx';
import { PickList } from '../../components/pick-list.tsx';
import { CreditInsuranceBand } from '../../components/credit-insurance.tsx';
import { EmptyState } from '../../components/empty-state.tsx';
import { LoadingRow } from '../../components/loading-row.tsx';
import { useStore } from '../../hooks/use-store.ts';
import { WholesaleSection } from '../../features/pricing/wholesale.tsx';
import { getSession, subscribeSession } from '../../features/auth/store.ts';
import { getCart } from '../../features/cart/store.ts';
import { toast } from '../../features/toast/store.ts';
import { errorMessage } from '../../lib/api.ts';
import { BRAND, HOTLINE_HREF } from '../../lib/brand.ts';
import { formatDate } from '../../lib/format.ts';
import { money } from '../../lib/money.ts';
import { navigate } from '../../lib/router.ts';
import { setSeo } from '../../lib/seo.ts';
import { CREDIT_PAY_OPTION, PAY_HINTS, PROVINCES } from '../../constants/index.ts';
import { payOptionsFor, useBankTransfer } from '../../lib/payment-methods.ts';
import { fetchMyCredit } from '../../services/credit.ts';
import type { CreditLedger } from '../../services/credit.ts';
import { fetchProducts } from '../../services/catalog.ts';
import { fetchProfile } from '../../services/account.ts';
import type { Address } from '../../services/account.ts';
import {
  QUOTE_TONES, acceptQuotation, cancelQuotation, createQuotation, declineQuotation, fetchMyQuotations, fetchQuotation,
} from '../../services/quotations.ts';
import type { QuoteRequestInput, Quotation } from '../../services/quotations.ts';
import type { PageProps, Product } from '../../types/index.ts';

const PATH = '/yeu-cau-bao-gia';
const MAX_QTY = 9999;
const MAX_LINES = 30;

const STEPS = [
  { icon: 'shopping-basket', title: 'Chọn sản phẩm, số lượng', text: 'Chọn các loại gạo cần mua và số túi dự kiến.' },
  { icon: 'map-pin', title: 'Nhập nơi giao hàng', text: 'Cho biết địa điểm nhận, ngày cần hàng và yêu cầu riêng.' },
  { icon: 'file-text', title: 'Việt Cam lập báo giá', text: 'Bộ phận kinh doanh gửi đơn giá, chiết khấu, phí vận chuyển và thời hạn hiệu lực.' },
  { icon: 'badge-check', title: 'Xác nhận đặt hàng', text: 'Đồng ý báo giá ngay trong tài khoản — đơn hàng được tạo đúng theo báo giá.' },
];

interface Line { id: string; name: string; thumb: string; weightKg: number | null; qty: number }

const todayVn = () => new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
const kgText = (kg: number) => kg.toLocaleString('vi-VN', { maximumFractionDigits: 1 }) + ' kg';

function statusChip(q: Quotation) {
  return <span className={'qt-chip qt-chip-' + QUOTE_TONES[q.status]}>{q.statusLabel}</span>;
}

function LoginGate({ next, title, text }: { next: string; title: string; text: string }) {
  return (
    <div className="card pad pa-cta">
      <Icon name="lock-keyhole" size={28} />
      <h2>{title}</h2>
      <p>{text}</p>
      <div className="dl-actions">
        <a className="btn" href={'/dang-nhap?next=' + encodeURIComponent(next)}>Đăng nhập</a>
        <a className="btn btn-outline" href={'/dang-ky?next=' + encodeURIComponent(next)}>Tạo tài khoản</a>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ form gửi yêu cầu
function RequestForm({ query }: { query: Record<string, string> }) {
  const [products, setProducts] = React.useState<Product[] | null>(null);
  const [addresses, setAddresses] = React.useState<Address[]>([]);
  const [lines, setLines] = React.useState<Line[]>([]);
  const [pick, setPick] = React.useState('');
  const [form, setForm] = React.useState({
    contactName: '', phone: '', email: '', companyName: '', taxCode: '',
    province: '', district: '', ward: '', detail: '', desiredDate: '', note: '',
  });
  const [addressId, setAddressId] = React.useState('');
  const [error, setError] = React.useState('');
  const [loadError, setLoadError] = React.useState('');
  const [saving, setSaving] = React.useState(false);

  const toLine = (p: { id: string; name: string; thumb: string; weightKg?: number | null }, qty: number): Line => ({
    id: p.id, name: p.name, thumb: p.thumb, weightKg: p.weightKg || null, qty: Math.max(1, Math.min(MAX_QTY, Math.floor(qty) || 1)),
  });

  React.useEffect(() => {
    let alive = true;
    Promise.all([fetchProducts({ page: 1, pageSize: 40, sort: 'popular' }), fetchProfile().catch(() => null)])
      .then(([list, profile]) => {
        if (!alive) return;
        const items = list.items || [];
        setProducts(items);
        const byId = new Map(items.map((p) => [p.id, p]));
        // Điền sẵn từ trang sản phẩm (?sp=&sl=) hoặc giỏ hàng (?tu=gio-hang).
        const initial: Line[] = [];
        if (query.tu === 'gio-hang') {
          for (const c of getCart()) {
            const p = byId.get(c.id);
            initial.push(toLine({ id: c.id, name: c.name, thumb: c.thumb, weightKg: p ? p.weightKg : null }, c.qty));
          }
        } else if (query.sp && byId.get(query.sp)) {
          initial.push(toLine(byId.get(query.sp) as Product, Number(query.sl) || 1));
        }
        setLines(initial.slice(0, MAX_LINES));
        if (profile) {
          const p = profile.profile;
          const addr = profile.addresses.find((a) => a.isDefault) || profile.addresses[0];
          setAddresses(profile.addresses);
          setForm((f) => ({
            ...f,
            contactName: p.name || '', phone: p.phone || '', email: p.email || '', companyName: p.companyName || '', taxCode: p.taxCode || '',
            ...(addr ? { province: addr.province, district: addr.district, ward: addr.ward, detail: addr.detail } : {}),
          }));
          if (addr) setAddressId(addr.id);
        }
      })
      .catch((e) => alive && setLoadError(errorMessage(e)));
    return () => { alive = false; };
  }, []);

  if (loadError) return <div className="card pad"><p className="field-error">{loadError}</p></div>;
  if (!products) return <div className="card pad"><LoadingRow text="Đang tải sản phẩm…" /></div>;

  const field = (key: keyof typeof form) => ({
    value: form[key],
    onChange: (e: any) => {
      setForm({ ...form, [key]: e.target.value });
      if (key === 'province' || key === 'district' || key === 'ward' || key === 'detail') setAddressId('');
    },
  });
  const setQty = (id: string, value: string) => {
    const n = Math.max(1, Math.min(MAX_QTY, Math.floor(Number(value)) || 1));
    setLines(lines.map((l) => (l.id === id ? { ...l, qty: n } : l)));
  };
  // Chọn trong danh sách là thêm luôn (không cần bấm thêm nút): trước đây khách chọn xong
  // tưởng đã có sản phẩm, bấm gửi thì bị báo chưa chọn.
  const add = (id: string) => {
    const p = products.find((x) => x.id === id);
    setPick('');
    if (!p || lines.some((l) => l.id === p.id)) return;
    setLines([...lines, toLine(p, 1)]);
    setError('');
  };
  const totalKg = lines.reduce((sum, l) => sum + (l.weightKg ? l.weightKg * l.qty : 0), 0);
  const totalBags = lines.reduce((sum, l) => sum + l.qty, 0);
  const available = products.filter((p) => !lines.some((l) => l.id === p.id));

  const submit = async (event: Event) => {
    event.preventDefault();
    setError('');
    if (!lines.length) {
      setError('Vui lòng chọn ít nhất một sản phẩm cần báo giá.');
      const el = document.getElementById('qt-pick');
      if (el) { el.scrollIntoView({ block: 'center', behavior: 'smooth' }); (el as HTMLElement).focus(); }
      return;
    }
    setSaving(true);
    const input: QuoteRequestInput = { ...form, items: lines.map((l) => ({ id: l.id, qty: l.qty })) };
    try {
      const res = await createQuotation(input);
      toast('Đã gửi yêu cầu báo giá ' + res.quotation.code, 'ok');
      navigate('/bao-gia/' + encodeURIComponent(res.quotation.code));
    } catch (submitError) {
      setError(errorMessage(submitError));
      setSaving(false);
    }
  };

  return (
    <form className="card pad acc-form qt-form" onSubmit={submit} noValidate aria-labelledby="qt-form-h">
      <h2 id="qt-form-h">Thông tin yêu cầu báo giá</h2>

      <fieldset className="qt-fs">
        <legend>1. Sản phẩm và số lượng</legend>
        {lines.length ? (
          <ul className="qt-lines" id="qt-lines">
            {lines.map((l) => (
              <li key={l.id} className="qt-line">
                <img src={l.thumb} alt="" width={48} height={48} loading="lazy" />
                <div className="qt-line-name">
                  <b>{l.name}</b>
                  <small>{l.weightKg ? 'Túi ' + kgText(l.weightKg) + ' · ' + kgText(l.weightKg * l.qty) : ''}</small>
                </div>
                <label className="qt-qty">
                  <span className="qt-sr">{'Số túi ' + l.name}</span>
                  <input className="input" type="number" min={1} max={MAX_QTY} step={1} inputMode="numeric" value={l.qty}
                    onChange={(e: any) => setQty(l.id, e.target.value)} />
                  <span>túi</span>
                </label>
                <button type="button" className="qt-remove" aria-label={'Bỏ ' + l.name} onClick={() => setLines(lines.filter((x) => x.id !== l.id))}>
                  <Icon name="x" size={16} />
                </button>
              </li>
            ))}
          </ul>
        ) : <p className="muted qt-empty">Chưa có sản phẩm nào. Chọn sản phẩm ở ô bên dưới, sản phẩm sẽ được thêm vào danh sách.</p>}
        {lines.length < MAX_LINES && available.length ? (
          <div className="qt-add">
            <PickList
              id="qt-pick" label="Chọn sản phẩm" hideLabel value={pick} onChange={add}
              placeholder={lines.length ? '+ Thêm sản phẩm khác' : 'Chọn sản phẩm cần báo giá'}
              options={available.map((p) => ({ value: p.id, label: p.name, thumb: p.thumb, note: p.weightKg ? 'Túi ' + kgText(p.weightKg) : '' }))}
            />
          </div>
        ) : null}
        {query.tu !== 'gio-hang' && getCart().length ? (
          <button type="button" className="qt-link" onClick={() => {
            const byId = new Map(products.map((p) => [p.id, p]));
            setLines(getCart().slice(0, MAX_LINES).map((c) => toLine({ id: c.id, name: c.name, thumb: c.thumb, weightKg: (byId.get(c.id) || {} as any).weightKg }, c.qty)));
          }}>
            <Icon name="shopping-cart" size={14} /> Lấy sản phẩm từ giỏ hàng ({getCart().length})
          </button>
        ) : null}
        {lines.length ? <p className="qt-sum">Tổng: <b>{totalBags.toLocaleString('vi-VN')} túi</b>{totalKg ? ' · khoảng ' + kgText(totalKg) : ''}</p> : null}
      </fieldset>

      <fieldset className="qt-fs">
        <legend>2. Người liên hệ</legend>
        <div className="grid-2">
          <div className="field">
            <label htmlFor="qt-name">Họ tên *</label>
            <input className="input" id="qt-name" autoComplete="name" maxLength={80} required {...field('contactName')} />
          </div>
          <div className="field">
            <label htmlFor="qt-phone">Số điện thoại *</label>
            <input className="input" id="qt-phone" type="tel" inputMode="tel" autoComplete="tel" maxLength={15} required {...field('phone')} />
          </div>
          <div className="field">
            <label htmlFor="qt-email">Email</label>
            <input className="input" id="qt-email" type="email" autoComplete="email" maxLength={160} {...field('email')} />
          </div>
          <div className="field">
            <label htmlFor="qt-company">Đơn vị / doanh nghiệp</label>
            <input className="input" id="qt-company" autoComplete="organization" maxLength={160} placeholder="Nếu có" {...field('companyName')} />
          </div>
          <div className="field">
            <label htmlFor="qt-tax">Mã số thuế</label>
            <input className="input" id="qt-tax" inputMode="numeric" maxLength={14} placeholder="Nếu cần xuất hoá đơn" {...field('taxCode')} />
          </div>
        </div>
      </fieldset>

      <fieldset className="qt-fs">
        <legend>3. Địa điểm giao hàng</legend>
        {addresses.length ? (
          <div className="field">
            <label htmlFor="qt-saved">Địa chỉ đã lưu</label>
            <select className="select" id="qt-saved" value={addressId} onChange={(e: any) => {
              const a = addresses.find((x) => x.id === e.target.value);
              setAddressId(a ? a.id : '');
              setForm(a ? { ...form, province: a.province, district: a.district, ward: a.ward, detail: a.detail } : { ...form, province: '', district: '', ward: '', detail: '' });
            }}>
              {addresses.map((a) => <option key={a.id} value={a.id}>{(a.label ? a.label + ' — ' : '') + a.fullText}</option>)}
              <option value="">+ Địa điểm khác</option>
            </select>
          </div>
        ) : null}
        <div className="grid-3">
          <div className="field">
            <label htmlFor="qt-province">Tỉnh / Thành phố *</label>
            <input className="input" id="qt-province" list="qt-province-list" required {...field('province')} />
            <datalist id="qt-province-list">{PROVINCES.map((p) => <option value={p} key={p}></option>)}</datalist>
          </div>
          <div className="field">
            <label htmlFor="qt-district">Quận / Huyện *</label>
            <input className="input" id="qt-district" required {...field('district')} />
          </div>
          <div className="field">
            <label htmlFor="qt-ward">Phường / Xã *</label>
            <input className="input" id="qt-ward" required {...field('ward')} />
          </div>
        </div>
        <div className="grid-2">
          <div className="field">
            <label htmlFor="qt-detail">Số nhà, đường *</label>
            <input className="input" id="qt-detail" autoComplete="street-address" maxLength={200} required {...field('detail')} />
          </div>
          <div className="field">
            <label htmlFor="qt-date">Ngày cần hàng</label>
            <DatePicker id="qt-date" min={todayVn()} value={form.desiredDate} onChange={(v) => setForm((f) => ({ ...f, desiredDate: v }))} />
          </div>
        </div>
      </fieldset>

      <div className="field">
        <label htmlFor="qt-note">Ghi chú yêu cầu</label>
        <textarea className="input" id="qt-note" rows={3} maxLength={1500}
          placeholder="Quy cách đóng gói, chia đợt giao, giờ nhận hàng, yêu cầu hoá đơn…" {...field('note')} />
      </div>
      {error ? <p className="field-error" role="alert">{error}</p> : null}
      <div className="acc-form-foot">
        <small className="muted">Gửi yêu cầu không phát sinh đơn hàng. Đơn chỉ được tạo khi bạn đồng ý báo giá.</small>
        <button className="btn" type="submit" id="qt-submit" disabled={saving}>{saving ? 'Đang gửi…' : 'Gửi yêu cầu báo giá'}</button>
      </div>
    </form>
  );
}

function RequestView({ query }: { query: Record<string, string> }) {
  const session = useStore(subscribeSession, getSession);
  React.useEffect(() => {
    setSeo({
      title: 'Giá sỉ lúa gạo, yêu cầu báo giá số lượng lớn | Việt Cam',
      description: 'Bảng giá sỉ lúa, gạo Việt Cam theo kg: Đài Thơm 8, Hương Lài, 5451, nếp, tấm. Gửi yêu cầu báo giá số lượng lớn và đặt hàng ngay trong tài khoản.',
      image: '/images/banner-bao-gia.jpg',
      path: PATH,
    });
  }, []);
  const next = PATH + (query.sp ? '?sp=' + encodeURIComponent(query.sp) + (query.sl ? '&sl=' + encodeURIComponent(query.sl) : '') : query.tu ? '?tu=' + query.tu : '');

  return (
    <div className="ip pa-page">
      <header className="ip-hero ip-hero-dai-ly dl-art dl-art-quote">
        <img className="ip-hero-img" src="/images/banner-bao-gia.jpg" alt="Minh hoạ báo giá gạo Việt Cam cho khách sỉ" width={2400} height={760} fetchPriority="high" />
        <div className="ip-hero-shade" />
        <div className="container ip-hero-inner">
          <nav className="ip-crumbs" aria-label="Breadcrumb">
            <a href="/">Trang chủ</a>
            <Icon name="chevron-right" size={13} />
            <span aria-current="page">Yêu cầu báo giá</span>
          </nav>
          <span className="ip-kicker">Mua sỉ · Bếp ăn · Doanh nghiệp</span>
          <h1>Giá sỉ lúa gạo, yêu cầu báo giá số lượng lớn</h1>
          <p className="ip-lead">
            Dành cho bếp ăn, nhà hàng, khách sạn, cửa hàng và doanh nghiệp. Gửi yêu cầu trực tuyến — bộ phận kinh doanh Việt Cam lập báo giá và gửi lại ngay trong tài khoản của bạn.
          </p>
        </div>
      </header>

      <div className="container pa-body">
        <WholesaleSection />
        <CreditInsuranceBand id="qt-insurance" />
        <section aria-labelledby="qt-steps-h">
          <h2 id="qt-steps-h" className="pa-h2">Quy trình nhận báo giá</h2>
          <ol className="pa-steps">
            {STEPS.map((step, i) => (
              <li key={step.title}>
                <span className="pa-step-num">{i + 1}</span>
                <div><h3>{step.title}</h3><p>{step.text}</p></div>
              </li>
            ))}
          </ol>
        </section>

        <section id="gui-yeu-cau" className="pa-grid" aria-label="Gửi yêu cầu báo giá">
          {!session.loaded ? <div className="card pad"><div className="spinner" /></div>
            : !session.user ? <LoginGate next={next} title="Đăng nhập để gửi yêu cầu" text="Yêu cầu và báo giá được lưu trong tài khoản để bạn theo dõi và xác nhận đặt hàng." />
              : <RequestForm query={query} />}
          <aside className="pa-aside">
            <div className="card pad">
              <h2 className="pa-h3">Báo giá gồm</h2>
              <ul className="pa-notes">
                <li>Đơn giá từng sản phẩm theo số lượng bạn cần.</li>
                <li>Chiết khấu (nếu có) và phí vận chuyển tới nơi giao.</li>
                <li>Tổng tiền và thời hạn hiệu lực của báo giá.</li>
              </ul>
              {session.user ? <a className="pa-link" href="/bao-gia">Xem báo giá của tôi →</a> : null}
            </div>
            <div className="card pad">
              <h2 className="pa-h3">Cần gấp?</h2>
              <p>Gọi bộ phận kinh doanh để được báo giá nhanh qua điện thoại.</p>
              <a className="btn btn-block" href={HOTLINE_HREF}><Icon name="phone" size={15} /> {'Gọi ' + BRAND.hotline}</a>
            </div>
            <div className="card pad">
              <h2 className="pa-h3">Mua sỉ thường xuyên?</h2>
              <p>Đăng ký khách mua sỉ, đại lý hoặc nhà phân phối để được xét bảng giá sỉ riêng.</p>
              <a className="pa-link" href="/dang-ky-dai-ly">Đăng ký hợp tác →</a>
            </div>
          </aside>
        </section>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ danh sách báo giá của tôi
function ListView() {
  const session = useStore(subscribeSession, getSession);
  const [data, setData] = React.useState<Quotation[] | null>(null);
  const [error, setError] = React.useState('');
  React.useEffect(() => { setSeo({ title: 'Báo giá của tôi | Việt Cam', path: '/bao-gia', noindex: true }); }, []);
  React.useEffect(() => {
    if (!session.user) return;
    let alive = true;
    fetchMyQuotations().then((r) => alive && setData(r.quotations)).catch((e) => alive && setError(errorMessage(e)));
    return () => { alive = false; };
  }, [session.user && session.user.id]);

  return (
    <div className="container page qt-page">
      <nav className="breadcrumb" aria-label="Breadcrumb"><a href="/">Trang chủ</a> <span>/</span> <a href="/tai-khoan">Tài khoản</a> <span>/</span> <span>Báo giá</span></nav>
      <div className="qt-head">
        <h1>Báo giá của tôi</h1>
        <a className="btn" href={PATH}><Icon name="plus" size={15} /> Yêu cầu báo giá mới</a>
      </div>
      <CreditInsuranceBand id="qt-list-insurance" />
      {!session.loaded ? <LoadingRow text="Đang tải…" />
        : !session.user ? <LoginGate next="/bao-gia" title="Đăng nhập để xem báo giá" text="Báo giá được lưu trong tài khoản Việt Cam của bạn." />
          : error ? <p className="field-error">{error}</p>
            : !data ? <LoadingRow text="Đang tải báo giá…" />
              : !data.length ? (
                <EmptyState icon="file-text" title="Chưa có yêu cầu báo giá" sub="Cần mua số lượng lớn? Gửi yêu cầu để Việt Cam lập báo giá riêng cho bạn."
                  action={<a className="btn" href={PATH}>Gửi yêu cầu báo giá</a>} />
              ) : (
                <div className="qt-list" id="qt-list">
                  {data.map((q) => (
                    <a key={q.id} className="card pad qt-card" href={'/bao-gia/' + encodeURIComponent(q.code)}>
                      <div className="qt-card-top">
                        <b>{q.code}</b>
                        {statusChip(q)}
                      </div>
                      <div className="qt-card-items">{q.items.map((it) => it.name + ' × ' + it.qty).join(' · ')}</div>
                      <div className="qt-card-foot">
                        <span className="muted">{'Gửi ngày ' + formatDate(q.createdAt)}</span>
                        {q.total !== null ? <b>{money(q.total)}</b> : <span className="muted">Chờ báo giá</span>}
                      </div>
                    </a>
                  ))}
                </div>
              )}
    </div>
  );
}

// ------------------------------------------------------------------ chi tiết báo giá
function Actions({ q, onChange }: { q: Quotation; onChange: (next: Quotation) => void }) {
  const [payment, setPayment] = React.useState('cod');
  const bankOn = useBankTransfer();
  // Mua công nợ: chỉ hiện khi tài khoản có chính sách công nợ; server kiểm tra lại hạn mức / quá hạn khi đồng ý.
  const [credit, setCredit] = React.useState<{ ledger: CreditLedger; active: boolean } | null>(null);
  React.useEffect(() => {
    if (q.status !== 'quoted') return;
    let alive = true;
    fetchMyCredit()
      .then((d) => { if (alive && d.ledger && d.profile) setCredit({ ledger: d.ledger, active: d.profile.status === 'active' }); })
      .catch(() => { /* không hiện lựa chọn công nợ */ });
    return () => { alive = false; };
  }, [q.code, q.status]);
  let creditBlock = '';
  if (payment === 'credit' && credit) {
    if (!credit.active) creditBlock = 'Chính sách công nợ của bạn đang tạm ngưng. Vui lòng chọn hình thức thanh toán khác.';
    else if (credit.ledger.overdueCount > 0) creditBlock = 'Bạn có ' + credit.ledger.overdueCount + ' khoản công nợ quá hạn (' + money(credit.ledger.overdue) + '). Vui lòng thanh toán khoản quá hạn để tiếp tục đặt hàng công nợ.';
    else if (Number(q.total || 0) > credit.ledger.available) creditBlock = 'Báo giá ' + money(Number(q.total || 0)) + ' vượt hạn mức công nợ còn lại ' + money(credit.ledger.available) + '. Vui lòng liên hệ Việt Cam để điều chỉnh số lượng.';
  }
  const [note, setNote] = React.useState('');
  const [mode, setMode] = React.useState<'' | 'decline' | 'cancel'>('');
  const [reason, setReason] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState('');

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try { await fn(); } catch (e) { setError(errorMessage(e)); }
    setBusy(false);
  };

  if (q.status === 'ordered') {
    return (
      <div className="qt-done" role="status">
        <Icon name="badge-check" size={20} />
        <span>Bạn đã đồng ý báo giá. Đơn hàng <b>{q.orderCode}</b> đang chờ Việt Cam xác nhận.</span>
        <a className="btn btn-sm" href={'/don-hang/' + encodeURIComponent(q.orderCode)}>Xem đơn hàng</a>
      </div>
    );
  }
  if (q.status === 'requested' || q.status === 'processing') {
    return (
      <div className="qt-actions">
        <p className="muted">Việt Cam đang lập báo giá và sẽ liên hệ qua số {q.phone}. Bạn sẽ thấy báo giá tại trang này.</p>
        {mode === 'cancel' ? (
          <>
            <div className="field">
              <label htmlFor="qt-reason">Lý do huỷ (không bắt buộc)</label>
              <input className="input" id="qt-reason" maxLength={500} value={reason} onChange={(e: any) => setReason(e.target.value)} />
            </div>
            <div className="qt-btns">
              <button type="button" className="btn btn-ghost" onClick={() => setMode('')}>Quay lại</button>
              <button type="button" className="btn btn-outline" disabled={busy} onClick={() => run(async () => { onChange((await cancelQuotation(q.code, reason)).quotation); toast('Đã huỷ yêu cầu', ''); })}>
                Xác nhận huỷ yêu cầu
              </button>
            </div>
          </>
        ) : <button type="button" className="btn btn-outline btn-sm" onClick={() => setMode('cancel')}>Huỷ yêu cầu</button>}
        {error ? <p className="field-error" role="alert">{error}</p> : null}
      </div>
    );
  }
  if (q.status === 'expired') {
    return (
      <div className="qt-actions">
        <p className="qt-warn"><Icon name="clock" size={16} /> Báo giá đã hết hiệu lực ngày {formatDate(q.validUntil)}. Liên hệ Việt Cam để nhận báo giá mới.</p>
        <div className="qt-btns">
          <a className="btn" href={HOTLINE_HREF}><Icon name="phone" size={15} /> {'Gọi ' + BRAND.hotline}</a>
          <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => run(async () => { onChange((await declineQuotation(q.code, 'Hết hiệu lực')).quotation); })}>Đóng yêu cầu</button>
        </div>
        {error ? <p className="field-error" role="alert">{error}</p> : null}
      </div>
    );
  }
  if (q.status !== 'quoted') return null;

  return (
    <div className="qt-actions" id="qt-actions">
      {mode === 'decline' ? (
        <>
          <div className="field">
            <label htmlFor="qt-reason">Lý do từ chối (giúp Việt Cam điều chỉnh báo giá)</label>
            <textarea className="input" id="qt-reason" rows={2} maxLength={500} value={reason} onChange={(e: any) => setReason(e.target.value)} />
          </div>
          <div className="qt-btns">
            <button type="button" className="btn btn-ghost" onClick={() => setMode('')}>Quay lại</button>
            <button type="button" className="btn btn-outline" disabled={busy} onClick={() => run(async () => { onChange((await declineQuotation(q.code, reason)).quotation); toast('Đã từ chối báo giá', ''); })}>
              Xác nhận từ chối
            </button>
          </div>
        </>
      ) : (
        <>
          <b className="qt-h3">Phương thức thanh toán</b>
          <div className="radio-list">
            {(credit ? [...payOptionsFor(bankOn), CREDIT_PAY_OPTION] : payOptionsFor(bankOn)).map((o) => (
              <label key={o.key} className={'radio-card' + (payment === o.key ? ' selected' : '')}>
                <input type="radio" name="qt-pay" value={o.key} checked={payment === o.key} onChange={() => setPayment(o.key)} />
                <span style={{ flex: 1 }}><b>{o.label}</b><span>{o.desc}</span></span>
                <Icon name={o.icon} size={18} />
              </label>
            ))}
          </div>
          <div className="notice">{PAY_HINTS[payment]}</div>
          {payment === 'credit' && credit ? (
            <div className="ck-credit" id="qt-credit-info">
              <div className="ck-credit-row"><span>Hạn mức còn lại</span><b>{money(credit.ledger.available)}</b></div>
              <div className="ck-credit-row"><span>Thời hạn thanh toán</span><b>{credit.ledger.termDays + ' ngày kể từ khi xác nhận đơn'}</b></div>
              {creditBlock ? <div className="ck-credit-warn" role="alert"><Icon name="alert-triangle" size={16} /><span>{creditBlock}</span></div> : null}
            </div>
          ) : null}
          <div className="field">
            <label htmlFor="qt-order-note">Ghi chú cho đơn hàng</label>
            <input className="input" id="qt-order-note" maxLength={300} value={note} onChange={(e: any) => setNote(e.target.value)} />
          </div>
          <div className="qt-btns">
            <button type="button" className="btn btn-ghost" onClick={() => setMode('decline')}>Từ chối báo giá</button>
            <button type="button" className="btn" id="qt-accept" disabled={busy || !!creditBlock} onClick={() => run(async () => {
              const res = await acceptQuotation(q.code, q.revision, payment, note);
              toast('Đã tạo đơn hàng ' + res.orderCode, 'ok');
              onChange(res.quotation);
            })}>
              {busy ? 'Đang xử lý…' : 'Đồng ý báo giá & đặt hàng'}
            </button>
          </div>
        </>
      )}
      {error ? <p className="field-error" role="alert">{error}</p> : null}
    </div>
  );
}

function DetailView({ code }: { code: string }) {
  const session = useStore(subscribeSession, getSession);
  const [q, setQ] = React.useState<Quotation | null>(null);
  const [error, setError] = React.useState('');
  React.useEffect(() => { setSeo({ title: 'Báo giá ' + code + ' | Việt Cam', path: '/bao-gia/' + code, noindex: true }); }, [code]);
  React.useEffect(() => {
    if (!session.user) return;
    let alive = true;
    fetchQuotation(code).then((r) => alive && setQ(r.quotation)).catch((e) => alive && setError(errorMessage(e)));
    return () => { alive = false; };
  }, [code, session.user && session.user.id]);

  const priced = q && q.total !== null;
  return (
    <div className="container page qt-page">
      <nav className="breadcrumb" aria-label="Breadcrumb"><a href="/">Trang chủ</a> <span>/</span> <a href="/bao-gia">Báo giá</a> <span>/</span> <span>{code}</span></nav>
      {!session.loaded ? <LoadingRow text="Đang tải…" />
        : !session.user ? <LoginGate next={'/bao-gia/' + code} title="Đăng nhập để xem báo giá" text="Báo giá được lưu trong tài khoản Việt Cam của bạn." />
          : error ? <EmptyState icon="file-x" title="Không xem được báo giá" sub={error} action={<a className="btn" href="/bao-gia">Báo giá của tôi</a>} />
            : !q ? <LoadingRow text="Đang tải báo giá…" />
              : (
                <>
                  <div className="qt-head">
                    <h1>{'Báo giá ' + q.code}</h1>
                    {statusChip(q)}
                  </div>
                  <div className="qt-grid">
                    <section className="card pad qt-main" aria-labelledby="qt-items-h">
                      <h2 id="qt-items-h" className="qt-h3">Sản phẩm</h2>
                      <div className="qt-table-wrap">
                        <table className="qt-table" id="qt-items">
                          <thead><tr><th>Sản phẩm</th><th>Số lượng</th><th>Đơn giá</th><th>Thành tiền</th></tr></thead>
                          <tbody>
                            {q.items.map((it) => (
                              <tr key={it.id}>
                                <td>
                                  <div className="qt-prod">
                                    <img src={it.thumb} alt="" width={40} height={40} loading="lazy" />
                                    <span>{it.name}{it.weightKg ? <small>{'Túi ' + kgText(it.weightKg)}</small> : null}</span>
                                  </div>
                                </td>
                                <td data-label="Số lượng">
                                  {it.qty.toLocaleString('vi-VN') + ' túi'}
                                  {it.qty !== it.requestedQty ? <small className="muted">{'Bạn yêu cầu ' + it.requestedQty}</small> : null}
                                </td>
                                <td data-label="Đơn giá">{it.unitPrice !== null ? money(it.unitPrice) : <span className="muted">Chờ báo giá</span>}</td>
                                <td data-label="Thành tiền"><b>{it.lineTotal !== null ? money(it.lineTotal) : '—'}</b></td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      {priced ? (
                        <div className="qt-totals">
                          <div className="summary-row"><span>Tạm tính</span><b>{money(q.subtotal || 0)}</b></div>
                          <div className="summary-row"><span>Chiết khấu</span><b>{q.discount ? '−' + money(q.discount) : money(0)}</b></div>
                          <div className="summary-row"><span>Phí vận chuyển</span><b>{q.shippingFee ? money(q.shippingFee) : 'Miễn phí'}</b></div>
                          <div className="summary-row total"><span>Tổng tiền</span><b>{money(q.total || 0)}</b></div>
                          <p className="tiny muted">{'Hiệu lực đến hết ngày ' + formatDate(q.validUntil) + (q.quotedAt ? ' · gửi ngày ' + formatDate(q.quotedAt) : '') + (q.revision > 1 ? ' · bản cập nhật lần ' + q.revision : '')}</p>
                        </div>
                      ) : null}
                      {q.terms ? <div className="qt-terms"><b>Điều kiện báo giá</b><p>{q.terms}</p></div> : null}
                      {q.responseNote && (q.status === 'declined' || q.status === 'cancelled') ? <p className="qt-warn">{q.responseNote}</p> : null}
                      <Actions q={q} onChange={setQ} />
                    </section>
                    <aside className="card pad qt-side">
                      <h2 className="qt-h3">Giao hàng</h2>
                      <p><b>{q.contactName}</b> · {q.phone}{q.companyName ? <><br />{q.companyName}{q.taxCode ? ' · MST ' + q.taxCode : ''}</> : null}</p>
                      <p>{q.address}</p>
                      {q.desiredDate ? <p>{'Ngày cần hàng: ' + q.desiredDate.split('-').reverse().join('/')}</p> : null}
                      {q.customerNote ? <p className="muted">{'Ghi chú: ' + q.customerNote}</p> : null}
                      <p className="tiny muted">{'Gửi yêu cầu ngày ' + formatDate(q.createdAt, true)}</p>
                      <a className="pa-link" href={HOTLINE_HREF}>{'Hỏi về báo giá: ' + BRAND.hotline}</a>
                    </aside>
                  </div>
                </>
              )}
    </div>
  );
}

export default function QuotePage({ params, query }: PageProps) {
  if (params.view === 'list') return <ListView />;
  if (params.view === 'detail' && params.code) return <DetailView code={params.code} />;
  return <RequestView query={query || {}} />;
}

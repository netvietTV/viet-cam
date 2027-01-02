// Đặt mua sỉ theo tấn trên trang Mua sỉ: chọn nhiều loại hàng, tính tiền ngay, nhập nơi giao, chọn cách trả tiền → tạo đơn.
// Giá và số tấn còn lại do server kiểm tra lại khi đặt (server/lib/wholesale.js).

import { DatePicker } from '../../components/date-picker.tsx';
import { Icon } from '../../components/icon.tsx';
import { PickList } from '../../components/pick-list.tsx';
import { useStore } from '../../hooks/use-store.ts';
import { getSession, subscribeSession } from '../auth/store.ts';
import { toast } from '../toast/store.ts';
import { errorMessage, post } from '../../lib/api.ts';
import { BRAND } from '../../lib/brand.ts';
import { money } from '../../lib/money.ts';
import { navigate } from '../../lib/router.ts';
import { payOptionsFor, useBankTransfer } from '../../lib/payment-methods.ts';
import { KG_PER_TON, WHOLESALE_DRAFT_KEY as DRAFT_KEY, WHOLESALE_MAX_LINES, parseTons, tonsAmount, tonsProblem, tonsText } from '../../lib/wholesale.js';
import { CREDIT_PAY_OPTION, PROVINCES } from '../../constants/index.ts';
import type { PayOption } from '../../constants/index.ts';
import { fetchProfile } from '../../services/account.ts';
import type { Address } from '../../services/account.ts';
import { fetchMyCredit } from '../../services/credit.ts';
import type { CreditLedger } from '../../services/credit.ts';
import type { WholesaleItem, WholesaleTable } from './wholesale.tsx';

interface Group { key: string; label: string; items: WholesaleItem[] }
interface Row { key: number; line: string; tons: string }

const PATH = '/yeu-cau-bao-gia';
const PAY_TEXT: Record<string, { label: string; desc: string }> = {
  cod: { label: 'Thanh toán khi nhận hàng', desc: 'Kiểm tra hàng trước khi thanh toán' },
  bank: { label: 'Chuyển khoản / VietQR', desc: 'Mã QR hiện ngay sau khi đặt' },
};
const todayVn = () => new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);

let nextKey = 1;
function readDraft(known: Set<string>): Row[] {
  try {
    const raw = JSON.parse(sessionStorage.getItem(DRAFT_KEY) || '[]');
    return (Array.isArray(raw) ? raw : []).filter((r) => r && known.has(r.line)).slice(0, WHOLESALE_MAX_LINES)
      .map((r) => ({ key: nextKey++, line: String(r.line), tons: String(r.tons || '').slice(0, 11) }));
  } catch (_) { return []; }
}

export function WholesaleOrder({ table, groups }: { table: WholesaleTable; groups: Group[] }) {
  const session = useStore(subscribeSession, getSession);
  const bankOn = useBankTransfer();
  const all = groups.flatMap((g) => g.items);
  const byLine = new Map(all.map((it) => [it.line, it]));
  const params = new URLSearchParams(location.search);
  // ?tinh=<mã SP>: mở từ trang sản phẩm, chọn sẵn loại đó. ?dat=1: quay lại sau khi đăng nhập, mở luôn phần nơi giao.
  const wanted = params.get('tinh') || '';
  const back = params.get('dat') === '1';
  const startTons = tonsText(Math.max(1, table.minTons));

  const [rows, setRows] = React.useState<Row[]>(() => {
    const draft = readDraft(new Set(all.map((it) => it.line)));
    const hit = wanted ? all.find((it) => it.productId === wanted) : null;
    if (hit) return draft.some((r) => r.line === hit.line) ? draft : [{ key: nextKey++, line: hit.line, tons: startTons }, ...draft];
    return draft.length ? draft : [{ key: nextKey++, line: all[0].line, tons: startTons }];
  });
  const [step, setStep] = React.useState<'pick' | 'ship'>(back ? 'ship' : 'pick');
  const [form, setForm] = React.useState({ contactName: '', phone: '', email: '', companyName: '', province: '', district: '', ward: '', detail: '', desiredDate: '', note: '' });
  const [addresses, setAddresses] = React.useState<Address[]>([]);
  const [addressId, setAddressId] = React.useState('');
  const [credit, setCredit] = React.useState<CreditLedger | null>(null);
  const [payment, setPayment] = React.useState('cod');
  const [error, setError] = React.useState('');
  const [tooMany, setTooMany] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const orderKey = React.useRef(crypto.randomUUID());
  const box = React.useRef<HTMLDivElement | null>(null);
  const user = session.user;

  React.useEffect(() => {
    try { sessionStorage.setItem(DRAFT_KEY, JSON.stringify(rows.map((r) => ({ line: r.line, tons: r.tons })))); } catch (_) { /* trình duyệt chặn lưu trữ: bỏ qua */ }
  }, [rows]);
  React.useEffect(() => {
    if (!wanted && !back) return undefined;
    const timer = setTimeout(() => { if (box.current) box.current.scrollIntoView({ block: back ? 'start' : 'center' }); }, 150);
    return () => clearTimeout(timer);
  }, []);
  React.useEffect(() => {
    if (!user) return undefined;
    let alive = true;
    fetchProfile().then(({ profile, addresses: list }) => {
      if (!alive) return;
      const addr = list.find((a) => a.isDefault) || list[0];
      setAddresses(list);
      setAddressId(addr ? addr.id : '');
      // Chỉ điền vào ô còn trống, không ghi đè chữ khách đã gõ.
      setForm((f) => ({
        ...f,
        contactName: f.contactName || profile.name || '', phone: f.phone || profile.phone || '', email: f.email || profile.email || '', companyName: f.companyName || profile.companyName || '',
        ...(addr && !f.detail ? { province: addr.province, district: addr.district, ward: addr.ward, detail: addr.detail } : {}),
      }));
    }).catch(() => { /* không tải được thì khách tự nhập */ });
    fetchMyCredit().then((d) => { if (alive && d.ledger && d.profile && d.profile.status === 'active') setCredit(d.ledger); }).catch(() => { /* không có công nợ */ });
    return () => { alive = false; };
  }, [user && user.id]);

  const lines = rows.map((r) => {
    const item = byLine.get(r.line) as WholesaleItem;
    const tons = parseTons(r.tons);
    return { ...r, item, amount: tonsAmount(item.price, tons), value: tons, problem: tonsProblem(item, tons, table.minTons) as string };
  });
  const total = lines.reduce((sum, l) => sum + l.amount, 0);
  const totalTons = Math.round(lines.reduce((sum, l) => sum + l.value, 0) * 1000) / 1000;
  const bad = lines.find((l) => l.problem);

  const change = (key: number, patch: Partial<Row>) => { setRows((list) => list.map((r) => (r.key === key ? { ...r, ...patch } : r))); setError(''); };
  const optionsFor = (current: string) => groups.flatMap((g) => g.items
    .filter((it) => it.line === current || !rows.some((r) => r.line === it.line))
    .map((it) => ({ value: it.line, label: it.name, group: g.label, note: it.tons === null ? 'Gọi để đặt' : it.tons > 0 ? 'Còn ' + tonsText(it.tons) + ' tấn' : 'Hết hàng', side: money(it.price * KG_PER_TON) + '/tấn' })));
  const unused = all.filter((it) => !rows.some((r) => r.line === it.line));

  const payOptions: PayOption[] = [
    ...payOptionsFor(bankOn).map((o) => ({ ...o, ...(PAY_TEXT[o.key] || {}) })),
    ...(credit ? [CREDIT_PAY_OPTION] : []),
  ];
  const pay = payOptions.some((o) => o.key === payment) ? payment : 'cod';

  const goShip = () => {
    if (bad) { setError((bad.item.name) + ': ' + bad.problem); return; }
    setError('');
    if (!user) { navigate('/dang-nhap?next=' + encodeURIComponent(PATH + '?dat=1')); return; }
    setStep('ship');
  };
  const submit = async (event: Event) => {
    event.preventDefault();
    if (bad) { setError(bad.item.name + ': ' + bad.problem); return; }
    if (pay === 'credit' && credit && total > credit.available) { setError('Đơn vượt hạn mức công nợ còn lại ' + money(credit.available) + '.'); return; }
    setSaving(true);
    setError('');
    setTooMany(false);
    try {
      const res = await post<{ code: string }>('/pricing/wholesale/order', {
        ...form, payment: pay, idempotencyKey: orderKey.current,
        lines: lines.map((l) => ({ line: l.line, tons: l.value, price: l.item.price })),
      });
      try { sessionStorage.removeItem(DRAFT_KEY); } catch (_) { /* bỏ qua */ }
      toast('Đã đặt đơn sỉ ' + res.code, 'ok');
      navigate('/don-hang/' + encodeURIComponent(res.code));
    } catch (submitError) {
      setError(errorMessage(submitError));
      setTooMany(!!(submitError && (submitError as any).data && (submitError as any).data.code === 'too_many_pending'));
      setSaving(false);
    }
  };
  const field = (key: keyof typeof form) => ({ value: form[key], onChange: (e: any) => { const v = e.target.value; setForm((f) => ({ ...f, [key]: v })); setError(''); } });

  return (
    <div className="card pad ws-calc" id="dat-mua-si" ref={box}>
      <div className="ws-order-head">
        <h3>Đặt mua sỉ theo tấn</h3>
        <span>{'Tối thiểu ' + tonsText(table.minTons) + ' tấn mỗi loại'}</span>
      </div>

      <div className="ws-rows">
        {lines.map((l, i) => (
          <div className="ws-row" key={l.key}>
            <PickList id={'ws-item-' + i} label="Loại hàng" options={optionsFor(l.line)} value={l.line} onChange={(v) => change(l.key, { line: v })} />
            <label>Số tấn
              <input className="input" id={'ws-tons-' + i} inputMode="decimal" maxLength={11} value={l.tons} aria-invalid={!!l.problem} aria-describedby={l.problem ? 'ws-err-' + i : undefined}
                onChange={(e: any) => change(l.key, { tons: e.target.value.replace(/[^\d.,]/g, '') })} />
            </label>
            <output className="ws-calc-out" htmlFor={'ws-item-' + i + ' ws-tons-' + i}>
              <span>{money(l.item.price * KG_PER_TON) + '/tấn'}</span>
              <b>{money(l.amount)}</b>
            </output>
            {lines.length > 1 ? (
              <button type="button" className="qt-remove" aria-label={'Bỏ ' + l.item.name} onClick={() => { setRows((list) => list.filter((r) => r.key !== l.key)); setError(''); }}><Icon name="x" size={16} /></button>
            ) : null}
            {l.problem ? <p className="ws-calc-note" id={'ws-err-' + i}>{l.problem}{l.item.tons !== null && l.value > l.item.tons ? ' Cần nhiều hơn, vui lòng gọi ' + BRAND.hotline + '.' : ''}</p> : null}
          </div>
        ))}
      </div>
      {unused.length && rows.length < WHOLESALE_MAX_LINES ? (
        <button type="button" className="qt-link" id="ws-add" onClick={() => setRows((list) => [...list, { key: nextKey++, line: unused[0].line, tons: startTons }])}>
          <Icon name="plus" size={14} /> Thêm loại hàng
        </button>
      ) : null}

      <div className="ws-total">
        <div>
          <span>{'Tổng ' + (totalTons ? tonsText(totalTons) : '0') + ' tấn'}</span>
          <b>{money(total)}</b>
          <small>Chưa gồm phí vận chuyển. Việt Cam gọi xác nhận phí và lịch giao trước khi giao hàng.</small>
        </div>
        {step === 'pick' ? <button type="button" className="btn btn-lg" id="ws-buy" onClick={goShip}>{user || !session.loaded ? 'Đặt mua' : 'Đăng nhập để đặt mua'}</button> : null}
      </div>
      {step === 'pick' && error ? <p className="field-error" role="alert">{error}</p> : null}

      {step === 'ship' && session.loaded && !user ? (
        <p className="ws-calc-note">Vui lòng <a className="pa-link" href={'/dang-nhap?next=' + encodeURIComponent(PATH + '?dat=1')}>đăng nhập</a> để đặt mua. Các loại hàng đã chọn được giữ nguyên.</p>
      ) : null}
      {step === 'ship' && user ? (
        <form className="acc-form ws-ship" onSubmit={submit} noValidate>
          <fieldset className="qt-fs">
            <legend>Người nhận</legend>
            <div className="grid-2">
              <div className="field"><label htmlFor="ws-name">Họ tên *</label><input className="input" id="ws-name" autoComplete="name" maxLength={80} required {...field('contactName')} /></div>
              <div className="field"><label htmlFor="ws-phone">Số điện thoại *</label><input className="input" id="ws-phone" type="tel" inputMode="tel" autoComplete="tel" maxLength={15} required {...field('phone')} /></div>
              <div className="field"><label htmlFor="ws-email">Email</label><input className="input" id="ws-email" type="email" autoComplete="email" maxLength={160} {...field('email')} /></div>
              <div className="field"><label htmlFor="ws-company">Đơn vị / doanh nghiệp</label><input className="input" id="ws-company" autoComplete="organization" maxLength={160} placeholder="Nếu có" {...field('companyName')} /></div>
            </div>
          </fieldset>
          <fieldset className="qt-fs">
            <legend>Nơi giao hàng</legend>
            {addresses.length ? (
              <PickList id="ws-saved" label="Địa chỉ đã lưu" value={addressId || 'new'}
                options={[...addresses.map((a) => ({ value: a.id, label: a.label || a.recipient, note: a.fullText })), { value: 'new', label: 'Nhập địa chỉ khác' }]}
                onChange={(id) => {
                  const a = addresses.find((x) => x.id === id);
                  setAddressId(a ? a.id : '');
                  setForm((f) => ({ ...f, province: a ? a.province : '', district: a ? a.district : '', ward: a ? a.ward : '', detail: a ? a.detail : '' }));
                }} />
            ) : null}
            <div className="grid-3">
              <div className="field">
                <label htmlFor="ws-province">Tỉnh / Thành phố *</label>
                <input className="input" id="ws-province" list="ws-province-list" required {...field('province')} />
                <datalist id="ws-province-list">{PROVINCES.map((p) => <option value={p} key={p}></option>)}</datalist>
              </div>
              <div className="field"><label htmlFor="ws-district">Quận / Huyện *</label><input className="input" id="ws-district" required {...field('district')} /></div>
              <div className="field"><label htmlFor="ws-ward">Phường / Xã *</label><input className="input" id="ws-ward" required {...field('ward')} /></div>
            </div>
            <div className="grid-2">
              <div className="field"><label htmlFor="ws-detail">Số nhà, đường, kho *</label><input className="input" id="ws-detail" autoComplete="street-address" maxLength={200} required {...field('detail')} /></div>
              <div className="field"><label htmlFor="ws-date">Ngày cần hàng</label><DatePicker id="ws-date" min={todayVn()} value={form.desiredDate} onChange={(v) => setForm((f) => ({ ...f, desiredDate: v }))} /></div>
            </div>
            <div className="field"><label htmlFor="ws-note">Ghi chú</label><textarea className="input" id="ws-note" rows={2} maxLength={1000} placeholder="Quy cách bao, chia đợt giao, giờ nhận hàng" {...field('note')} /></div>
          </fieldset>
          <fieldset className="qt-fs">
            <legend>Thanh toán</legend>
            <div className="ck-options ck-options-grid">
              {payOptions.map((o) => (
                <label className={'ck-opt ck-opt-pay' + (pay === o.key ? ' selected' : '')} key={o.key}>
                  <input type="radio" name="ws-pay" value={o.key} checked={pay === o.key} onChange={() => setPayment(o.key)} />
                  <span className="ck-opt-icon"><Icon name={o.icon} size={19} /></span>
                  <span className="ck-opt-text"><b>{o.label}</b><span>{o.key === 'credit' && credit ? 'Hạn mức còn lại ' + money(credit.available) : o.desc}</span></span>
                  <span className="ck-opt-check">{pay === o.key ? <Icon name="check" size={12} /> : null}</span>
                </label>
              ))}
            </div>
          </fieldset>
          {error ? <p className="field-error" role="alert">{error}{tooMany ? <> <a className="pa-link" href="/don-hang">Xem và huỷ đơn</a></> : null}</p> : null}
          <div className="acc-form-foot">
            <small className="muted">Cần hoá đơn: nhập thông tin ở trang đơn hàng sau khi đặt.</small>
            <button className="btn btn-lg" type="submit" id="ws-submit" disabled={saving}>{saving ? 'Đang đặt…' : 'Đặt mua ' + money(total)}</button>
          </div>
        </form>
      ) : null}
    </div>
  );
}

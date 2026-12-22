import { Icon } from '../../components/icon.tsx';
import { InsuranceOfferNote } from '../../components/insurance-offer.tsx';
import type { InsuranceOffer } from '../../types/index.ts';
import { InsuredFields, checkInsured, emptyInsured, focusFirstInsuredError, insuredPayload } from '../../components/insured-form.tsx';
import type { InsuredInput } from '../../components/insured-form.tsx';
import { EmptyState } from '../../components/empty-state.tsx';
import { useStore } from '../../hooks/use-store.ts';
import { clearCart, getCart } from '../../features/cart/store.ts';
import { getSession, subscribeSession } from '../../features/auth/store.ts';
import { getRef } from '../../features/affiliate/ref.ts';
import { toast } from '../../features/toast/store.ts';
import { checkVoucher, createOrder } from '../../services/orders.ts';
import { useQuote } from '../../features/pricing/hooks.ts';
import { errorMessage, post } from '../../lib/api.ts';
import { fetchMyCredit } from '../../services/credit.ts';
import type { CreditLedger } from '../../services/credit.ts';
import {
  CREDIT_PAY_OPTION,
  PAY_HINTS,
  PAY_OPTIONS,
  PROVINCES,
} from '../../constants/index.ts';
import { useShipping, shippingFeeOf } from '../../lib/shipping.ts';
import { money } from '../../lib/money.ts';
import { navigate } from '../../lib/format.ts';
import { trackBeginCheckout, trackPurchase } from '../../lib/analytics.ts';
import { addAddress, fetchAddresses } from '../../services/account.ts';
import { CheckoutSteps, MobileTotalBar } from '../../components/checkout-steps.tsx';
import { BRAND, HOTLINE_HREF } from '../../lib/brand.ts';

const NOTE_CHIPS = ['Gọi trước khi giao', 'Giao giờ hành chính', 'Giao ngoài giờ hành chính', 'Cần xuất hoá đơn công ty'];
import type { Address } from '../../services/account.ts';

export default function CheckoutPage() {
  const shipInfo = useShipping();
  const session = useStore(subscribeSession, getSession);
  const user = session.user;

  // Snapshot the cart once: placing the order clears the store, and re-reading it on every
  // render would flash the empty-cart screen before navigation happens.
  const [items] = React.useState(() => getCart());
  // Giá hiển thị lấy từ server (giá sỉ / giá riêng cho khách đối tác); khi đặt hàng server tính lại.
  const quote = useQuote(items);
  const unitOf = (id: string, fallback: number) => {
    const line = quote ? quote.lines.find((l) => l.id === id) : undefined;
    return line ? line.unitPrice : fallback;
  };
  const partnerOrder = !!(quote && quote.hasPartnerPrice);
  // Giỏ có hàng Flash Sale: không dùng kèm mã giảm giá (không cộng dồn khuyến mãi).
  const flashOrder = !partnerOrder && !!(quote && quote.hasFlash);
  const noVoucher = partnerOrder || flashOrder;
  // Quà tặng bảo hiểm của giỏ hàng (server đếm túi đủ điều kiện theo chương trình đang chạy).
  const [insOffer, setInsOffer] = React.useState<InsuranceOffer | null>(null);
  // Đăng ký bảo hiểm ngay khi mua: mỗi túi đủ điều kiện = 1 người được bảo hiểm. null = "điền sau" (trang đơn hàng).
  const [insured, setInsured] = React.useState<(InsuredInput | null)[]>([]);
  const [insErrors, setInsErrors] = React.useState<Record<number, Partial<Record<keyof InsuredInput, string>>>>({});
  const [insConsent, setInsConsent] = React.useState(false);
  React.useEffect(() => {
    if (!items.length) return;
    post<{ offer: InsuranceOffer | null }>('/insurance/offer', { items: items.map((item) => ({ id: item.id, qty: item.qty })) })
      .then((res) => {
        const offer = res.offer || null;
        setInsOffer(offer);
        const slots = offer && !offer.registerUrl ? Math.max(0, Math.min(offer.formLimit || offer.bags, 20)) : 0;
        const buyer = { name: (user && user.name) || '', phone: (user && user.phone) || '', email: (user && user.email) || '' };
        // Suất 1 điền sẵn thông tin người mua (bản thân); các suất sau mở khi khách bấm "Điền thông tin".
        setInsured(Array.from({ length: slots }, (_, k) => (k === 0 ? emptyInsured('self', buyer) : null)));
      })
      .catch(() => setInsOffer(null));
  }, []);
  React.useEffect(() => {
    trackBeginCheckout(items.map((item) => ({ item_id: item.id, item_name: item.name, price: item.price, quantity: item.qty })));
  }, []);

  const [form, setForm] = React.useState(() => ({
    name: (user && user.name) || '',
    phone: (user && user.phone) || '',
    email: (user && user.email) || '',
    province: '',
    district: '',
    ward: '',
    detail: '',
    note: '',
  }));
  // Sổ địa chỉ (GĐ2): điền sẵn địa chỉ mặc định, cho chọn địa chỉ đã lưu, lưu địa chỉ mới sau khi đặt.
  const [addresses, setAddresses] = React.useState<Address[]>([]);
  const [addressId, setAddressId] = React.useState('');
  const [saveAddress, setSaveAddress] = React.useState(true);
  const applyAddress = (address: Address | undefined) => {
    setAddressId(address ? address.id : '');
    if (!address) return;
    setForm((current) => ({
      ...current,
      name: address.recipient,
      phone: address.phone,
      province: address.province,
      district: address.district,
      ward: address.ward,
      detail: address.detail,
    }));
  };
  React.useEffect(() => {
    if (!user) return;
    let alive = true;
    fetchAddresses()
      .then((result) => {
        if (!alive) return;
        setAddresses(result.addresses);
        applyAddress(result.addresses.find((a) => a.isDefault));
      })
      .catch(() => { /* không có sổ địa chỉ vẫn đặt hàng bình thường */ });
    return () => { alive = false; };
  }, [user && user.id]);

  const [shipping, setShipping] = React.useState('standard');
  // Hình thức đang chọn bị tắt trong Admin → chọn hình thức đầu tiên còn bật.
  React.useEffect(() => {
    if (shipInfo.options.length && !shipInfo.options.some((o) => o.key === shipping)) setShipping(shipInfo.options[0].key);
  }, [shipInfo.options, shipping]);
  const [payment, setPayment] = React.useState('cod');
  // Công nợ (GĐ6): chỉ tài khoản đã được duyệt mới thấy lựa chọn này; hạn mức / quá hạn do server quyết định.
  const [credit, setCredit] = React.useState<{ ledger: CreditLedger; active: boolean; note: string } | null>(null);
  React.useEffect(() => {
    if (!user) return;
    let alive = true;
    fetchMyCredit()
      .then((data) => {
        if (alive && data.ledger && data.profile) {
          setCredit({ ledger: data.ledger, active: data.profile.status === 'active', note: data.profile.statusNote });
        }
      })
      .catch(() => { /* không tải được thì không hiện lựa chọn công nợ */ });
    return () => { alive = false; };
  }, [user && user.id]);
  const [voucherCode, setVoucherCode] = React.useState('');
  const [discount, setDiscount] = React.useState(0);
  const [voucherMessage, setVoucherMessage] = React.useState('');
  const [voucherError, setVoucherError] = React.useState(false);
  const [applying, setApplying] = React.useState(false);
  const [placing, setPlacing] = React.useState(false);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [orderError, setOrderError] = React.useState('');

  if (!user) {
    return (
      <div className="container page">
        <div className="card" style={{ maxWidth: 520, margin: '40px auto' }}>
          <EmptyState
            icon="lock"
            title="Đăng nhập để thanh toán"
            sub="Việt Cam cần thông tin tài khoản để lưu đơn hàng và hỗ trợ giao nhận."
            action={
              <>
                <a className="btn" href={'/dang-nhap?next=' + encodeURIComponent('/thanh-toan')}>
                  Đăng nhập / Đăng ký
                </a>
                <a className="btn btn-ghost" href="/gio-hang">
                  Quay lại giỏ hàng
                </a>
              </>
            }
          />
        </div>
      </div>
    );
  }

  if (!items.length) {
    return (
      <div className="container page">
        <div className="card">
          <EmptyState
            icon="shopping-cart"
            title="Giỏ hàng đang trống"
            sub="Thêm sản phẩm trước khi thanh toán."
            action={
              <a className="btn" href="/danh-muc/all">
                Mua sắm ngay
              </a>
            }
          />
        </div>
      </div>
    );
  }

  const subtotal = items.reduce((sum, item) => sum + unitOf(item.id, item.price) * item.qty, 0);
  const shippingFee = shippingFeeOf(shipInfo, shipping, subtotal);
  const total = Math.max(0, subtotal + shippingFee - (noVoucher ? 0 : discount));
  const payOptions = credit ? [...PAY_OPTIONS, CREDIT_PAY_OPTION] : PAY_OPTIONS;
  let creditBlock = '';
  if (payment === 'credit' && credit) {
    if (!credit.active) creditBlock = 'Chính sách công nợ của bạn đang tạm ngưng' + (credit.note ? ': ' + credit.note : '') + '. Vui lòng chọn hình thức thanh toán khác.';
    else if (credit.ledger.overdueCount > 0) {
      creditBlock = 'Bạn có ' + credit.ledger.overdueCount + ' khoản công nợ quá hạn (' + money(credit.ledger.overdue)
        + '). Vui lòng thanh toán khoản quá hạn để tiếp tục đặt hàng công nợ.';
    } else if (total > credit.ledger.available) {
      creditBlock = 'Đơn hàng ' + money(total) + ' vượt hạn mức công nợ còn lại ' + money(credit.ledger.available)
        + '. Vui lòng giảm số lượng hoặc giá trị đơn hàng.';
    }
  }

  const clearError = (key: string) => {
    if (errors[key]) setErrors((current) => ({ ...current, [key]: '' }));
  };
  const field = (key: keyof typeof form) => ({
    name: key,
    value: form[key],
    onChange: (event: any) => {
      // Sửa địa chỉ đã chọn = giao tới địa chỉ khác (có thể lưu thành địa chỉ mới).
      if (key === 'province' || key === 'district' || key === 'ward' || key === 'detail') setAddressId('');
      setForm((current) => ({ ...current, [key]: event.target.value }));
      clearError(key);
    },
  });
  const inputClass = (key: string, base = 'input') => base + (errors[key] ? ' ck-invalid' : '');
  const errorOf = (key: string) => (errors[key] ? <small className="ck-err"><Icon name="circle-alert" size={13} /> {errors[key]}</small> : null);
  const noteParts = form.note.split(/\s*;\s*/).filter(Boolean);
  const toggleNote = (chip: string) => {
    const next = noteParts.includes(chip) ? noteParts.filter((part) => part !== chip) : [...noteParts, chip];
    setForm((current) => ({ ...current, note: next.join('; ') }));
  };
  const shipMain = shipInfo.options.find((o) => o.key === shipping);
  const freeFrom = shipMain && shipMain.freeFrom ? shipMain.freeFrom : 0;
  const missingFree = freeFrom > 0 && shippingFee > 0 ? Math.max(0, freeFrom - subtotal) : 0;

  const applyVoucher = async () => {
    const code = voucherCode.trim();
    if (!code) {
      setDiscount(0);
      setVoucherMessage('');
      setVoucherError(false);
      return;
    }
    setApplying(true);
    try {
      const data = await checkVoucher(code, subtotal, items);
      setDiscount(Number(data.discount) || 0);
      setVoucherCode(data.code);
      setVoucherMessage('✓ ' + (data.label || 'Đã áp dụng mã ' + data.code));
      setVoucherError(false);
    } catch (error) {
      setDiscount(0);
      setVoucherMessage(errorMessage(error));
      setVoucherError(true);
    } finally {
      setApplying(false);
    }
  };

  const validate = () => {
    const next: Record<string, string> = {};
    if (form.name.trim().length < 2) next.name = 'Vui lòng nhập họ tên người nhận.';
    const phone = form.phone.replace(/[^0-9+]/g, '');
    if (!/^\+?\d{9,12}$/.test(phone)) next.phone = 'Số điện thoại chưa đúng (VD: 0912 345 678).';
    if (form.email.trim() && !/^\S+@\S+\.\S+$/.test(form.email.trim())) next.email = 'Email chưa đúng định dạng.';
    // Cùng thứ tự với các ô trên form → lỗi đầu tiên là ô trống đầu tiên khách thấy.
    if (form.detail.trim().length < 4) next.detail = 'Nhập số nhà, tên đường.';
    if (!form.ward.trim()) next.ward = 'Nhập phường / xã.';
    if (!form.district.trim()) next.district = 'Nhập quận / huyện.';
    if (!form.province.trim()) next.province = 'Nhập tỉnh / thành phố.';
    return next;
  };

  /** Kiểm tra phần đăng ký bảo hiểm; lỗi → hiện dưới từng ô, cuộn tới ô đầu tiên. Trả true khi hợp lệ. */
  const validateInsurance = () => {
    const all: Record<number, Partial<Record<keyof InsuredInput, string>>> = {};
    let firstSel = '';
    insured.forEach((v, k) => {
      if (!v) return;
      const e = checkInsured(v);
      if (Object.keys(e).length) {
        all[k] = e;
        if (!firstSel) firstSel = '#ck-ins-' + k + '-' + Object.keys(e)[0];
      }
    });
    setInsErrors(all);
    let message = '';
    const firstBad = insured.findIndex((v, k) => !!v && !!all[k]);
    if (firstBad >= 0) {
      message = 'Người được bảo hiểm ' + (firstBad + 1) + ' — ' + focusFirstInsuredError('ck-ins-' + firstBad, all[firstBad]);
      firstSel = '';
    }
    if (!message && insured.some(Boolean) && !insConsent) {
      message = 'Vui lòng đánh dấu đồng ý chia sẻ thông tin người được bảo hiểm cho Bảo Minh.';
      firstSel = '#ck-ins-consent';
    }
    if (!message) return true;
    const el = firstSel ? (document.querySelector(firstSel) as HTMLElement | null) : null;
    if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); el.focus({ preventScroll: true }); }
    toast(message, 'err');
    return false;
  };

  const placeOrder = async (event?: any) => {
    if (event && event.preventDefault) event.preventDefault();
    if (placing || creditBlock) return;
    const next = validate();
    setErrors(next);
    const first = Object.keys(next)[0];
    if (first) {
      const el = document.querySelector('#checkout-form [name="' + first + '"]') as HTMLElement | null;
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        el.focus({ preventScroll: true });
      }
      toast(next[first], 'err');
      return;
    }
    if (!validateInsurance()) return;

    setPlacing(true);
    try {
      const data = await createOrder({
        items: items.map((item) => ({ id: item.id, qty: item.qty })),
        name: form.name.trim(),
        phone: form.phone.trim(),
        email: form.email.trim(),
        province: form.province.trim(),
        district: form.district.trim(),
        ward: form.ward.trim(),
        detail: form.detail.trim(),
        note: form.note.trim(),
        shipping,
        payment,
        voucher: noVoucher ? '' : voucherCode,
        refCode: getRef(),
        idempotencyKey: crypto.randomUUID(),
        insured: insured.map((v) => (v ? insuredPayload(v) : null)),
        insuranceConsent: insured.some(Boolean) ? insConsent : undefined,
      });
      if (!addressId && saveAddress && addresses.length < 10) {
        await addAddress({
          label: '', recipient: form.name.trim(), phone: form.phone.trim(), province: form.province.trim(),
          district: form.district.trim(), ward: form.ward.trim(), detail: form.detail.trim(), isDefault: !addresses.length,
        }).catch(() => { /* đơn đã tạo thành công; lưu địa chỉ là phụ */ });
      }
      trackPurchase(data.order, items.map((item) => ({ item_id: item.id, item_name: item.name, price: item.price, quantity: item.qty })));
      clearCart();
      toast('Đặt hàng thành công! Mã đơn ' + data.order.code, 'ok');
      navigate('/don-hang/' + encodeURIComponent(data.order.code));
    } catch (error) {
      setOrderError(errorMessage(error));
      toast(errorMessage(error), 'err');
      setPlacing(false);
    }
  };

  const count = items.reduce((sum, item) => sum + item.qty, 0);

  return (
    <>
      <section className="ck-band">
        <div className="container">
          <CheckoutSteps current={1} />
          <div className="ck-band-row">
            <h1>Thông tin đặt hàng</h1>
            <span className="muted ck-lock"><Icon name="lock" size={14} /> Thông tin chỉ dùng để giao hàng</span>
          </div>
        </div>
      </section>

      <div className="container page ck-page">
        <form id="checkout-form" className="ck-grid ck-grid-wide" onSubmit={placeOrder} noValidate>
          <div className="ck-main">
            <section className="ck-card">
              <div className="ck-card-head">
                <span className="ck-no">1</span>
                <div><h2>Người nhận</h2><p>Việt Cam gọi số này để xác nhận đơn trước khi giao.</p></div>
              </div>
              {addresses.length ? (
                <div className="field ck-saved">
                  <label htmlFor="ck-saved">Địa chỉ đã lưu</label>
                  <select
                    className="select"
                    id="ck-saved"
                    value={addressId}
                    onChange={(event: any) => {
                      const picked = addresses.find((a) => a.id === event.target.value);
                      if (picked) applyAddress(picked);
                      else {
                        setAddressId('');
                        setForm((current) => ({ ...current, province: '', district: '', ward: '', detail: '' }));
                      }
                      setErrors({});
                    }}
                  >
                    {addresses.map((address) => (
                      <option key={address.id} value={address.id}>
                        {(address.label ? address.label + ' — ' : '') + address.recipient + ' · ' + address.fullText}
                      </option>
                    ))}
                    <option value="">+ Giao tới địa chỉ khác</option>
                  </select>
                  <span className="hint"><a href="/tai-khoan?muc=dia-chi">Quản lý sổ địa chỉ</a></span>
                </div>
              ) : null}
              <div className="grid-2">
                <div className="field">
                  <label htmlFor="ck-name">Họ tên người nhận *</label>
                  <input className={inputClass('name')} id="ck-name" autoComplete="name" placeholder="Nguyễn Văn A" {...field('name')} />
                  {errorOf('name')}
                </div>
                <div className="field">
                  <label htmlFor="ck-phone">Số điện thoại *</label>
                  <input className={inputClass('phone')} id="ck-phone" autoComplete="tel" placeholder="0912 345 678" inputMode="tel" {...field('phone')} />
                  {errorOf('phone')}
                </div>
              </div>
              <div className="field">
                <label htmlFor="ck-email">Email (nhận hoá đơn)</label>
                <input className={inputClass('email')} id="ck-email" autoComplete="email" placeholder="email@example.com" inputMode="email" {...field('email')} />
                {errorOf('email') || <span className="hint">Không bắt buộc — để nhận thông tin đơn hàng.</span>}
              </div>
            </section>

            <section className="ck-card">
              <div className="ck-card-head">
                <span className="ck-no">2</span>
                <div><h2>Địa chỉ giao hàng</h2><p>Việt Cam giao hàng toàn quốc.</p></div>
              </div>
              <div className="field">
                <label htmlFor="ck-detail">Số nhà, tên đường *</label>
                <input className={inputClass('detail')} id="ck-detail" autoComplete="address-line1" placeholder="Số nhà, đường, toà nhà…" {...field('detail')} />
                {errorOf('detail')}
              </div>
              <div className="grid-3">
                <div className="field">
                  <label htmlFor="ck-ward">Phường / Xã *</label>
                  <input className={inputClass('ward')} id="ck-ward" placeholder="Dịch Vọng" {...field('ward')} />
                  {errorOf('ward')}
                </div>
                <div className="field">
                  <label htmlFor="ck-district">Quận / Huyện *</label>
                  <input className={inputClass('district')} id="ck-district" placeholder="Cầu Giấy" {...field('district')} />
                  {errorOf('district')}
                </div>
                <div className="field">
                  <label htmlFor="ck-province">Tỉnh / Thành phố *</label>
                  <input className={inputClass('province')} id="ck-province" list="province-list" autoComplete="address-level1" placeholder="Hà Nội" {...field('province')} />
                  <datalist id="province-list">
                    {PROVINCES.map((province) => <option value={province} key={province}></option>)}
                  </datalist>
                  {errorOf('province')}
                </div>
              </div>
              <div className="field">
                <label htmlFor="ck-note">Ghi chú cho đơn hàng</label>
                <div className="ck-chips">
                  {NOTE_CHIPS.map((chip) => {
                    const on = noteParts.includes(chip);
                    return (
                      <button key={chip} type="button" className={'ck-chip' + (on ? ' on' : '')} aria-pressed={on} onClick={() => toggleNote(chip)}>
                        <Icon name={on ? 'check' : 'plus'} size={13} /> {chip}
                      </button>
                    );
                  })}
                </div>
                <textarea className="textarea" id="ck-note" rows={2} placeholder="Yêu cầu khác (không bắt buộc)" {...field('note')}></textarea>
              </div>
              {user && !addressId && addresses.length < 10 ? (
                <label className="acc-check" htmlFor="ck-save-address">
                  <input id="ck-save-address" type="checkbox" checked={saveAddress} onChange={(event: any) => setSaveAddress(event.target.checked)} />
                  Lưu địa chỉ này vào sổ địa chỉ để lần sau mua nhanh hơn
                </label>
              ) : null}
            </section>

            <section className="ck-card">
              <div className="ck-card-head">
                <span className="ck-no">3</span>
                <div><h2>Phương thức vận chuyển</h2></div>
              </div>
              <div className="ck-options" id="ship-options">
                {!shipInfo.loaded ? <span className="tiny muted">Đang tải phí giao hàng…</span> : null}
                {shipInfo.options.map((option) => {
                  const selected = shipping === option.key;
                  const fee = shippingFeeOf(shipInfo, option.key, subtotal);
                  return (
                    <label className={'ck-opt' + (selected ? ' selected' : '')} key={option.key}>
                      <input type="radio" name="ship" value={option.key} checked={selected} onChange={() => setShipping(option.key)} />
                      <span className="ck-opt-icon"><Icon name={option.key === 'express' ? 'zap' : 'truck'} size={19} /></span>
                      <span className="ck-opt-text">
                        <b>{option.label}</b>
                        <span>{option.desc + (option.freeFrom ? ' · miễn phí từ ' + money(option.freeFrom) : '')}</span>
                      </span>
                      <b className={'ck-opt-fee' + (fee ? '' : ' ck-good')}>{fee ? money(fee) : 'Miễn phí'}</b>
                      <span className="ck-opt-check">{selected ? <Icon name="check" size={12} /> : null}</span>
                    </label>
                  );
                })}
              </div>
            </section>

            <section className="ck-card">
              <div className="ck-card-head">
                <span className="ck-no">4</span>
                <div><h2>Phương thức thanh toán</h2></div>
              </div>
              <div className="ck-options ck-options-grid" id="pay-options">
                {payOptions.map((option) => {
                  const selected = payment === option.key;
                  return (
                    <label className={'ck-opt ck-opt-pay' + (selected ? ' selected' : '')} key={option.key}>
                      <input type="radio" name="pay" value={option.key} checked={selected} onChange={() => setPayment(option.key)} />
                      <span className="ck-opt-icon"><Icon name={option.icon} size={19} /></span>
                      <span className="ck-opt-text">
                        <b>{option.label}</b>
                        <span>{option.desc}</span>
                      </span>
                      <span className="ck-opt-check">{selected ? <Icon name="check" size={12} /> : null}</span>
                    </label>
                  );
                })}
              </div>
              <div className="notice" id="pay-hint">{PAY_HINTS[payment]}</div>
              {payment === 'credit' && credit ? (
                <div className="ck-credit" id="credit-info">
                  <div className="ck-credit-row"><span>Hạn mức công nợ</span><b>{money(credit.ledger.creditLimit)}</b></div>
                  <div className="ck-credit-row"><span>Đang sử dụng</span><b>{money(credit.ledger.used)}</b></div>
                  <div className="ck-credit-row"><span>Còn lại</span><b id="credit-available">{money(credit.ledger.available)}</b></div>
                  <div className="ck-credit-row"><span>Thời hạn thanh toán</span><b>{credit.ledger.termDays + ' ngày kể từ khi xác nhận đơn'}</b></div>
                  {creditBlock ? (
                    <div className="ck-credit-warn" id="credit-block" role="alert">
                      <Icon name="alert-triangle" size={16} />
                      <span>
                        {creditBlock}{' '}
                        {credit.ledger.overdueCount > 0 ? <a href="/dang-ky-cong-no">Xem công nợ</a> : null}
                      </span>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </section>

            {insured.length > 0 && insOffer ? (
              <section className="ck-card ck-ins" id="ck-insurance">
                <div className="ck-card-head">
                  <span className="ck-no">5</span>
                  <div>
                    <h2>Đăng ký bảo hiểm</h2>
                    <p>
                      {'Đơn có ' + insOffer.bags + ' túi đủ điều kiện = ' + insOffer.bags + ' suất Bảo hiểm Chăm sóc sức khỏe Bảo Minh. '}
                      Điền thông tin người được bảo hiểm để Việt Cam đăng ký và cấp giấy chứng nhận.
                    </p>
                  </div>
                </div>
                {insured.map((v, k) => (
                  <div className={'ck-ins-slot' + (v ? ' open' : '')} key={k} id={'ck-ins-slot-' + k}>
                    <div className="ck-ins-head">
                      <b><Icon name="shield-check" size={15} /> {'Người được bảo hiểm ' + (k + 1)}</b>
                      {v ? (
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setInsured((list) => list.map((x, i) => (i === k ? null : x))); setInsErrors((e) => ({ ...e, [k]: {} })); }}>
                          Điền sau
                        </button>
                      ) : (
                        <button type="button" className="btn btn-outline btn-sm" data-ins-open={k} onClick={() => setInsured((list) => list.map((x, i) => (i === k ? emptyInsured(k === 0 ? 'self' : 'relative', { name: form.name, phone: form.phone, email: form.email }) : x)))}>
                          Điền thông tin
                        </button>
                      )}
                    </div>
                    {v ? (
                      <InsuredFields
                        idPrefix={'ck-ins-' + k}
                        value={v}
                        buyer={{ name: form.name, phone: form.phone, email: form.email }}
                        errors={insErrors[k]}
                        onChange={(next) => {
                          setInsured((list) => list.map((x, i) => (i === k ? next : x)));
                          if (insErrors[k]) setInsErrors((e) => ({ ...e, [k]: {} }));
                        }}
                      />
                    ) : <p className="tiny muted" style={{ margin: 0 }}>Chưa điền — bạn có thể điền sau tại trang đơn hàng.</p>}
                  </div>
                ))}
                {insOffer.bags > insured.length ? (
                  <p className="tiny muted" style={{ margin: 0 }}>{'Các suất còn lại (' + (insOffer.bags - insured.length) + ') điền tại trang đơn hàng sau khi đặt.'}</p>
                ) : null}
                {insured.some(Boolean) ? (
                  <label className="ka-consent" htmlFor="ck-ins-consent">
                    <input id="ck-ins-consent" type="checkbox" checked={insConsent} onChange={(e: any) => setInsConsent(e.target.checked)} />
                    <span>Tôi xác nhận thông tin trên chính xác, đã được người được bảo hiểm đồng ý, và đồng ý để Việt Cam chia sẻ thông tin này cho Bảo Minh để đăng ký bảo hiểm.</span>
                  </label>
                ) : null}
                <p className="tiny muted" style={{ margin: 0 }}>Bảo hiểm có hiệu lực khi Việt Cam xác nhận đơn hàng; giấy chứng nhận xem và tải tại trang đơn hàng.</p>
              </section>
            ) : null}
          </div>

          <div className="ck-side co-side">
            <aside className="ck-sum" id="order-summary">
              <div className="ck-sum-head">
                <h2>{'Đơn hàng (' + count + ')'}</h2>
                <a href="/gio-hang">Sửa</a>
              </div>
              <ul className="ck-mini">
                {items.map((item) => (
                  <li key={item.id}>
                    <span className="ck-mini-img">
                      <img src={item.thumb} alt="" width={56} height={56} loading="lazy" />
                      <i>{item.qty}</i>
                    </span>
                    <span className="ck-mini-name">
                      {item.name}
                      <small>{money(unitOf(item.id, item.price)) + ' / túi'}</small>
                    </span>
                    <b>{money(unitOf(item.id, item.price) * item.qty)}</b>
                  </li>
                ))}
              </ul>

              {partnerOrder ? (
                <p className="tiny muted ck-sum-note" id="partner-price-note">Đơn hàng áp dụng giá sỉ / giá riêng của tài khoản — không dùng kèm mã giảm giá.</p>
              ) : flashOrder ? (
                <p className="tiny muted ck-sum-note" id="flash-voucher-note">Giỏ hàng có sản phẩm đang Flash Sale — không dùng kèm mã giảm giá.</p>
              ) : (
                <div className="ck-voucher">
                  <label htmlFor="ck-voucher"><Icon name="ticket-percent" size={15} /> Mã giảm giá</label>
                  <div className="ck-voucher-row">
                    <input
                      className="input"
                      id="ck-voucher"
                      placeholder="Nhập mã VC10…"
                      value={voucherCode}
                      onChange={(event: any) => setVoucherCode(event.target.value)}
                      onKeyDown={(event: any) => { if (event.key === 'Enter') { event.preventDefault(); applyVoucher(); } }}
                    />
                    <button className="btn btn-outline" type="button" id="voucher-btn" disabled={applying} onClick={applyVoucher}>Áp dụng</button>
                  </div>
                  {voucherMessage ? <div className={'tiny ' + (voucherError ? 'ck-bad' : 'ck-good')} id="voucher-msg">{voucherMessage}</div> : <div id="voucher-msg"></div>}
                </div>
              )}

              <dl>
                <div className="summary-row"><dt>Tạm tính</dt><dd id="sum-subtotal">{money(subtotal)}</dd></div>
                <div className="summary-row"><dt>Phí vận chuyển</dt><dd id="sum-ship" className={shippingFee ? '' : 'ck-good'}>{!shipInfo.loaded ? '…' : shippingFee ? money(shippingFee) : 'Miễn phí'}</dd></div>
                <div className="summary-row ck-good" id="discount-row" style={{ display: discount && !noVoucher ? 'flex' : 'none' }}>
                  <dt>Giảm giá</dt><dd id="sum-discount">{'-' + money(discount)}</dd>
                </div>
                <div className="summary-row ck-sum-total"><dt>Tổng thanh toán</dt><dd className="price" id="sum-total">{money(total)}</dd></div>
              </dl>
              {missingFree > 0 ? (
                <p className="ck-freehint"><Icon name="truck" size={14} /> {'Mua thêm ' + money(missingFree) + ' để miễn phí giao — '}<a href="/danh-muc/all">thêm sản phẩm</a></p>
              ) : null}
              {orderError ? <p className="ck-alert" role="alert"><Icon name="circle-alert" size={16} /> {orderError}</p> : null}
              <button className="btn btn-block btn-lg" type="submit" id="place-order" disabled={placing || !!creditBlock}>
                {placing ? 'Đang xử lý…' : 'Đặt hàng · ' + money(total)}
              </button>
              {creditBlock ? (
                <p className="tiny center ck-bad" id="credit-block-note" style={{ margin: 0 }}>Chưa đặt được đơn công nợ — xem thông báo ở mục Phương thức thanh toán.</p>
              ) : null}
              <p className="tiny muted center" style={{ margin: 0 }}>
                Bằng việc đặt hàng, bạn đồng ý với <a href="/dieu-khoan-su-dung" style={{ color: 'var(--blue)' }}>điều khoản</a> của Việt Cam.
              </p>
            </aside>
            <ul className="ck-trust ck-trust-box">
              <li><Icon name="phone-call" size={15} /> Nhân viên gọi xác nhận trước khi giao</li>
              <li><Icon name="package-check" size={15} /> Kiểm tra túi gạo khi nhận (đơn COD)</li>
              <li><Icon name="headset" size={15} /> Cần hỗ trợ: <a href={HOTLINE_HREF}>{BRAND.hotline}</a></li>
            </ul>
            {insOffer ? <InsuranceOfferNote offer={insOffer} context="cart" /> : null}
          </div>
        </form>
      </div>

      <MobileTotalBar label={'Tổng thanh toán' + (shippingFee ? '' : ' · miễn phí giao')} total={money(total)}>
        <button className="btn" type="submit" form="checkout-form" disabled={placing || !!creditBlock}>{placing ? 'Đang gửi…' : 'Đặt hàng'}</button>
      </MobileTotalBar>
    </>
  );
}

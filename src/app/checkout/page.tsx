import { Icon } from '../../components/icon.tsx';
import { InsuranceOfferNote } from '../../components/insurance-offer.tsx';
import type { InsuranceOffer } from '../../types/index.ts';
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
  React.useEffect(() => {
    if (!items.length) return;
    post<{ offer: InsuranceOffer | null }>('/insurance/offer', { items: items.map((item) => ({ id: item.id, qty: item.qty })) })
      .then((res) => setInsOffer(res.offer || null))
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

  const field = (key: keyof typeof form) => ({
    value: form[key],
    onChange: (event: any) => {
      // Sửa địa chỉ đã chọn = giao tới địa chỉ khác (có thể lưu thành địa chỉ mới).
      if (key === 'province' || key === 'district' || key === 'ward' || key === 'detail') setAddressId('');
      setForm((current) => ({ ...current, [key]: event.target.value }));
    },
  });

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

  const placeOrder = async () => {
    if (form.name.trim().length < 2) {
      toast('Vui lòng nhập họ tên người nhận', 'err');
      return;
    }
    const phone = form.phone.replace(/[^0-9+]/g, '');
    if (!/^\+?\d{9,12}$/.test(phone)) {
      toast('Số điện thoại không hợp lệ', 'err');
      return;
    }
    if (!form.province || !form.district || !form.ward || form.detail.length < 4) {
      toast('Vui lòng nhập đầy đủ địa chỉ nhận hàng', 'err');
      return;
    }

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
      toast(errorMessage(error), 'err');
      setPlacing(false);
    }
  };

  return (
    <div className="container page">
      <nav className="breadcrumb">
        <a href="/">Trang chủ</a> <span>/</span> <a href="/gio-hang">Giỏ hàng</a> <span>/</span> <span>Thanh toán</span>
      </nav>
      <h1 style={{ fontSize: 22, marginBottom: 14 }}>Thanh toán đơn hàng</h1>

      <div className="checkout-grid">
        <div style={{ display: 'grid', gap: 14 }}>
          <section className="card pad" style={{ display: 'grid', gap: 12 }}>
            <b style={{ fontSize: 15 }}>
              <Icon name="map-pin" size={16} /> Thông tin nhận hàng
            </b>
            {addresses.length ? (
              <div className="field">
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
                <label htmlFor="ck-name">Họ tên người nhận</label>
                <input className="input" id="ck-name" placeholder="Nguyễn Văn A" {...field('name')} />
              </div>
              <div className="field">
                <label htmlFor="ck-phone">Số điện thoại</label>
                <input className="input" id="ck-phone" placeholder="0912345678" inputMode="tel" {...field('phone')} />
              </div>
            </div>
            <div className="field">
              <label htmlFor="ck-email">Email (nhận hoá đơn)</label>
              <input className="input" id="ck-email" placeholder="email@example.com" inputMode="email" {...field('email')} />
            </div>
            <div className="grid-3">
              <div className="field">
                <label htmlFor="ck-province">Tỉnh / Thành phố</label>
                <input className="input" id="ck-province" list="province-list" placeholder="Hà Nội" {...field('province')} />
                <datalist id="province-list">
                  {PROVINCES.map((province) => (
                    <option value={province} key={province}></option>
                  ))}
                </datalist>
              </div>
              <div className="field">
                <label htmlFor="ck-district">Quận / Huyện</label>
                <input className="input" id="ck-district" placeholder="Cầu Giấy" {...field('district')} />
              </div>
              <div className="field">
                <label htmlFor="ck-ward">Phường / Xã</label>
                <input className="input" id="ck-ward" placeholder="Dịch Vọng" {...field('ward')} />
              </div>
            </div>
            <div className="field">
              <label htmlFor="ck-detail">Địa chỉ chi tiết</label>
              <input className="input" id="ck-detail" placeholder="Số nhà, đường, toà nhà…" {...field('detail')} />
            </div>
            {user && !addressId && addresses.length < 10 ? (
              <label className="acc-check" htmlFor="ck-save-address">
                <input id="ck-save-address" type="checkbox" checked={saveAddress} onChange={(event: any) => setSaveAddress(event.target.checked)} />
                Lưu địa chỉ này vào sổ địa chỉ để lần sau mua nhanh hơn
              </label>
            ) : null}
            <div className="field">
              <label htmlFor="ck-note">Ghi chú cho người bán</label>
              <textarea
                className="textarea"
                id="ck-note"
                placeholder="Ví dụ: giao giờ hành chính, gọi trước khi giao…"
                {...field('note')}
              ></textarea>
            </div>
          </section>

          <section className="card pad" style={{ display: 'grid', gap: 10 }}>
            <b style={{ fontSize: 15 }}>
              <Icon name="truck" size={16} /> Phương thức vận chuyển
            </b>
            <div className="radio-list" id="ship-options">
              {!shipInfo.loaded ? <span className="tiny muted">Đang tải phí giao hàng…</span> : null}
              {shipInfo.options.map((option) => {
                const selected = shipping === option.key;
                const fee = shippingFeeOf(shipInfo, option.key, subtotal);
                return (
                  <label className={'radio-card' + (selected ? ' selected' : '')} key={option.key}>
                    <input
                      type="radio"
                      name="ship"
                      value={option.key}
                      checked={selected}
                      onChange={() => setShipping(option.key)}
                    />
                    <span style={{ flex: 1 }}>
                      <b>{option.label}</b>
                      <span>{option.desc + (option.freeFrom ? ' · miễn phí từ ' + money(option.freeFrom) : '')}</span>
                    </span>
                    <b style={{ color: 'var(--red)' }}>{money(fee)}</b>
                  </label>
                );
              })}
            </div>
          </section>

          <section className="card pad" style={{ display: 'grid', gap: 10 }}>
            <b style={{ fontSize: 15 }}>
              <Icon name="wallet" size={16} /> Phương thức thanh toán
            </b>
            <div className="radio-list" id="pay-options">
              {payOptions.map((option) => {
                const selected = payment === option.key;
                return (
                  <label className={'radio-card' + (selected ? ' selected' : '')} key={option.key}>
                    <input
                      type="radio"
                      name="pay"
                      value={option.key}
                      checked={selected}
                      onChange={() => setPayment(option.key)}
                    />
                    <span style={{ flex: 1 }}>
                      <b>{option.label}</b>
                      <span>{option.desc}</span>
                    </span>
                    <Icon name={option.icon} size={18} style={{ color: '#5b6675' }} />
                  </label>
                );
              })}
            </div>
            <div className="notice" id="pay-hint">
              {PAY_HINTS[payment]}
            </div>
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
        </div>

        <div className="co-side">
        <aside className="card pad" style={{ display: 'grid', gap: 10 }} id="order-summary">
          <b style={{ fontSize: 15 }}>{'Đơn hàng (' + items.length + ' sản phẩm)'}</b>
          <div>
            {items.map((item) => (
              <div className="mini-line" key={item.id}>
                <img src={item.thumb} alt={item.name} width={52} height={52} loading="lazy" />
                <div>
                  <div className="nm">{item.name}</div>
                  <div className="tiny muted">{'SL: ' + item.qty + ' · ' + money(unitOf(item.id, item.price)) + '/túi'}</div>
                </div>
                <div className="bold">{money(unitOf(item.id, item.price) * item.qty)}</div>
              </div>
            ))}
          </div>

          {partnerOrder ? (
            <p className="tiny muted" id="partner-price-note">
              Đơn hàng áp dụng giá sỉ / giá riêng của tài khoản — không dùng kèm mã giảm giá.
            </p>
          ) : flashOrder ? (
            <p className="tiny muted" id="flash-voucher-note">
              Giỏ hàng có sản phẩm đang Flash Sale — không dùng kèm mã giảm giá.
            </p>
          ) : (
          <div className="field">
            <label htmlFor="ck-voucher">Mã giảm giá</label>
            <div className="row" style={{ gap: 8 }}>
              <input
                className="input"
                id="ck-voucher"
                placeholder="Nhập mã VC10…"
                style={{ flex: 1 }}
                value={voucherCode}
                onChange={(event: any) => setVoucherCode(event.target.value)}
              />
              <button className="btn btn-ghost btn-sm" type="button" id="voucher-btn" disabled={applying} onClick={applyVoucher}>
                Áp dụng
              </button>
            </div>
            <div className="tiny" id="voucher-msg" style={{ color: voucherError ? '#c4170f' : '#0c7a37' }}>
              {voucherMessage}
            </div>
          </div>
          )}

          <div className="summary-row">
            <span>Tạm tính</span>
            <b id="sum-subtotal">{money(subtotal)}</b>
          </div>
          <div className="summary-row">
            <span>Phí vận chuyển</span>
            <b id="sum-ship">{!shipInfo.loaded ? '…' : shippingFee ? money(shippingFee) : 'Miễn phí'}</b>
          </div>
          <div className="summary-row" id="discount-row" style={{ display: discount && !noVoucher ? 'flex' : 'none', color: '#0c7a37' }}>
            <span>Giảm giá</span>
            <b id="sum-discount">{'-' + money(discount)}</b>
          </div>
          <div className="summary-row summary-total">
            <span>Tổng thanh toán</span>
            <span className="price" id="sum-total">
              {money(total)}
            </span>
          </div>
          <button className="btn btn-block btn-lg" type="button" id="place-order" disabled={placing || !!creditBlock} onClick={placeOrder}>
            {placing ? 'Đang xử lý…' : 'Đặt hàng'}
          </button>
          {creditBlock ? (
            <p className="tiny center" id="credit-block-note" style={{ color: '#c4170f', margin: 0 }}>
              Chưa đặt được đơn công nợ — xem thông báo ở mục Phương thức thanh toán.
            </p>
          ) : null}
          <p className="tiny muted center">
            Bằng việc đặt hàng, bạn đồng ý với{' '}
            <a href="/dieu-khoan-su-dung" style={{ color: 'var(--blue)' }}>
              điều khoản
            </a>{' '}
            của Việt Cam.
          </p>
        </aside>
        {insOffer ? <InsuranceOfferNote offer={insOffer} context="cart" /> : null}
        </div>
      </div>
    </div>
  );
}

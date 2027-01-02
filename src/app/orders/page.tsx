import { INSURER_NAMES } from '../../lib/insurance-rule.js';
import { InsuranceOfferNote } from '../../components/insurance-offer.tsx';
import { InsuranceQrModal, InsuranceRegisterCard } from '../../components/insurance-register.tsx';
import { OrderActions } from '../../components/order-actions.tsx';
import { RefundCard, RefundChip } from '../../components/refund-request.tsx';
import { Icon } from '../../components/icon.tsx';
import { EmptyState } from '../../components/empty-state.tsx';
import { LoadingRow } from '../../components/loading-row.tsx';
import { StatusChip } from '../../components/status-chip.tsx';
import { useLoad } from '../../hooks/use-load.ts';
import { useStore } from '../../hooks/use-store.ts';
import { getSession, subscribeSession } from '../../features/auth/store.ts';
import { fetchOrder, fetchOrders, saveOrderInvoice } from '../../services/orders.ts';
import { EMPTY_BUYER, InvoiceFields, InvoiceTaxRows } from '../../components/invoice-form.tsx';
import { validateInvoiceBuyer } from '../../lib/invoice-tax.js';
import { errorMessage } from '../../lib/api.ts';
import { PAYMENT_LABELS, STATUS_MAP } from '../../constants/index.ts';
import { formatDate } from '../../lib/format.ts';
import { toast } from '../../features/toast/store.ts';
import { tonsText } from '../../lib/wholesale.js';
import { money } from '../../lib/money.ts';

import type { InvoiceBuyer, Order, OrderInvoice, OrderItem, OrderPolicy, OrderRefund, OrdersResponse, PageProps } from '../../types/index.ts';

type OrdersData = { kind: 'detail'; order: Order } | { kind: 'list'; list: OrdersResponse };

function Timeline({ status }: { status: string }) {
  const steps = ['pending', 'confirmed', 'shipping', 'completed'];
  const currentIndex = steps.indexOf(status);
  return (
    <div className="timeline">
      {steps.map((step, index) => {
        const cls = status === 'cancelled' ? '' : index < currentIndex ? 'done' : index === currentIndex ? 'current' : '';
        return (
          <div className={'tl-step ' + cls} key={step}>
            {STATUS_MAP[step].label}
          </div>
        );
      })}
    </div>
  );
}

function ItemsList({ items }: { items: OrderItem[] }) {
  return (
    <>
      {(items || []).map((item, index) => (
        <div className="mini-line" key={(item.productId || '') + index}>
          {item.unit === 'kg' ? <span className="mini-line-bulk"><Icon name="wheat" size={24} /></span> : (
            <a href={'/san-pham/' + encodeURIComponent(item.productId || '')}>
              <img src={item.thumb} alt={item.name} width={52} height={52} loading="lazy" />
            </a>
          )}
          <div>
            <div className="nm">{item.name}</div>
            <div className="tiny muted">{item.unit === 'kg' ? tonsText(item.qty / 1000) + ' tấn × ' + money(item.price * 1000) + '/tấn' : money(item.price) + ' × ' + item.qty}</div>
          </div>
          <div className="bold">{money(item.price * item.qty)}</div>
        </div>
      ))}
    </>
  );
}

/** Đơn mua sỉ theo tấn: phí vận chuyển Việt Cam báo khi gọi xác nhận. */
const isBulk = (order: Order) => (order.items || []).some((item) => item.unit === 'kg');

function SummaryRows({ order }: { order: Order }) {
  return (
    <>
      <div className="summary-row">
        <span>Tạm tính</span>
        <b>{money(order.subtotal)}</b>
      </div>
      <div className="summary-row">
        <span>Phí vận chuyển</span>
        <b>{order.shippingFee ? money(order.shippingFee) : isBulk(order) ? 'Báo khi xác nhận' : 'Miễn phí'}</b>
      </div>
      {order.discount ? (
        <div className="summary-row" style={{ color: '#0c7a37' }}>
          <span>{'Giảm giá' + (order.voucherCode ? ' (' + order.voucherCode + ')' : '')}</span>
          <b>{'-' + money(order.discount)}</b>
        </div>
      ) : null}
      <div className="summary-row summary-total">
        <span>Tổng cộng</span>
        <span className="price">{money(order.total)}</span>
      </div>
    </>
  );
}

function statusNotice(status: string): string {
  if (status === 'pending') return 'Việt Cam đã nhận đơn và sẽ gọi xác nhận trong 15 phút.';
  if (status === 'confirmed') return 'Đơn đã được xác nhận và đang chuẩn bị hàng.';
  if (status === 'shipping') return 'Đơn đang trên đường giao tới bạn.';
  if (status === 'completed') return 'Đơn đã giao thành công. Cảm ơn bạn đã mua sắm tại Việt Cam!';
  return 'Đơn hàng đã huỷ. Nếu cần hỗ trợ, vui lòng liên hệ Việt Cam.';
}

function CopyButton({ value, label }: { value: string; label: string }) {
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      toast('Đã sao chép ' + label, 'ok');
    } catch (_) {
      toast('Không sao chép được, vui lòng chép thủ công', 'err');
    }
  };
  return (
    <button type="button" className="bt-copy" onClick={copy} aria-label={'Sao chép ' + label}>
      <Icon name="copy" size={14} /> Sao chép
    </button>
  );
}

/** Chuyển nhanh 24/7 (kể cả quét VietQR) thường chỉ nhận dưới 500 triệu mỗi lần → đơn lớn hơn được nhắc cách chuyển, không chặn. */
const INSTANT_TRANSFER_LIMIT = 500_000_000;

/** Thanh toán chuyển khoản: QR VietQR theo số tiền + thông tin tài khoản (server cấp từ cấu hình Admin). */
function BankTransferCard({ order, onPaid }: { order: Order; onPaid: (fresh: Order) => void }) {
  const t = order.bankTransfer;
  // Theo dõi trạng thái thanh toán: SePay xác nhận tự động (kiểm tra mỗi 10 giây) hoặc kế toán xác nhận thủ công
  // (mỗi 30 giây). Khi người mua quay lại tab sau khi chuyển khoản bằng app ngân hàng → kiểm tra ngay.
  React.useEffect(() => {
    if (!t) return;
    let stopped = false;
    let busy = false;
    const startedAt = Date.now();
    const check = async () => {
      if (stopped || busy || document.visibilityState === 'hidden') return;
      if (Date.now() - startedAt > 45 * 60 * 1000) { stop(); return; }
      busy = true;
      try {
        const fresh = await fetchOrder(order.code);
        if (!stopped && fresh.order && fresh.order.paymentStatus === 'paid') { stop(); onPaid(fresh.order); }
      } catch (_) { /* thử lại lần sau */ }
      busy = false;
    };
    const timer = window.setInterval(check, t.autoConfirm ? 10000 : 30000);
    const onVisible = () => { if (document.visibilityState === 'visible') check(); };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    function stop() {
      stopped = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    }
    return stop;
  }, [order.code, t && t.autoConfirm]);
  if (!t) return null;
  const rows: [string, string, boolean][] = [
    ['Ngân hàng', t.bankName, false],
    ['Số tài khoản', t.accountNumber, true],
    ['Chủ tài khoản', t.accountHolder, false],
    ['Số tiền', money(t.amount), true],
    ['Nội dung chuyển khoản', t.content, true],
  ];
  return (
    <section className="card pad bt-card" id="bank-transfer">
      <b style={{ fontSize: 15 }}><Icon name="qr-code" size={16} /> Thanh toán chuyển khoản</b>
      <div className="bt-body">
        <figure className="bt-qr">
          <div className="bt-qr-img" role="img" aria-label={'Mã VietQR chuyển ' + money(t.amount) + ' tới ' + t.bankName + ' ' + t.accountNumber} dangerouslySetInnerHTML={{ __html: t.qrSvg }} />
          <figcaption>Quét bằng ứng dụng ngân hàng — số tiền và nội dung đã điền sẵn</figcaption>
        </figure>
        <dl className="bt-info">
          {rows.map(([label, value, copy]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>
                <b className={label === 'Số tiền' ? 'price' : ''}>{value}</b>
                {copy ? <CopyButton value={label === 'Số tiền' ? String(t.amount) : value} label={label.toLowerCase()} /> : null}
              </dd>
            </div>
          ))}
          {t.branch ? <div><dt>Chi nhánh</dt><dd>{t.branch}</dd></div> : null}
        </dl>
      </div>
      <p className="notice" style={{ margin: 0 }}>
        {'Vui lòng chuyển đúng số tiền và giữ nguyên nội dung "' + t.content + '" để Việt Cam đối soát. '}
        {t.autoConfirm ? 'Đơn hàng được tự động ghi nhận đã thanh toán ngay khi tiền về.' : 'Việt Cam sẽ xác nhận sau khi kiểm tra giao dịch.'}
      </p>
      {t.amount >= INSTANT_TRANSFER_LIMIT ? (
        <p className="notice" style={{ margin: 0 }}>
          Nếu ứng dụng ngân hàng không cho chuyển nhanh số tiền này, hãy chọn <b>chuyển khoản thường</b> hoặc chuyển tại quầy, với đúng số tài khoản, số tiền và nội dung ở trên. Chuyển thường có thể đến trong ngày làm việc.
        </p>
      ) : null}
      {order.insuranceOffer ? <InsuranceOfferNote offer={order.insuranceOffer} /> : null}
      <p className="bt-waiting" role="status"><span className="bt-dot" aria-hidden="true" /> Đang chờ thanh toán — trang này sẽ tự báo khi Việt Cam nhận được tiền.</p>
    </section>
  );
}

/** Thông báo thanh toán thành công cho đơn chuyển khoản (hiện khi đơn đã được ghi nhận thanh toán). */
function PaidCard({ order, justPaid }: { order: Order; justPaid: boolean }) {
  const ref = React.useRef<HTMLElement | null>(null);
  const withInsurance = !!registerUrlOf(order);
  React.useEffect(() => {
    if (justPaid && ref.current) { ref.current.scrollIntoView({ behavior: 'smooth', block: 'center' }); ref.current.focus(); }
  }, [justPaid]);
  const paidAt = order.paidAt;
  const message = 'Việt Cam đã nhận được ' + money(order.total) + ' cho đơn ' + order.code + (paidAt ? ' lúc ' + formatDate(paidAt, true) : '') + '.';
  if (withInsurance && order.insuranceOffer) {
    // Đơn có bảo hiểm: gộp báo thanh toán thành công + chính sách bảo hiểm + QR đăng ký trong một khối.
    return (
      <div ref={ref as any} tabIndex={-1} style={{ outline: 'none' }} id="payment-success" role="status" aria-live="polite">
        <InsuranceRegisterCard
          offer={order.insuranceOffer}
          url={registerUrlOf(order)}
          success={(
            <div className={'ins-reg-success' + (justPaid ? ' bt-paid-new' : '')}>
              <span className="bt-paid-icon" aria-hidden="true"><Icon name="check" size={26} /></span>
              <div>
                <b className="bt-paid-title">Thanh toán thành công</b>
                <p>{message}</p>
                <p className="tiny muted">Đơn hàng đang được chuẩn bị — theo dõi trạng thái giao hàng bên dưới. Đăng ký bảo hiểm ngay để nhận quyền lợi.</p>
              </div>
            </div>
          )}
        />
      </div>
    );
  }
  return (
    <section ref={ref} tabIndex={-1} className={'card pad bt-paid' + (justPaid ? ' bt-paid-new' : '')} id="payment-success" role="status" aria-live="polite">
      <span className="bt-paid-icon" aria-hidden="true"><Icon name="check" size={30} /></span>
      <div>
        <b className="bt-paid-title">Thanh toán thành công</b>
        <p>{message}</p>
        <p className="tiny muted">Đơn hàng đang được chuẩn bị. Bạn có thể theo dõi trạng thái giao hàng ngay bên dưới.</p>
      </div>
    </section>
  );
}

const POLICY_STATUS: Record<string, string> = { activated: 'Đang hiệu lực', expired: 'Đã hết hạn', cancelled: 'Đã huỷ', issued: 'Chờ xác nhận đơn' };

/** Bảo hiểm của đơn (số suất theo src/lib/insurance-rule.js), có hiệu lực khi đã đăng ký và Việt Cam đã xác nhận đơn. */
function InsuranceCard({ order }: { order: Order }) {
  const list = order.insurance || [];
  if (!list.length) return null;
  // Có link đăng ký của đơn vị bảo hiểm → khách đăng ký ở đó (thẻ QR phía trên), không khai CCCD trên web.
  const external = !!(order.insuranceOffer && order.insuranceOffer.registerUrl);
  const waiting = external ? [] : list.filter((p) => p.needsInfo);
  const missing = waiting.length;
  const registerBy = missing ? waiting[0].registerBy : 0;
  return (
    <section className="card pad od-ins" id="order-insurance">
      <b style={{ fontSize: 15 }}><Icon name="shield-check" size={16} /> {'Bảo hiểm của đơn (' + list.length + ' suất)'}</b>
      <p className="tiny muted" style={{ margin: 0 }}>
        Thời hạn tính từ khi bạn đăng ký xong và Việt Cam đã xác nhận đơn.{' '}
        {missing ? 'Còn ' + missing + ' suất chưa đăng ký — bấm "Đăng ký bảo hiểm" để khai thông tin và xác nhận bằng mã OTP.' : ''}
        {registerBy ? <> Đăng ký trước hết ngày <b>{formatDate(registerBy)}</b>, quá hạn suất không còn giá trị.</> : null}
      </p>
      <ul>
        {list.map((p) => (
          <li key={p.code}>
            <div className="od-ins-row">
              <div>
                <b>{'Suất ' + p.seq + ': ' + (p.beneficiaryName || 'Người mua')}</b>
                <span className="tiny muted">{(p.relation === 'relative' ? 'Người thân' : 'Bản thân') + (p.beneficiaryId ? ' · CCCD ' + p.beneficiaryId : '') + ((INSURER_NAMES as Record<string, string>)[p.insurer || ''] ? ' · ' + (INSURER_NAMES as Record<string, string>)[p.insurer || ''] : '') + ' · ' + p.code + (p.activatedAt && p.expiresAt ? ' · hiệu lực ' + formatDate(p.activatedAt) + ' – ' + formatDate(p.expiresAt) : '')}</span>
              </div>
              <div className="od-ins-right">
                {p.needsInfo && !external ? <span className="chip chip-amber">Chưa đăng ký</span> : <span className={'chip ' + (p.status === 'activated' ? 'chip-green' : '')}>{p.lapsed ? 'Quá hạn đăng ký' : POLICY_STATUS[p.status] || p.status}</span>}
                {p.hasCertificate ? (
                  <a className="btn btn-ghost btn-sm" href={'/bao-hiem/giay-chung-nhan/' + encodeURIComponent(p.code)} data-cert={p.code}>Giấy chứng nhận</a>
                ) : null}
                {p.hasApplication ? (
                  <a className="btn btn-ghost btn-sm" href={'/bao-hiem/ban-yeu-cau/' + encodeURIComponent(p.code)} data-app={p.code}>Bản yêu cầu</a>
                ) : null}
                {p.needsInfo && !external ? (
                  <a className="btn btn-sm" href={'/kich-hoat?suat=' + encodeURIComponent(p.code)} data-declare={p.seq}>Đăng ký bảo hiểm</a>
                ) : null}
              </div>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Hoá đơn của đơn: xem trạng thái, thêm / sửa thông tin trước khi đơn giao xong. */
function InvoiceCard({ order }: { order: Order }) {
  const [invoice, setInvoice] = React.useState<OrderInvoice | null>(order.invoice || null);
  const [editing, setEditing] = React.useState(false);
  const [buyer, setBuyer] = React.useState<InvoiceBuyer>(EMPTY_BUYER);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [saving, setSaving] = React.useState(false);
  const open = order.status !== 'cancelled' && order.status !== 'completed' && (!invoice || invoice.status !== 'issued');
  if (!open && (!invoice || (order.status === 'cancelled' && invoice.status !== 'issued'))) return null;
  const start = () => {
    setBuyer(invoice
      ? { type: invoice.type, name: invoice.name, taxCode: invoice.taxCode, address: invoice.address, email: invoice.email }
      : { ...EMPTY_BUYER, email: order.email || '' });
    setErrors({});
    setEditing(true);
  };
  const save = async (event: any) => {
    event.preventDefault();
    const checked = validateInvoiceBuyer(buyer);
    setErrors(checked.errors);
    if (Object.keys(checked.errors).length) return;
    setSaving(true);
    try {
      const result = await saveOrderInvoice(order.code, checked.data as InvoiceBuyer);
      setInvoice(result.invoice);
      setEditing(false);
      toast('Đã lưu thông tin hoá đơn', 'ok');
    } catch (error) {
      toast(errorMessage(error), 'err');
    } finally {
      setSaving(false);
    }
  };
  return (
    <section className="card pad" id="order-invoice" style={{ display: 'grid', gap: 10 }}>
      <div className="row-between">
        <b style={{ fontSize: 15 }}><Icon name="receipt-text" size={16} /> Hoá đơn</b>
        {invoice ? <span className={'chip ' + (invoice.status === 'issued' ? 'chip-green' : 'chip-amber')}>{invoice.status === 'issued' ? 'Đã xuất' : 'Chờ xuất'}</span> : null}
      </div>
      {editing ? (
        <form className="inv-form" onSubmit={save} noValidate>
          <InvoiceFields value={buyer} errors={errors} onChange={(next) => { setBuyer(next); setErrors({}); }} />
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn btn-sm" type="submit" id="inv-submit" disabled={saving}>{saving ? 'Đang lưu…' : 'Lưu thông tin'}</button>
            <button className="btn btn-ghost btn-sm" type="button" onClick={() => setEditing(false)}>Huỷ</button>
          </div>
        </form>
      ) : invoice ? (
        <>
          <p style={{ fontSize: 13.5, margin: 0 }}><b>{invoice.name}</b>{invoice.taxCode ? ' · ' + invoice.taxCode : ''}</p>
          <p className="tiny muted" style={{ margin: 0 }}>{invoice.address + ' · ' + invoice.email}</p>
          <InvoiceTaxRows tax={invoice.tax} />
          {invoice.status === 'issued' ? (
            <p style={{ fontSize: 13.5, margin: 0 }}>{'Số hoá đơn: '}<b>{invoice.invoiceNo}</b>{invoice.lookupUrl ? <>{' · '}<a href={invoice.lookupUrl} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--blue)' }}>Tra cứu hoá đơn</a></> : null}</p>
          ) : null}
          {open ? <button className="btn btn-ghost btn-sm" type="button" id="inv-edit" style={{ justifySelf: 'start' }} onClick={start}>Sửa thông tin</button> : null}
        </>
      ) : (
        <>
          <p className="tiny muted" style={{ margin: 0 }}>Cần hoá đơn có tên và mã số thuế? Gửi thông tin trước khi đơn giao xong.{isBulk(order) ? '' : ' Không phải trả thêm.'}</p>
          <button className="btn btn-ghost btn-sm" type="button" id="inv-add" style={{ justifySelf: 'start' }} onClick={start}>Yêu cầu xuất hoá đơn</button>
        </>
      )}
    </section>
  );
}

/**
 * Link đăng ký bảo hiểm (cho mã QR) hiện sau khi thanh toán: chuyển khoản → khi tiền đã về; COD / công nợ → ngay khi đặt.
 * Có link của đơn vị bảo hiểm thì dùng link đó; không thì trang đăng ký trên web cho suất đầu tiên chưa đăng ký.
 */
function registerUrlOf(order: Order): string {
  const offer = order.insuranceOffer;
  if (!offer || order.status === 'cancelled') return '';
  if (order.paymentMethod === 'bank' && order.paymentStatus !== 'paid') return '';
  if (offer.registerUrl) return offer.registerUrl;
  const slot = (order.insurance || []).find((p) => p.needsInfo);
  return slot ? location.origin + '/kich-hoat?suat=' + encodeURIComponent(slot.code) : '';
}

/** Popup báo đã nhận chuyển khoản. Đơn có bảo hiểm dùng InsuranceQrModal (cũng báo thanh toán thành công) để không hiện 2 popup. */
function PaidModal({ order, onClose }: { order: Order; onClose: () => void }) {
  const ok = React.useRef<HTMLButtonElement | null>(null);
  const close = React.useRef(onClose);
  close.current = onClose;
  React.useEffect(() => {
    const before = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    if (ok.current) ok.current.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') close.current(); };
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = before; };
  }, []);
  return (
    <div className="modal-backdrop" onClick={(event: any) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="modal modal-sm paid-modal" role="dialog" aria-modal="true" aria-labelledby="paid-modal-title">
        <button className="modal-x" type="button" onClick={onClose} aria-label="Đóng"><Icon name="x" size={18} /></button>
        <span className="paid-modal-icon" aria-hidden="true"><Icon name="check" size={40} /></span>
        <h2 id="paid-modal-title">Chuyển khoản thành công</h2>
        <p className="paid-modal-amount">{money(order.total)}</p>
        <p>Việt Cam đã nhận được tiền. Cảm ơn bạn đã đặt hàng!</p>
        <dl>
          <div><dt>Mã đơn hàng</dt><dd>{order.code}</dd></div>
          {order.paidAt ? <div><dt>Thời gian</dt><dd>{formatDate(order.paidAt, true)}</dd></div> : null}
        </dl>
        <button className="btn" type="button" ref={ok} onClick={onClose}>Xem đơn hàng</button>
        <a className="btn btn-ghost" href="/">Tiếp tục mua hàng</a>
      </div>
    </div>
  );
}

/** Khách trả tiền trong app ngân hàng rồi mới mở lại trang: vẫn báo, nếu tiền về trong 30 phút qua và chưa báo lần nào. */
const PAID_SEEN_KEY = 'vc_paid_seen_';
function paidRecently(order: Order): boolean {
  if (order.paymentMethod !== 'bank' || order.paymentStatus !== 'paid' || order.status === 'cancelled' || !order.paidAt) return false;
  if (Date.now() / 1000 - Number(order.paidAt) > 1800) return false;
  try { return localStorage.getItem(PAID_SEEN_KEY + order.code) !== '1'; } catch (_) { return false; }
}

/** Popup QR bảo hiểm tự mở một lần cho mỗi đơn (ghi nhớ trên máy khách, không phải dữ liệu nhạy cảm). */
const QR_SEEN_KEY = 'vc_insqr_seen_';
function qrSeen(code: string): boolean {
  try { return localStorage.getItem(QR_SEEN_KEY + code) === '1'; } catch (_) { return false; }
}
function markQrSeen(code: string): void {
  try { localStorage.setItem(QR_SEEN_KEY + code, '1'); } catch (_) { /* trình duyệt chặn lưu trữ: bỏ qua */ }
}

function OrderDetail({ order: initial }: { order: Order }) {
  const [order, setOrder] = React.useState(initial);
  const [justPaid, setJustPaid] = React.useState(false);
  const [qrOpen, setQrOpen] = React.useState(false);
  const [paidOpen, setPaidOpen] = React.useState(false);
  const onPaid = (fresh: Order) => { setOrder(fresh); setJustPaid(true); };
  const onCancelled = () => { fetchOrder(order.code).then((r) => setOrder(r.order)).catch(() => setOrder((o) => ({ ...o, status: 'cancelled', bankTransfer: null }))); };
  const onRefund = (refund: OrderRefund) => setOrder((o) => ({ ...o, refund }));
  const refreshOrder = () => { fetchOrder(order.code).then((r) => setOrder(r.order)).catch((error) => toast(errorMessage(error), 'err')); };
  const refundShown = !!order.refund && order.refund.status !== 'withdrawn';
  const canRegister = !!registerUrlOf(order);
  React.useEffect(() => {
    // Tự mở khi vừa nhận tiền, hoặc lần đầu khách mở đơn đã đủ điều kiện đăng ký bảo hiểm.
    if (canRegister && (justPaid || !qrSeen(order.code))) { markQrSeen(order.code); setQrOpen(true); }
  }, [canRegister, justPaid, order.code]);
  React.useEffect(() => {
    if (!justPaid && !paidRecently(order)) return;
    try { localStorage.setItem(PAID_SEEN_KEY + order.code, '1'); } catch (_) { /* trình duyệt chặn lưu trữ: bỏ qua */ }
    if (!canRegister) setPaidOpen(true);
  }, [justPaid, order.code]);
  const qrHeading = order.paymentMethod === 'bank' ? 'Thanh toán thành công' : 'Đặt hàng thành công';
  return (
    <div className="container page">
      <nav className="breadcrumb">
        <a href="/">Trang chủ</a> <span>/</span> <a href="/don-hang">Đơn hàng</a> <span>/</span> <span>{order.code}</span>
      </nav>
      <div className="page-head">
        <div>
          <h1>{'Đơn hàng ' + order.code}</h1>
          <p className="tiny muted" style={{ marginTop: 4 }}>
            {'Đặt lúc ' + formatDate(order.createdAt, true) + ' · '}
            <StatusChip status={order.status} />
            {order.orderType === 'quote' ? <span className="chip chip-blue" style={{ marginLeft: 6 }}>Theo báo giá</span> : order.orderType === 'b2b' ? <span className="chip chip-blue" style={{ marginLeft: 6 }}>Đơn sỉ</span> : null}
          </p>
        </div>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <OrderActions order={order} onCancelled={onCancelled} onRefund={onRefund} />
          <a className="btn btn-ghost btn-sm" href="/don-hang">
            <Icon name="arrow-left" size={14} /> Tất cả đơn hàng
          </a>
        </div>
      </div>

      <div className="checkout-grid">
        <div style={{ display: 'grid', gap: 14 }}>
          <RefundCard order={order} onChanged={refreshOrder} />
          {order.paymentMethod === 'bank' && order.paymentStatus === 'paid' ? (order.status === 'cancelled' || (refundShown && order.refund?.status !== 'rejected')) ? null : <PaidCard order={order} justPaid={justPaid} /> : <BankTransferCard order={order} onPaid={onPaid} />}
          {registerUrlOf(order) && order.paymentMethod !== 'bank' && order.insuranceOffer ? <InsuranceRegisterCard offer={order.insuranceOffer} url={registerUrlOf(order)} /> : null}
          {qrOpen && canRegister && order.insuranceOffer ? (
            <InsuranceQrModal offer={order.insuranceOffer} url={registerUrlOf(order)} orderCode={order.code} heading={qrHeading} amount={order.total} onClose={() => setQrOpen(false)} />
          ) : null}
          {paidOpen ? <PaidModal order={order} onClose={() => setPaidOpen(false)} /> : null}
          <InsuranceCard order={order} />
          <section className="card pad">
            <b style={{ fontSize: 15 }}>Trạng thái đơn hàng</b>
            <Timeline status={order.status} />
            <div className="notice" style={{ marginTop: 10 }}>
              {isBulk(order) && order.status === 'pending' ? 'Việt Cam đã nhận đơn sỉ và sẽ gọi xác nhận phí vận chuyển, lịch giao hàng.' : statusNotice(order.status)}
            </div>
          </section>
          <section className="card pad">
            <b style={{ fontSize: 15 }}>Sản phẩm</b>
            <div style={{ marginTop: 8 }}>
              <ItemsList items={order.items} />
            </div>
            <div style={{ marginTop: 10 }}>
              <SummaryRows order={order} />
            </div>
          </section>
          <InvoiceCard order={order} />
        </div>

        <aside style={{ display: 'grid', gap: 14 }}>
          <section className="card pad" style={{ display: 'grid', gap: 6 }}>
            <b style={{ fontSize: 15 }}>Địa chỉ nhận hàng</b>
            <p style={{ fontSize: 13.5 }}>
              <b>{order.name}</b> · {order.phone}
            </p>
            <p className="tiny muted">{order.address}</p>
            {order.note ? <p className="tiny muted">{'Ghi chú: ' + order.note}</p> : null}
          </section>
          <section className="card pad" style={{ display: 'grid', gap: 6 }}>
            <b style={{ fontSize: 15 }}>Thanh toán</b>
            <p style={{ fontSize: 13.5 }}>{PAYMENT_LABELS[order.paymentMethod] || order.paymentMethod}</p>
            <p className="tiny muted">
              {order.paymentMethod === 'cod'
                ? 'Thanh toán khi nhận hàng.'
                : order.paymentMethod === 'credit'
                  ? order.paymentStatus === 'paid'
                    ? 'Đã thanh toán công nợ cho đơn này.'
                    : order.status === 'pending'
                      ? 'Công nợ được ghi nhận khi Việt Cam xác nhận đơn.'
                      : 'Đơn đã ghi vào công nợ — xem hạn thanh toán tại trang Công nợ.'
                  : order.paymentStatus === 'paid' ? 'Đã thanh toán.' : order.paymentStatus === 'refunded' ? 'Đã hoàn tiền.' : 'Đơn hàng ở trạng thái chờ thanh toán.'}
            </p>
          </section>
          <a className="btn btn-ghost" href="/tro-giup">
            Cần hỗ trợ? Liên hệ Việt Cam
          </a>
        </aside>
      </div>
    </div>
  );
}

function OrderList({ list }: { list: OrdersResponse }) {
  const [orders, setOrders] = React.useState<Order[]>(list.orders || []);
  const [page, setPage] = React.useState(1);
  const [more, setMore] = React.useState(!!list.hasMore);
  const [busy, setBusy] = React.useState(false);
  const loadMore = async () => {
    setBusy(true);
    try {
      const next = await fetchOrders(page + 1);
      setOrders((cur) => [...cur, ...(next.orders || []).filter((o) => !cur.some((c) => c.code === o.code))]);
      setPage(page + 1);
      setMore(!!next.hasMore);
    } catch (loadError) {
      toast(errorMessage(loadError), 'err');
    } finally {
      setBusy(false);
    }
  };
  const markRefund = (code: string, refund: OrderRefund) => setOrders((cur) => cur.map((o) => (o.code === code ? { ...o, refund } : o)));
  const markCancelled = (code: string) => setOrders((cur) => cur.map((o) => (o.code === code ? { ...o, status: 'cancelled' } : o)));

  if (!orders.length) {
    return (
      <div className="container page">
        <h1 style={{ fontSize: 22, marginBottom: 14 }}>Đơn hàng của tôi</h1>
        <div className="card">
          <EmptyState
            icon="package-open"
            title="Bạn chưa có đơn hàng nào"
            sub="Khám phá các loại gạo và đặt đơn đầu tiên tại Việt Cam."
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

  return (
    <div className="container page">
      <nav className="breadcrumb">
        <a href="/">Trang chủ</a> <span>/</span> <span>Đơn hàng của tôi</span>
      </nav>
      <div className="page-head">
        <h1>Đơn hàng của tôi</h1>
        <span className="tiny muted">{list.total + ' đơn hàng'}</span>
      </div>
      <div style={{ display: 'grid', gap: 12 }}>
        {orders.map((order) => (
          <article className="order-card" key={order.code}>
            <div className="order-head">
              <div className="row" style={{ gap: 10 }}>
                <b>{order.code}</b>
                <span className="tiny muted">{formatDate(order.createdAt, true)}</span>
              </div>
              <StatusChip status={order.status} />
              <RefundChip refund={order.refund} />
              {order.orderType === 'quote' ? <span className="chip chip-blue" style={{ marginLeft: 6 }}>Theo báo giá</span> : order.orderType === 'b2b' ? <span className="chip chip-blue" style={{ marginLeft: 6 }}>Đơn sỉ</span> : null}
            </div>
            <div className="order-body">
              <div style={{ padding: '8px 0' }}>
                <ItemsList items={order.items} />
              </div>
              <div className="row-between" style={{ borderTop: '1px solid var(--line)', paddingTop: 10, flexWrap: 'wrap' }}>
                <span className="tiny muted">
                  {(isBulk(order)
                    ? tonsText(order.items.reduce((kg, item) => kg + item.qty, 0) / 1000) + ' tấn · '
                    : (order.items || []).reduce((count, item) => count + item.qty, 0) + ' sản phẩm · ') +
                    (PAYMENT_LABELS[order.paymentMethod] || order.paymentMethod)}
                </span>
                <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
                  <span className="tiny muted">Thành tiền</span>
                  <span className="price">{money(order.total)}</span>
                  <OrderActions order={order} onCancelled={() => markCancelled(order.code)} onRefund={(refund) => markRefund(order.code, refund)} />
                  <a className="btn btn-outline btn-sm" href={'/don-hang/' + encodeURIComponent(order.code)}>
                    Chi tiết
                  </a>
                </div>
              </div>
            </div>
          </article>
        ))}
        {more ? (
          <button className="btn btn-ghost btn-sm" type="button" disabled={busy} onClick={loadMore} style={{ justifySelf: 'center' }}>
            {busy ? 'Đang tải…' : 'Xem thêm đơn hàng'}
          </button>
        ) : null}
      </div>
    </div>
  );
}

export default function OrdersPage({ params }: PageProps) {
  const session = useStore(subscribeSession, getSession);
  const signedIn = !!session.user;
  const code = params.code || '';

  const { data, error, loading } = useLoad<OrdersData | null>(async () => {
    if (!getSession().user) return null;
    if (code) {
      const result = await fetchOrder(code);
      return { kind: 'detail', order: result.order };
    }
    const list = await fetchOrders(1);
    return { kind: 'list', list };
  }, [code, signedIn]);

  if (!signedIn) {
    return (
      <div className="container page">
        <div className="card" style={{ maxWidth: 520, margin: '40px auto' }}>
          <EmptyState
            icon="package"
            title="Đăng nhập để xem đơn hàng"
            sub="Lịch sử đơn hàng được lưu theo tài khoản Việt Cam của bạn."
            action={
              <a className="btn" href={'/dang-nhap?next=' + encodeURIComponent('/don-hang')}>
                Đăng nhập
              </a>
            }
          />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="container page">
        <div className="card">
          <EmptyState
            icon="alert-triangle"
            title="Không tải được đơn hàng"
            sub={error}
            action={
              <a className="btn btn-ghost" href="/don-hang">
                Về danh sách đơn hàng
              </a>
            }
          />
        </div>
      </div>
    );
  }

  if (loading && !data) return <LoadingRow text="Đang tải…" />;
  if (!data) return null;

  return data.kind === 'detail' ? <OrderDetail order={data.order} /> : <OrderList list={data.list} />;
}

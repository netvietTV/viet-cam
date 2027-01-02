// Khách yêu cầu huỷ đơn đã thanh toán và nhận lại tiền: nút + form, và thẻ theo dõi tiến độ trên trang đơn hàng.

import { ConfirmDialog } from './confirm-dialog.tsx';
import { Icon } from './icon.tsx';
import { PickList } from './pick-list.tsx';
import type { PickOption } from './pick-list.tsx';
import { toast } from '../features/toast/store.ts';
import { ApiError, errorMessage } from '../lib/api.ts';
import { formatDate } from '../lib/format.ts';
import { money } from '../lib/money.ts';
import { REFUND_DAYS, REFUND_LABELS, REFUND_REASONS, bankHolderName, refundableOrder, validateRefund } from '../lib/refund.js';
import { fetchBanks, requestRefund, withdrawRefund } from '../services/orders.ts';
import type { Order, OrderRefund } from '../types/index.ts';

const isOpen = (r?: OrderRefund | null) => !!r && (r.status === 'pending' || r.status === 'approved');
export const canRequestRefund = (order: Order) => refundableOrder(order) && !isOpen(order.refund);

const EMPTY = { reason: '', note: '', bankCode: '', accountNumber: '', accountHolder: '' };
const FIELD_IDS: Record<string, string> = { reason: 'rf-reason', note: 'rf-note', bankCode: 'rf-bank', accountNumber: 'rf-number', accountHolder: 'rf-holder' };

function RefundForm({ order, onClose, onSent }: { order: Order; onClose: () => void; onSent: (refund: OrderRefund) => void }) {
  const [form, setForm] = React.useState(EMPTY);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [banks, setBanks] = React.useState<PickOption[]>([]);
  const [sending, setSending] = React.useState(false);
  const [failed, setFailed] = React.useState('');
  const close = React.useRef(onClose);
  close.current = onClose;

  React.useEffect(() => {
    fetchBanks().then((r) => setBanks(r.banks.map((b) => ({ value: b.code, label: b.name, note: b.fullName })))).catch((error) => setFailed(errorMessage(error)));
    const before = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape' && !event.defaultPrevented) close.current(); };
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = before; };
  }, []);

  const set = (key: string, value: string) => { setForm((f) => ({ ...f, [key]: value })); setErrors((e) => ({ ...e, [key]: '' })); };
  const showErrors = (next: Record<string, string>) => {
    setErrors(next);
    const el = document.getElementById(FIELD_IDS[Object.keys(next)[0]]);
    if (el) el.focus();
  };
  const submit = async (event: any) => {
    event.preventDefault();
    const checked = validateRefund(form);
    if (Object.keys(checked.errors).length) { showErrors(checked.errors); return; }
    setSending(true);
    setFailed('');
    try {
      const result = await requestRefund(order.code, checked.data);
      toast('Đã gửi yêu cầu huỷ và hoàn tiền', 'ok');
      onSent(result.refund);
    } catch (error) {
      const field = error instanceof ApiError ? (error as any).data?.field : '';
      if (field && FIELD_IDS[field]) showErrors({ [field]: errorMessage(error) });
      else setFailed(errorMessage(error));
      setSending(false);
    }
  };
  const err = (key: string) => (errors[key] ? <span className="field-error" id={FIELD_IDS[key] + '-err'} role="alert">{errors[key]}</span> : null);
  const aria = (key: string) => ({ 'aria-invalid': !!errors[key], 'aria-describedby': errors[key] ? FIELD_IDS[key] + '-err' : undefined });

  return (
    <div className="modal-backdrop" onMouseDown={(event: any) => { if (event.target === event.currentTarget && !sending) onClose(); }}>
      <form className="modal modal-sm rf-modal" role="dialog" aria-modal="true" aria-labelledby="rf-title" onSubmit={submit} noValidate>
        <div className="modal-head">
          <h3 id="rf-title">{'Huỷ đơn ' + order.code + ' và hoàn tiền'}</h3>
          <button className="modal-x" type="button" onClick={onClose} aria-label="Đóng"><Icon name="x" size={18} /></button>
        </div>
        <div className="modal-body">
          <div className="rf-amount"><span>Số tiền được hoàn</span><b>{money(order.total)}</b></div>
          <div className="field">
            <PickList id="rf-reason" label="Lý do huỷ" placeholder="Chọn lý do" value={form.reason} onChange={(v) => set('reason', v)} options={REFUND_REASONS.map(([value, label]) => ({ value, label }))} />
            {err('reason')}
          </div>
          <div className="field">
            <label htmlFor="rf-note">{form.reason === 'other' ? 'Ghi rõ lý do' : 'Ghi chú thêm (không bắt buộc)'}</label>
            <input className="input" id="rf-note" maxLength={300} value={form.note} onChange={(e: any) => set('note', e.target.value)} {...aria('note')} />
            {err('note')}
          </div>
          <b className="rf-sub">Tài khoản nhận tiền hoàn</b>
          <div className="field">
            <PickList id="rf-bank" label="Ngân hàng" placeholder={banks.length ? 'Chọn ngân hàng' : 'Đang tải…'} value={form.bankCode} onChange={(v) => set('bankCode', v)} options={banks} />
            {err('bankCode')}
          </div>
          <div className="field">
            <label htmlFor="rf-number">Số tài khoản</label>
            <input className="input" id="rf-number" inputMode="numeric" autoComplete="off" maxLength={24} value={form.accountNumber} onChange={(e: any) => set('accountNumber', e.target.value)} {...aria('accountNumber')} />
            {err('accountNumber')}
          </div>
          <div className="field">
            <label htmlFor="rf-holder">Tên chủ tài khoản</label>
            <input className="input" id="rf-holder" autoComplete="off" maxLength={80} placeholder="NGUYEN VAN A" value={form.accountHolder} onChange={(e: any) => set('accountHolder', e.target.value)} onBlur={() => set('accountHolder', bankHolderName(form.accountHolder))} {...aria('accountHolder')} />
            {err('accountHolder')}
          </div>
          <p className="tiny muted" style={{ margin: 0 }}>{'Kiểm tra kỹ số tài khoản. Việt Cam duyệt xong sẽ huỷ đơn và chuyển tiền trong ' + REFUND_DAYS + '.'}</p>
          {failed ? <div className="form-error" role="alert">{failed}</div> : null}
        </div>
        <div className="modal-foot">
          <button className="btn btn-ghost" type="button" disabled={sending} onClick={onClose}>Giữ đơn</button>
          <button className="btn" type="submit" id="rf-send" disabled={sending}>{sending ? 'Đang gửi…' : 'Gửi yêu cầu'}</button>
        </div>
      </form>
    </div>
  );
}

export function RefundButton({ order, onSent }: { order: Order; onSent: (refund: OrderRefund) => void }) {
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <button type="button" className="btn btn-ghost btn-sm" data-refund={order.code} onClick={() => setOpen(true)}>
        <Icon name="x" size={14} /> Yêu cầu huỷ và hoàn tiền
      </button>
      {open ? <RefundForm order={order} onClose={() => setOpen(false)} onSent={(refund) => { setOpen(false); onSent(refund); }} /> : null}
    </>
  );
}

const CHIP: Record<string, string> = { pending: 'chip-amber', approved: 'chip-blue', refunded: 'chip-green', rejected: 'chip-red' };
const CUSTOMER_LABELS: Record<string, string> = { ...REFUND_LABELS, approved: 'Đã duyệt, đang chuyển tiền', rejected: 'Không được duyệt' };

export function RefundChip({ refund }: { refund?: OrderRefund | null }) {
  if (!refund || !CHIP[refund.status]) return null;
  return <span className={'chip ' + CHIP[refund.status]} style={{ marginLeft: 6 }}>{CUSTOMER_LABELS[refund.status]}</span>;
}

/** Thẻ theo dõi yêu cầu hoàn tiền trên trang đơn hàng. */
export function RefundCard({ order, onChanged }: { order: Order; onChanged: () => void }) {
  const r = order.refund;
  const [asking, setAsking] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  if (!r || r.status === 'withdrawn') return null;
  const withdraw = async () => {
    setAsking(false);
    setBusy(true);
    try {
      await withdrawRefund(order.code);
      toast('Đã rút yêu cầu, đơn hàng tiếp tục như cũ', 'ok');
    } catch (error) {
      toast(errorMessage(error), 'err');
    } finally {
      setBusy(false);
      onChanged();
    }
  };
  const rejected = r.status === 'rejected';
  const steps: [string, number | null][] = [['Đã gửi yêu cầu', r.createdAt], ['Việt Cam duyệt, huỷ đơn', r.decidedAt], ['Đã chuyển tiền hoàn', r.refundedAt]];
  const message = rejected
    ? 'Việt Cam chưa duyệt yêu cầu này, đơn hàng vẫn được giữ. Cần trao đổi thêm, bạn vui lòng gọi hotline.'
    : r.status === 'pending'
      ? 'Việt Cam đang xem yêu cầu. Trong lúc chờ, đơn hàng chưa được giao đi.'
      : r.status === 'approved'
        ? 'Đơn đã huỷ. Tiền sẽ về tài khoản của bạn trong ' + REFUND_DAYS + '.'
        : 'Việt Cam đã chuyển tiền hoàn cho bạn. Tuỳ ngân hàng, tiền có thể vào sau ít phút đến một ngày làm việc.';
  return (
    <section className="card pad rf-card" id="order-refund" role="status">
      <div className="row-between" style={{ flexWrap: 'wrap', gap: 8 }}>
        <b style={{ fontSize: 15 }}><Icon name="wallet" size={16} /> Huỷ đơn và hoàn tiền</b>
        <span className={'chip ' + (CHIP[r.status] || '')}>{CUSTOMER_LABELS[r.status]}</span>
      </div>
      <p style={{ margin: 0 }}>{message}</p>
      {rejected ? null : (
        <ol className="rf-steps">
          {steps.map(([label, at]) => (
            <li key={label} className={at ? 'done' : ''}>
              <span className="rf-dot" aria-hidden="true">{at ? <Icon name="check" size={12} /> : null}</span>
              <span>{label}{at ? <small>{formatDate(at, true)}</small> : null}</span>
            </li>
          ))}
        </ol>
      )}
      <dl className="inv-info">
        {rejected ? <div><dt>Lý do</dt><dd>{r.decisionNote}</dd></div> : (
          <>
            <div><dt>Số tiền hoàn</dt><dd><b>{money(r.amount)}</b></dd></div>
            <div><dt>Tài khoản nhận</dt><dd>{r.bankName + ' ' + r.accountMasked + ' · ' + r.accountHolder}</dd></div>
            {r.refundRef ? <div><dt>Mã giao dịch</dt><dd>{r.refundRef}</dd></div> : null}
          </>
        )}
      </dl>
      {r.status === 'pending' ? (
        <>
          <button type="button" className="btn btn-ghost btn-sm" id="rf-withdraw" disabled={busy} style={{ justifySelf: 'start' }} onClick={() => setAsking(true)}>{busy ? 'Đang rút…' : 'Rút lại yêu cầu'}</button>
          <ConfirmDialog open={asking} icon="alert-circle" title="Rút lại yêu cầu?" message="Đơn hàng sẽ tiếp tục được chuẩn bị và giao như cũ." confirmText="Rút yêu cầu" cancelText="Đóng" onConfirm={withdraw} onCancel={() => setAsking(false)} />
        </>
      ) : null}
    </section>
  );
}

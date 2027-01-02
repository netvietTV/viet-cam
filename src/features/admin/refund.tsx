// Xử lý yêu cầu huỷ đơn và hoàn tiền của khách: duyệt / từ chối (quyền Đơn hàng) → ghi nhận đã chuyển tiền (quyền Thanh toán).

import { Icon } from '../../components/icon.tsx';
import { canWrite } from '../../admin/perms.ts';
import { toast } from '../toast/store.ts';
import { errorMessage } from '../../lib/api.ts';
import { formatDate } from '../../lib/format.ts';
import { money } from '../../lib/money.ts';
import { REFUND_LABELS } from '../../lib/refund.js';
import { useLoad } from '../../hooks/use-load.ts';
import { decideOrderRefund, fetchOrderRefund, setOrderPayment } from '../../services/admin.ts';
import { Chip, Modal, confirmDialog, promptDialog } from './ui.tsx';
import type { AdminOrder, AdminRefund } from '../../types/admin.ts';

const TONES: Record<string, string> = { pending: 'amber', approved: 'blue', refunded: 'green', rejected: 'grey', withdrawn: 'grey' };

/** Dòng trạng thái + nút mở yêu cầu trong bảng đơn hàng. */
export function RefundCell({ order, onOpen }: { order: AdminOrder; onOpen: () => void }) {
  const status = order.refundStatus;
  if (!status || status === 'withdrawn') return null;
  return (
    <div style={{ marginTop: 6, display: 'grid', gap: 4, justifyItems: 'start' }}>
      <Chip tone={TONES[status]}>{(REFUND_LABELS as Record<string, string>)[status]}</Chip>
      <button className={'btn btn-sm' + (status === 'pending' ? '' : ' btn-ghost')} type="button" data-refund-open={order.code} onClick={onOpen}>{status === 'pending' ? 'Xem yêu cầu' : 'Chi tiết hoàn tiền'}</button>
    </div>
  );
}

export function RefundModal({ order, onClose, onChanged }: { order: AdminOrder; onClose: () => void; onChanged: () => void }) {
  const { data, error, loading, reload } = useLoad<{ refund: AdminRefund }>(() => fetchOrderRefund(order.code), [order.code]);
  const [busy, setBusy] = React.useState(false);
  const r = data ? data.refund : null;
  const delivered = order.status === 'shipping' || order.status === 'completed';

  const run = async (job: () => Promise<any>, done: string) => {
    setBusy(true);
    try {
      await job();
      toast(done, 'ok');
    } catch (actionError) {
      toast(errorMessage(actionError), 'err');
    } finally {
      setBusy(false);
      reload();
      onChanged();
    }
  };
  const approve = async () => {
    const ok = await confirmDialog({
      title: 'Duyệt huỷ đơn ' + order.code + '?',
      message: [
        '• Đơn bị huỷ, hàng nhập lại kho, không mở lại được.',
        '• Việt Cam cần chuyển lại ' + money(r!.amount) + ' cho khách.',
        ...(order.invoice && order.invoice.status === 'issued' ? ['• Đơn đã xuất hoá đơn: kế toán cần huỷ hoặc điều chỉnh hoá đơn.'] : []),
        '• Khách nhận email báo đã duyệt.',
      ],
      confirmLabel: 'Duyệt và huỷ đơn',
    });
    if (ok) await run(() => decideOrderRefund(order.code, 'approve'), 'Đã duyệt và huỷ đơn ' + order.code);
  };
  const reject = async () => {
    const note = await promptDialog({ title: 'Từ chối yêu cầu của đơn ' + order.code, message: 'Khách sẽ thấy lý do này. Đơn hàng tiếp tục như cũ.', label: 'Lý do từ chối', required: true, maxLength: 300, confirmLabel: 'Từ chối' });
    if (note !== null) await run(() => decideOrderRefund(order.code, 'reject', note), 'Đã từ chối yêu cầu');
  };
  const paidBack = async () => {
    const ref = await promptDialog({ title: 'Đã chuyển ' + money(r!.amount) + ' cho khách?', message: 'Chỉ xác nhận khi ngân hàng báo chuyển thành công. Khách sẽ nhận email báo đã hoàn tiền.', label: 'Mã giao dịch chuyển tiền', placeholder: 'VD: FT2701020001', required: true, maxLength: 80, confirmLabel: 'Đã hoàn tiền' });
    if (ref !== null) await run(() => setOrderPayment(order.code, 'refunded', ref), 'Đã ghi nhận hoàn tiền đơn ' + order.code);
  };
  const copy = async (value: string) => {
    try { await navigator.clipboard.writeText(value); toast('Đã sao chép', 'ok'); } catch (_) { toast('Không sao chép được, vui lòng chép thủ công', 'err'); }
  };

  const info: [string, string, string?][] = r ? [
    ['Khách', order.name + ' · ' + order.phone],
    ['Gửi lúc', formatDate(r.createdAt, true)],
    ['Lý do', r.reason + (r.note ? ': ' + r.note : '')],
    ['Số tiền hoàn', money(r.amount), String(r.amount)],
    ['Ngân hàng', r.bankName],
    ['Số tài khoản', r.accountNumber || r.accountMasked, r.accountNumber],
    ['Chủ tài khoản', r.accountHolder],
    ...(r.decidedAt ? [[r.status === 'rejected' ? 'Từ chối' : 'Duyệt', formatDate(r.decidedAt, true) + ' · ' + r.decidedBy] as [string, string]] : []),
    ...(r.decisionNote ? [['Lý do từ chối', r.decisionNote] as [string, string]] : []),
    ...(r.refundedAt ? [['Đã hoàn', formatDate(r.refundedAt, true) + ' · ' + r.refundedBy] as [string, string], ['Mã giao dịch', r.refundRef] as [string, string]] : []),
  ] : [];

  return (
    <Modal
      title={'Huỷ và hoàn tiền — đơn ' + order.code}
      onClose={onClose}
      footer={
        <>
          {r && r.status === 'pending' && canWrite('don-hang') ? <button className="btn btn-ghost" type="button" id="rf-reject" disabled={busy} onClick={reject}>Từ chối</button> : <button className="btn btn-ghost" type="button" onClick={onClose}>Đóng</button>}
          {r && r.status === 'pending' && canWrite('don-hang') && !delivered ? <button className="btn" type="button" id="rf-approve" disabled={busy} onClick={approve}>Duyệt và huỷ đơn</button> : null}
          {r && r.status === 'approved' && canWrite('thanh-toan') ? <button className="btn" type="button" id="rf-paid" disabled={busy} onClick={paidBack}>Đã chuyển tiền cho khách</button> : null}
        </>
      }
    >
      {loading && !r ? <p className="tiny muted">Đang tải…</p> : null}
      {error ? <div className="form-error">{error}</div> : null}
      {r ? (
        <>
          <div><Chip tone={TONES[r.status]}>{(REFUND_LABELS as Record<string, string>)[r.status]}</Chip></div>
          <div className={r.qrSvg ? 'rf-pay' : ''}>
            <dl className="inv-info">
              {info.map(([k, v, raw]) => (
                <div key={k}><dt>{k}</dt><dd>{v}{raw && r.status === 'approved' ? <button type="button" className="bt-copy" style={{ marginLeft: 8 }} aria-label={'Sao chép ' + k.toLowerCase()} onClick={() => copy(raw)}><Icon name="copy" size={13} /> Sao chép</button> : null}</dd></div>
              ))}
            </dl>
            {r.qrSvg ? (
              <figure className="rf-qr">
                <div role="img" aria-label="Mã QR chuyển tiền hoàn cho khách" dangerouslySetInnerHTML={{ __html: r.qrSvg }} />
                <figcaption>Quét bằng app ngân hàng của công ty để chuyển lại cho khách</figcaption>
              </figure>
            ) : null}
          </div>
          {r.status === 'pending' && delivered ? <p className="notice" style={{ margin: 0 }}>Đơn đã giao nên không duyệt huỷ được. Hãy từ chối và liên hệ khách.</p> : null}
          {r.status === 'approved' && !r.fullBank ? <p className="notice" style={{ margin: 0 }}>Kế toán (quyền Thanh toán) sẽ thấy số tài khoản đầy đủ và chuyển tiền cho khách.</p> : null}
        </>
      ) : null}
    </Modal>
  );
}

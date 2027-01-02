// Phân hệ 4 — Đơn hàng: lọc theo trạng thái / thanh toán, đổi trạng thái (tự cấp suất bảo hiểm khi
// xác nhận, huỷ thì tự nhập lại kho), kế toán xác nhận đã thu tiền.

import { Icon } from '../../components/icon.tsx';
import { LoadingRow } from '../../components/loading-row.tsx';
import { PageError } from '../../components/page-error.tsx';
import { useLoad } from '../../hooks/use-load.ts';
import { fetchAdminOrders, setOrderPayment, setOrderStatus } from '../../services/admin.ts';
import { canRead, canWrite } from '../../admin/perms.ts';
import { toast } from '../../features/toast/store.ts';
import { errorMessage } from '../../lib/api.ts';
import { formatDate } from '../../lib/format.ts';
import { money } from '../../lib/money.ts';
import { ORDER_STATUSES, PAYMENT_LABELS, STATUS_MAP } from '../../constants/index.ts';
import { compactMoney } from './format.ts';
import { Chip, EmptyRow, ExportBar, Kpi, ModuleHead, Pager, SearchBox, collectAll, confirmDialog, promptDialog } from './ui.tsx';
import { PAYMENT_STATUS, labelOf } from './labels.ts';
import { InvoiceCell, InvoiceModal, InvoiceSettingsModal } from './invoice.tsx';
import { RefundCell, RefundModal } from './refund.tsx';
import { BUYER_TYPE_LABELS } from '../../lib/invoice-tax.js';
import type { AdminOrder, AdminOrdersResponse } from '../../types/admin.ts';

function StatusSelect({ order, onChanged }: { order: AdminOrder; onChanged: (next: string) => void }) {
  const [saving, setSaving] = React.useState(false);

  const refunding = order.refundStatus === 'pending';
  const editable = canWrite('don-hang') && order.status !== 'cancelled' && !refunding;

  const change = async (event: any) => {
    const next = event.target.value;
    if (
      next === 'cancelled' &&
      !(await confirmDialog({
        title: 'Huỷ đơn ' + order.code + '?',
        message: [
          '• Hàng trong đơn được nhập lại kho.',
          '• Suất bảo hiểm chưa kích hoạt của đơn bị huỷ.',
          '• Đơn đã huỷ không mở lại được.',
        ],
        confirmLabel: 'Huỷ đơn',
        cancelLabel: 'Giữ đơn',
        tone: 'danger',
      }))
    ) {
      event.target.value = order.status;
      return;
    }
    setSaving(true);
    try {
      const result: any = await setOrderStatus(order.code, next);
      const extra = [
        result.issued > 0 ? 'cấp ' + result.issued + ' suất bảo hiểm' : '',
        result.restocked > 0 ? 'nhập lại kho ' + result.restocked + ' sản phẩm' : '',
        result.voidedPolicies > 0 ? 'huỷ ' + result.voidedPolicies + ' suất bảo hiểm' : '',
        result.receivableRecorded ? 'đã ghi công nợ phải thu' : '',
      ].filter(Boolean);
      toast('Đã cập nhật đơn ' + order.code + (extra.length ? ' · ' + extra.join(' · ') : ''), 'ok');
      onChanged(next);
    } catch (updateError) {
      toast(errorMessage(updateError), 'err');
      onChanged(order.status);
    } finally {
      setSaving(false);
    }
  };

  return (
    <select
      className="select"
      data-status={order.code}
      value={order.status}
      disabled={saving || !editable}
      title={!editable ? (order.status === 'cancelled' ? 'Đơn đã huỷ' : refunding ? 'Khách đang xin huỷ và hoàn tiền: duyệt hoặc từ chối yêu cầu trước' : 'Bạn chỉ có quyền xem') : undefined}
      onChange={change}
      style={{ padding: '6px 8px', fontSize: 12.5, width: 'auto' }}
    >
      {/* Đơn đã hoàn thành không huỷ được. */}
      {ORDER_STATUSES.filter((status) => !(order.status === 'completed' && status[0] === 'cancelled')).map((status) => (
        <option value={status[0]} key={status[0]}>
          {status[1]}
        </option>
      ))}
    </select>
  );
}

function PaymentCell({ order, sepayAuto, onChanged }: { order: AdminOrder; sepayAuto: boolean; onChanged: () => void }) {
  const [saving, setSaving] = React.useState(false);
  const state = labelOf(PAYMENT_STATUS, order.paymentStatus || 'unpaid');
  const editable = canWrite('thanh-toan');
  // Đơn chuyển khoản: SePay báo tiền về thì tự sang "Đã thu", không cần bấm. Vẫn chừa lối xác nhận tay khi SePay gặp sự cố.
  const waiting = sepayAuto && order.paymentMethod === 'bank' && order.paymentStatus === 'unpaid' && order.status !== 'cancelled';

  const update = async (next: string) => {
    let ref = '';
    if (next === 'paid') {
      const input = await promptDialog({
        title: 'Xác nhận đã thu ' + money(order.total),
        message: 'Đơn ' + order.code + ' · ' + order.name + (waiting ? '. SePay chưa báo tiền về cho đơn này. Chỉ xác nhận tay khi bạn đã thấy tiền trong tài khoản ngân hàng.' : ''),
        label: 'Mã giao dịch / ghi chú (có thể để trống)',
        placeholder: 'VD: FT2612120001',
        maxLength: 120,
        confirmLabel: 'Xác nhận đã thu',
      });
      if (input === null) return;
      ref = input;
    } else if (next === 'refunded') {
      const input = await promptDialog({
        title: 'Đánh dấu đã hoàn tiền đơn ' + order.code,
        message: 'Số tiền: ' + money(order.total),
        label: 'Mã giao dịch hoàn / ghi chú',
        maxLength: 120,
        required: true,
        confirmLabel: 'Đã hoàn tiền',
        tone: undefined,
      });
      if (input === null) return;
      ref = input;
    } else if (
      !(await confirmDialog({
        title: 'Chuyển đơn ' + order.code + ' về "Chưa thu"?',
        message: 'Mã giao dịch đã ghi trước đó sẽ được giữ trong nhật ký thao tác.',
        confirmLabel: 'Chuyển về chưa thu',
      }))
    ) {
      return;
    }
    setSaving(true);
    try {
      await setOrderPayment(order.code, next, ref);
      toast('Đã cập nhật thanh toán đơn ' + order.code, 'ok');
      onChanged();
    } catch (updateError) {
      toast(errorMessage(updateError), 'err');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="tiny">
      <Chip tone={state.tone}>{state.label}</Chip>
      <div className="muted" style={{ marginTop: 3 }}>{PAYMENT_LABELS[order.paymentMethod] || order.paymentMethod}</div>
      {order.paymentStatus === 'paid' || order.paymentStatus === 'refunded' ? (
        <div className="muted" title={order.paidBy ? 'Xác nhận bởi ' + order.paidBy : undefined}>
          {(order.paidAt ? formatDate(order.paidAt, true) : '') + (order.paymentRef ? ' · ' + order.paymentRef : '')}
        </div>
      ) : null}
      {waiting ? <div className="muted" style={{ marginTop: 3 }}>Tự xác nhận khi SePay báo tiền về</div> : null}
      {order.paymentMethod === 'credit' && order.paymentStatus !== 'paid' && order.status !== 'cancelled' ? (
        <div className="muted" style={{ marginTop: 3 }}>{order.status === 'pending' ? 'Ghi công nợ khi xác nhận đơn' : 'Thu tiền tại phân hệ Công nợ'}</div>
      ) : null}
      {editable && order.paymentMethod !== 'credit' && !['pending', 'approved', 'refunded'].includes(order.refundStatus || '') ? (
        <div style={{ marginTop: 4, display: 'flex', gap: 4, flexWrap: 'wrap' }}>
          {waiting ? (
            <button className="qt-link tiny muted" style={{ color: 'inherit', fontSize: 12, fontWeight: 400, textDecoration: 'underline' }} type="button" disabled={saving} data-pay-manual={order.code} onClick={() => update('paid')}>Xác nhận tay</button>
          ) : order.paymentStatus !== 'paid' && order.status !== 'cancelled' ? (
            <button className="btn btn-ghost btn-sm" type="button" disabled={saving} data-pay={order.code} onClick={() => update('paid')}>
              Xác nhận đã thu
            </button>
          ) : null}
          {order.paymentStatus === 'paid' ? (
            <button className="btn btn-ghost btn-sm" type="button" disabled={saving} onClick={() => update('refunded')}>
              Hoàn tiền
            </button>
          ) : null}
          {order.paymentStatus !== 'unpaid' ? (
            <button className="btn btn-ghost btn-sm" type="button" disabled={saving} onClick={() => update('unpaid')}>
              Bỏ xác nhận
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

const PAYMENT_FILTERS: [string, string][] = [
  ['', 'Mọi thanh toán'],
  ['unpaid', 'Chưa thu'],
  ['paid', 'Đã thu'],
  ['refunded', 'Đã hoàn tiền'],
];

const TYPE_FILTERS: [string, string][] = [
  ['', 'Mọi loại đơn'],
  ['retail', 'Đơn lẻ'],
  ['b2b', 'Đơn sỉ'],
  ['quote', 'Theo báo giá'],
];
const INVOICE_FILTERS: [string, string][] = [
  ['', 'Mọi hoá đơn'],
  ['requested', 'Cần xuất hoá đơn'],
  ['issued', 'Đã xuất hoá đơn'],
];
const TYPE_LABELS: Record<string, string> = { b2b: 'Đơn sỉ', quote: 'Theo báo giá' };

export function OrdersModule({ initialStatus = '', initialQuery = '' }: { initialStatus?: string; initialQuery?: string }) {
  const [status, setStatus] = React.useState(initialStatus);
  const [payment, setPayment] = React.useState('');
  const [orderType, setOrderType] = React.useState('');
  const [invoice, setInvoice] = React.useState('');
  const [invoiceOrder, setInvoiceOrder] = React.useState<AdminOrder | null>(null);
  const [refund, setRefund] = React.useState('');
  const [refundOrder, setRefundOrder] = React.useState<AdminOrder | null>(null);
  const [taxOpen, setTaxOpen] = React.useState(false);
  const [input, setInput] = React.useState(initialQuery);
  const [applied, setApplied] = React.useState(initialQuery);
  const [page, setPage] = React.useState(1);
  const [rows, setRows] = React.useState<AdminOrder[]>([]);
  const [hasMore, setHasMore] = React.useState(false);
  const [loadingMore, setLoadingMore] = React.useState(false);

  const key = status + '|' + applied + '|' + payment + '|' + orderType + '|' + invoice + '|' + refund;
  const { data, error, loading, reload } = useLoad<AdminOrdersResponse>(() => fetchAdminOrders(1, status, applied, payment, orderType, invoice, refund), [key]);

  React.useEffect(() => {
    if (!data) return;
    setRows(data.orders || []);
    setPage(1);
    setHasMore(!!data.hasMore);
  }, [data]);

  // Có đơn chuyển khoản đang chờ tiền: 20 giây hỏi lại một lần (chỉ khi đang xem tab này, ở trang đầu), có thay đổi mới tải lại.
  const watching = !!(data && data.sepayAuto && page === 1 && data.orders.some((o) => o.paymentMethod === 'bank' && o.paymentStatus === 'unpaid' && o.status !== 'cancelled'));
  React.useEffect(() => {
    if (!watching || !data) return undefined;
    const sign = (list: AdminOrder[]) => list.map((o) => o.code + o.paymentStatus + o.status).join();
    const before = sign(data.orders);
    let alive = true;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      fetchAdminOrders(1, status, applied, payment, orderType, invoice, refund)
        .then((fresh) => { if (alive && sign(fresh.orders || []) !== before) reload(); })
        .catch(() => { /* thử lại lần sau */ });
    }, 20000);
    return () => { alive = false; window.clearInterval(timer); };
  }, [watching, data]);

  if (loading && !data) return <LoadingRow text="Đang tải đơn hàng…" />;
  if (error || !data) return <PageError message={error || 'Vui lòng thử lại.'} />;

  const loadMore = async () => {
    setLoadingMore(true);
    try {
      const next = page + 1;
      const result = await fetchAdminOrders(next, status, applied, payment, orderType, invoice, refund);
      setRows((current) => [...current, ...(result.orders || [])]);
      setPage(next);
      setHasMore(!!result.hasMore);
    } catch (loadError) {
      toast(errorMessage(loadError), 'err');
    } finally {
      setLoadingMore(false);
    }
  };

  const patchRow = (code: string, next: string) => {
    setRows((current) => current.map((order) => (order.code === code ? { ...order, status: next } : order)));
    reload();
  };

  return (
    <>
      <ModuleHead title="Đơn hàng" sub={'Tổng ' + data.total + ' đơn trong bộ lọc hiện tại.'}>
        <SearchBox id="adm-order-search" value={input} onChange={setInput} onSubmit={() => setApplied(input.trim())} placeholder="Mã đơn / tên / SĐT" />
        {canRead('thanh-toan') ? <button className="btn btn-ghost btn-sm" type="button" id="adm-tax" onClick={() => setTaxOpen(true)}><Icon name="receipt-text" size={14} /> Thuế & hoá đơn</button> : null}
        <ExportBar
          filename="vietcam-don-hang"
          title="Danh sách đơn hàng"
          columns={[
            { key: 'code', label: 'Mã đơn' },
            { key: 'type', label: 'Loại đơn' },
            { key: 'name', label: 'Khách' },
            { key: 'phone', label: 'Điện thoại' },
            { key: 'address', label: 'Địa chỉ' },
            { key: 'items', label: 'Hàng đặt' },
            { key: 'total', label: 'Giá trị', type: 'number' },
            { key: 'payment', label: 'Hình thức' },
            { key: 'paymentStatus', label: 'Thanh toán' },
            { key: 'paymentRef', label: 'Mã giao dịch' },
            { key: 'status', label: 'Trạng thái' },
            { key: 'createdAt', label: 'Ngày' },
            ...(canRead('thanh-toan') ? [
              { key: 'invStatus', label: 'Hoá đơn' },
              { key: 'invNo', label: 'Số hoá đơn' },
              { key: 'invType', label: 'Loại người mua' },
              { key: 'invName', label: 'Tên trên hoá đơn' },
              { key: 'invTax', label: 'MST / CCCD' },
              { key: 'invAddress', label: 'Địa chỉ hoá đơn' },
              { key: 'invEmail', label: 'Email hoá đơn' },
              { key: 'invNet', label: 'Tiền chưa thuế', type: 'number' as const },
              { key: 'invVat', label: 'Thuế GTGT', type: 'number' as const },
            ] : []),
          ]}
          items={rows}
          mapRow={(order) => ({
            code: order.code,
            type: TYPE_LABELS[order.orderType || ''] || 'Đơn lẻ',
            name: order.name,
            phone: order.phone,
            address: order.address,
            items: order.linesText || '',
            total: order.total,
            payment: PAYMENT_LABELS[order.paymentMethod] || order.paymentMethod,
            paymentStatus: labelOf(PAYMENT_STATUS, order.paymentStatus || 'unpaid').label,
            paymentRef: order.paymentRef || '',
            status: STATUS_MAP[order.status] ? STATUS_MAP[order.status].label : order.status,
            createdAt: formatDate(order.createdAt, true),
            invStatus: order.invoice ? (order.invoice.status === 'issued' ? 'Đã xuất' : order.status === 'cancelled' ? '' : 'Cần xuất') : '',
            invNo: order.invoice?.invoiceNo || '',
            invType: order.invoice?.type ? (BUYER_TYPE_LABELS as Record<string, string>)[order.invoice.type] : '',
            invName: order.invoice?.name || '',
            invTax: order.invoice?.taxCode || '',
            invAddress: order.invoice?.address || '',
            invEmail: order.invoice?.email || '',
            invNet: order.invoice?.tax ? order.invoice.tax.net : '',
            invVat: order.invoice?.tax ? order.invoice.tax.vat : '',
          })}
          loadAll={() => collectAll((page) => fetchAdminOrders(page, status, applied, payment, orderType, invoice, refund), 'orders')}
        />
      </ModuleHead>

      <div className="adm-kpi">
        <Kpi label="Doanh thu (bộ lọc)" value={compactMoney(data.summary.revenue)} sub="đơn đã thu tiền" tone="accent" icon="trending-up" />
        <Kpi label="Chờ xác nhận" value={data.summary.pending} tone="dark" icon="clock" />
        <Kpi label="Đang giao" value={data.summary.shipping} tone="blue" icon="truck" />
        <Kpi label="Chờ thu" value={compactMoney(data.summary.unpaid || 0)} tone="dark" icon="wallet" />
      </div>

      <div className="adm-tabs">
        <button className={status === '' && !refund ? 'active' : ''} type="button" onClick={() => { setStatus(''); setRefund(''); }}>
          Tất cả
        </button>
        {ORDER_STATUSES.map(([value, label]) => (
          <button key={value} className={status === value && !refund ? 'active' : ''} type="button" onClick={() => { setStatus(value); setRefund(''); }}>
            {label}
          </button>
        ))}
        {data.refundsOpen || refund ? (
          <button className={refund ? 'active' : ''} type="button" id="adm-refunds" onClick={() => { setStatus(''); setRefund('open'); }}>
            {'Xin hoàn tiền (' + (data.refundsOpen || 0) + ')'}
          </button>
        ) : null}
        <select
          className="select"
          id="adm-order-type"
          value={orderType}
          onChange={(event: any) => setOrderType(event.target.value)}
          style={{ marginLeft: 'auto', width: 'auto', padding: '6px 8px', fontSize: 12.5 }}
          aria-label="Lọc theo loại đơn"
        >
          {TYPE_FILTERS.map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </select>
        <select
          className="select"
          id="adm-order-payment"
          value={payment}
          onChange={(event: any) => setPayment(event.target.value)}
          style={{ width: 'auto', padding: '6px 8px', fontSize: 12.5 }}
          aria-label="Lọc theo thanh toán"
        >
          {PAYMENT_FILTERS.map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </select>
        <select
          className="select"
          id="adm-order-invoice"
          value={invoice}
          onChange={(event: any) => setInvoice(event.target.value)}
          style={{ width: 'auto', padding: '6px 8px', fontSize: 12.5 }}
          aria-label="Lọc theo hoá đơn"
        >
          {INVOICE_FILTERS.map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </select>
      </div>

      <section className="adm-panel adm-table-tight">
        <div className="tbl-wrap" style={{ border: 0, borderRadius: 0 }}>
          <table className="tbl">
            <thead>
              <tr>
                <th>Mã đơn</th>
                <th>Khách</th>
                <th>Giá trị</th>
                <th>Thanh toán</th>
                <th>Trạng thái</th>
                <th>Ngày</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((order) => (
                <tr key={order.code}>
                  <td>
                    <b>{order.code}</b>
                    {TYPE_LABELS[order.orderType || ''] ? <span className="chip chip-blue" style={{ marginLeft: 6, fontSize: 11 }}>{TYPE_LABELS[order.orderType || '']}</span> : null}
                    {order.linesText ? <div className="tiny" style={{ maxWidth: 260 }}>{order.linesText}</div> : null}
                    <div className="tiny muted" style={{ maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {order.address}
                    </div>
                  </td>
                  <td>
                    {order.name}
                    <div className="tiny muted">{order.phone}</div>
                  </td>
                  <td>
                    <b>{money(order.total)}</b>
                    {order.commission ? <div className="tiny" style={{ color: 'var(--green-600)' }}>{'HH ' + money(order.commission)}</div> : null}
                    <InvoiceCell order={order} onOpen={() => setInvoiceOrder(order)} />
                  </td>
                  <td>
                    <PaymentCell order={order} sepayAuto={!!data.sepayAuto} onChanged={reload} />
                  </td>
                  <td>
                    <StatusSelect order={order} onChanged={(next) => patchRow(order.code, next)} />
                    {order.customerCancelled ? <div className="tiny muted" style={{ marginTop: 3 }}>{'Khách tự huỷ' + (order.cancelledAt ? ' ' + formatDate(order.cancelledAt, true) : '')}</div> : null}
                    <RefundCell order={order} onOpen={() => setRefundOrder(order)} />
                  </td>
                  <td className="tiny muted adm-nowrap">{formatDate(order.createdAt, true)}</td>
                </tr>
              ))}
              {!rows.length ? <EmptyRow colSpan={6} text="Không có đơn hàng nào trong bộ lọc này." /> : null}
            </tbody>
          </table>
        </div>
        <Pager page={page} hasMore={hasMore} loading={loadingMore} onMore={loadMore} total={data.total} />
      </section>

      {invoiceOrder ? <InvoiceModal order={invoiceOrder} onClose={() => setInvoiceOrder(null)} onSaved={() => { setInvoiceOrder(null); reload(); }} /> : null}
      {refundOrder ? <RefundModal order={rows.find((o) => o.code === refundOrder.code) || refundOrder} onClose={() => setRefundOrder(null)} onChanged={reload} /> : null}
      {taxOpen ? <InvoiceSettingsModal onClose={() => setTaxOpen(false)} /> : null}

      <p className="adm-note">
        <Icon name="info" size={13} /> Khi đơn chuyển sang “Đã xác nhận” hoặc “Hoàn thành”, hệ thống tự cấp suất bảo hiểm cho các túi gạo hợp lệ của đơn.
        Huỷ đơn tự nhập lại kho; đơn đã hoàn thành không huỷ được. Đơn chuyển khoản tự sang “Đã thu” khi SePay báo tiền về; đơn COD do kế toán xác nhận. Trạng thái thanh toán độc lập với trạng thái giao hàng.
      </p>
    </>
  );
}

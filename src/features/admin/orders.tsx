// Phân hệ 4 — Đơn hàng: lọc theo trạng thái, đổi trạng thái (tự cấp suất bảo hiểm khi xác nhận).

import { Icon } from '../../components/icon.tsx';
import { LoadingRow } from '../../components/loading-row.tsx';
import { PageError } from '../../components/page-error.tsx';
import { useLoad } from '../../hooks/use-load.ts';
import { fetchAdminOrders, setOrderStatus } from '../../services/admin.ts';
import { toast } from '../../features/toast/store.ts';
import { errorMessage } from '../../lib/api.ts';
import { formatDate } from '../../lib/format.ts';
import { money } from '../../lib/money.ts';
import { ORDER_STATUSES, PAYMENT_LABELS, STATUS_MAP } from '../../constants/index.ts';
import { compactMoney } from './format.ts';
import { EmptyRow, ExportBar, Kpi, ModuleHead, Pager, SearchBox } from './ui.tsx';
import type { AdminOrder, AdminOrdersResponse } from '../../types/admin.ts';

function StatusSelect({ order, onChanged }: { order: AdminOrder; onChanged: (next: string) => void }) {
  const [saving, setSaving] = React.useState(false);

  const change = async (event: any) => {
    const next = event.target.value;
    setSaving(true);
    try {
      const result = await setOrderStatus(order.code, next);
      toast(
        result.issued > 0
          ? 'Đã cập nhật đơn ' + order.code + ' · cấp ' + result.issued + ' suất bảo hiểm'
          : 'Đã cập nhật đơn ' + order.code,
        'ok',
      );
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
      disabled={saving}
      onChange={change}
      style={{ padding: '6px 8px', fontSize: 12.5, width: 'auto' }}
    >
      {ORDER_STATUSES.map((status) => (
        <option value={status[0]} key={status[0]}>
          {status[1]}
        </option>
      ))}
    </select>
  );
}

export function OrdersModule({ initialStatus = '' }: { initialStatus?: string }) {
  const [status, setStatus] = React.useState(initialStatus);
  const [input, setInput] = React.useState('');
  const [applied, setApplied] = React.useState('');
  const [page, setPage] = React.useState(1);
  const [rows, setRows] = React.useState<AdminOrder[]>([]);
  const [hasMore, setHasMore] = React.useState(false);
  const [loadingMore, setLoadingMore] = React.useState(false);

  const key = status + '|' + applied;
  const { data, error, loading, reload } = useLoad<AdminOrdersResponse>(() => fetchAdminOrders(1, status, applied), [key]);

  React.useEffect(() => {
    if (!data) return;
    setRows(data.orders || []);
    setPage(1);
    setHasMore(!!data.hasMore);
  }, [data]);

  if (loading && !data) return <LoadingRow text="Đang tải đơn hàng…" />;
  if (error || !data) return <PageError message={error || 'Vui lòng thử lại.'} />;

  const loadMore = async () => {
    setLoadingMore(true);
    try {
      const next = page + 1;
      const result = await fetchAdminOrders(next, status, applied);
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
        <ExportBar
          filename="vietcam-don-hang"
          title="Danh sách đơn hàng"
          columns={[
            { key: 'code', label: 'Mã đơn' },
            { key: 'name', label: 'Khách' },
            { key: 'phone', label: 'Điện thoại' },
            { key: 'address', label: 'Địa chỉ' },
            { key: 'total', label: 'Giá trị', type: 'number' },
            { key: 'payment', label: 'Thanh toán' },
            { key: 'status', label: 'Trạng thái' },
            { key: 'createdAt', label: 'Ngày' },
          ]}
          rows={rows.map((order) => ({
            code: order.code,
            name: order.name,
            phone: order.phone,
            address: order.address,
            total: order.total,
            payment: PAYMENT_LABELS[order.paymentMethod] || order.paymentMethod,
            status: STATUS_MAP[order.status] ? STATUS_MAP[order.status].label : order.status,
            createdAt: formatDate(order.createdAt, true),
          }))}
        />
      </ModuleHead>

      <div className="adm-kpi">
        <Kpi label="Doanh thu (bộ lọc)" value={compactMoney(data.summary.revenue)} tone="accent" icon="trending-up" />
        <Kpi label="Chờ xác nhận" value={data.summary.pending} tone="dark" icon="clock" />
        <Kpi label="Đang giao" value={data.summary.shipping} tone="blue" icon="truck" />
        <Kpi label="Số đơn" value={data.total} icon="shopping-cart" />
      </div>

      <div className="adm-tabs">
        <button className={status === '' ? 'active' : ''} type="button" onClick={() => setStatus('')}>
          Tất cả
        </button>
        {ORDER_STATUSES.map(([value, label]) => (
          <button key={value} className={status === value ? 'active' : ''} type="button" onClick={() => setStatus(value)}>
            {label}
          </button>
        ))}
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
                  </td>
                  <td className="tiny">{PAYMENT_LABELS[order.paymentMethod] || order.paymentMethod}</td>
                  <td>
                    <StatusSelect order={order} onChanged={(next) => patchRow(order.code, next)} />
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

      <p className="adm-note">
        <Icon name="info" size={13} /> Khi đơn chuyển sang “Đã xác nhận” hoặc “Hoàn thành”, hệ thống tự cấp suất bảo hiểm cho các túi gạo hợp lệ của đơn.
      </p>
    </>
  );
}

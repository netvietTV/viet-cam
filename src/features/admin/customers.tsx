// Phân hệ 5 — Khách hàng: số đơn, tổng chi tiêu, phân loại khách lẻ / CTV / quản trị.

import { LoadingRow } from '../../components/loading-row.tsx';
import { PageError } from '../../components/page-error.tsx';
import { useLoad } from '../../hooks/use-load.ts';
import { fetchCustomers } from '../../services/admin.ts';
import { toast } from '../../features/toast/store.ts';
import { errorMessage } from '../../lib/api.ts';
import { formatDate } from '../../lib/format.ts';
import { money } from '../../lib/money.ts';
import { EmptyRow, ExportBar, Kpi, ModuleHead, Pager, SearchBox, collectAll } from './ui.tsx';
import type { AdminCustomer, AdminCustomersResponse } from '../../types/admin.ts';

export function CustomersModule() {
  const [input, setInput] = React.useState('');
  const [applied, setApplied] = React.useState('');
  const [page, setPage] = React.useState(1);
  const [rows, setRows] = React.useState<AdminCustomer[]>([]);
  const [hasMore, setHasMore] = React.useState(false);
  const [loadingMore, setLoadingMore] = React.useState(false);

  const { data, error, loading } = useLoad<AdminCustomersResponse>(() => fetchCustomers(1, applied), [applied]);

  React.useEffect(() => {
    if (!data) return;
    setRows(data.customers || []);
    setPage(1);
    setHasMore(!!data.hasMore);
  }, [data]);

  if (loading && !data) return <LoadingRow text="Đang tải khách hàng…" />;
  if (error || !data) return <PageError message={error || 'Vui lòng thử lại.'} />;

  const loadMore = async () => {
    setLoadingMore(true);
    try {
      const next = page + 1;
      const result = await fetchCustomers(next, applied);
      setRows((current) => [...current, ...(result.customers || [])]);
      setPage(next);
      setHasMore(!!result.hasMore);
    } catch (loadError) {
      toast(errorMessage(loadError), 'err');
    } finally {
      setLoadingMore(false);
    }
  };

  return (
    <>
      <ModuleHead title="Khách hàng" sub="Số đơn và tổng chi tiêu tính từ toàn bộ đơn hàng (trừ đơn huỷ).">
        <SearchBox
          id="adm-customer-search"
          value={input}
          onChange={setInput}
          onSubmit={() => setApplied(input.trim())}
          placeholder="Tên / email / SĐT"
        />
        <ExportBar
          filename="vietcam-khach-hang"
          title="Danh sách khách hàng"
          columns={[
            { key: 'name', label: 'Khách hàng' },
            { key: 'email', label: 'Email' },
            { key: 'phone', label: 'Điện thoại' },
            { key: 'orders', label: 'Số đơn', type: 'number' },
            { key: 'spend', label: 'Tổng chi', type: 'number' },
            { key: 'lastOrder', label: 'Đơn gần nhất' },
          ]}
          items={rows}
          mapRow={(customer) => ({
            name: customer.name,
            email: customer.email,
            phone: customer.phone,
            orders: customer.orders,
            spend: customer.spend,
            lastOrder: customer.lastOrder ? formatDate(customer.lastOrder, true) : '—',
          })}
          loadAll={() => collectAll((page) => fetchCustomers(page, applied), 'customers')}
        />
      </ModuleHead>

      <div className="adm-kpi">
        <Kpi label="Khách hàng" value={data.summary.customers} tone="accent" icon="users" />
        <Kpi label="Cộng tác viên / KOC" value={data.summary.affiliates} tone="green" icon="handshake" />
        <Kpi label="Đang hiển thị" value={rows.length} icon="list" />
        <Kpi label="Trong bộ lọc" value={data.total} icon="search" />
      </div>

      <section className="adm-panel adm-table-tight">
        <div className="tbl-wrap" style={{ border: 0, borderRadius: 0 }}>
          <table className="tbl">
            <thead>
              <tr>
                <th>Khách hàng</th>
                <th>Liên hệ</th>
                <th>Số đơn</th>
                <th>Tổng chi tiêu</th>
                <th>Đơn gần nhất</th>
                <th>Tham gia</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((customer) => (
                <tr key={customer.id}>
                  <td>
                    <div className="bold" style={{ fontSize: 12.5 }}>{customer.name}</div>
                    <div className="tiny muted">
                      {!['customer', 'wholesale', 'agent', 'distributor'].includes(customer.role) ? 'Nhân viên' : customer.isAffiliate ? 'CTV · ' + customer.tier : 'Khách lẻ'}
                      {customer.refCode ? ' · ' + customer.refCode : ''}
                    </div>
                  </td>
                  <td className="tiny">
                    {customer.email}
                    <div className="muted">{customer.phone || '—'}</div>
                  </td>
                  <td>{customer.orders}</td>
                  <td>
                    <b>{money(customer.spend)}</b>
                  </td>
                  <td className="tiny muted">{customer.lastOrder ? formatDate(customer.lastOrder, true) : '—'}</td>
                  <td className="tiny muted">{formatDate(customer.createdAt)}</td>
                </tr>
              ))}
              {!rows.length ? <EmptyRow colSpan={6} text="Chưa có khách hàng nào." /> : null}
            </tbody>
          </table>
        </div>
        <Pager page={page} hasMore={hasMore} loading={loadingMore} onMore={loadMore} total={data.total} />
      </section>
    </>
  );
}

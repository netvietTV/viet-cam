// Phân hệ Khách hàng (GĐ2 mục 1): lọc theo loại khách / trạng thái, hồ sơ chi tiết với lịch sử mua hàng
// và sổ địa chỉ, sửa hồ sơ + ghi chú nội bộ, khoá / mở khoá, đăng xuất mọi thiết bị.
// Vai trò sỉ / đại lý / NPP KHÔNG cấp ở đây — chỉ qua duyệt hồ sơ đăng ký (GĐ2 mục 3).

import { LoadingRow } from '../../components/loading-row.tsx';
import { PageError } from '../../components/page-error.tsx';
import { StatusChip } from '../../components/status-chip.tsx';
import { useLoad } from '../../hooks/use-load.ts';
import { fetchCustomer, fetchCustomers, revokeCustomerSessions, updateCustomer } from '../../services/admin.ts';
import { toast } from '../../features/toast/store.ts';
import { errorMessage } from '../../lib/api.ts';
import { formatDate } from '../../lib/format.ts';
import { money } from '../../lib/money.ts';
import { canWrite } from '../../admin/perms.ts';
import { Chip, EmptyRow, ExportBar, Kpi, Modal, ModuleHead, Pager, SearchBox, collectAll, confirmDialog } from './ui.tsx';
import type { AdminCustomer, AdminCustomerDetail, AdminCustomersResponse } from '../../types/admin.ts';

const TYPE_TONES: Record<string, string> = {
  individual: 'grey', business: 'blue', wholesale: 'amber', agent: 'green', distributor: 'green',
};
/** Nhãn ngắn cho bảng / bộ lọc: "Cá nhân", "Doanh nghiệp", "Khách mua sỉ"… */
function shortType(label: string): string {
  const text = label.replace(/^Khách hàng /, '');
  return text.charAt(0).toUpperCase() + text.slice(1);
}
const PAYMENT_LABELS: Record<string, string> = { unpaid: 'Chưa thu', paid: 'Đã thu', refunded: 'Đã hoàn' };

function CustomerDetail({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
  const { data, error, loading, reload } = useLoad<AdminCustomerDetail>(() => fetchCustomer(id), [id]);
  const [tab, setTab] = React.useState<'ho-so' | 'don-hang' | 'dia-chi'>('ho-so');
  const [form, setForm] = React.useState<null | { name: string; phone: string; customerType: string; companyName: string; taxCode: string; adminNote: string }>(null);
  const [saving, setSaving] = React.useState(false);
  const [formError, setFormError] = React.useState('');
  const editable = canWrite('khach-hang');

  React.useEffect(() => {
    if (!data) return;
    const c = data.customer;
    setForm({ name: c.name, phone: c.phone, customerType: c.customerType, companyName: c.companyName, taxCode: c.taxCode, adminNote: c.adminNote });
  }, [data]);

  const save = async () => {
    if (!form) return;
    setSaving(true);
    setFormError('');
    try {
      await updateCustomer(id, form);
      toast('Đã lưu hồ sơ khách hàng', 'ok');
      reload();
      onChanged();
    } catch (saveError) {
      setFormError(errorMessage(saveError));
    } finally {
      setSaving(false);
    }
  };

  const toggleLock = async () => {
    if (!data) return;
    const locking = data.customer.status === 'active';
    if (
      locking &&
      !(await confirmDialog({
        title: 'Khoá tài khoản ' + data.customer.email + '?',
        message: 'Khách bị đăng xuất ngay, không đăng nhập và đặt hàng được nữa. Đơn hàng và lịch sử vẫn được giữ.',
        confirmLabel: 'Khoá tài khoản',
        tone: 'danger',
      }))
    ) return;
    try {
      await updateCustomer(id, { status: locking ? 'locked' : 'active' });
      toast(locking ? 'Đã khoá tài khoản' : 'Đã mở khoá tài khoản', 'ok');
      reload();
      onChanged();
    } catch (lockError) {
      toast(errorMessage(lockError), 'err');
    }
  };

  const revoke = async () => {
    if (!data) return;
    if (!(await confirmDialog({ title: 'Đăng xuất ' + data.customer.email + ' khỏi mọi thiết bị?', message: 'Khách vẫn đăng nhập lại được bằng mật khẩu hiện tại.', confirmLabel: 'Đăng xuất mọi thiết bị' }))) return;
    try {
      const result = await revokeCustomerSessions(id);
      toast('Đã thu hồi ' + result.revoked + ' phiên đăng nhập', 'ok');
      reload();
    } catch (revokeError) {
      toast(errorMessage(revokeError), 'err');
    }
  };

  const c = data ? data.customer : null;
  const field = (key: 'name' | 'phone' | 'companyName' | 'taxCode') => ({
    value: form ? form[key] : '',
    disabled: !editable,
    onChange: (event: any) => setForm((current) => (current ? { ...current, [key]: event.target.value } : current)),
  });

  return (
    <Modal
      title={c ? c.name : 'Hồ sơ khách hàng'}
      onClose={onClose}
      size="lg"
      footer={
        <>
          {c && editable && !c.isStaff ? (
            <button className="btn btn-ghost" type="button" id="cust-lock" onClick={toggleLock}>
              {c.status === 'active' ? 'Khoá tài khoản' : 'Mở khoá'}
            </button>
          ) : null}
          {c && editable && c.activeSessions && !c.isStaff ? (
            <button className="btn btn-ghost" type="button" onClick={revoke}>Đăng xuất mọi thiết bị</button>
          ) : null}
          <span style={{ flex: 1 }} />
          <button className="btn btn-ghost" type="button" onClick={onClose}>Đóng</button>
          {editable && tab === 'ho-so' ? (
            <button className="btn" type="button" id="cust-save" disabled={saving || !form} onClick={save}>
              {saving ? 'Đang lưu…' : 'Lưu hồ sơ'}
            </button>
          ) : null}
        </>
      }
    >
      {loading && !data ? <LoadingRow text="Đang tải hồ sơ…" /> : null}
      {error ? <div className="form-error">{error}</div> : null}
      {c && data ? (
        <>
          <div className="cust-head">
            <div>
              <div className="tiny muted">{c.email}{c.phone ? ' · ' + c.phone : ''}</div>
              <div className="role-chips" style={{ marginTop: 6 }}>
                <Chip tone={TYPE_TONES[c.type] || 'grey'}>{c.typeLabel}</Chip>
                <Chip tone={c.status === 'active' ? 'green' : 'red'}>{c.status === 'active' ? 'Hoạt động' : 'Đã khoá'}</Chip>
                {c.isStaff ? <Chip tone="blue">Nhân viên</Chip> : null}
                {c.isAffiliate ? <Chip tone="amber">KOC · {c.refCode}</Chip> : null}
              </div>
            </div>
            <div className="cust-stats">
              <div><span>Đơn hàng</span><b>{data.stats.orders}</b></div>
              <div><span>Tổng chi</span><b>{money(data.stats.spend)}</b></div>
              <div><span>Đã huỷ</span><b>{data.stats.cancelled}</b></div>
            </div>
          </div>
          <p className="tiny muted" style={{ margin: '0 0 10px' }}>
            Tham gia {formatDate(c.createdAt)} · Đăng nhập gần nhất {c.lastLoginAt ? formatDate(c.lastLoginAt, true) : '—'} · {c.activeSessions} phiên đang mở
          </p>

          <div className="adm-tabs" role="tablist" style={{ marginBottom: 12 }}>
            {([['ho-so', 'Hồ sơ'], ['don-hang', 'Lịch sử mua hàng (' + data.stats.orders + ')'], ['dia-chi', 'Sổ địa chỉ (' + data.addresses.length + ')']] as const).map(([key, label]) => (
              <button key={key} type="button" role="tab" aria-selected={tab === key} className={tab === key ? 'active' : ''} onClick={() => setTab(key)}>
                {label}
              </button>
            ))}
          </div>

          {tab === 'ho-so' && form ? (
            <div className="cust-form">
              <div className="grid-2">
                <div className="field">
                  <label htmlFor="cu-name">Họ tên</label>
                  <input className="input" id="cu-name" maxLength={80} {...field('name')} />
                </div>
                <div className="field">
                  <label htmlFor="cu-phone">Điện thoại</label>
                  <input className="input" id="cu-phone" maxLength={15} {...field('phone')} />
                </div>
              </div>
              <div className="grid-2">
                <div className="field">
                  <label htmlFor="cu-type">Khách tự khai là</label>
                  <select
                    className="select"
                    id="cu-type"
                    value={form.customerType}
                    disabled={!editable}
                    onChange={(event: any) => setForm({ ...form, customerType: event.target.value })}
                  >
                    <option value="individual">Cá nhân</option>
                    <option value="business">Doanh nghiệp</option>
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="cu-tax">Mã số thuế</label>
                  <input className="input" id="cu-tax" maxLength={14} {...field('taxCode')} />
                </div>
              </div>
              {form.customerType === 'business' ? (
                <div className="field">
                  <label htmlFor="cu-company">Tên doanh nghiệp</label>
                  <input className="input" id="cu-company" maxLength={160} {...field('companyName')} />
                </div>
              ) : null}
              <div className="field">
                <label htmlFor="cu-note">Ghi chú nội bộ <span className="muted">(khách không thấy)</span></label>
                <textarea
                  className="textarea"
                  id="cu-note"
                  rows={3}
                  maxLength={1000}
                  disabled={!editable}
                  value={form.adminNote}
                  onChange={(event: any) => setForm({ ...form, adminNote: event.target.value })}
                />
              </div>
              <p className="tiny muted">
                Khách mua sỉ / Đại lý / Nhà phân phối chỉ được cấp qua duyệt hồ sơ đăng ký, không đổi tại đây.
              </p>
              {formError ? <div className="form-error">{formError}</div> : null}
            </div>
          ) : null}

          {tab === 'don-hang' ? (
            <div className="tbl-wrap">
              <table className="tbl" id="cust-orders">
                <thead>
                  <tr><th>Mã đơn</th><th>Ngày đặt</th><th>Số túi</th><th>Tổng tiền</th><th>Thanh toán</th><th>Trạng thái</th></tr>
                </thead>
                <tbody>
                  {data.orders.map((order) => (
                    <tr key={order.code}>
                      <td><a href={'/admin/don-hang?q=' + encodeURIComponent(order.code)} className="bold">{order.code}</a></td>
                      <td className="tiny muted">{formatDate(order.createdAt, true)}</td>
                      <td>{order.items}</td>
                      <td><b>{money(order.total)}</b></td>
                      <td className="tiny">{PAYMENT_LABELS[order.paymentStatus] || order.paymentStatus}</td>
                      <td><StatusChip status={order.status} /></td>
                    </tr>
                  ))}
                  {!data.orders.length ? <EmptyRow colSpan={6} text="Khách chưa có đơn hàng nào." /> : null}
                </tbody>
              </table>
              {data.stats.orders > data.orders.length ? (
                <p className="tiny muted" style={{ padding: '8px 12px' }}>Hiển thị 50 đơn gần nhất / {data.stats.orders} đơn.</p>
              ) : null}
            </div>
          ) : null}

          {tab === 'dia-chi' ? (
            <ul className="cust-addresses">
              {data.addresses.map((address) => (
                <li key={address.id}>
                  <b>{address.recipient}</b> · {address.phone}
                  {address.label ? <> · <span className="muted">{address.label}</span></> : null}
                  {address.isDefault ? <> <Chip tone="green">Mặc định</Chip></> : null}
                  <div className="tiny muted">{address.fullText}</div>
                </li>
              ))}
              {!data.addresses.length ? <li className="tiny muted">Khách chưa lưu địa chỉ nào.</li> : null}
            </ul>
          ) : null}
        </>
      ) : null}
    </Modal>
  );
}

export function CustomersModule() {
  const [input, setInput] = React.useState('');
  const [applied, setApplied] = React.useState('');
  const [type, setType] = React.useState('');
  const [status, setStatus] = React.useState('');
  const [page, setPage] = React.useState(1);
  const [rows, setRows] = React.useState<AdminCustomer[]>([]);
  const [hasMore, setHasMore] = React.useState(false);
  const [loadingMore, setLoadingMore] = React.useState(false);
  const [openId, setOpenId] = React.useState('');

  const { data, error, loading, reload } = useLoad<AdminCustomersResponse>(
    () => fetchCustomers(1, applied, type, status),
    [applied, type, status],
  );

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
      const result = await fetchCustomers(next, applied, type, status);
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
      <ModuleHead title="Khách hàng" sub="Số đơn và tổng chi tiêu tính từ toàn bộ đơn hàng (trừ đơn huỷ). Bấm vào khách để xem hồ sơ.">
        <SearchBox
          id="adm-customer-search"
          value={input}
          onChange={setInput}
          onSubmit={() => setApplied(input.trim())}
          placeholder="Tên / email / SĐT / MST"
        />
        <ExportBar
          filename="vietcam-khach-hang"
          title="Danh sách khách hàng"
          columns={[
            { key: 'name', label: 'Khách hàng' },
            { key: 'type', label: 'Loại khách' },
            { key: 'company', label: 'Doanh nghiệp' },
            { key: 'taxCode', label: 'Mã số thuế' },
            { key: 'email', label: 'Email' },
            { key: 'phone', label: 'Điện thoại' },
            { key: 'status', label: 'Trạng thái' },
            { key: 'orders', label: 'Số đơn', type: 'number' },
            { key: 'spend', label: 'Tổng chi', type: 'number' },
            { key: 'lastOrder', label: 'Đơn gần nhất' },
          ]}
          items={rows}
          mapRow={(customer) => ({
            name: customer.name,
            type: customer.typeLabel,
            company: customer.companyName,
            taxCode: customer.taxCode,
            email: customer.email,
            phone: customer.phone,
            status: customer.status === 'active' ? 'Hoạt động' : 'Đã khoá',
            orders: customer.orders,
            spend: customer.spend,
            lastOrder: customer.lastOrder ? formatDate(customer.lastOrder, true) : '—',
          })}
          loadAll={() => collectAll((p) => fetchCustomers(p, applied, type, status), 'customers')}
        />
      </ModuleHead>

      <div className="adm-kpi">
        <Kpi label="Tài khoản" value={data.summary.customers} tone="accent" icon="users" />
        <Kpi label="Doanh nghiệp" value={data.summary.businesses} icon="building-2" />
        <Kpi label="Cộng tác viên / KOC" value={data.summary.affiliates} tone="green" icon="handshake" />
        <Kpi label="Đã khoá" value={data.summary.locked} tone="dark" icon="user-x" />
      </div>

      <div className="cust-filters">
        <div className="adm-tabs" role="tablist" aria-label="Lọc theo loại khách">
          <button type="button" className={!type ? 'active' : ''} onClick={() => setType('')}>Tất cả</button>
          {(data.types || []).map((t) => (
            <button key={t.key} type="button" className={type === t.key ? 'active' : ''} onClick={() => setType(t.key)}>
              {shortType(t.label)}
            </button>
          ))}
        </div>
        <select className="select" value={status} onChange={(event: any) => setStatus(event.target.value)} aria-label="Lọc theo trạng thái" style={{ width: 'auto' }}>
          <option value="">Mọi trạng thái</option>
          <option value="active">Hoạt động</option>
          <option value="locked">Đã khoá</option>
        </select>
      </div>

      <section className="adm-panel adm-table-tight">
        <div className="tbl-wrap" style={{ border: 0, borderRadius: 0 }}>
          <table className="tbl" id="customer-table">
            <thead>
              <tr>
                <th>Khách hàng</th>
                <th>Loại</th>
                <th>Liên hệ</th>
                <th>Số đơn</th>
                <th>Tổng chi tiêu</th>
                <th>Đơn gần nhất</th>
                <th>Trạng thái</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((customer) => (
                <tr key={customer.id} className="cust-row" onClick={() => setOpenId(customer.id)} data-customer={customer.email}>
                  <td>
                    <button type="button" className="cust-name" onClick={(event: any) => { event.stopPropagation(); setOpenId(customer.id); }}>
                      {customer.name}
                    </button>
                    <div className="tiny muted">
                      {customer.companyName || (customer.isStaff ? 'Nhân viên' : customer.isAffiliate ? 'CTV · ' + customer.tier : '')}
                      {customer.taxCode ? ' · MST ' + customer.taxCode : ''}
                    </div>
                  </td>
                  <td><Chip tone={TYPE_TONES[customer.type] || 'grey'}>{shortType(customer.typeLabel)}</Chip></td>
                  <td className="tiny">
                    {customer.email}
                    <div className="muted">{customer.phone || '—'}</div>
                  </td>
                  <td>{customer.orders}</td>
                  <td><b>{money(customer.spend)}</b></td>
                  <td className="tiny muted">{customer.lastOrder ? formatDate(customer.lastOrder, true) : '—'}</td>
                  <td><Chip tone={customer.status === 'active' ? 'green' : 'red'}>{customer.status === 'active' ? 'Hoạt động' : 'Đã khoá'}</Chip></td>
                </tr>
              ))}
              {!rows.length ? <EmptyRow colSpan={7} text="Không có khách hàng nào khớp bộ lọc." /> : null}
            </tbody>
          </table>
        </div>
        <Pager page={page} hasMore={hasMore} loading={loadingMore} onMore={loadMore} total={data.total} />
      </section>

      {openId ? <CustomerDetail id={openId} onClose={() => setOpenId('')} onChanged={reload} /> : null}
    </>
  );
}

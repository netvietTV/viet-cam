// Phân hệ 6 — Vận chuyển: tạo vận đơn cho đơn đã xác nhận, cập nhật hành trình giao hàng.

import { Icon } from '../../components/icon.tsx';
import { LoadingRow } from '../../components/loading-row.tsx';
import { PageError } from '../../components/page-error.tsx';
import { useLoad } from '../../hooks/use-load.ts';
import {
  fetchPendingShipments,
  fetchShipments,
  fetchShippingSettings,
  saveShipment,
  saveShippingSettings,
  updateShipment,
} from '../../services/admin.ts';
import { toast } from '../../features/toast/store.ts';
import { errorMessage } from '../../lib/api.ts';
import { formatDate } from '../../lib/format.ts';
import { money } from '../../lib/money.ts';
import { PROVINCES } from '../../constants/index.ts';
import { SHIPMENT_STATUS, labelOf } from './labels.ts';
import { compactMoney } from './format.ts';
import { EmptyRow, ExportBar, Kpi, Modal, ModuleHead, Pager } from './ui.tsx';
import { canWrite } from '../../admin/perms.ts';
import type { ShippingConfig, ShippingSettingsResponse } from '../../services/admin.ts';
import type { PendingShipmentsResponse, Shipment, ShipmentsResponse } from '../../types/admin.ts';

const STATUS_OPTIONS = ['pending', 'picked', 'in_transit', 'delivered', 'returned', 'cancelled'];

function ShipmentForm({
  orderCode,
  onClose,
  onSaved,
}: {
  orderCode: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = React.useState({
    carrier: 'Giao Hàng Nhanh',
    trackingCode: '',
    status: 'pending',
    fee: '0',
    province: '',
    note: '',
  });
  const [error, setError] = React.useState('');
  const [saving, setSaving] = React.useState(false);

  const field = (key: keyof typeof form) => ({
    value: form[key],
    onChange: (event: any) => setForm((current) => ({ ...current, [key]: event.target.value })),
  });

  const save = async () => {
    setError('');
    setSaving(true);
    try {
      await saveShipment({
        orderCode,
        carrier: form.carrier.trim(),
        trackingCode: form.trackingCode.trim(),
        status: form.status,
        fee: Number(form.fee),
        province: form.province,
        note: form.note.trim(),
      });
      toast('Đã tạo vận đơn cho ' + orderCode, 'ok');
      onSaved();
    } catch (saveError) {
      setError(errorMessage(saveError));
      setSaving(false);
    }
  };

  return (
    <Modal
      title={'Tạo vận đơn — ' + orderCode}
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" type="button" onClick={onClose}>Huỷ</button>
          <button className="btn" type="button" id="ship-save" disabled={saving} onClick={save}>
            {saving ? 'Đang lưu…' : 'Tạo vận đơn'}
          </button>
        </>
      }
    >
      <div className="grid-2">
        <div className="field">
          <label htmlFor="ship-carrier">Đơn vị vận chuyển</label>
          <input className="input" id="ship-carrier" {...field('carrier')} />
        </div>
        <div className="field">
          <label htmlFor="ship-track">Mã vận đơn</label>
          <input className="input" id="ship-track" placeholder="VD: GHN123456789" {...field('trackingCode')} />
        </div>
      </div>
      <div className="grid-2">
        <div className="field">
          <label htmlFor="ship-province">Tỉnh / thành</label>
          <select className="select" id="ship-province" value={form.province} onChange={(event: any) => setForm((current) => ({ ...current, province: event.target.value }))}>
            <option value="">Chọn tỉnh / thành</option>
            {PROVINCES.map((province) => (
              <option value={province} key={province}>{province}</option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="ship-fee">Phí vận chuyển (₫)</label>
          <input className="input" id="ship-fee" type="number" min={0} {...field('fee')} />
        </div>
      </div>
      <div className="field">
        <label htmlFor="ship-status">Trạng thái</label>
        <select className="select" id="ship-status" value={form.status} onChange={(event: any) => setForm((current) => ({ ...current, status: event.target.value }))}>
          {STATUS_OPTIONS.map((value) => (
            <option value={value} key={value}>{labelOf(SHIPMENT_STATUS, value).label}</option>
          ))}
        </select>
      </div>
      <div className="field">
        <label htmlFor="ship-note">Ghi chú</label>
        <input className="input" id="ship-note" {...field('note')} />
      </div>
      {error ? <div className="form-error">{error}</div> : null}
    </Modal>
  );
}

const SHIP_KEYS: Array<{ key: 'standard' | 'express'; name: string }> = [
  { key: 'standard', name: 'Giao tiêu chuẩn' },
  { key: 'express', name: 'Giao nhanh' },
];

/** Form sửa phí giao hàng khách lẻ — đơn đã đặt giữ nguyên phí đã lưu, chỉ đơn mới áp dụng mức mới. */
function ShippingFeeForm({
  initial,
  onClose,
  onSaved,
}: {
  initial: ShippingConfig;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = React.useState({
    freeThreshold: String(initial.freeThreshold),
    standard: { ...initial.standard, fee: String(initial.standard.fee) },
    express: { ...initial.express, fee: String(initial.express.fee) },
  });
  const [error, setError] = React.useState('');
  const [saving, setSaving] = React.useState(false);

  const setOption = (key: 'standard' | 'express', patch: Record<string, any>) =>
    setForm((current) => ({ ...current, [key]: { ...current[key], ...patch } }));

  const save = async () => {
    setError('');
    setSaving(true);
    try {
      const option = (key: 'standard' | 'express') => ({
        enabled: form[key].enabled,
        label: form[key].label.trim(),
        desc: form[key].desc.trim(),
        fee: Number(form[key].fee),
      });
      await saveShippingSettings({
        freeThreshold: Number(form.freeThreshold),
        standard: option('standard'),
        express: option('express'),
      });
      toast('Đã cập nhật phí giao hàng', 'ok');
      onSaved();
    } catch (saveError) {
      setError(errorMessage(saveError));
      setSaving(false);
    }
  };

  return (
    <Modal
      title="Cài đặt phí giao hàng"
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" type="button" onClick={onClose}>Huỷ</button>
          <button className="btn" type="button" id="shipfee-save" disabled={saving} onClick={save}>
            {saving ? 'Đang lưu…' : 'Lưu cài đặt'}
          </button>
        </>
      }
    >
      <div className="field">
        <label htmlFor="shipfee-free">Miễn phí giao tiêu chuẩn cho đơn từ (₫)</label>
        <input
          className="input"
          id="shipfee-free"
          type="number"
          min={0}
          step={1000}
          value={form.freeThreshold}
          onChange={(event: any) => setForm((current) => ({ ...current, freeThreshold: event.target.value }))}
        />
        <div className="tiny muted" style={{ marginTop: 4 }}>Nhập 0 nếu không áp dụng miễn phí giao hàng.</div>
      </div>
      {SHIP_KEYS.map(({ key, name }) => (
        <fieldset key={key} style={{ border: '1px solid var(--line, #e5e5e5)', borderRadius: 10, padding: '10px 14px 4px', margin: '0 0 14px' }}>
          <legend style={{ padding: '0 6px', fontWeight: 600 }}>
            <label style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>
              <input
                type="checkbox"
                id={'shipfee-' + key + '-on'}
                checked={form[key].enabled}
                onChange={(event: any) => setOption(key, { enabled: event.target.checked })}
              />
              {name}
            </label>
          </legend>
          <div className="grid-2">
            <div className="field">
              <label htmlFor={'shipfee-' + key + '-label'}>Tên hiển thị</label>
              <input className="input" id={'shipfee-' + key + '-label'} maxLength={60} value={form[key].label} disabled={!form[key].enabled} onChange={(event: any) => setOption(key, { label: event.target.value })} />
            </div>
            <div className="field">
              <label htmlFor={'shipfee-' + key + '-fee'}>Phí (₫)</label>
              <input className="input" id={'shipfee-' + key + '-fee'} type="number" min={0} step={1000} value={form[key].fee} disabled={!form[key].enabled} onChange={(event: any) => setOption(key, { fee: event.target.value })} />
            </div>
          </div>
          <div className="field">
            <label htmlFor={'shipfee-' + key + '-desc'}>Mô tả (thời gian, khu vực)</label>
            <input className="input" id={'shipfee-' + key + '-desc'} maxLength={120} value={form[key].desc} disabled={!form[key].enabled} onChange={(event: any) => setOption(key, { desc: event.target.value })} />
          </div>
        </fieldset>
      ))}
      <div className="tiny muted">Mức mới áp dụng cho đơn đặt sau khi lưu. Đơn đã đặt giữ nguyên phí giao hàng đã ghi nhận.</div>
      {error ? <div className="form-error">{error}</div> : null}
    </Modal>
  );
}

/** Khung "Phí giao hàng khách lẻ" trên trang Vận chuyển. */
function ShippingFeePanel() {
  const { data, error, loading, reload } = useLoad<ShippingSettingsResponse>(() => fetchShippingSettings(), []);
  const [editing, setEditing] = React.useState(false);
  const editable = canWrite('van-chuyen');

  return (
    <section className="adm-panel">
      <div className="adm-panel-head">
        <h2>Phí giao hàng khách lẻ</h2>
        {editable && data ? (
          <button className="btn btn-ghost btn-sm" type="button" id="shipfee-edit" onClick={() => setEditing(true)}>
            <Icon name="edit" size={15} /> Sửa phí
          </button>
        ) : null}
      </div>
      <div style={{ padding: '12px 16px' }}>
        {loading && !data ? <LoadingRow text="Đang tải phí giao hàng…" /> : null}
        {error ? <div className="form-error">{error}</div> : null}
        {data ? (
          <>
            <div className="tbl-wrap" style={{ border: 0, borderRadius: 0 }}>
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Hình thức</th>
                    <th>Mô tả</th>
                    <th>Phí</th>
                    <th>Trạng thái</th>
                  </tr>
                </thead>
                <tbody>
                  {SHIP_KEYS.map(({ key }) => {
                    const option = data.shipping[key];
                    const free = key === 'standard' && data.shipping.freeThreshold > 0;
                    return (
                      <tr key={key}>
                        <td><b>{option.label}</b></td>
                        <td className="tiny">{option.desc}</td>
                        <td>
                          {money(option.fee)}
                          {free ? <div className="tiny muted">Miễn phí từ {money(data.shipping.freeThreshold)}</div> : null}
                        </td>
                        <td>{option.enabled ? <span className="chip chip-green">Đang áp dụng</span> : <span className="chip chip-grey">Tắt</span>}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="tiny muted" style={{ marginTop: 8 }}>
              {data.shipping.freeThreshold > 0 ? 'Miễn phí giao tiêu chuẩn cho đơn từ ' + money(data.shipping.freeThreshold) + '. ' : 'Không áp dụng miễn phí giao hàng. '}
              {data.updatedBy && data.updatedBy !== 'migration' && data.updatedAt
                ? 'Cập nhật lần cuối ' + formatDate(data.updatedAt, true) + ' bởi ' + data.updatedBy + '.'
                : 'Đang dùng mức mặc định ban đầu.'}
            </div>
          </>
        ) : null}
      </div>
      {editing && data ? (
        <ShippingFeeForm
          initial={data.shipping}
          onClose={() => setEditing(false)}
          onSaved={() => { setEditing(false); reload(); }}
        />
      ) : null}
    </section>
  );
}

export function ShippingModule() {
  const [status, setStatus] = React.useState('');
  const [page, setPage] = React.useState(1);
  const [rows, setRows] = React.useState<Shipment[]>([]);
  const [hasMore, setHasMore] = React.useState(false);
  const [loadingMore, setLoadingMore] = React.useState(false);
  const [creating, setCreating] = React.useState<string | null>(null);
  const [showPending, setShowPending] = React.useState(true);

  const { data, error, loading, reload } = useLoad<ShipmentsResponse>(() => fetchShipments(1, status), [status]);
  const pending = useLoad<PendingShipmentsResponse>(() => fetchPendingShipments(), []);

  React.useEffect(() => {
    if (!data) return;
    setRows(data.shipments || []);
    setPage(1);
    setHasMore(!!data.hasMore);
  }, [data]);

  if (loading && !data) return <LoadingRow text="Đang tải vận chuyển…" />;
  if (error || !data) return <PageError message={error || 'Vui lòng thử lại.'} />;

  const loadMore = async () => {
    setLoadingMore(true);
    try {
      const next = page + 1;
      const result = await fetchShipments(next, status);
      setRows((current) => [...current, ...(result.shipments || [])]);
      setPage(next);
      setHasMore(!!result.hasMore);
    } catch (loadError) {
      toast(errorMessage(loadError), 'err');
    } finally {
      setLoadingMore(false);
    }
  };

  const changeStatus = async (shipment: Shipment, next: string) => {
    try {
      await updateShipment(shipment.id, { status: next });
      toast('Đã cập nhật vận đơn ' + shipment.orderCode, 'ok');
      reload();
    } catch (updateError) {
      toast(errorMessage(updateError), 'err');
    }
  };

  const pendingOrders = pending.data ? pending.data.orders : [];

  return (
    <>
      <ModuleHead title="Vận chuyển" sub="Đơn đã xác nhận nhưng chưa có vận đơn sẽ nằm ở danh sách chờ bên dưới.">
        <button className="btn btn-ghost btn-sm" type="button" onClick={() => { reload(); pending.reload(); }}>
          <Icon name="refresh-cw" size={15} /> Làm mới
        </button>
        <ExportBar
          filename="vietcam-van-chuyen"
          title="Danh sách vận đơn"
          columns={[
            { key: 'orderCode', label: 'Mã đơn' },
            { key: 'customer', label: 'Khách' },
            { key: 'address', label: 'Địa chỉ' },
            { key: 'carrier', label: 'Đơn vị VC' },
            { key: 'trackingCode', label: 'Mã vận đơn' },
            { key: 'status', label: 'Trạng thái' },
            { key: 'fee', label: 'Phí', type: 'number' },
          ]}
          rows={rows.map((shipment) => ({
            orderCode: shipment.orderCode,
            customer: shipment.customer,
            address: shipment.address,
            carrier: shipment.carrier,
            trackingCode: shipment.trackingCode,
            status: labelOf(SHIPMENT_STATUS, shipment.status).label,
            fee: shipment.fee,
          }))}
        />
      </ModuleHead>

      <div className="adm-kpi">
        <Kpi label="Vận đơn" value={data.summary.total} tone="accent" icon="truck" />
        <Kpi label="Đang giao" value={data.summary.inTransit} tone="blue" icon="map-pin" />
        <Kpi label="Đã giao" value={data.summary.delivered} tone="green" icon="circle-check" />
        <Kpi label="Chờ tạo vận đơn" value={pendingOrders.length} sub={compactMoney(data.summary.fee) + ' phí VC'} tone="dark" icon="clock" />
      </div>

      <ShippingFeePanel />

      <section className="adm-panel">
        <div className="adm-panel-head">
          <h2>Đơn chờ tạo vận đơn ({pendingOrders.length})</h2>
          <button className="link-btn" type="button" onClick={() => setShowPending((current) => !current)}>
            {showPending ? 'Ẩn danh sách' : 'Hiện danh sách'}
          </button>
        </div>
        {showPending ? (
          <div className="tbl-wrap" style={{ border: 0, borderRadius: 0 }}>
            <table className="tbl">
              <thead>
                <tr>
                  <th>Mã đơn</th>
                  <th>Khách</th>
                  <th>Địa chỉ</th>
                  <th>Giá trị</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {pendingOrders.map((order) => (
                  <tr key={order.code}>
                    <td><b>{order.code}</b></td>
                    <td>
                      {order.name}
                      <div className="tiny muted">{order.phone}</div>
                    </td>
                    <td className="tiny" style={{ maxWidth: 280 }}>{order.address}</td>
                    <td>{money(order.total)}</td>
                    <td>
                      <button className="btn btn-ghost btn-sm" type="button" data-create-ship={order.code} onClick={() => setCreating(order.code)}>
                        Tạo vận đơn
                      </button>
                    </td>
                  </tr>
                ))}
                {!pendingOrders.length ? <EmptyRow colSpan={5} text="Không còn đơn nào cần tạo vận đơn." /> : null}
              </tbody>
            </table>
          </div>
        ) : null}
      </section>

      <div className="adm-tabs">
        <button className={status === '' ? 'active' : ''} type="button" onClick={() => setStatus('')}>Tất cả</button>
        {STATUS_OPTIONS.map((value) => (
          <button key={value} className={status === value ? 'active' : ''} type="button" onClick={() => setStatus(value)}>
            {labelOf(SHIPMENT_STATUS, value).label}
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
                <th>Đơn vị VC</th>
                <th>Trạng thái</th>
                <th>Phí</th>
                <th>Cập nhật</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((shipment) => (
                <tr key={shipment.id}>
                  <td>
                    <b>{shipment.orderCode}</b>
                    <div className="tiny muted">{shipment.province || shipment.address}</div>
                  </td>
                  <td>
                    {shipment.customer || '—'}
                    <div className="tiny muted">{shipment.phone}</div>
                  </td>
                  <td className="tiny">
                    {shipment.carrier || '—'}
                    <div className="adm-code">{shipment.trackingCode || 'chưa có mã'}</div>
                  </td>
                  <td>
                    <select
                      className="select"
                      value={shipment.status}
                      onChange={(event: any) => changeStatus(shipment, event.target.value)}
                      style={{ padding: '6px 8px', fontSize: 12.5, width: 'auto' }}
                    >
                      {STATUS_OPTIONS.map((value) => (
                        <option value={value} key={value}>{labelOf(SHIPMENT_STATUS, value).label}</option>
                      ))}
                    </select>
                  </td>
                  <td>{money(shipment.fee)}</td>
                  <td className="tiny muted adm-nowrap">{formatDate(shipment.updatedAt, true)}</td>
                </tr>
              ))}
              {!rows.length ? <EmptyRow colSpan={6} text="Chưa có vận đơn nào." /> : null}
            </tbody>
          </table>
        </div>
        <Pager page={page} hasMore={hasMore} loading={loadingMore} onMore={loadMore} total={data.total} />
      </section>

      {creating ? (
        <ShipmentForm
          orderCode={creating}
          onClose={() => setCreating(null)}
          onSaved={() => {
            setCreating(null);
            reload();
            pending.reload();
          }}
        />
      ) : null}
    </>
  );
}

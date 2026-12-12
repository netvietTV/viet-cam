// Phân hệ 6 — Vận chuyển: tạo vận đơn cho đơn đã xác nhận, cập nhật hành trình giao hàng.

import { Icon } from '../../components/icon.tsx';
import { LoadingRow } from '../../components/loading-row.tsx';
import { PageError } from '../../components/page-error.tsx';
import { useLoad } from '../../hooks/use-load.ts';
import {
  fetchPendingShipments,
  fetchShipments,
  saveShipment,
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

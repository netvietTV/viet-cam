// Flash Sale: chương trình giảm giá có khung giờ, danh sách sản phẩm, giá flash và số suất.
// Giá flash tự áp dụng khi tới giờ bắt đầu và tự hết khi tới giờ kết thúc / hết suất — không cần bật tay.
// Mọi kiểm tra chạy lại ở server (server/routes/admin/flash-sales.js · readSale).

import { Icon } from '../../components/icon.tsx';
import { useLoad } from '../../hooks/use-load.ts';
import {
  createFlashSale, deleteFlashSale, fetchAdminProducts, fetchFlashSales, saveFlashSale, setFlashSaleStatus,
  type FlashSale, type FlashSaleItem, type FlashSalesResponse,
} from '../../services/admin.ts';
import { toast } from '../../features/toast/store.ts';
import { errorMessage } from '../../lib/api.ts';
import { money } from '../../lib/money.ts';
import { canWrite } from '../../admin/perms.ts';
import { Chip, Kpi, Modal, ModuleHead, Progress, confirmDialog } from './ui.tsx';
import type { AdminProduct } from '../../types/admin.ts';

const STATUS: Record<string, { label: string; tone: string }> = {
  running: { label: 'Đang chạy', tone: 'green' },
  scheduled: { label: 'Sắp diễn ra', tone: 'blue' },
  paused: { label: 'Tạm dừng', tone: 'amber' },
  'sold-out': { label: 'Hết suất', tone: 'red' },
  ended: { label: 'Đã kết thúc', tone: 'grey' },
};

const pad = (n: number) => String(n).padStart(2, '0');
function toLocalInput(ms: number): string {
  if (!ms) return '';
  const d = new Date(ms);
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes());
}
function fromLocalInput(value: string): number {
  const t = value ? new Date(value).getTime() : NaN;
  return Number.isFinite(t) ? t : 0;
}
function when(ms: number): string {
  return new Date(ms).toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}
function countdown(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d) return d + ' ngày ' + h + ' giờ';
  if (h) return h + ' giờ ' + m + ' phút';
  return m + ' phút';
}

interface Row {
  productId: string;
  productName: string;
  productThumb: string;
  productPrice: number;
  productStock: number;
  flashPrice: string;
  quota: string;
  perOrderLimit: string;
  sold: number;
}

function toRow(item: FlashSaleItem): Row {
  return {
    productId: item.productId, productName: item.productName, productThumb: item.productThumb,
    productPrice: item.productPrice, productStock: item.productStock,
    flashPrice: String(item.flashPrice), quota: String(item.quota),
    perOrderLimit: item.perOrderLimit ? String(item.perOrderLimit) : '', sold: item.sold,
  };
}

function ProductPicker({ exclude, onPick }: { exclude: string[]; onPick: (p: AdminProduct) => void }) {
  const [q, setQ] = React.useState('');
  const [term, setTerm] = React.useState('');
  React.useEffect(() => {
    const t = setTimeout(() => setTerm(q.trim()), 250);
    return () => clearTimeout(t);
  }, [q]);
  const products = useLoad(() => fetchAdminProducts(1, term, 'active'), [term]);
  const list = (products.data ? products.data.products : []).filter((p) => !exclude.includes(p.id));
  return (
    <div className="fs-picker">
      <div className="fs-search">
        <Icon name="search" size={15} />
        <input className="input" placeholder="Tìm sản phẩm đang bán để thêm…" value={q} aria-label="Tìm sản phẩm" onChange={(e: any) => setQ(e.target.value)} />
      </div>
      <div className="fs-picker-list">
        {products.loading && !products.data ? <p className="tiny muted">Đang tải…</p> : null}
        {!products.loading && !list.length ? <p className="tiny muted">{term ? 'Không tìm thấy sản phẩm phù hợp.' : 'Đã thêm hết sản phẩm đang bán.'}</p> : null}
        {list.map((p) => (
          <button type="button" className="fs-picker-item" key={p.id} onClick={() => onPick(p)}>
            {p.thumb ? <img src={p.thumb} alt="" width={36} height={36} /> : <span className="fs-thumb-ph" />}
            <span className="fs-picker-name">
              <b>{p.name}</b>
              <span className="tiny muted">{money(p.price) + ' · tồn ' + p.stock}</span>
            </span>
            <Icon name="plus" size={16} />
          </button>
        ))}
      </div>
    </div>
  );
}

function SaleForm({ sale, onClose, onSaved }: { sale: FlashSale | null; onClose: () => void; onSaved: () => void }) {
  const isEdit = !!sale;
  const started = !!sale && sale.startsAt <= Date.now();
  const defaultStart = () => {
    const d = new Date(Date.now() + 60 * 60 * 1000);
    d.setMinutes(0, 0, 0);
    return d.getTime();
  };
  const [name, setName] = React.useState(sale ? sale.name : '');
  const [note, setNote] = React.useState(sale ? sale.note : '');
  const [startsAt, setStartsAt] = React.useState(toLocalInput(sale ? sale.startsAt : defaultStart()));
  const [endsAt, setEndsAt] = React.useState(toLocalInput(sale ? sale.endsAt : defaultStart() + 3 * 3600 * 1000));
  const [rows, setRows] = React.useState<Row[]>(sale ? sale.items.map(toRow) : []);
  const [error, setError] = React.useState('');
  const [saving, setSaving] = React.useState(false);

  const setRow = (id: string, key: keyof Row, value: string) =>
    setRows((list) => list.map((r) => (r.productId === id ? { ...r, [key]: value } : r)));

  const addProduct = (p: AdminProduct) =>
    setRows((list) => [...list, {
      productId: p.id, productName: p.name, productThumb: p.thumb, productPrice: p.price, productStock: p.stock,
      flashPrice: '', quota: String(Math.min(p.stock || 0, 50) || ''), perOrderLimit: '', sold: 0,
    }]);

  const rowError = (r: Row): string => {
    const price = Number(r.flashPrice);
    const quota = Number(r.quota);
    if (!r.flashPrice) return '';
    if (!(price > 0)) return 'Giá không hợp lệ';
    if (price >= r.productPrice) return 'Phải thấp hơn ' + money(r.productPrice);
    if (r.quota && quota < r.sold) return 'Số suất không nhỏ hơn số đã bán (' + r.sold + ')';
    return '';
  };

  const save = async () => {
    setError('');
    const s = fromLocalInput(startsAt);
    const e = fromLocalInput(endsAt);
    if (name.trim().length < 3) return setError('Tên chương trình cần ít nhất 3 ký tự');
    if (!s || !e) return setError('Vui lòng chọn thời gian bắt đầu và kết thúc');
    if (e <= s) return setError('Thời gian kết thúc phải sau thời gian bắt đầu');
    if (!rows.length) return setError('Chọn ít nhất một sản phẩm tham gia');
    for (const r of rows) {
      if (!r.flashPrice || !(Number(r.quota) >= 1)) return setError('Nhập giá Flash Sale và số suất cho "' + r.productName + '"');
      const msg = rowError(r);
      if (msg) return setError('"' + r.productName + '": ' + msg);
    }
    const body = {
      name: name.trim(),
      note: note.trim(),
      startsAt: s,
      endsAt: e,
      items: rows.map((r) => ({
        productId: r.productId,
        flashPrice: Math.round(Number(r.flashPrice)),
        quota: Math.round(Number(r.quota)),
        perOrderLimit: r.perOrderLimit ? Math.round(Number(r.perOrderLimit)) : 0,
      })),
    };
    setSaving(true);
    try {
      if (isEdit && sale) await saveFlashSale(sale.id, body);
      else await createFlashSale(body);
      toast(isEdit ? 'Đã lưu chương trình' : 'Đã tạo chương trình Flash Sale', 'ok');
      onSaved();
    } catch (saveError) {
      setError(errorMessage(saveError));
      setSaving(false);
    }
  };

  return (
    <Modal
      title={isEdit ? 'Sửa chương trình Flash Sale' : 'Tạo chương trình Flash Sale'}
      onClose={onClose}
      size="lg"
      footer={
        <>
          <button className="btn btn-ghost" type="button" onClick={onClose}>Huỷ</button>
          <button className="btn" type="button" id="fs-save" disabled={saving} onClick={save}>
            {saving ? 'Đang lưu…' : isEdit ? 'Lưu thay đổi' : 'Tạo chương trình'}
          </button>
        </>
      }
    >
      <div className="field">
        <label htmlFor="fs-name">Tên chương trình</label>
        <input className="input" id="fs-name" maxLength={120} placeholder="VD: Flash Sale cuối tuần — Gạo ST25" value={name} onChange={(e: any) => setName(e.target.value)} />
        <div className="tiny muted">Tên hiện cho khách ở trang chủ và trang Flash Sale.</div>
      </div>
      <div className="grid-2">
        <div className="field">
          <label htmlFor="fs-start">Bắt đầu</label>
          <input className="input" id="fs-start" type="datetime-local" value={startsAt} disabled={started} onChange={(e: any) => setStartsAt(e.target.value)} />
          {started ? <div className="tiny muted">Chương trình đã bắt đầu — không đổi giờ bắt đầu.</div> : null}
        </div>
        <div className="field">
          <label htmlFor="fs-end">Kết thúc</label>
          <input className="input" id="fs-end" type="datetime-local" value={endsAt} onChange={(e: any) => setEndsAt(e.target.value)} />
        </div>
      </div>

      <div className="fs-section-head">
        <b>{'Sản phẩm tham gia (' + rows.length + ')'}</b>
        <span className="tiny muted">Giá flash phải thấp hơn giá bán. Số suất = số sản phẩm bán theo giá flash; hết suất thì quay về giá thường.</span>
      </div>
      {rows.length ? (
        <div className="fs-rows">
          {rows.map((r) => {
            const msg = rowError(r);
            const pct = Number(r.flashPrice) > 0 && Number(r.flashPrice) < r.productPrice ? Math.round((1 - Number(r.flashPrice) / r.productPrice) * 100) : 0;
            return (
              <div className="fs-row" key={r.productId}>
                <div className="fs-row-product">
                  {r.productThumb ? <img src={r.productThumb} alt="" width={40} height={40} /> : <span className="fs-thumb-ph" />}
                  <span>
                    <b>{r.productName}</b>
                    <span className="tiny muted">{'Giá bán ' + money(r.productPrice) + ' · tồn ' + r.productStock + (r.sold ? ' · đã bán ' + r.sold + ' suất' : '')}</span>
                  </span>
                  <button
                    className="btn btn-ghost btn-sm"
                    type="button"
                    disabled={r.sold > 0}
                    title={r.sold > 0 ? 'Đã bán — không bỏ được' : 'Bỏ khỏi chương trình'}
                    aria-label={'Bỏ ' + r.productName}
                    onClick={() => setRows((list) => list.filter((x) => x.productId !== r.productId))}
                  >
                    <Icon name="x" size={14} />
                  </button>
                </div>
                <div className="fs-row-fields">
                  <label>
                    <span className="tiny muted">{'Giá flash (₫)' + (pct ? ' · −' + pct + '%' : '')}</span>
                    <input className={'input' + (msg ? ' input-error' : '')} type="number" min={1} value={r.flashPrice} onChange={(e: any) => setRow(r.productId, 'flashPrice', e.target.value)} />
                  </label>
                  <label>
                    <span className="tiny muted">Số suất</span>
                    <input className="input" type="number" min={Math.max(1, r.sold)} value={r.quota} onChange={(e: any) => setRow(r.productId, 'quota', e.target.value)} />
                  </label>
                  <label>
                    <span className="tiny muted">Tối đa / đơn</span>
                    <input className="input" type="number" min={0} placeholder="Không giới hạn" value={r.perOrderLimit} onChange={(e: any) => setRow(r.productId, 'perOrderLimit', e.target.value)} />
                  </label>
                </div>
                {msg ? <div className="field-error">{msg}</div> : null}
                {Number(r.quota) > r.productStock ? <div className="tiny muted">Số suất lớn hơn tồn kho hiện tại — khách vẫn chỉ mua được tối đa số tồn kho.</div> : null}
              </div>
            );
          })}
        </div>
      ) : null}
      <ProductPicker exclude={rows.map((r) => r.productId)} onPick={addProduct} />

      <div className="field" style={{ marginTop: 14 }}>
        <label htmlFor="fs-note">Ghi chú nội bộ</label>
        <input className="input" id="fs-note" maxLength={300} placeholder="Không hiện cho khách" value={note} onChange={(e: any) => setNote(e.target.value)} />
      </div>
      {error ? <div className="form-error">{error}</div> : null}
    </Modal>
  );
}

export function FlashSalesModule() {
  const data = useLoad<FlashSalesResponse>(() => fetchFlashSales(), []);
  const [filter, setFilter] = React.useState('all');
  const [modal, setModal] = React.useState<{ sale: FlashSale | null } | null>(null);
  const [, tick] = React.useState(0);
  const writable = canWrite('flash-sale');

  // Đếm ngược + tự tải lại khi một chương trình tới giờ bắt đầu / kết thúc.
  React.useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 30000);
    return () => clearInterval(t);
  }, []);
  const sales = data.data ? data.data.sales : [];
  React.useEffect(() => {
    const now = Date.now();
    const next = sales
      .filter((s) => s.status === 'running' || s.status === 'scheduled')
      .map((s) => (s.status === 'scheduled' ? s.startsAt : s.endsAt) - now)
      .filter((ms) => ms > 0);
    if (!next.length) return;
    const t = setTimeout(() => data.reload(), Math.min(...next) + 1500);
    return () => clearTimeout(t);
  }, [data.data]);

  const counts = (data.data && data.data.counts) || { all: 0 };
  const shown = filter === 'all' ? sales : sales.filter((s) => s.status === filter);
  const running = sales.filter((s) => s.status === 'running');
  const scheduled = sales.filter((s) => s.status === 'scheduled');
  const totalSold = sales.reduce((n, s) => n + s.sold, 0);
  const totalRevenue = sales.reduce((n, s) => n + s.revenue, 0);

  const act = async (sale: FlashSale, action: 'pause' | 'resume' | 'end') => {
    if (action === 'end') {
      const ok = await confirmDialog({
        title: 'Kết thúc "' + sale.name + '" ngay?',
        message: 'Giá flash sẽ ngừng áp dụng ngay lập tức. Chương trình đã kết thúc không chạy lại được.',
        confirmLabel: 'Kết thúc',
        tone: 'danger',
      });
      if (!ok) return;
    }
    try {
      await setFlashSaleStatus(sale.id, action);
      toast(action === 'pause' ? 'Đã tạm dừng' : action === 'resume' ? 'Đã chạy lại' : 'Đã kết thúc chương trình', 'ok');
      data.reload();
    } catch (actError) {
      toast(errorMessage(actError), 'err');
    }
  };

  const remove = async (sale: FlashSale) => {
    const ok = await confirmDialog({
      title: 'Xoá "' + sale.name + '"?',
      message: 'Chỉ xoá được chương trình chưa bán suất nào.',
      confirmLabel: 'Xoá',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await deleteFlashSale(sale.id);
      toast('Đã xoá chương trình', 'ok');
      data.reload();
    } catch (deleteError) {
      toast(errorMessage(deleteError), 'err');
    }
  };

  const tabs = ['all', 'running', 'scheduled', 'paused', 'sold-out', 'ended'].filter((k) => k === 'all' || counts[k]);

  return (
    <>
      <ModuleHead
        title="Flash Sale"
        sub="Giảm giá theo khung giờ cho từng sản phẩm, có giới hạn số suất. Giá flash tự áp dụng khi tới giờ bắt đầu và tự hết khi tới giờ kết thúc hoặc bán hết suất."
      >
        {writable ? (
          <button className="btn btn-sm" type="button" id="fs-new" onClick={() => setModal({ sale: null })}>
            <Icon name="plus" size={14} /> Tạo chương trình
          </button>
        ) : null}
      </ModuleHead>

      <div className="adm-kpi">
        <Kpi label="Đang chạy" value={running.length} tone="accent" icon="zap" sub={running.length ? 'kết thúc sau ' + countdown(Math.min(...running.map((s) => s.endsAt)) - Date.now()) : 'không có'} />
        <Kpi label="Sắp diễn ra" value={scheduled.length} tone="blue" icon="calendar-clock" sub={scheduled.length ? 'bắt đầu sau ' + countdown(Math.min(...scheduled.map((s) => s.startsAt)) - Date.now()) : 'không có'} />
        <Kpi label="Suất đã bán" value={totalSold.toLocaleString('vi-VN')} tone="green" icon="shopping-bag" />
        <Kpi label="Doanh thu giá flash" value={money(totalRevenue)} tone="dark" icon="wallet" sub="gồm cả đơn chưa giao" />
      </div>

      <section className="adm-panel">
        <div className="adm-panel-body">
          {tabs.length > 1 ? (
            <div className="voucher-tabs">
              {tabs.map((k) => (
                <button key={k} type="button" className={'voucher-tab' + (filter === k ? ' on' : '')} onClick={() => setFilter(k)}>
                  {k === 'all' ? 'Tất cả' : STATUS[k].label} <span>{counts[k] || 0}</span>
                </button>
              ))}
            </div>
          ) : null}
          {data.loading && !data.data ? (
            <p className="tiny muted">Đang tải…</p>
          ) : data.error && !data.data ? (
            <p className="form-error">{data.error}</p>
          ) : !shown.length ? (
            <div className="fs-empty">
              <Icon name="zap" size={28} />
              <b>Chưa có chương trình Flash Sale</b>
              <p className="tiny muted">Khi chưa có chương trình đang chạy, mục Flash Sale trên trang chủ sẽ tự ẩn.</p>
              {writable ? (
                <button className="btn btn-sm" type="button" onClick={() => setModal({ sale: null })}>
                  <Icon name="plus" size={14} /> Tạo chương trình đầu tiên
                </button>
              ) : null}
            </div>
          ) : (
            <div className="fs-list">
              {shown.map((sale) => {
                const st = STATUS[sale.status] || STATUS.ended;
                const percent = sale.quota ? (sale.sold / sale.quota) * 100 : 0;
                return (
                  <article className="fs-card" key={sale.id}>
                    <header className="fs-card-head">
                      <span style={{ minWidth: 0 }}>
                        <span className="voucher-row-top">
                          <b>{sale.name}</b>
                          <Chip tone={st.tone}>{st.label}</Chip>
                        </span>
                        <span className="tiny muted">
                          {when(sale.startsAt) + ' → ' + when(sale.endsAt)}
                          {sale.status === 'running' ? ' · còn ' + countdown(sale.endsAt - Date.now()) : ''}
                          {sale.status === 'scheduled' ? ' · bắt đầu sau ' + countdown(sale.startsAt - Date.now()) : ''}
                        </span>
                      </span>
                      {writable && sale.status !== 'ended' ? (
                        <span className="voucher-actions">
                          <button className="btn btn-ghost btn-sm" type="button" onClick={() => setModal({ sale })}>Sửa</button>
                          {sale.state === 'paused' ? (
                            <button className="btn btn-green btn-sm" type="button" onClick={() => act(sale, 'resume')}>Chạy lại</button>
                          ) : (
                            <button className="btn btn-ghost btn-sm" type="button" onClick={() => act(sale, 'pause')}>Tạm dừng</button>
                          )}
                          <button className="btn btn-ghost btn-sm" type="button" onClick={() => act(sale, 'end')}>Kết thúc</button>
                          {!sale.sold ? (
                            <button className="btn btn-ghost btn-sm" type="button" aria-label={'Xoá ' + sale.name} title="Xoá" onClick={() => remove(sale)}>
                              <Icon name="trash-2" size={14} />
                            </button>
                          ) : null}
                        </span>
                      ) : null}
                    </header>
                    <div className="fs-card-progress">
                      <span className="tiny">{'Đã bán ' + sale.sold + '/' + sale.quota + ' suất · ' + money(sale.revenue)}</span>
                      <Progress value={percent} tone={percent >= 100 ? 'amber' : 'green'} />
                    </div>
                    <div className="tbl-wrap">
                      <table className="tbl">
                        <thead>
                          <tr><th>Sản phẩm</th><th>Giá bán</th><th>Giá flash</th><th>Đã bán / suất</th><th>Tối đa / đơn</th></tr>
                        </thead>
                        <tbody>
                          {sale.items.map((item) => (
                            <tr key={item.productId}>
                              <td>
                                {item.productName}
                                {!item.productActive ? <span className="tiny muted"> (đang ẩn — khách không thấy)</span> : null}
                              </td>
                              <td>{money(item.productPrice)}</td>
                              <td><b style={{ color: 'var(--brand)' }}>{money(item.flashPrice)}</b></td>
                              <td>{item.sold + ' / ' + item.quota}</td>
                              <td>{item.perOrderLimit || '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    {sale.note ? <p className="tiny muted" style={{ margin: 0 }}>{'Ghi chú: ' + sale.note}</p> : null}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {modal ? (
        <SaleForm
          sale={modal.sale}
          onClose={() => setModal(null)}
          onSaved={() => { setModal(null); data.reload(); }}
        />
      ) : null}
    </>
  );
}

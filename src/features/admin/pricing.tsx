// Phân hệ Bảng giá sỉ (GĐ4 mục 2): bảng giá theo bậc khối lượng, gán cho nhóm khách (khách sỉ / đại lý /
// nhà phân phối đã được duyệt), thời gian áp dụng, bật / tắt; giá thoả thuận riêng cho từng khách.
// Mọi con số do admin nhập — hệ thống không tự đặt giá hay chiết khấu.
// Ưu tiên khi tính giá (server/lib/pricing.js): giá riêng > giá sỉ theo số lượng > giá lẻ / Flash Sale.

import { DateTimePicker } from '../../components/date-picker.tsx';
import { LoadingRow } from '../../components/loading-row.tsx';
import { PageError } from '../../components/page-error.tsx';
import { useLoad } from '../../hooks/use-load.ts';
import { toast } from '../../features/toast/store.ts';
import { errorMessage, get, post, put } from '../../lib/api.ts';
import { formatDate } from '../../lib/format.ts';
import { money } from '../../lib/money.ts';
import { canWrite } from '../../admin/perms.ts';
import { WholesalePublicTab } from './wholesale-public.tsx';
import { Chip, EmptyRow, Kpi, Modal, ModuleHead, SearchBox, confirmDialog } from './ui.tsx';

interface Group { key: string; label: string }
interface PriceList {
  id: string;
  code: string;
  name: string;
  description: string;
  status: 'active' | 'inactive';
  effective: 'live' | 'scheduled' | 'expired' | 'inactive';
  effectiveLabel: string;
  startsAt: number | null;
  endsAt: number | null;
  groups: Group[];
  itemCount: number;
  productCount: number;
  updatedAt: number;
}
interface ProductOption { id: string; name: string; thumb: string; retailPrice: number; weightKg: number | null; active: boolean }
interface Tier { productId: string; minKg: string; unitPrice: string }
interface CustomerPrice {
  id: string;
  customerName: string;
  customerEmail: string;
  productId: string;
  productName: string;
  retailPrice: number;
  weightKg: number | null;
  unitPrice: number;
  startsAt: number | null;
  endsAt: number | null;
  note: string;
  active: boolean;
}

const EFFECTIVE_TONES: Record<string, string> = { live: 'green', scheduled: 'blue', expired: 'grey', inactive: 'grey' };

function toLocalInput(epoch: number | null): string {
  if (!epoch) return '';
  const d = new Date(epoch * 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes());
}
function fromLocalInput(value: string): number | null {
  if (!value) return null;
  const t = new Date(value).getTime();
  return Number.isFinite(t) ? Math.floor(t / 1000) : null;
}
function period(startsAt: number | null, endsAt: number | null): string {
  if (!startsAt && !endsAt) return 'Không giới hạn';
  return (startsAt ? formatDate(startsAt) : '…') + ' → ' + (endsAt ? formatDate(endsAt) : 'không hạn');
}

// ------------------------------------------------------------------ trình sửa bảng giá
function PriceListEditor({ id, groups, onClose, onSaved }: { id: string; groups: Group[]; onClose: () => void; onSaved: () => void }) {
  const isNew = id === 'new';
  const { data, error, loading } = useLoad<any>(
    () => (isNew ? get('/admin/price-lists/products') : get('/admin/price-lists/' + encodeURIComponent(id))),
    [id],
  );
  const editable = canWrite('bang-gia');
  const [form, setForm] = React.useState<null | { name: string; code: string; description: string; status: 'active' | 'inactive'; startsAt: string; endsAt: string; groups: string[] }>(null);
  const [tiers, setTiers] = React.useState<Tier[]>([]);
  const [addProduct, setAddProduct] = React.useState('');
  const [saving, setSaving] = React.useState(false);
  const [formError, setFormError] = React.useState('');

  React.useEffect(() => {
    if (!data) return;
    if (isNew) {
      setForm({ name: '', code: '', description: '', status: 'inactive', startsAt: '', endsAt: '', groups: [] });
      setTiers([]);
      return;
    }
    const pl: PriceList = data.priceList;
    setForm({
      name: pl.name, code: pl.code, description: pl.description, status: pl.status,
      startsAt: toLocalInput(pl.startsAt), endsAt: toLocalInput(pl.endsAt), groups: pl.groups.map((g) => g.key),
    });
    setTiers((data.items || []).map((i: any) => ({ productId: i.productId, minKg: String(i.minKg), unitPrice: String(i.unitPrice) })));
  }, [data]);

  const products: ProductOption[] = data ? data.products || [] : [];
  const productOf = (pid: string) => products.find((p) => p.id === pid);
  const productIds = [...new Set(tiers.map((t) => t.productId))];

  const setTier = (index: number, patch: Partial<Tier>) => setTiers((cur) => cur.map((t, i) => (i === index ? { ...t, ...patch } : t)));
  const addTier = (productId: string) => setTiers((cur) => [...cur, { productId, minKg: '', unitPrice: '' }]);
  const removeTier = (index: number) => setTiers((cur) => cur.filter((_, i) => i !== index));

  const save = async () => {
    if (!form) return;
    setFormError('');
    const items = tiers
      .filter((t) => t.minKg !== '' || t.unitPrice !== '')
      .map((t) => ({ productId: t.productId, minKg: Number(t.minKg || 0), unitPrice: Number(t.unitPrice) }));
    const payload = { ...form, startsAt: fromLocalInput(form.startsAt), endsAt: fromLocalInput(form.endsAt), items };
    setSaving(true);
    try {
      if (isNew) await post('/admin/price-lists', payload);
      else await put('/admin/price-lists/' + encodeURIComponent(id), payload);
      toast(isNew ? 'Đã tạo bảng giá' : 'Đã lưu bảng giá', 'ok');
      onSaved();
      onClose();
    } catch (saveError) {
      setFormError(errorMessage(saveError));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title={isNew ? 'Tạo bảng giá' : 'Bảng giá ' + (form ? form.name : '')}
      onClose={onClose}
      size="lg"
      footer={
        <>
          <span style={{ flex: 1 }} />
          <button className="btn btn-ghost" type="button" onClick={onClose}>Đóng</button>
          {editable ? (
            <button className="btn" type="button" id="pl-save" disabled={saving || !form} onClick={save}>{saving ? 'Đang lưu…' : 'Lưu bảng giá'}</button>
          ) : null}
        </>
      }
    >
      {loading && !data ? <LoadingRow text="Đang tải…" /> : null}
      {error ? <div className="form-error">{error}</div> : null}
      {form ? (
        <div className="pl-editor">
          <div className="grid-2">
            <div className="field">
              <label htmlFor="pl-name">Tên bảng giá *</label>
              <input className="input" id="pl-name" maxLength={120} disabled={!editable} value={form.name} onChange={(e: any) => setForm({ ...form, name: e.target.value })} placeholder="VD: Giá đại lý 2027" />
            </div>
            <div className="field">
              <label htmlFor="pl-code">Mã <span className="muted">(để trống sẽ tự tạo)</span></label>
              <input className="input" id="pl-code" maxLength={30} disabled={!editable} value={form.code} onChange={(e: any) => setForm({ ...form, code: e.target.value.toUpperCase() })} />
            </div>
          </div>
          <div className="field">
            <span className="label-text">Áp dụng cho nhóm khách *</span>
            <div className="row" style={{ gap: 14, flexWrap: 'wrap' }}>
              {groups.map((g) => (
                <label className="acc-check" key={g.key}>
                  <input
                    type="checkbox"
                    disabled={!editable}
                    checked={form.groups.includes(g.key)}
                    onChange={(e: any) => setForm({ ...form, groups: e.target.checked ? [...form.groups, g.key] : form.groups.filter((k) => k !== g.key) })}
                  />
                  {g.label}
                </label>
              ))}
            </div>
            <span className="hint">Chỉ tài khoản đã được duyệt hồ sơ đối tác mới thuộc các nhóm này.</span>
          </div>
          <div className="grid-3 acc-grid-3">
            <div className="field">
              <label htmlFor="pl-start">Bắt đầu</label>
              <DateTimePicker id="pl-start" disabled={!editable} value={form.startsAt} onChange={(v) => setForm({ ...form, startsAt: v })} />
            </div>
            <div className="field">
              <label htmlFor="pl-end">Kết thúc</label>
              <DateTimePicker id="pl-end" disabled={!editable} value={form.endsAt} defaultTime="23:59" onChange={(v) => setForm({ ...form, endsAt: v })} />
            </div>
            <div className="field">
              <label htmlFor="pl-status">Trạng thái</label>
              <select className="select" id="pl-status" disabled={!editable} value={form.status} onChange={(e: any) => setForm({ ...form, status: e.target.value })}>
                <option value="inactive">Tắt</option>
                <option value="active">Bật</option>
              </select>
            </div>
          </div>
          <div className="field">
            <label htmlFor="pl-desc">Ghi chú</label>
            <input className="input" id="pl-desc" maxLength={500} disabled={!editable} value={form.description} onChange={(e: any) => setForm({ ...form, description: e.target.value })} />
          </div>

          <div className="pl-items">
            <div className="row-between">
              <b>Mức giá theo khối lượng</b>
              <span className="tiny muted">Đơn giá mỗi túi khi một dòng hàng đạt từ ngưỡng kg trở lên. Dưới ngưỡng thấp nhất: giá lẻ.</span>
            </div>
            {productIds.map((pid) => {
              const p = productOf(pid);
              return (
                <div className="pl-product" key={pid}>
                  <div className="pl-product-head">
                    {p && p.thumb ? <img src={p.thumb} alt="" width={36} height={36} /> : null}
                    <div>
                      <b>{p ? p.name : pid}</b>
                      <div className="tiny muted">
                        {p ? 'Giá lẻ ' + money(p.retailPrice) + (p.weightKg ? ' / túi ' + p.weightKg + 'kg' : '') : ''}
                        {p && !p.weightKg ? ' · chưa khai khối lượng túi: chỉ áp được mức từ 0 kg' : ''}
                      </div>
                    </div>
                  </div>
                  <table className="tbl tbl-keep pl-tiers">
                    <thead><tr><th>Từ (kg)</th><th>Đơn giá / túi (₫)</th><th>So với giá lẻ</th><th /></tr></thead>
                    <tbody>
                      {tiers.map((t, index) => {
                        if (t.productId !== pid) return null;
                        const price = Number(t.unitPrice);
                        const diff = p && price > 0 ? Math.round((1 - price / p.retailPrice) * 1000) / 10 : null;
                        return (
                          <tr key={index}>
                            <td><input className="input" type="number" min={0} step="any" disabled={!editable} value={t.minKg} onChange={(e: any) => setTier(index, { minKg: e.target.value })} aria-label="Ngưỡng kg" /></td>
                            <td><input className="input" type="number" min={1} step={1} disabled={!editable} value={t.unitPrice} onChange={(e: any) => setTier(index, { unitPrice: e.target.value })} aria-label="Đơn giá" /></td>
                            <td className="tiny">
                              {diff === null ? '—' : diff > 0 ? <span style={{ color: '#17703d' }}>{'thấp hơn ' + diff + '%'}</span> : <span style={{ color: '#b42318' }}>{diff === 0 ? 'bằng giá lẻ' : 'cao hơn ' + -diff + '%'}</span>}
                              {p && p.weightKg && price > 0 ? <div className="muted">{money(Math.round(price / p.weightKg)) + '/kg'}</div> : null}
                            </td>
                            <td>{editable ? <button className="btn btn-ghost btn-sm" type="button" onClick={() => removeTier(index)} aria-label="Xoá mức">✕</button> : null}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  {editable ? <button className="btn btn-ghost btn-sm" type="button" onClick={() => addTier(pid)}>+ Thêm mức</button> : null}
                </div>
              );
            })}
            {!productIds.length ? <p className="tiny muted">Chưa có sản phẩm nào trong bảng giá.</p> : null}
            {editable ? (
              <div className="row" style={{ gap: 8 }}>
                <select className="select" id="pl-add-product" value={addProduct} onChange={(e: any) => setAddProduct(e.target.value)} style={{ flex: 1 }}>
                  <option value="">Chọn sản phẩm để thêm…</option>
                  {products.filter((p) => !productIds.includes(p.id)).map((p) => (
                    <option key={p.id} value={p.id}>{p.name + (p.active ? '' : ' (đang ẩn)') + ' — lẻ ' + money(p.retailPrice)}</option>
                  ))}
                </select>
                <button className="btn btn-ghost" type="button" disabled={!addProduct} onClick={() => { addTier(addProduct); setAddProduct(''); }}>Thêm sản phẩm</button>
              </div>
            ) : null}
          </div>
          {formError ? <div className="form-error">{formError}</div> : null}
        </div>
      ) : null}
    </Modal>
  );
}

// ------------------------------------------------------------------ giá riêng từng khách
function CustomerPricesTab() {
  const [input, setInput] = React.useState('');
  const [q, setQ] = React.useState('');
  const { data, error, loading, reload } = useLoad<{ customerPrices: CustomerPrice[]; products: ProductOption[] }>(
    () => get('/admin/customer-prices' + (q ? '?q=' + encodeURIComponent(q) : '')),
    [q],
  );
  const editable = canWrite('bang-gia');
  const [form, setForm] = React.useState({ email: '', productId: '', unitPrice: '', startsAt: '', endsAt: '', note: '' });
  const [saving, setSaving] = React.useState(false);
  const [formError, setFormError] = React.useState('');

  if (loading && !data) return <LoadingRow text="Đang tải…" />;
  if (error || !data) return <PageError message={error || 'Vui lòng thử lại.'} />;
  const product = data.products.find((p) => p.id === form.productId);

  const save = async () => {
    setFormError('');
    setSaving(true);
    try {
      await post('/admin/customer-prices', { ...form, unitPrice: Number(form.unitPrice), startsAt: fromLocalInput(form.startsAt), endsAt: fromLocalInput(form.endsAt) });
      toast('Đã lưu giá riêng', 'ok');
      setForm({ email: '', productId: '', unitPrice: '', startsAt: '', endsAt: '', note: '' });
      reload();
    } catch (saveError) {
      setFormError(errorMessage(saveError));
    } finally {
      setSaving(false);
    }
  };

  const end = async (cp: CustomerPrice) => {
    if (!(await confirmDialog({ title: 'Kết thúc giá riêng?', message: cp.customerEmail + ' · ' + cp.productName + ' sẽ quay về giá theo bảng giá / giá lẻ từ bây giờ.', confirmLabel: 'Kết thúc', tone: 'danger' }))) return;
    try {
      await post('/admin/customer-prices/' + encodeURIComponent(cp.id) + '/end', {});
      toast('Đã kết thúc giá riêng', 'ok');
      reload();
    } catch (endError) {
      toast(errorMessage(endError), 'err');
    }
  };

  return (
    <>
      {editable ? (
        <section className="adm-panel pad pl-cp-form">
          <b>Đặt giá thoả thuận riêng</b>
          <div className="grid-3 acc-grid-3">
            <div className="field">
              <label htmlFor="cp-email">Email tài khoản khách *</label>
              <input className="input" id="cp-email" type="email" value={form.email} onChange={(e: any) => setForm({ ...form, email: e.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="cp-product">Sản phẩm *</label>
              <select className="select" id="cp-product" value={form.productId} onChange={(e: any) => setForm({ ...form, productId: e.target.value })}>
                <option value="">Chọn sản phẩm</option>
                {data.products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </div>
            <div className="field">
              <label htmlFor="cp-price">Đơn giá / túi (₫) *</label>
              <input className="input" id="cp-price" type="number" min={1} value={form.unitPrice} onChange={(e: any) => setForm({ ...form, unitPrice: e.target.value })} />
              {product ? <span className="hint">{'Giá lẻ ' + money(product.retailPrice)}</span> : null}
            </div>
            <div className="field">
              <label htmlFor="cp-start">Bắt đầu</label>
              <DateTimePicker id="cp-start" value={form.startsAt} onChange={(v) => setForm({ ...form, startsAt: v })} />
            </div>
            <div className="field">
              <label htmlFor="cp-end">Kết thúc</label>
              <DateTimePicker id="cp-end" value={form.endsAt} defaultTime="23:59" onChange={(v) => setForm({ ...form, endsAt: v })} />
            </div>
            <div className="field">
              <label htmlFor="cp-note">Ghi chú (số hợp đồng…)</label>
              <input className="input" id="cp-note" maxLength={300} value={form.note} onChange={(e: any) => setForm({ ...form, note: e.target.value })} />
            </div>
          </div>
          {formError ? <div className="form-error">{formError}</div> : null}
          <div className="row-between">
            <span className="tiny muted">Giá riêng được ưu tiên trên mọi bảng giá. Đặt lại cho cùng khách + sản phẩm sẽ thay giá cũ.</span>
            <button className="btn" type="button" id="cp-save" disabled={saving} onClick={save}>{saving ? 'Đang lưu…' : 'Lưu giá riêng'}</button>
          </div>
        </section>
      ) : null}

      <div className="row-between" style={{ margin: '12px 0 8px' }}>
        <b>Giá riêng đã đặt</b>
        <SearchBox id="cp-search" value={input} onChange={setInput} onSubmit={() => setQ(input.trim())} placeholder="Email / tên khách / sản phẩm" />
      </div>
      <section className="adm-panel adm-table-tight">
        <div className="tbl-wrap" style={{ border: 0, borderRadius: 0 }}>
          <table className="tbl" id="cp-table">
            <thead><tr><th>Khách hàng</th><th>Sản phẩm</th><th>Giá riêng</th><th>Thời gian</th><th>Trạng thái</th><th /></tr></thead>
            <tbody>
              {data.customerPrices.map((cp) => (
                <tr key={cp.id}>
                  <td>{cp.customerName}<div className="tiny muted">{cp.customerEmail}</div></td>
                  <td>{cp.productName}<div className="tiny muted">{'Giá lẻ ' + money(cp.retailPrice)}</div></td>
                  <td><b>{money(cp.unitPrice)}</b>{cp.note ? <div className="tiny muted">{cp.note}</div> : null}</td>
                  <td className="tiny">{period(cp.startsAt, cp.endsAt)}</td>
                  <td><Chip tone={cp.active ? 'green' : 'grey'}>{cp.active ? 'Đang áp dụng' : 'Không hiệu lực'}</Chip></td>
                  <td>{editable && cp.active ? <button className="btn btn-ghost btn-sm" type="button" onClick={() => end(cp)}>Kết thúc</button> : null}</td>
                </tr>
              ))}
              {!data.customerPrices.length ? <EmptyRow colSpan={6} text="Chưa có giá riêng nào." /> : null}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}

// ------------------------------------------------------------------ module
export function PricingModule() {
  const [tab, setTab] = React.useState<'bang-gia' | 'gia-rieng' | 'cong-khai'>('cong-khai');
  const [openId, setOpenId] = React.useState('');
  const { data, error, loading, reload } = useLoad<{ priceLists: PriceList[]; groups: Group[] }>(() => get('/admin/price-lists'), []);
  const editable = canWrite('bang-gia');

  if (loading && !data) return <LoadingRow text="Đang tải bảng giá…" />;
  if (error || !data) return <PageError message={error || 'Vui lòng thử lại.'} />;
  const count = (key: string) => data.priceLists.filter((l) => l.effective === key).length;

  return (
    <>
      <ModuleHead title="Bảng giá sỉ" sub="Giá sỉ công khai hiện cho mọi khách trên web. Ngoài ra có giá theo bậc khối lượng cho khách sỉ / đại lý / nhà phân phối đã duyệt, và giá thoả thuận riêng. Ưu tiên: giá riêng → giá sỉ → giá lẻ.">
        {editable && tab === 'bang-gia' ? <button className="btn" type="button" id="pl-new" onClick={() => setOpenId('new')}>+ Tạo bảng giá</button> : null}
      </ModuleHead>

      {tab === 'bang-gia' ? <div className="adm-kpi">
        <Kpi label="Đang áp dụng" value={count('live')} tone="green" icon="badge-check" />
        <Kpi label="Sắp áp dụng" value={count('scheduled')} icon="calendar-clock" />
        <Kpi label="Hết hạn" value={count('expired')} icon="calendar-x" />
        <Kpi label="Đang tắt" value={count('inactive')} tone="dark" icon="circle-pause" />
      </div> : null}

      <div className="adm-tabs" role="tablist" style={{ marginBottom: 12 }}>
        <button type="button" role="tab" aria-selected={tab === 'cong-khai'} className={tab === 'cong-khai' ? 'active' : ''} onClick={() => setTab('cong-khai')}>Giá sỉ công khai</button>
        <button type="button" role="tab" aria-selected={tab === 'bang-gia'} className={tab === 'bang-gia' ? 'active' : ''} onClick={() => setTab('bang-gia')}>Bảng giá theo nhóm</button>
        <button type="button" role="tab" aria-selected={tab === 'gia-rieng'} className={tab === 'gia-rieng' ? 'active' : ''} onClick={() => setTab('gia-rieng')}>Giá riêng từng khách</button>
      </div>

      {tab === 'cong-khai' ? <WholesalePublicTab editable={editable} /> : tab === 'bang-gia' ? (
        <section className="adm-panel adm-table-tight">
          <div className="tbl-wrap" style={{ border: 0, borderRadius: 0 }}>
            <table className="tbl" id="pl-table">
              <thead><tr><th>Bảng giá</th><th>Nhóm khách</th><th>Sản phẩm</th><th>Thời gian</th><th>Trạng thái</th></tr></thead>
              <tbody>
                {data.priceLists.map((l) => (
                  <tr key={l.id} className="cust-row" onClick={() => setOpenId(l.id)} data-code={l.code}>
                    <td>
                      <button type="button" className="cust-name" onClick={(e: any) => { e.stopPropagation(); setOpenId(l.id); }}>{l.name}</button>
                      <div className="tiny muted">{l.code}{l.description ? ' · ' + l.description : ''}</div>
                    </td>
                    <td className="tiny">{l.groups.map((g) => g.label).join(', ') || '—'}</td>
                    <td className="tiny">{l.productCount + ' sản phẩm · ' + l.itemCount + ' mức'}</td>
                    <td className="tiny">{period(l.startsAt, l.endsAt)}</td>
                    <td><Chip tone={EFFECTIVE_TONES[l.effective]}>{l.effectiveLabel}</Chip></td>
                  </tr>
                ))}
                {!data.priceLists.length ? <EmptyRow colSpan={5} text="Chưa có bảng giá nào. Bấm “Tạo bảng giá” để bắt đầu." /> : null}
              </tbody>
            </table>
          </div>
        </section>
      ) : (
        <CustomerPricesTab />
      )}

      {openId ? <PriceListEditor id={openId} groups={data.groups} onClose={() => setOpenId('')} onSaved={reload} /> : null}
    </>
  );
}

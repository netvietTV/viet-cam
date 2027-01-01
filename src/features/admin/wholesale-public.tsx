// Bảng giá sỉ → tab "Giá sỉ công khai": giá đồng/kg hiện cho mọi khách ở trang Mua sỉ và ở sản phẩm "Giá liên hệ" đã gắn.

import { LoadingRow } from '../../components/loading-row.tsx';
import { PageError } from '../../components/page-error.tsx';
import { useLoad } from '../../hooks/use-load.ts';
import { toast } from '../../features/toast/store.ts';
import { errorMessage, get, put } from '../../lib/api.ts';
import { WHOLESALE_GROUPS, WHOLESALE_MAX_ITEMS, tonsText, totalTons, validateWholesale } from '../../lib/wholesale.js';
import type { WholesaleItem, WholesaleTable } from '../pricing/wholesale.tsx';
import { EmptyRow } from './ui.tsx';

interface Option { id: string; name: string; retailPrice: number; active: boolean }
interface Row extends Omit<WholesaleItem, 'price' | 'tons'> { key: number; price: string; tons: string; soldKg?: number }

let nextKey = 1;
const toRows = (items: WholesaleItem[]): Row[] => items.map((item) => ({ ...item, price: String(item.price), tons: item.tons === null ? '' : String(item.tons).replace('.', ','), key: nextKey++ }));

export function WholesalePublicTab({ editable }: { editable: boolean }) {
  const { data, error, loading } = useLoad<{ wholesale: WholesaleTable; products: Option[] }>(() => get('/admin/wholesale-prices'), []);
  const [rows, setRows] = React.useState<Row[]>([]);
  const [date, setDate] = React.useState('');
  const [minTons, setMinTons] = React.useState('1');
  const [enabled, setEnabled] = React.useState(true);
  const [dirty, setDirty] = React.useState(false);
  const [saving, setSaving] = React.useState(false);

  const fill = (table: WholesaleTable) => {
    setRows(toRows(table.items));
    setDate(table.date);
    setMinTons(String(table.minTons).replace('.', ','));
    setEnabled(table.enabled);
    setDirty(false);
  };
  React.useEffect(() => { if (data) fill(data.wholesale); }, [data]);

  if (loading && !data) return <LoadingRow text="Đang tải giá sỉ…" />;
  if (error || !data) return <PageError message={error || 'Vui lòng thử lại.'} />;

  const change = (key: number, patch: Partial<Row>) => {
    setRows((list) => list.map((r) => (r.key === key ? { ...r, ...patch } : r)));
    setDirty(true);
  };
  const save = async () => {
    const body = { enabled, date, minTons: Number(minTons.replace(',', '.')), items: rows.map((r) => ({ line: r.line, soldKg: r.soldKg, group: r.group, name: r.name, price: Number(r.price), tons: r.tons.trim() === '' ? null : Number(r.tons.replace(',', '.')), productId: r.productId })) };
    const problem = validateWholesale(body);
    if (problem) { toast(problem, 'err'); return; }
    setSaving(true);
    try {
      const res = await put<{ wholesale: WholesaleTable }>('/admin/wholesale-prices', body);
      fill(res.wholesale);
      toast('Đã lưu. Trang web cập nhật sau khoảng 1 phút.', 'ok');
    } catch (e) {
      toast(errorMessage(e), 'err');
    } finally {
      setSaving(false);
    }
  };
  // Chỉ sản phẩm "Giá liên hệ" mới hiện giá sỉ; giữ lại sản phẩm đang gắn dù đã có giá lẻ.
  const options = (current: string) => data.products.filter((p) => p.id === current || (p.active && !(p.retailPrice > 0)));

  const tonsOf = (group?: string) => totalTons(rows.filter((r) => !group || r.group === group).map((r) => ({ tons: Number(r.tons.replace(',', '.')) })));

  return (
    <section className="adm-panel adm-table-tight" id="ws-admin">
      <div className="ws-edit-bar">
        <label>Ngày áp dụng<input className="input" type="date" value={date} disabled={!editable} onChange={(e: any) => { setDate(e.target.value); setDirty(true); }} /></label>
        <label>Đặt tối thiểu (tấn)<input className="input" id="ws-min" inputMode="decimal" value={minTons} disabled={!editable} onChange={(e: any) => { setMinTons(e.target.value.replace(/[^\d,]/g, '').slice(0, 8)); setDirty(true); }} /></label>
        <label><input type="checkbox" checked={enabled} disabled={!editable} onChange={(e: any) => { setEnabled(e.target.checked); setDirty(true); }} /> Hiện giá sỉ trên web</label>
        <a className="tiny" href="/yeu-cau-bao-gia" target="_blank" rel="noopener">Xem trang Mua sỉ</a>
      </div>
      <p className="tiny muted" style={{ margin: 0, padding: '0 16px 14px' }}>Số tấn tự trừ khi bạn xác nhận đơn sỉ và tự cộng lại nếu huỷ đơn đã xác nhận. Để trống: khách phải gọi để đặt. Nhập 0: hết hàng.</p>
      {tonsOf() ? <p id="ws-sum" style={{ margin: 0, padding: '0 16px 14px' }}><b>{'Tổng tồn kho: ' + tonsText(tonsOf()) + ' tấn'}</b>{' (' + WHOLESALE_GROUPS.filter((g) => tonsOf(g.key)).map((g) => g.label.toLowerCase() + ' ' + tonsText(tonsOf(g.key))).join(', ') + ')'}</p> : null}
      <div className="tbl-wrap" style={{ border: 0, borderRadius: 0 }}>
        <table className="tbl ws-edit">
          <thead><tr><th>Nhóm</th><th>Tên hàng</th><th>Còn bán (tấn)</th><th>Giá sỉ (đồng/kg)</th><th>Hiện ở sản phẩm</th>{editable ? <th aria-label="Xoá" /> : null}</tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.key}>
                <td>
                  <select className="select" aria-label={'Nhóm dòng ' + (i + 1)} value={r.group} disabled={!editable} onChange={(e: any) => change(r.key, { group: e.target.value })}>
                    {WHOLESALE_GROUPS.map((g) => <option key={g.key} value={g.key}>{g.label}</option>)}
                  </select>
                </td>
                <td><input className="input" aria-label={'Tên hàng dòng ' + (i + 1)} maxLength={120} value={r.name} disabled={!editable} onChange={(e: any) => change(r.key, { name: e.target.value })} /></td>
                <td><input className="input" aria-label={'Số tấn dòng ' + (i + 1)} inputMode="decimal" placeholder="Liên hệ" value={r.tons} disabled={!editable} onChange={(e: any) => change(r.key, { tons: e.target.value.replace(/[^\d,]/g, '').slice(0, 11) })} /></td>
                <td><input className="input" aria-label={'Giá dòng ' + (i + 1)} inputMode="numeric" value={r.price ? Number(r.price).toLocaleString('vi-VN') : ''} disabled={!editable} onChange={(e: any) => change(r.key, { price: e.target.value.replace(/\D/g, '').slice(0, 7) })} /></td>
                <td>
                  <select className="select" aria-label={'Sản phẩm dòng ' + (i + 1)} value={r.productId} disabled={!editable} onChange={(e: any) => change(r.key, { productId: e.target.value })}>
                    <option value="">Không gắn</option>
                    {options(r.productId).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                </td>
                {editable ? <td><button className="btn btn-ghost btn-sm" type="button" aria-label={'Xoá ' + (r.name || 'dòng ' + (i + 1))} onClick={() => { setRows((list) => list.filter((x) => x.key !== r.key)); setDirty(true); }}>Xoá</button></td> : null}
              </tr>
            ))}
            {!rows.length ? <EmptyRow colSpan={6} text="Chưa có dòng nào." /> : null}
          </tbody>
        </table>
      </div>
      {editable ? (
        <div className="ws-edit-bar">
          <button className="btn btn-outline" type="button" disabled={rows.length >= WHOLESALE_MAX_ITEMS} onClick={() => { setRows((list) => [...list, { key: nextKey++, group: 'gao', name: '', price: '', tons: '', productId: '', line: '' }]); setDirty(true); }}>+ Thêm dòng</button>
          <button className="btn" type="button" id="ws-save" disabled={!dirty || saving} onClick={save}>{saving ? 'Đang lưu…' : 'Lưu giá sỉ'}</button>
        </div>
      ) : null}
    </section>
  );
}

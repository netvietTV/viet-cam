// Phân hệ 3 — Tồn kho: nhập/xuất/điều chỉnh và sổ biến động.

import { Icon } from '../../components/icon.tsx';
import { LoadingRow } from '../../components/loading-row.tsx';
import { PageError } from '../../components/page-error.tsx';
import { useLoad } from '../../hooks/use-load.ts';
import { adjustStock, fetchInventory, fetchMovements } from '../../services/admin.ts';
import { toast } from '../../features/toast/store.ts';
import { errorMessage } from '../../lib/api.ts';
import { formatDate } from '../../lib/format.ts';
import { money } from '../../lib/money.ts';
import { WHOLESALE_GROUPS, tonsAmount, totalTons } from '../../lib/wholesale.js';
import { canWrite } from '../../admin/perms.ts';
import { MOVEMENT_KIND } from './labels.ts';
import { compactMoney } from './format.ts';
import { Chip, EmptyRow, ExportBar, Kpi, Modal, ModuleHead, Pager, SearchBox, collectAll } from './ui.tsx';
import type {
  AdminBulkStock,
  AdminInventoryItem,
  AdminInventoryResponse,
  AdminMovementsResponse,
} from '../../types/admin.ts';

function StockForm({
  product,
  onClose,
  onSaved,
}: {
  product: AdminInventoryItem;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [kind, setKind] = React.useState<'import' | 'export' | 'adjust'>('import');
  const [qty, setQty] = React.useState('10');
  const [note, setNote] = React.useState('');
  const [error, setError] = React.useState('');
  const [saving, setSaving] = React.useState(false);

  const save = async () => {
    setError('');
    setSaving(true);
    try {
      const result = await adjustStock({ productId: product.id, kind, qty: Number(qty), note: note.trim() });
      toast('Đã cập nhật tồn kho: ' + result.stock, 'ok');
      onSaved();
    } catch (saveError) {
      setError(errorMessage(saveError));
      setSaving(false);
    }
  };

  return (
    <Modal
      title={'Điều chỉnh tồn kho — ' + product.name}
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" type="button" onClick={onClose}>Huỷ</button>
          <button className="btn" type="button" id="stock-save" disabled={saving} onClick={save}>
            {saving ? 'Đang lưu…' : 'Cập nhật'}
          </button>
        </>
      }
    >
      <div className="notice">Hiện còn <b>{product.stock}</b> sản phẩm trong kho.</div>
      <div className="field">
        <label htmlFor="stock-kind">Loại biến động</label>
        <select className="select" id="stock-kind" value={kind} onChange={(event: any) => setKind(event.target.value)}>
          <option value="import">Nhập kho (cộng thêm)</option>
          <option value="export">Xuất kho (trừ đi)</option>
          <option value="adjust">Điều chỉnh (đặt lại số lượng thực tế)</option>
        </select>
      </div>
      <div className="field">
        <label htmlFor="stock-qty">{kind === 'adjust' ? 'Tồn kho thực tế' : 'Số lượng'}</label>
        <input className="input" id="stock-qty" type="number" min={0} value={qty} onChange={(event: any) => setQty(event.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="stock-note">Ghi chú</label>
        <input className="input" id="stock-note" value={note} onChange={(event: any) => setNote(event.target.value)} placeholder="VD: nhập lô gạo ST25 tháng 3" />
      </div>
      {error ? <div className="form-error">{error}</div> : null}
    </Modal>
  );
}

const groupLabel = (key: string) => (WHOLESALE_GROUPS.find((g) => g.key === key) || { label: key }).label;
const bulkValue = (items: AdminBulkStock[]) => items.reduce((sum, item) => sum + tonsAmount(item.price, item.tons || 0), 0);

/** Lúa, gạo theo tấn. Chỉ xem: số tấn và giá sửa ở Bảng giá sỉ, tự trừ khi xác nhận đơn sỉ. */
function BulkStock({ items }: { items: AdminBulkStock[] }) {
  return (
    <section className="adm-panel adm-table-tight" id="stock-bulk">
      <div className="adm-panel-head" style={{ flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h2>Lúa, gạo theo tấn</h2>
          <span className="tiny muted">Tự trừ khi xác nhận đơn sỉ</span>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <ExportBar
            filename="vietcam-ton-kho-lua-gao"
            title="Tồn kho lúa, gạo theo tấn"
            columns={[
              { key: 'group', label: 'Nhóm' },
              { key: 'name', label: 'Loại hàng' },
              { key: 'price', label: 'Giá sỉ (đồng/kg)', type: 'number' },
              { key: 'tons', label: 'Tồn (tấn)', type: 'number' },
              { key: 'sold', label: 'Đã bán (tấn)', type: 'number' },
              { key: 'value', label: 'Giá trị tồn (đồng)', type: 'number' },
            ]}
            items={items}
            mapRow={(item: AdminBulkStock) => ({
              group: groupLabel(item.group), name: item.name, price: item.price, tons: item.tons === null ? '' : item.tons, sold: item.soldTons, value: tonsAmount(item.price, item.tons || 0),
            })}
            summary={[['Tổng tồn kho', totalTons(items).toLocaleString('vi-VN') + ' tấn'], ['Tổng giá trị', money(bulkValue(items))]]}
          />
          {canWrite('bang-gia') ? <a className="btn btn-ghost btn-sm" href="/admin/bang-gia">Sửa số tấn</a> : null}
        </div>
      </div>
      <div className="tbl-wrap" style={{ border: 0, borderRadius: 0 }}>
        <table className="tbl">
          <thead><tr><th>Loại hàng</th><th>Nhóm</th><th>Giá sỉ</th><th>Tồn (tấn)</th><th>Đã bán (tấn)</th><th>Giá trị tồn</th></tr></thead>
          <tbody>
            {items.map((item, i) => (
              <tr key={i}>
                <td className="bold">{item.name}</td>
                <td>{groupLabel(item.group)}</td>
                <td className="adm-nowrap">{money(item.price) + '/kg'}</td>
                <td><b style={{ color: item.tons === 0 ? 'var(--danger)' : undefined }}>{item.tons === null ? 'Chưa nhập' : item.tons.toLocaleString('vi-VN')}</b></td>
                <td>{item.soldTons.toLocaleString('vi-VN')}</td>
                <td className="adm-nowrap">{item.tons === null ? '—' : money(tonsAmount(item.price, item.tons))}</td>
              </tr>
            ))}
            {items.length ? (
              <tr id="stock-bulk-total">
                <td className="bold">Tổng</td><td /><td />
                <td><b>{totalTons(items).toLocaleString('vi-VN')}</b></td>
                <td><b>{items.reduce((sum, item) => sum + item.soldTons, 0).toLocaleString('vi-VN', { maximumFractionDigits: 3 })}</b></td>
                <td className="adm-nowrap"><b>{money(bulkValue(items))}</b></td>
              </tr>
            ) : <EmptyRow colSpan={6} text="Không có loại hàng phù hợp." />}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function InventoryModule() {
  const [input, setInput] = React.useState('');
  const [applied, setApplied] = React.useState('');
  const [page, setPage] = React.useState(1);
  const [rows, setRows] = React.useState<AdminInventoryItem[]>([]);
  const [hasMore, setHasMore] = React.useState(false);
  const [loadingMore, setLoadingMore] = React.useState(false);
  const [modal, setModal] = React.useState<AdminInventoryItem | null>(null);
  const [historyPage, setHistoryPage] = React.useState(1);

  const { data, error, loading, reload } = useLoad<AdminInventoryResponse>(() => fetchInventory(1, applied), [applied]);
  const history = useLoad<AdminMovementsResponse>(() => fetchMovements(1), []);
  const [movements, setMovements] = React.useState<AdminMovementsResponse['movements']>([]);

  React.useEffect(() => {
    if (!data) return;
    setRows(data.items || []);
    setPage(1);
    setHasMore(!!data.hasMore);
  }, [data]);

  React.useEffect(() => {
    if (!history.data) return;
    setMovements(history.data.movements || []);
    setHistoryPage(1);
  }, [history.data]);

  if (loading && !data) return <LoadingRow text="Đang tải tồn kho…" />;
  if (error || !data) return <PageError message={error || 'Vui lòng thử lại.'} />;

  const loadMore = async () => {
    setLoadingMore(true);
    try {
      const next = page + 1;
      const result = await fetchInventory(next, applied);
      setRows((current) => [...current, ...(result.items || [])]);
      setPage(next);
      setHasMore(!!result.hasMore);
    } catch (loadError) {
      toast(errorMessage(loadError), 'err');
    } finally {
      setLoadingMore(false);
    }
  };

  const moreHistory = async () => {
    try {
      const next = historyPage + 1;
      const result = await fetchMovements(next);
      setMovements((current) => [...current, ...(result.movements || [])]);
      setHistoryPage(next);
    } catch (historyError) {
      toast(errorMessage(historyError), 'err');
    }
  };

  const bulk = data.bulk || [];
  const bulkShown = applied ? bulk.filter((item) => item.name.toLowerCase().includes(applied.toLowerCase())) : bulk;

  return (
    <>
      <ModuleHead title="Tồn kho" sub="Lúa, gạo bán sỉ tính theo tấn; hàng bán lẻ tính theo túi.">
        <SearchBox id="adm-stock-search" value={input} onChange={setInput} onSubmit={() => setApplied(input.trim())} placeholder="Tìm sản phẩm" />
        <button className="btn btn-ghost btn-sm" type="button" onClick={reload} disabled={loading}>
          <Icon name="refresh-cw" size={15} /> Làm mới
        </button>
      </ModuleHead>

      <div className="adm-kpi">
        <Kpi label="Lúa, gạo theo tấn" value={totalTons(bulk).toLocaleString('vi-VN') + ' tấn'} sub={bulk.length + ' loại'} tone="green" icon="wheat" />
        <Kpi label="Giá trị lúa, gạo" value={compactMoney(bulkValue(bulk))} sub="Tính theo giá sỉ" tone="blue" icon="wallet" />
        <Kpi label="Túi bán lẻ" value={data.summary.stock.toLocaleString('vi-VN') + ' túi'} sub={compactMoney(data.summary.value) + ' · ' + data.summary.skus + ' mã đang bán'} icon="boxes" />
        <Kpi label="Túi lẻ cần nhập thêm" value={data.summary.low + data.summary.outOfStock} sub={data.summary.outOfStock + ' mã đã hết hàng'} icon="triangle-alert" />
      </div>

      <BulkStock items={bulkShown} />

      <section className="adm-panel adm-table-tight">
        <div className="adm-panel-head" style={{ flexWrap: 'wrap', gap: 10 }}>
          <div>
            <h2>Túi bán lẻ</h2>
            <span className="tiny muted">Sắp xếp theo tồn kho tăng dần</span>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <ExportBar
              filename="vietcam-ton-kho"
              title="Báo cáo tồn kho"
              columns={[
                { key: 'name', label: 'Sản phẩm' },
                { key: 'stock', label: 'Tồn kho', type: 'number' },
                { key: 'sold', label: 'Đã bán', type: 'number' },
                { key: 'value', label: 'Giá trị tồn', type: 'number' },
              ]}
              items={rows}
              mapRow={(item) => ({
                name: item.name,
                stock: item.stock,
                sold: item.sold,
                value: item.stock * item.price,
              })}
              loadAll={() => collectAll((page) => fetchInventory(page, applied), 'items')}
            />
          </div>
        </div>
        <div className="tbl-wrap" style={{ border: 0, borderRadius: 0 }}>
          <table className="tbl">
            <thead>
              <tr>
                <th>Sản phẩm</th>
                <th>Giá bán</th>
                <th>Tồn</th>
                <th>Đã bán</th>
                <th>Giá trị tồn</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((item) => (
                <tr key={item.id}>
                  <td>
                    <div className="tbl-prod">
                      <img src={item.thumb} alt="" width={36} height={36} />
                      <div>
                        <div className="bold" style={{ fontSize: 12.5 }}>{item.name}</div>
                        <div className="tiny muted">
                          {item.active ? item.categorySlug : item.categorySlug + ' · đã ẩn'}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td>{money(item.price)}</td>
                  <td>
                    <b style={{ color: item.stock === 0 ? 'var(--danger)' : item.stock < 60 ? 'var(--gold-600)' : undefined }}>
                      {item.stock}
                    </b>
                  </td>
                  <td>{item.sold}</td>
                  <td>{money(item.stock * item.price)}</td>
                  <td>
                    <button className="btn btn-ghost btn-sm" type="button" data-stock={item.id} onClick={() => setModal(item)}>
                      Nhập / xuất
                    </button>
                  </td>
                </tr>
              ))}
              {!rows.length ? <EmptyRow colSpan={6} text="Không có sản phẩm phù hợp." /> : null}
            </tbody>
          </table>
        </div>
        <Pager page={page} hasMore={hasMore} loading={loadingMore} onMore={loadMore} total={data.total} />
      </section>

      <section className="adm-panel adm-table-tight">
        <div className="adm-panel-head">
          <h2>Sổ biến động kho</h2>
          {history.data ? <span className="tiny muted">{history.data.total + ' bản ghi'}</span> : null}
        </div>
        <div className="tbl-wrap" style={{ border: 0, borderRadius: 0 }}>
          <table className="tbl">
            <thead>
              <tr>
                <th>Thời điểm</th>
                <th>Sản phẩm</th>
                <th>Loại</th>
                <th>Thay đổi</th>
                <th>Tồn sau</th>
                <th>Ghi chú</th>
              </tr>
            </thead>
            <tbody>
              {movements.map((movement) => (
                <tr key={movement.id}>
                  <td className="tiny muted adm-nowrap">{formatDate(movement.createdAt, true)}</td>
                  <td>{movement.productName}</td>
                  <td>
                    <Chip tone={movement.kind === 'import' || movement.kind === 'cancel' ? 'green' : movement.kind === 'export' || movement.kind === 'sale' ? 'red' : 'blue'}>
                      {MOVEMENT_KIND[movement.kind] || movement.kind}
                    </Chip>
                  </td>
                  <td>
                    <b style={{ color: movement.qty >= 0 ? 'var(--green-600)' : 'var(--danger)' }}>
                      {(movement.qty >= 0 ? '+' : '') + movement.qty}
                    </b>
                  </td>
                  <td>{movement.stockAfter}</td>
                  <td className="tiny muted">{movement.note}</td>
                </tr>
              ))}
              {!movements.length ? <EmptyRow colSpan={6} text="Chưa có biến động kho nào." /> : null}
            </tbody>
          </table>
        </div>
        <Pager
          page={historyPage}
          hasMore={!!(history.data && history.data.hasMore)}
          onMore={moreHistory}
          total={history.data ? history.data.total : undefined}
        />
      </section>

      {modal ? (
        <StockForm
          product={modal}
          onClose={() => setModal(null)}
          onSaved={() => {
            setModal(null);
            reload();
            history.reload();
          }}
        />
      ) : null}
    </>
  );
}

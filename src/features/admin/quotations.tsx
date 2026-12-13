// Phân hệ Yêu cầu báo giá (GĐ4 mục 3B): nhân viên kinh doanh tiếp nhận yêu cầu của khách, lập báo giá
// (đơn giá, chiết khấu, phí vận chuyển, hạn hiệu lực) và gửi cho khách. Khách đồng ý trong tài khoản
// → server tạo đơn hàng đúng theo báo giá. Giá gợi ý chỉ để tham khảo, không tự điền khi gửi.

import { DatePicker } from '../../components/date-picker.tsx';
import { LoadingRow } from '../../components/loading-row.tsx';
import { PageError } from '../../components/page-error.tsx';
import { useLoad } from '../../hooks/use-load.ts';
import { toast } from '../../features/toast/store.ts';
import { errorMessage, get, post, put } from '../../lib/api.ts';
import { formatDate } from '../../lib/format.ts';
import { money } from '../../lib/money.ts';
import { canWrite } from '../../admin/perms.ts';
import { Chip, EmptyRow, Kpi, Modal, ModuleHead, Pager, SearchBox, confirmDialog, promptDialog } from './ui.tsx';

interface AdminQuoteItem {
  id: string;
  productId: string | null;
  name: string;
  thumb: string;
  weightKg: number | null;
  requestedQty: number;
  qty: number;
  unitPrice: number | null;
  lineTotal: number | null;
  retailPrice: number | null;
  suggestedPrice: number | null;
  suggestedSource: string;
}
interface AdminQuote {
  id: string;
  code: string;
  status: string;
  dbStatus: string;
  statusLabel: string;
  contactName: string;
  phone: string;
  email: string;
  companyName: string;
  taxCode: string;
  address: string;
  desiredDate: string;
  customerNote: string;
  subtotal: number;
  discount: number;
  shippingFee: number;
  total: number;
  validUntil: number | null;
  terms: string;
  adminNote: string;
  assignedTo: string;
  quotedBy: string;
  quotedAt: number | null;
  revision: number;
  responseNote: string;
  respondedAt: number | null;
  orderCode: string;
  createdAt: number;
  items: AdminQuoteItem[];
}
interface ListResponse {
  quotations: AdminQuote[];
  counts: Record<string, number>;
  statuses: { key: string; label: string }[];
  total: number;
  page: number;
  hasMore: boolean;
}
interface CatalogProduct { id: string; name: string; thumb: string; retailPrice: number; weightKg: number | null; stock: number }
interface DetailResponse {
  quotation: AdminQuote;
  account: { id: string; email: string; name: string; status: string } | null;
  partnerRoles: { key: string; label: string }[];
  accountStats: { orders: number; spend: number };
  order: { code: string; status: string; paymentStatus: string; total: number } | null;
  current: Record<string, { unitPrice: number; source: string; sourceLabel: string; listName: string; stock: number }>;
  products: CatalogProduct[];
  sourceLabels: Record<string, string>;
}
interface EditLine { key: string; productId: string; name: string; thumb: string; weightKg: number | null; retailPrice: number | null; requestedQty: number | null; suggested: string; stock: number | null; qty: string; unitPrice: string }

const BASE = '/admin/quotations';
const TONES: Record<string, string> = { requested: 'amber', processing: 'blue', quoted: 'green', expired: 'red', ordered: 'green', declined: 'grey', cancelled: 'grey' };
const OPEN = ['requested', 'processing', 'quoted'];
const qs = (params: Record<string, string | number>) => {
  const parts = Object.entries(params).filter(([, v]) => v !== '' && v !== undefined).map(([k, v]) => k + '=' + encodeURIComponent(String(v)));
  return parts.length ? '?' + parts.join('&') : '';
};
const toDateInput = (unix: number | null) => (unix ? new Date((unix + 7 * 3600) * 1000).toISOString().slice(0, 10) : '');
const todayVn = () => new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
const intOf = (s: string) => (s.trim() === '' ? NaN : Number(s.replace(/[.\s,]/g, '')));

function Row({ label, children }: { label: string; children: any }) {
  return (
    <div className="pa-adm-row">
      <span>{label}</span>
      <div>{children || <span className="muted">—</span>}</div>
    </div>
  );
}

function QuoteDetail({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
  const { data, error, loading, reload } = useLoad<DetailResponse>(() => get<DetailResponse>(BASE + '/' + encodeURIComponent(id)), [id]);
  const canEdit = canWrite('bao-gia');
  const [lines, setLines] = React.useState<EditLine[]>([]);
  const [discount, setDiscount] = React.useState('0');
  const [shippingFee, setShippingFee] = React.useState('0');
  const [validUntil, setValidUntil] = React.useState('');
  const [terms, setTerms] = React.useState('');
  const [adminNote, setAdminNote] = React.useState('');
  const [pick, setPick] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [formError, setFormError] = React.useState('');

  React.useEffect(() => {
    if (!data) return;
    const q = data.quotation;
    setLines(q.items.map((it) => {
      const cur = data.current[it.id];
      return {
        key: it.id, productId: it.productId || '', name: it.name, thumb: it.thumb, weightKg: it.weightKg, retailPrice: it.retailPrice,
        requestedQty: it.requestedQty, stock: cur ? cur.stock : null,
        suggested: cur ? money(cur.unitPrice) + ' · ' + cur.sourceLabel + (cur.listName ? ' (' + cur.listName + ')' : '') : '',
        qty: String(it.qty), unitPrice: it.unitPrice ? String(it.unitPrice) : '',
      };
    }));
    setDiscount(String(q.discount || 0));
    setShippingFee(String(q.shippingFee || 0));
    setValidUntil(toDateInput(q.validUntil));
    setTerms(q.terms);
    setAdminNote(q.adminNote);
    setFormError('');
  }, [data]);

  const q = data ? data.quotation : null;
  const editable = !!q && canEdit && OPEN.includes(q.dbStatus);
  const subtotal = lines.reduce((sum, l) => sum + (Number(l.qty) || 0) * (intOf(l.unitPrice) || 0), 0);
  const total = subtotal - (intOf(discount) || 0) + (intOf(shippingFee) || 0);

  const setLine = (key: string, patchLine: Partial<EditLine>) => setLines(lines.map((l) => (l.key === key ? { ...l, ...patchLine } : l)));
  const addProduct = () => {
    if (!data) return;
    const p = data.products.find((x) => x.id === pick);
    if (!p || lines.some((l) => l.productId === p.id)) return;
    setLines([...lines, {
      key: 'new-' + p.id, productId: p.id, name: p.name, thumb: p.thumb, weightKg: p.weightKg, retailPrice: p.retailPrice,
      requestedQty: null, stock: p.stock, suggested: '', qty: '1', unitPrice: '',
    }]);
    setPick('');
  };

  const body = (send: boolean) => ({
    items: lines.map((l) => ({ productId: l.productId, qty: Number(l.qty), unitPrice: l.unitPrice.trim() === '' ? '' : intOf(l.unitPrice) })),
    discount: intOf(discount) || 0,
    shippingFee: intOf(shippingFee) || 0,
    validUntil,
    terms,
    adminNote,
    send,
  });

  const act = async (action: 'claim' | 'draft' | 'send' | 'cancel') => {
    if (!q) return;
    setFormError('');
    if (action === 'send') {
      const ok = await confirmDialog({
        title: (q.revision ? 'Gửi lại báo giá ' : 'Gửi báo giá ') + q.code + '?',
        message: ['Tổng tiền ' + money(total) + ', hiệu lực đến hết ngày ' + (validUntil ? validUntil.split('-').reverse().join('/') : '—') + '.',
          'Khách thấy báo giá ngay trong tài khoản và có thể đồng ý để tạo đơn hàng.'],
        confirmLabel: q.revision ? 'Gửi lại' : 'Gửi báo giá',
      });
      if (!ok) return;
    }
    let reason = '';
    if (action === 'cancel') {
      const value = await promptDialog({ title: 'Huỷ yêu cầu ' + q.code + '?', label: 'Lý do huỷ (khách sẽ thấy)', required: true, maxLength: 500, confirmLabel: 'Huỷ yêu cầu' });
      if (value === null) return;
      reason = value;
    }
    setBusy(true);
    try {
      const path = BASE + '/' + encodeURIComponent(q.id);
      if (action === 'claim') await post(path + '/claim', {});
      else if (action === 'cancel') await post(path + '/cancel', { reason });
      else await put(path, body(action === 'send'));
      toast({ claim: 'Đã tiếp nhận yêu cầu', draft: 'Đã lưu nháp', send: 'Đã gửi báo giá cho khách', cancel: 'Đã huỷ yêu cầu' }[action], 'ok');
      reload();
      onChanged();
    } catch (actError) {
      setFormError(errorMessage(actError));
    } finally {
      setBusy(false);
    }
  };

  const available = data ? data.products.filter((p) => !lines.some((l) => l.productId === p.id)) : [];

  return (
    <Modal
      title={q ? 'Báo giá ' + q.code : 'Yêu cầu báo giá'}
      onClose={onClose}
      size="lg"
      footer={
        <>
          {editable ? <button className="btn btn-ghost" type="button" id="qa-cancel" disabled={busy} onClick={() => act('cancel')}>Huỷ yêu cầu</button> : null}
          <span style={{ flex: 1 }} />
          <button className="btn btn-ghost" type="button" onClick={onClose}>Đóng</button>
          {editable && q && q.dbStatus === 'requested' ? <button className="btn btn-ghost" type="button" id="qa-claim" disabled={busy} onClick={() => act('claim')}>Tiếp nhận</button> : null}
          {editable && q && q.dbStatus !== 'quoted' ? <button className="btn btn-ghost" type="button" id="qa-draft" disabled={busy} onClick={() => act('draft')}>Lưu nháp</button> : null}
          {editable && q ? (
            <button className="btn" type="button" id="qa-send" disabled={busy} onClick={() => act('send')}>
              {busy ? 'Đang xử lý…' : q.revision ? 'Gửi lại báo giá' : 'Gửi báo giá'}
            </button>
          ) : null}
        </>
      }
    >
      {loading && !data ? <LoadingRow text="Đang tải yêu cầu…" /> : null}
      {error ? <div className="form-error">{error}</div> : null}
      {q && data ? (
        <div className="pa-adm qa">
          <div className="cust-head">
            <div>
              <b>{q.companyName || q.contactName}</b>
              <div className="tiny muted">{data.account ? data.account.email : ''}</div>
              <div className="role-chips" style={{ marginTop: 6 }}>
                <Chip tone={TONES[q.status] || 'grey'}>{q.statusLabel}</Chip>
                {data.partnerRoles.length ? data.partnerRoles.map((r) => <Chip key={r.key} tone="blue">{r.label}</Chip>) : <Chip tone="grey">Khách lẻ</Chip>}
                {q.revision ? <Chip tone="grey">{'Bản gửi lần ' + q.revision}</Chip> : null}
              </div>
            </div>
            <div className="cust-stats">
              <div><span>Đơn hàng</span><b>{data.accountStats.orders}</b></div>
              <div><span>Tổng chi</span><b>{money(data.accountStats.spend)}</b></div>
            </div>
          </div>

          <div className="pa-adm-grid">
            <Row label="Người liên hệ">{q.contactName} · <a href={'tel:' + q.phone}>{q.phone}</a>{q.email ? ' · ' + q.email : ''}</Row>
            {q.companyName || q.taxCode ? <Row label="Đơn vị">{q.companyName}{q.taxCode ? ' · MST ' + q.taxCode : ''}</Row> : null}
            <Row label="Giao tới">{q.address}</Row>
            <Row label="Ngày cần hàng">{q.desiredDate ? q.desiredDate.split('-').reverse().join('/') : ''}</Row>
            <Row label="Yêu cầu của khách"><span className="pa-adm-pre">{q.customerNote}</span></Row>
            <Row label="Gửi lúc">{formatDate(q.createdAt, true) + (q.assignedTo ? ' · phụ trách: ' + q.assignedTo : '')}</Row>
            {q.quotedAt ? <Row label="Đã gửi báo giá">{formatDate(q.quotedAt, true) + (q.quotedBy ? ' · ' + q.quotedBy : '')}</Row> : null}
            {q.responseNote ? <Row label="Phản hồi">{q.responseNote}</Row> : null}
            {data.order ? <Row label="Đơn hàng"><a href={'/admin/don-hang?q=' + encodeURIComponent(data.order.code)}>{data.order.code}</a>{' · ' + money(data.order.total)}</Row> : null}
          </div>

          <div className="qa-lines">
            <table className="tbl" id="qa-items">
              <thead>
                <tr><th>Sản phẩm</th><th>Khách cần</th><th>Số túi báo giá</th><th>Đơn giá / túi (₫)</th><th>Thành tiền</th>{editable ? <th /> : null}</tr>
              </thead>
              <tbody>
                {lines.map((l) => {
                  const price = intOf(l.unitPrice);
                  const diff = l.retailPrice && price > 0 ? Math.round((1 - price / l.retailPrice) * 1000) / 10 : null;
                  return (
                    <tr key={l.key}>
                      <td>
                        <div className="pl-product-head">
                          <img src={l.thumb} alt="" width={36} height={36} />
                          <div>
                            <b className="tiny">{l.name}</b>
                            <div className="tiny muted">
                              {'Giá lẻ ' + (l.retailPrice ? money(l.retailPrice) : '—')}{l.weightKg ? ' / túi ' + l.weightKg + 'kg' : ''}
                              {l.stock !== null ? ' · tồn ' + l.stock : ''}
                            </div>
                            {l.suggested ? <div className="tiny qa-hint">{'Gợi ý hiện tại: ' + l.suggested}</div> : null}
                          </div>
                        </div>
                      </td>
                      <td className="tiny">{l.requestedQty !== null ? l.requestedQty.toLocaleString('vi-VN') : <span className="muted">thêm mới</span>}</td>
                      <td>
                        <input className="input qa-num" type="number" min={1} max={9999} step={1} disabled={!editable} value={l.qty}
                          aria-label={'Số túi ' + l.name} onChange={(e: any) => setLine(l.key, { qty: e.target.value })} />
                        {l.weightKg && Number(l.qty) ? <div className="tiny muted">{(l.weightKg * Number(l.qty)).toLocaleString('vi-VN') + ' kg'}</div> : null}
                      </td>
                      <td>
                        <input className="input qa-num" inputMode="numeric" disabled={!editable} value={l.unitPrice} placeholder="Nhập giá"
                          aria-label={'Đơn giá ' + l.name} onChange={(e: any) => setLine(l.key, { unitPrice: e.target.value.replace(/[^\d]/g, '') })} />
                        {diff !== null ? <div className={'tiny ' + (diff >= 0 ? 'qa-hint' : 'qa-up')}>{diff >= 0 ? 'thấp hơn giá lẻ ' + diff + '%' : 'cao hơn giá lẻ ' + Math.abs(diff) + '%'}</div> : null}
                      </td>
                      <td className="adm-nowrap"><b>{price > 0 && Number(l.qty) ? money(price * Number(l.qty)) : '—'}</b></td>
                      {editable ? (
                        <td>
                          <button className="btn btn-ghost btn-sm" type="button" aria-label={'Bỏ ' + l.name} disabled={lines.length <= 1}
                            onClick={() => setLines(lines.filter((x) => x.key !== l.key))}>✕</button>
                        </td>
                      ) : null}
                    </tr>
                  );
                })}
                {!lines.length ? <EmptyRow colSpan={6} text="Chưa có sản phẩm." /> : null}
              </tbody>
            </table>
            {editable && available.length ? (
              <div className="qa-add">
                <select className="select" value={pick} onChange={(e: any) => setPick(e.target.value)} aria-label="Thêm sản phẩm">
                  <option value="">Thêm sản phẩm khác vào báo giá…</option>
                  {available.map((p) => <option key={p.id} value={p.id}>{p.name + ' — ' + money(p.retailPrice)}</option>)}
                </select>
                <button className="btn btn-ghost" type="button" disabled={!pick} onClick={addProduct}>Thêm</button>
              </div>
            ) : null}
          </div>

          <div className="qa-money">
            <div className="field">
              <label htmlFor="qa-discount">Chiết khấu (₫)</label>
              <input className="input" id="qa-discount" inputMode="numeric" disabled={!editable} value={discount} onChange={(e: any) => setDiscount(e.target.value.replace(/[^\d]/g, ''))} />
            </div>
            <div className="field">
              <label htmlFor="qa-ship">Phí vận chuyển (₫)</label>
              <input className="input" id="qa-ship" inputMode="numeric" disabled={!editable} value={shippingFee} onChange={(e: any) => setShippingFee(e.target.value.replace(/[^\d]/g, ''))} />
            </div>
            <div className="field">
              <label htmlFor="qa-valid">Hiệu lực đến hết ngày</label>
              <DatePicker id="qa-valid" min={todayVn()} disabled={!editable} value={validUntil} onChange={setValidUntil} />
            </div>
            <div className="qa-total">
              <div><span>Tạm tính</span><b>{money(subtotal)}</b></div>
              <div><span>Chiết khấu</span><b>{'−' + money(intOf(discount) || 0)}</b></div>
              <div><span>Vận chuyển</span><b>{money(intOf(shippingFee) || 0)}</b></div>
              <div className="qa-grand"><span>Tổng tiền</span><b>{money(total)}</b></div>
            </div>
          </div>
          <div className="field">
            <label htmlFor="qa-terms">Điều kiện báo giá <span className="muted">(khách thấy — thời gian giao, thanh toán, đóng gói…)</span></label>
            <textarea className="textarea" id="qa-terms" rows={2} maxLength={2000} disabled={!editable} value={terms} onChange={(e: any) => setTerms(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="qa-note">Ghi chú nội bộ <span className="muted">(khách không thấy)</span></label>
            <textarea className="textarea" id="qa-note" rows={2} maxLength={2000} disabled={!editable} value={adminNote} onChange={(e: any) => setAdminNote(e.target.value)} />
          </div>
          <p className="tiny muted">
            Giá gợi ý = giá khách được hưởng nếu đặt trực tiếp lúc này (giá riêng / bảng giá nhóm / giá lẻ), chỉ để tham khảo.
            Báo giá đã gửi: sửa xong phải gửi lại — khách chỉ đồng ý được bản mới nhất.
          </p>
          {formError ? <div className="form-error" role="alert">{formError}</div> : null}
        </div>
      ) : null}
    </Modal>
  );
}

export function QuotationsModule() {
  const [input, setInput] = React.useState('');
  const [applied, setApplied] = React.useState('');
  const [status, setStatus] = React.useState('requested');
  const [rows, setRows] = React.useState<AdminQuote[]>([]);
  const [page, setPage] = React.useState(1);
  const [hasMore, setHasMore] = React.useState(false);
  const [loadingMore, setLoadingMore] = React.useState(false);
  const [openId, setOpenId] = React.useState('');

  const fetchPage = (p: number) => get<ListResponse>(BASE + qs({ page: p, status, q: applied }));
  const { data, error, loading, reload } = useLoad<ListResponse>(() => fetchPage(1), [status, applied]);

  React.useEffect(() => {
    if (!data) return;
    setRows(data.quotations);
    setPage(1);
    setHasMore(data.hasMore);
  }, [data]);

  if (loading && !data) return <LoadingRow text="Đang tải yêu cầu báo giá…" />;
  if (error || !data) return <PageError message={error || 'Vui lòng thử lại.'} />;

  const loadMore = async () => {
    setLoadingMore(true);
    try {
      const next = page + 1;
      const result = await fetchPage(next);
      setRows((current) => [...current, ...result.quotations]);
      setPage(next);
      setHasMore(result.hasMore);
    } catch (loadError) {
      toast(errorMessage(loadError), 'err');
    } finally {
      setLoadingMore(false);
    }
  };

  return (
    <>
      <ModuleHead title="Yêu cầu báo giá" sub="Khách gửi từ trang /yeu-cau-bao-gia. Lập báo giá và gửi lại — khách đồng ý trong tài khoản thì đơn hàng được tạo đúng theo báo giá.">
        <SearchBox id="qa-search" value={input} onChange={setInput} onSubmit={() => setApplied(input.trim())} placeholder="Mã báo giá / tên / SĐT / đơn vị" />
      </ModuleHead>

      <div className="adm-kpi">
        <Kpi label="Chờ tiếp nhận" value={data.counts.requested || 0} tone="accent" icon="inbox" />
        <Kpi label="Đang lập báo giá" value={data.counts.processing || 0} tone="blue" icon="pencil" />
        <Kpi label="Chờ khách xác nhận" value={data.counts.quoted || 0} tone="green" icon="send" />
        <Kpi label="Đã chuyển đơn hàng" value={data.counts.ordered || 0} tone="dark" icon="package-check" />
      </div>

      <div className="cust-filters">
        <div className="adm-tabs" role="tablist" aria-label="Lọc theo trạng thái">
          <button type="button" className={!status ? 'active' : ''} onClick={() => setStatus('')}>Tất cả</button>
          {data.statuses.map((s) => (
            <button key={s.key} type="button" className={status === s.key ? 'active' : ''} onClick={() => setStatus(s.key)}>
              {s.label}{data.counts[s.key] ? ' (' + data.counts[s.key] + ')' : ''}
            </button>
          ))}
        </div>
      </div>

      <section className="adm-panel adm-table-tight">
        <div className="tbl-wrap" style={{ border: 0, borderRadius: 0 }}>
          <table className="tbl" id="qa-table">
            <thead>
              <tr><th>Mã</th><th>Khách / đơn vị</th><th>Sản phẩm</th><th>Tổng tiền</th><th>Hiệu lực</th><th>Ngày gửi</th><th>Trạng thái</th></tr>
            </thead>
            <tbody>
              {rows.map((q) => (
                <tr key={q.id} className="cust-row" onClick={() => setOpenId(q.id)} data-code={q.code}>
                  <td><button type="button" className="cust-name" onClick={(e: any) => { e.stopPropagation(); setOpenId(q.id); }}>{q.code}</button></td>
                  <td className="tiny"><b>{q.companyName || q.contactName}</b><div className="muted">{q.phone}</div></td>
                  <td className="tiny qa-items-cell">{q.items.map((it) => it.name + ' × ' + it.qty).join(', ')}</td>
                  <td className="adm-nowrap">{q.revision ? <b>{money(q.total)}</b> : <span className="muted tiny">Chưa gửi</span>}</td>
                  <td className="tiny muted adm-nowrap">{q.validUntil ? formatDate(q.validUntil) : '—'}</td>
                  <td className="tiny muted adm-nowrap">{formatDate(q.createdAt, true)}</td>
                  <td><Chip tone={TONES[q.status] || 'grey'}>{q.statusLabel}</Chip>{q.orderCode ? <div className="tiny muted">{q.orderCode}</div> : null}</td>
                </tr>
              ))}
              {!rows.length ? <EmptyRow colSpan={7} text={status === 'requested' ? 'Không có yêu cầu nào chờ tiếp nhận.' : 'Không có yêu cầu nào khớp bộ lọc.'} /> : null}
            </tbody>
          </table>
        </div>
        <Pager page={page} hasMore={hasMore} loading={loadingMore} onMore={loadMore} total={data.total} />
      </section>

      {openId ? <QuoteDetail id={openId} onClose={() => setOpenId('')} onChanged={reload} /> : null}
    </>
  );
}

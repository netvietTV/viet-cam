// Phân hệ Hồ sơ đối tác (GĐ2 mục 3): duyệt hồ sơ đăng ký khách mua sỉ / đại lý / nhà phân phối.
// Duyệt = cấp vai trò cho đúng tài khoản đã nộp hồ sơ (có thể đổi hình thức khi duyệt).
// Từ chối phải ghi lý do (người nộp thấy). Thu hồi = gỡ vai trò, ẩn mục đại lý liên kết, không xoá dữ liệu.
// KHÔNG cấp giá sỉ, chiết khấu, hạn mức hay công nợ ở đây.

import { LoadingRow } from '../../components/loading-row.tsx';
import { PageError } from '../../components/page-error.tsx';
import { useLoad } from '../../hooks/use-load.ts';
import { toast } from '../../features/toast/store.ts';
import { errorMessage, get, patch, post } from '../../lib/api.ts';
import { formatDate } from '../../lib/format.ts';
import { money } from '../../lib/money.ts';
import { canWrite } from '../../admin/perms.ts';
import { Chip, EmptyRow, Kpi, Modal, ModuleHead, Pager, SearchBox, confirmDialog } from './ui.tsx';

interface AdminApplication {
  id: string;
  code: string;
  requestedType: string;
  requestedTypeLabel: string;
  approvedType: string | null;
  approvedTypeLabel: string | null;
  legalName: string;
  storeName: string;
  representative: string;
  phone: string;
  email: string;
  businessAddress: string;
  province: string;
  taxCode: string;
  businessArea: string;
  demand: string;
  monthlyKg: number | null;
  note: string;
  status: string;
  statusLabel: string;
  reviewNote: string;
  reviewedAt: number | null;
  reviewedBy: string;
  adminNote: string;
  agentId: string | null;
  createdAt: number;
  account: { id: string; email: string; name: string; status: string };
}
interface ListResponse {
  applications: AdminApplication[];
  counts: Record<string, number>;
  statuses: { key: string; label: string }[];
  types: { key: string; label: string }[];
  total: number;
  page: number;
  hasMore: boolean;
}
interface DetailResponse {
  application: AdminApplication;
  accountRoles: { key: string; label: string }[];
  accountStats: { orders: number; spend: number };
  otherApplications: { id: string; code: string; requestedTypeLabel: string; status: string; statusLabel: string; createdAt: number }[];
  listing: { id: string; code: string; name: string; isPublic: boolean } | null;
}

const BASE = '/admin/partner-applications';
const STATUS_TONES: Record<string, string> = { pending: 'amber', approved: 'green', rejected: 'red', cancelled: 'grey', revoked: 'red' };
const qs = (params: Record<string, string | number>) => {
  const parts = Object.entries(params).filter(([, v]) => v !== '' && v !== undefined).map(([k, v]) => k + '=' + encodeURIComponent(String(v)));
  return parts.length ? '?' + parts.join('&') : '';
};

function Row({ label, children }: { label: string; children: any }) {
  return (
    <div className="pa-adm-row">
      <span>{label}</span>
      <div>{children || <span className="muted">—</span>}</div>
    </div>
  );
}

function ApplicationDetail({ id, types, onClose, onChanged }: { id: string; types: ListResponse['types']; onClose: () => void; onChanged: () => void }) {
  const { data, error, loading, reload } = useLoad<DetailResponse>(() => get<DetailResponse>(BASE + '/' + encodeURIComponent(id)), [id]);
  const editable = canWrite('doi-tac');
  const [type, setType] = React.useState('');
  const [reviewNote, setReviewNote] = React.useState('');
  const [adminNote, setAdminNote] = React.useState('');
  const [createListing, setCreateListing] = React.useState(true);
  const [busy, setBusy] = React.useState(false);
  const [formError, setFormError] = React.useState('');

  React.useEffect(() => {
    if (!data) return;
    setType(data.application.approvedType || data.application.requestedType);
    setAdminNote(data.application.adminNote);
    setReviewNote('');
  }, [data]);

  const act = async (action: 'approve' | 'reject' | 'revoke' | 'note') => {
    if (!data) return;
    const a = data.application;
    setFormError('');
    if ((action === 'reject' || action === 'revoke') && reviewNote.trim().length < 5) {
      setFormError(action === 'reject' ? 'Ghi lý do từ chối (người nộp sẽ thấy).' : 'Ghi lý do thu hồi.');
      return;
    }
    const typeLabel = (types.find((t) => t.key === type) || { label: type }).label;
    const confirms: Record<string, { title: string; message: string; confirmLabel: string; tone?: 'danger' }> = {
      approve: {
        title: 'Duyệt hồ sơ ' + a.code + ' là ' + typeLabel + '?',
        message: 'Tài khoản ' + a.account.email + ' được cấp vai trò ' + typeLabel + '. Giá sỉ, chiết khấu, công nợ KHÔNG được cấp tự động.',
        confirmLabel: 'Duyệt hồ sơ',
      },
      reject: { title: 'Từ chối hồ sơ ' + a.code + '?', message: 'Người nộp thấy lý do và có thể gửi hồ sơ mới.', confirmLabel: 'Từ chối', tone: 'danger' },
      revoke: {
        title: 'Thu hồi quyền ' + (a.approvedTypeLabel || '') + ' của ' + a.account.email + '?',
        message: 'Gỡ vai trò khỏi tài khoản và ẩn mục đại lý liên kết (nếu có). Dữ liệu được giữ lại.',
        confirmLabel: 'Thu hồi',
        tone: 'danger',
      },
    };
    if (action !== 'note' && !(await confirmDialog(confirms[action]))) return;
    setBusy(true);
    try {
      if (action === 'note') await patch(BASE + '/' + encodeURIComponent(id), { adminNote });
      else if (action === 'approve') await post(BASE + '/' + encodeURIComponent(id) + '/approve', { type, reviewNote, adminNote, createListing });
      else await post(BASE + '/' + encodeURIComponent(id) + '/' + action, { reviewNote, adminNote });
      toast({ approve: 'Đã duyệt hồ sơ', reject: 'Đã từ chối hồ sơ', revoke: 'Đã thu hồi quyền', note: 'Đã lưu ghi chú' }[action], 'ok');
      reload();
      onChanged();
    } catch (actError) {
      setFormError(errorMessage(actError));
    } finally {
      setBusy(false);
    }
  };

  const a = data ? data.application : null;
  const pending = a && a.status === 'pending';
  const approved = a && a.status === 'approved';

  return (
    <Modal
      title={a ? 'Hồ sơ ' + a.code : 'Hồ sơ đối tác'}
      onClose={onClose}
      size="lg"
      footer={
        <>
          {editable && a ? (
            <button className="btn btn-ghost" type="button" disabled={busy} onClick={() => act('note')}>Lưu ghi chú</button>
          ) : null}
          <span style={{ flex: 1 }} />
          <button className="btn btn-ghost" type="button" onClick={onClose}>Đóng</button>
          {editable && pending ? (
            <>
              <button className="btn btn-ghost" type="button" id="pa-reject" disabled={busy} onClick={() => act('reject')}>Từ chối</button>
              <button className="btn" type="button" id="pa-approve" disabled={busy} onClick={() => act('approve')}>{busy ? 'Đang xử lý…' : 'Duyệt hồ sơ'}</button>
            </>
          ) : null}
          {editable && approved ? (
            <button className="btn btn-ghost" type="button" id="pa-revoke" disabled={busy} onClick={() => act('revoke')}>Thu hồi quyền</button>
          ) : null}
        </>
      }
    >
      {loading && !data ? <LoadingRow text="Đang tải hồ sơ…" /> : null}
      {error ? <div className="form-error">{error}</div> : null}
      {a && data ? (
        <div className="pa-adm">
          <div className="cust-head">
            <div>
              <b>{a.storeName}</b>
              <div className="tiny muted">{a.legalName}</div>
              <div className="role-chips" style={{ marginTop: 6 }}>
                <Chip tone={STATUS_TONES[a.status] || 'grey'}>{a.statusLabel}</Chip>
                <Chip tone="blue">{'Đăng ký: ' + a.requestedTypeLabel}</Chip>
                {a.approvedTypeLabel ? <Chip tone="green">{'Được duyệt: ' + a.approvedTypeLabel}</Chip> : null}
              </div>
            </div>
            <div className="cust-stats">
              <div><span>Đơn hàng</span><b>{data.accountStats.orders}</b></div>
              <div><span>Tổng chi</span><b>{money(data.accountStats.spend)}</b></div>
            </div>
          </div>

          <div className="pa-adm-grid">
            <Row label="Tài khoản nộp">
              {a.account.name} · {a.account.email}
              {a.account.status !== 'active' ? <> <Chip tone="red">Đã khoá</Chip></> : null}
              {data.accountRoles.length ? <div className="tiny muted">Đang có: {data.accountRoles.map((r) => r.label).join(', ')}</div> : null}
            </Row>
            <Row label="Người đại diện">{a.representative}</Row>
            <Row label="Điện thoại"><a href={'tel:' + a.phone}>{a.phone}</a></Row>
            <Row label="Email">{a.email}</Row>
            <Row label="Mã số thuế">{a.taxCode}</Row>
            <Row label="Địa chỉ kinh doanh">{a.businessAddress}{a.province ? ', ' + a.province : ''}</Row>
            <Row label="Khu vực kinh doanh">{a.businessArea}</Row>
            <Row label="Sản lượng dự kiến">{a.monthlyKg !== null ? a.monthlyKg.toLocaleString('vi-VN') + ' kg/tháng' : ''}</Row>
            <Row label="Nhu cầu nhập hàng"><span className="pa-adm-pre">{a.demand}</span></Row>
            <Row label="Ghi chú của người nộp">{a.note}</Row>
            <Row label="Ngày gửi">{formatDate(a.createdAt, true)}</Row>
            {a.reviewedAt ? <Row label="Xử lý">{formatDate(a.reviewedAt, true) + (a.reviewedBy ? ' · ' + a.reviewedBy : '')}</Row> : null}
            {a.reviewNote ? <Row label="Phản hồi đã gửi">{a.reviewNote}</Row> : null}
            {data.listing ? (
              <Row label="Mục đại lý liên kết">
                {data.listing.code} · {data.listing.name} · {data.listing.isPublic ? 'Đang hiện trên /dai-ly' : 'Đang ẩn'}
                <div className="tiny muted">Bật hiển thị, thêm ảnh, giờ mở cửa ở mục Đại lý & KOC.</div>
              </Row>
            ) : null}
            {data.otherApplications.length ? (
              <Row label="Hồ sơ khác">
                {data.otherApplications.map((o) => (
                  <div key={o.id} className="tiny">{o.code} · {o.requestedTypeLabel} · {o.statusLabel} · {formatDate(o.createdAt)}</div>
                ))}
              </Row>
            ) : null}
          </div>

          {editable && (pending || approved) ? (
            <div className="pa-adm-actions">
              {pending ? (
                <div className="grid-2">
                  <div className="field">
                    <label htmlFor="pa-adm-type">Duyệt với hình thức</label>
                    <select className="select" id="pa-adm-type" value={type} onChange={(e: any) => setType(e.target.value)}>
                      {types.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
                    </select>
                  </div>
                  {type !== 'wholesale' ? (
                    <label className="acc-check" style={{ alignSelf: 'end', paddingBottom: 10 }}>
                      <input type="checkbox" checked={createListing} onChange={(e: any) => setCreateListing(e.target.checked)} />
                      Tạo mục đại lý (ẩn) để giới thiệu trên trang /dai-ly
                    </label>
                  ) : <span />}
                </div>
              ) : null}
              <div className="field">
                <label htmlFor="pa-adm-review">
                  {pending ? 'Phản hồi cho người nộp' : 'Lý do thu hồi'} <span className="muted">({pending ? 'bắt buộc khi từ chối' : 'bắt buộc'} · người nộp thấy)</span>
                </label>
                <textarea className="textarea" id="pa-adm-review" rows={2} maxLength={1000} value={reviewNote} onChange={(e: any) => setReviewNote(e.target.value)} />
              </div>
            </div>
          ) : null}
          <div className="field">
            <label htmlFor="pa-adm-note">Ghi chú nội bộ <span className="muted">(người nộp không thấy)</span></label>
            <textarea className="textarea" id="pa-adm-note" rows={2} maxLength={1000} disabled={!editable} value={adminNote} onChange={(e: any) => setAdminNote(e.target.value)} />
          </div>
          <p className="tiny muted">Duyệt hồ sơ chỉ cấp vai trò. Giá sỉ, chiết khấu, hạn mức và công nợ được thiết lập và duyệt riêng.</p>
          {formError ? <div className="form-error">{formError}</div> : null}
        </div>
      ) : null}
    </Modal>
  );
}

export function PartnersModule() {
  const [input, setInput] = React.useState('');
  const [applied, setApplied] = React.useState('');
  const [status, setStatus] = React.useState('pending');
  const [type, setType] = React.useState('');
  const [rows, setRows] = React.useState<AdminApplication[]>([]);
  const [page, setPage] = React.useState(1);
  const [hasMore, setHasMore] = React.useState(false);
  const [loadingMore, setLoadingMore] = React.useState(false);
  const [openId, setOpenId] = React.useState('');

  const fetchPage = (p: number) => get<ListResponse>(BASE + qs({ page: p, status, type, q: applied }));
  const { data, error, loading, reload } = useLoad<ListResponse>(() => fetchPage(1), [status, type, applied]);

  React.useEffect(() => {
    if (!data) return;
    setRows(data.applications);
    setPage(1);
    setHasMore(data.hasMore);
  }, [data]);

  if (loading && !data) return <LoadingRow text="Đang tải hồ sơ…" />;
  if (error || !data) return <PageError message={error || 'Vui lòng thử lại.'} />;

  const loadMore = async () => {
    setLoadingMore(true);
    try {
      const next = page + 1;
      const result = await fetchPage(next);
      setRows((current) => [...current, ...result.applications]);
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
      <ModuleHead title="Hồ sơ đối tác" sub="Hồ sơ đăng ký khách mua sỉ, đại lý, nhà phân phối gửi từ trang /dang-ky-dai-ly. Chỉ hồ sơ được duyệt mới được cấp quyền.">
        <SearchBox id="pa-adm-search" value={input} onChange={setInput} onSubmit={() => setApplied(input.trim())} placeholder="Mã hồ sơ / tên / SĐT / MST / tỉnh" />
      </ModuleHead>

      <div className="adm-kpi">
        <Kpi label="Chờ duyệt" value={data.counts.pending || 0} tone="accent" icon="hourglass" />
        <Kpi label="Đã duyệt" value={data.counts.approved || 0} tone="green" icon="badge-check" />
        <Kpi label="Từ chối" value={data.counts.rejected || 0} icon="circle-x" />
        <Kpi label="Đã thu hồi / huỷ" value={(data.counts.revoked || 0) + (data.counts.cancelled || 0)} tone="dark" icon="archive" />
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
        <select className="select" value={type} onChange={(e: any) => setType(e.target.value)} aria-label="Lọc theo hình thức" style={{ width: 'auto' }}>
          <option value="">Mọi hình thức</option>
          {data.types.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
        </select>
      </div>

      <section className="adm-panel adm-table-tight">
        <div className="tbl-wrap" style={{ border: 0, borderRadius: 0 }}>
          <table className="tbl" id="partner-table">
            <thead>
              <tr><th>Hồ sơ</th><th>Cửa hàng / Doanh nghiệp</th><th>Hình thức</th><th>Liên hệ</th><th>Khu vực</th><th>Ngày gửi</th><th>Trạng thái</th></tr>
            </thead>
            <tbody>
              {rows.map((a) => (
                <tr key={a.id} className="cust-row" onClick={() => setOpenId(a.id)} data-code={a.code}>
                  <td>
                    <button type="button" className="cust-name" onClick={(e: any) => { e.stopPropagation(); setOpenId(a.id); }}>{a.code}</button>
                  </td>
                  <td>
                    <b>{a.storeName}</b>
                    <div className="tiny muted">{a.legalName}{a.taxCode ? ' · MST ' + a.taxCode : ''}</div>
                  </td>
                  <td className="tiny">{a.approvedTypeLabel || a.requestedTypeLabel}</td>
                  <td className="tiny">{a.representative}<div className="muted">{a.phone}</div></td>
                  <td className="tiny">{a.province}<div className="muted">{a.businessArea}</div></td>
                  <td className="tiny muted">{formatDate(a.createdAt, true)}</td>
                  <td><Chip tone={STATUS_TONES[a.status] || 'grey'}>{a.statusLabel}</Chip></td>
                </tr>
              ))}
              {!rows.length ? <EmptyRow colSpan={7} text={status === 'pending' ? 'Không có hồ sơ nào chờ duyệt.' : 'Không có hồ sơ nào khớp bộ lọc.'} /> : null}
            </tbody>
          </table>
        </div>
        <Pager page={page} hasMore={hasMore} loading={loadingMore} onMore={loadMore} total={data.total} />
      </section>

      {openId ? <ApplicationDetail id={openId} types={data.types} onClose={() => setOpenId('')} onChanged={reload} /> : null}
    </>
  );
}

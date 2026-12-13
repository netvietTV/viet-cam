// Phân hệ Hồ sơ công nợ (GĐ5): xét duyệt hồ sơ đăng ký mua hàng công nợ + danh sách chính sách đã cấp.
// Không chấm điểm, không gợi ý hạn mức: hạn mức và thời hạn thanh toán do người duyệt NHẬP TAY.
// Tài liệu đính kèm nằm ở kho riêng tư, tải qua API có kiểm tra quyền 'cong-no' (mỗi lần tải được ghi nhật ký).

import { LoadingRow } from '../../components/loading-row.tsx';
import { PageError } from '../../components/page-error.tsx';
import { Icon } from '../../components/icon.tsx';
import { useLoad } from '../../hooks/use-load.ts';
import { toast } from '../../features/toast/store.ts';
import { errorMessage, get, patch, post } from '../../lib/api.ts';
import { formatDate } from '../../lib/format.ts';
import { money } from '../../lib/money.ts';
import { canWrite } from '../../admin/perms.ts';
import { downloadPrivateFile, fileSizeText } from '../../services/credit.ts';
import type { CreditApplication, CreditProfile } from '../../services/credit.ts';
import { Chip, EmptyRow, Kpi, Modal, ModuleHead, Pager, SearchBox, confirmDialog, promptDialog } from './ui.tsx';

type AdminCredit = CreditApplication & { adminNote: string; reviewedBy: string; approvedBy: string };
interface ListResponse {
  applications: AdminCredit[];
  counts: Record<string, number>;
  statuses: { key: string; label: string }[];
  total: number;
  page: number;
  hasMore: boolean;
}
interface DetailResponse {
  application: AdminCredit;
  account: { id: string; email: string; name: string; status: string } | null;
  partnerRoles: { key: string; label: string }[];
  profile: CreditProfile | null;
  accountStats: { orders: number; spend: number };
  otherApplications: { id: string; code: string; status: string; statusLabel: string; requestedLimit: number; approvedLimit: number | null; createdAt: number }[];
}
type ProfileRow = CreditProfile & { userId: string; email: string; name: string; applicationCode: string; businessName: string; taxCode: string; updatedBy: string };

const BASE = '/admin/credit-applications';
const OPEN = ['new', 'pending', 'reviewing', 'needs_info'];
const TONES: Record<string, string> = {
  new: 'blue', pending: 'amber', reviewing: 'amber', needs_info: 'red', approved: 'green', rejected: 'red', cancelled: 'grey',
};
const qs = (params: Record<string, string | number>) => {
  const parts = Object.entries(params).filter(([, v]) => v !== '' && v !== undefined).map(([k, v]) => k + '=' + encodeURIComponent(String(v)));
  return parts.length ? '?' + parts.join('&') : '';
};
const digits = (s: string) => s.replace(/[^\d]/g, '');
const groupDigits = (s: string) => (digits(s) ? Number(digits(s)).toLocaleString('vi-VN') : '');

function Row({ label, children }: { label: string; children: any }) {
  return (
    <div className="pa-adm-row">
      <span>{label}</span>
      <div>{children || <span className="muted">—</span>}</div>
    </div>
  );
}

function CreditDetail({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
  const { data, error, loading, reload } = useLoad<DetailResponse>(() => get<DetailResponse>(BASE + '/' + encodeURIComponent(id)), [id]);
  const editable = canWrite('cong-no');
  const [limit, setLimit] = React.useState('');
  const [term, setTerm] = React.useState('');
  const [reviewNote, setReviewNote] = React.useState('');
  const [adminNote, setAdminNote] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [formError, setFormError] = React.useState('');

  React.useEffect(() => {
    if (!data) return;
    setAdminNote(data.application.adminNote);
    setReviewNote('');
    setLimit('');
    setTerm('');
  }, [data]);

  const a = data ? data.application : null;
  const open = !!a && OPEN.includes(a.status);

  const run = async (action: string) => {
    if (!a) return;
    setFormError('');
    const path = BASE + '/' + encodeURIComponent(id);
    if (action === 'needs_info' && reviewNote.trim().length < 5) { setFormError('Ghi rõ thông tin / tài liệu cần bổ sung (khách sẽ thấy).'); return; }
    if (action === 'reject' && reviewNote.trim().length < 5) { setFormError('Ghi lý do không phê duyệt (khách sẽ thấy).'); return; }
    if (action === 'approve') {
      const l = Number(digits(limit));
      const t = Number(term);
      if (!l) { setFormError('Nhập hạn mức được duyệt.'); return; }
      if (!Number.isInteger(t) || t < 1 || t > 365) { setFormError('Thời hạn thanh toán từ 1 đến 365 ngày.'); return; }
      const ok = await confirmDialog({
        title: 'Phê duyệt hồ sơ ' + a.code + '?',
        message: 'Tài khoản ' + (data && data.account ? data.account.email : '') + ' được áp dụng chính sách công nợ: hạn mức ' + money(l) + ', thanh toán trong ' + t + ' ngày.'
          + (data && data.profile ? ' Chính sách hiện có sẽ được thay bằng chính sách này.' : ''),
        confirmLabel: 'Phê duyệt',
      });
      if (!ok) return;
    }
    if (action === 'reject' && !(await confirmDialog({ title: 'Không phê duyệt hồ sơ ' + a.code + '?', message: 'Khách thấy lý do và có thể gửi hồ sơ mới.', confirmLabel: 'Không phê duyệt', tone: 'danger' }))) return;
    setBusy(true);
    try {
      if (action === 'note') await patch(path, { adminNote });
      else if (action === 'approve') await post(path + '/approve', { approvedLimit: digits(limit), approvedTermDays: term, reviewNote });
      else if (action === 'reject') await post(path + '/reject', { reviewNote });
      else await post(path + '/status', { status: action, reviewNote: action === 'needs_info' ? reviewNote : '' });
      toast(({ note: 'Đã lưu ghi chú', approve: 'Đã phê duyệt hồ sơ', reject: 'Đã cập nhật: không phê duyệt', needs_info: 'Đã gửi yêu cầu bổ sung' } as Record<string, string>)[action] || 'Đã cập nhật trạng thái', 'ok');
      reload();
      onChanged();
    } catch (actError) {
      setFormError(errorMessage(actError));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={a ? 'Hồ sơ công nợ ' + a.code : 'Hồ sơ công nợ'}
      onClose={onClose}
      size="lg"
      footer={
        <>
          {editable && a ? <button className="btn btn-ghost" type="button" disabled={busy} onClick={() => run('note')}>Lưu ghi chú</button> : null}
          <span style={{ flex: 1 }} />
          <button className="btn btn-ghost" type="button" onClick={onClose}>Đóng</button>
          {editable && open ? (
            <>
              <button className="btn btn-ghost" type="button" id="cn-reject" disabled={busy} onClick={() => run('reject')}>Không phê duyệt</button>
              <button className="btn" type="button" id="cn-approve" disabled={busy} onClick={() => run('approve')}>{busy ? 'Đang xử lý…' : 'Phê duyệt'}</button>
            </>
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
              <b>{a.businessName}</b>
              <div className="tiny muted">{'MST ' + a.taxCode}</div>
              <div className="role-chips" style={{ marginTop: 6 }}>
                <Chip tone={TONES[a.status] || 'grey'}>{a.statusLabel}</Chip>
                {data.partnerRoles.map((r) => <Chip key={r.key} tone="blue">{r.label}</Chip>)}
                {data.profile ? <Chip tone={data.profile.status === 'active' ? 'green' : 'grey'}>{'Chính sách: ' + data.profile.statusLabel}</Chip> : null}
              </div>
            </div>
            <div className="cust-stats">
              <div><span>Đơn hàng</span><b>{data.accountStats.orders}</b></div>
              <div><span>Tổng chi</span><b>{money(data.accountStats.spend)}</b></div>
            </div>
          </div>

          <div className="pa-adm-grid">
            <Row label="Tài khoản nộp">
              {data.account ? <>{data.account.name} · {data.account.email}{data.account.status !== 'active' ? <> <Chip tone="red">Đã khoá</Chip></> : null}</> : ''}
            </Row>
            <Row label="Đề nghị"><b>{money(a.requestedLimit)}</b>{' · thanh toán trong ' + a.requestedTermDays + ' ngày'}</Row>
            {a.status === 'approved' && a.approvedLimit ? (
              <Row label="Đã phê duyệt"><b>{money(a.approvedLimit)}</b>{' · ' + a.approvedTermDays + ' ngày · ' + formatDate(a.approvedAt, true) + (a.approvedBy ? ' · ' + a.approvedBy : '')}</Row>
            ) : null}
            {data.profile ? (
              <Row label="Chính sách đang có">
                {money(data.profile.creditLimit) + ' · ' + data.profile.termDays + ' ngày · ' + data.profile.statusLabel}
                {data.profile.statusNote ? <div className="tiny muted">{data.profile.statusNote}</div> : null}
              </Row>
            ) : null}
            <Row label="Địa chỉ kinh doanh">{a.businessAddress}</Row>
            <Row label="Người đại diện">{a.representative}</Row>
            <Row label="Người liên hệ">{a.contactName}</Row>
            <Row label="Điện thoại"><a href={'tel:' + a.phone}>{a.phone}</a></Row>
            <Row label="Email">{a.email}</Row>
            <Row label="Website">{a.website}</Row>
            <Row label="Sản phẩm dự kiến"><span className="pa-adm-pre">{a.products}</span></Row>
            <Row label="Sản lượng / giá trị">
              {[a.monthlyKg !== null ? a.monthlyKg.toLocaleString('vi-VN') + ' kg/tháng' : '', a.monthlyValue !== null ? money(a.monthlyValue) + '/tháng' : ''].filter(Boolean).join(' · ')}
            </Row>
            <Row label="Ghi chú của khách"><span className="pa-adm-pre">{a.note}</span></Row>
            <Row label="Tài liệu">
              {a.files.length ? (
                <ul className="cn-files">
                  {a.files.map((f) => (
                    <li key={f.id}>
                      <button
                        type="button"
                        className="link-btn"
                        onClick={() => downloadPrivateFile(BASE + '/' + encodeURIComponent(a.id) + '/files/' + encodeURIComponent(f.id), f.name).catch((e) => toast(errorMessage(e), 'err'))}
                      >
                        <Icon name="download" size={14} /> {f.name}
                      </button>
                      <span className="tiny muted">{fileSizeText(f.size)}</span>
                    </li>
                  ))}
                </ul>
              ) : ''}
            </Row>
            <Row label="Ngày gửi">{formatDate(a.submittedAt, true)}</Row>
            {a.reviewedAt ? <Row label="Xử lý gần nhất">{formatDate(a.reviewedAt, true) + (a.reviewedBy ? ' · ' + a.reviewedBy : '')}</Row> : null}
            {a.reviewNote ? <Row label="Phản hồi đã gửi khách">{a.reviewNote}</Row> : null}
            {data.otherApplications.length ? (
              <Row label="Hồ sơ khác">
                {data.otherApplications.map((o) => (
                  <div key={o.id} className="tiny">{o.code + ' · ' + o.statusLabel + ' · đề nghị ' + money(o.requestedLimit) + (o.approvedLimit ? ' · duyệt ' + money(o.approvedLimit) : '') + ' · ' + formatDate(o.createdAt)}</div>
                ))}
              </Row>
            ) : null}
          </div>

          {editable && open ? (
            <div className="pa-adm-actions">
              <div className="cn-status-row">
                <span className="tiny muted">Chuyển trạng thái:</span>
                {a.status !== 'pending' && a.status !== 'needs_info' ? <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => run('pending')}>Chờ xét duyệt</button> : null}
                {a.status !== 'reviewing' ? <button type="button" className="btn btn-ghost btn-sm" id="cn-reviewing" disabled={busy} onClick={() => run('reviewing')}>Đang xem xét</button> : null}
                <button type="button" className="btn btn-ghost btn-sm" id="cn-needs-info" disabled={busy} onClick={() => run('needs_info')}>Yêu cầu bổ sung</button>
              </div>
              <div className="grid-2">
                <div className="field">
                  <label htmlFor="cn-limit">Hạn mức phê duyệt (₫)</label>
                  <input className="input" id="cn-limit" inputMode="numeric" value={limit} onChange={(e: any) => setLimit(groupDigits(e.target.value))} placeholder="Nhập tay" />
                </div>
                <div className="field">
                  <label htmlFor="cn-term">Thời hạn thanh toán (ngày)</label>
                  <input className="input" id="cn-term" type="number" min={1} max={365} step={1} value={term} onChange={(e: any) => setTerm(e.target.value)} placeholder="Nhập tay" />
                </div>
              </div>
              <div className="field">
                <label htmlFor="cn-review">
                  Lời nhắn cho khách <span className="muted">(bắt buộc khi yêu cầu bổ sung / không phê duyệt · khách thấy)</span>
                </label>
                <textarea className="textarea" id="cn-review" rows={2} maxLength={1500} value={reviewNote} onChange={(e: any) => setReviewNote(e.target.value)} />
              </div>
            </div>
          ) : null}
          <div className="field">
            <label htmlFor="cn-note">Ghi chú nội bộ <span className="muted">(khách không thấy)</span></label>
            <textarea className="textarea" id="cn-note" rows={2} maxLength={2000} disabled={!editable} value={adminNote} onChange={(e: any) => setAdminNote(e.target.value)} />
          </div>
          <p className="tiny muted">Hệ thống không chấm điểm và không gợi ý hạn mức. Hạn mức, thời hạn thanh toán do người có thẩm quyền xét duyệt và nhập tay.</p>
          {formError ? <div className="form-error" role="alert">{formError}</div> : null}
        </div>
      ) : null}
    </Modal>
  );
}

function ProfilesTab() {
  const [input, setInput] = React.useState('');
  const [applied, setApplied] = React.useState('');
  const { data, error, loading, reload } = useLoad<{ profiles: ProfileRow[] }>(() => get('/admin/credit-profiles' + qs({ q: applied })), [applied]);
  const editable = canWrite('cong-no');

  const toggle = async (p: ProfileRow) => {
    const suspend = p.status === 'active';
    const reason = await promptDialog({
      title: (suspend ? 'Tạm ngưng chính sách công nợ của ' : 'Áp dụng lại chính sách công nợ của ') + p.email + '?',
      label: suspend ? 'Lý do tạm ngưng (khách sẽ thấy)' : 'Lý do áp dụng lại',
      required: true,
      maxLength: 500,
      confirmLabel: suspend ? 'Tạm ngưng' : 'Áp dụng lại',
    });
    if (reason === null) return;
    try {
      await post('/admin/credit-profiles/' + encodeURIComponent(p.userId) + '/' + (suspend ? 'suspend' : 'resume'), { reason });
      toast(suspend ? 'Đã tạm ngưng chính sách' : 'Đã áp dụng lại chính sách', 'ok');
      reload();
    } catch (toggleError) {
      toast(errorMessage(toggleError), 'err');
    }
  };

  if (loading && !data) return <LoadingRow text="Đang tải…" />;
  if (error || !data) return <PageError message={error || 'Vui lòng thử lại.'} />;
  return (
    <>
      <div className="cust-filters">
        <SearchBox id="cn-prof-search" value={input} onChange={setInput} onSubmit={() => setApplied(input.trim())} placeholder="Email / tên / doanh nghiệp / MST" />
      </div>
      <section className="adm-panel adm-table-tight">
        <div className="tbl-wrap" style={{ border: 0, borderRadius: 0 }}>
          <table className="tbl" id="credit-profile-table">
            <thead>
              <tr><th>Khách hàng</th><th>Hồ sơ</th><th>Hạn mức</th><th>Thời hạn</th><th>Phê duyệt</th><th>Trạng thái</th>{editable ? <th /> : null}</tr>
            </thead>
            <tbody>
              {data.profiles.map((p) => (
                <tr key={p.userId}>
                  <td><b>{p.businessName || p.name}</b><div className="tiny muted">{p.email}{p.taxCode ? ' · MST ' + p.taxCode : ''}</div></td>
                  <td className="tiny">{p.applicationCode}</td>
                  <td><b>{money(p.creditLimit)}</b></td>
                  <td className="tiny">{p.termDays + ' ngày'}</td>
                  <td className="tiny muted">{formatDate(p.approvedAt) + (p.approvedBy ? ' · ' + p.approvedBy : '')}</td>
                  <td>
                    <Chip tone={p.status === 'active' ? 'green' : 'grey'}>{p.statusLabel}</Chip>
                    {p.statusNote ? <div className="tiny muted">{p.statusNote}</div> : null}
                  </td>
                  {editable ? (
                    <td><button type="button" className="btn btn-ghost btn-sm" onClick={() => toggle(p)}>{p.status === 'active' ? 'Tạm ngưng' : 'Áp dụng lại'}</button></td>
                  ) : null}
                </tr>
              ))}
              {!data.profiles.length ? <EmptyRow colSpan={editable ? 7 : 6} text="Chưa có tài khoản nào được phê duyệt công nợ." /> : null}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}

function ApplicationsTab() {
  const [input, setInput] = React.useState('');
  const [applied, setApplied] = React.useState('');
  const [status, setStatus] = React.useState('open');
  const [rows, setRows] = React.useState<AdminCredit[]>([]);
  const [page, setPage] = React.useState(1);
  const [hasMore, setHasMore] = React.useState(false);
  const [loadingMore, setLoadingMore] = React.useState(false);
  const [openId, setOpenId] = React.useState('');

  const fetchPage = (p: number) => get<ListResponse>(BASE + qs({ page: p, status, q: applied }));
  const { data, error, loading, reload } = useLoad<ListResponse>(() => fetchPage(1), [status, applied]);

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
  const c = data.counts;
  const openCount = OPEN.reduce((sum, k) => sum + (c[k] || 0), 0);

  return (
    <>
      <div className="adm-kpi">
        <Kpi label="Đang xử lý" value={openCount} tone="accent" icon="hourglass" />
        <Kpi label="Cần bổ sung" value={c.needs_info || 0} icon="file-warning" />
        <Kpi label="Đã phê duyệt" value={c.approved || 0} tone="green" icon="badge-check" />
        <Kpi label="Không duyệt / đã rút" value={(c.rejected || 0) + (c.cancelled || 0)} tone="dark" icon="archive" />
      </div>

      <div className="cust-filters">
        <div className="adm-tabs" role="tablist" aria-label="Lọc theo trạng thái">
          <button type="button" className={status === 'open' ? 'active' : ''} onClick={() => setStatus('open')}>{'Đang xử lý' + (openCount ? ' (' + openCount + ')' : '')}</button>
          <button type="button" className={!status ? 'active' : ''} onClick={() => setStatus('')}>Tất cả</button>
          {data.statuses.map((s) => (
            <button key={s.key} type="button" className={status === s.key ? 'active' : ''} onClick={() => setStatus(s.key)}>
              {s.label}{c[s.key] ? ' (' + c[s.key] + ')' : ''}
            </button>
          ))}
        </div>
        <SearchBox id="cn-search" value={input} onChange={setInput} onSubmit={() => setApplied(input.trim())} placeholder="Mã hồ sơ / tên / MST / SĐT / email" />
      </div>

      <section className="adm-panel adm-table-tight">
        <div className="tbl-wrap" style={{ border: 0, borderRadius: 0 }}>
          <table className="tbl" id="credit-table">
            <thead>
              <tr><th>Hồ sơ</th><th>Doanh nghiệp</th><th>Liên hệ</th><th>Đề nghị</th><th>Tài liệu</th><th>Ngày gửi</th><th>Trạng thái</th></tr>
            </thead>
            <tbody>
              {rows.map((a) => (
                <tr key={a.id} className="cust-row" onClick={() => setOpenId(a.id)} data-code={a.code}>
                  <td><button type="button" className="cust-name" onClick={(e: any) => { e.stopPropagation(); setOpenId(a.id); }}>{a.code}</button></td>
                  <td><b>{a.businessName}</b><div className="tiny muted">{'MST ' + a.taxCode}</div></td>
                  <td className="tiny">{a.contactName}<div className="muted">{a.phone}</div></td>
                  <td className="tiny"><b>{money(a.requestedLimit)}</b><div className="muted">{a.requestedTermDays + ' ngày'}</div></td>
                  <td className="tiny">{a.files.length ? a.files.length + ' tệp' : '—'}</td>
                  <td className="tiny muted">{formatDate(a.submittedAt, true)}</td>
                  <td>
                    <Chip tone={TONES[a.status] || 'grey'}>{a.statusLabel}</Chip>
                    {a.status === 'approved' && a.approvedLimit ? <div className="tiny muted">{money(a.approvedLimit) + ' · ' + a.approvedTermDays + ' ngày'}</div> : null}
                  </td>
                </tr>
              ))}
              {!rows.length ? <EmptyRow colSpan={7} text={status === 'open' ? 'Không có hồ sơ nào đang chờ xử lý.' : 'Không có hồ sơ nào khớp bộ lọc.'} /> : null}
            </tbody>
          </table>
        </div>
        <Pager page={page} hasMore={hasMore} loading={loadingMore} onMore={loadMore} total={data.total} />
      </section>

      {openId ? <CreditDetail id={openId} onClose={() => setOpenId('')} onChanged={reload} /> : null}
    </>
  );
}

export function CreditModule() {
  const [tab, setTab] = React.useState<'apps' | 'profiles'>('apps');
  return (
    <>
      <ModuleHead title="Hồ sơ công nợ" sub="Hồ sơ đăng ký mua hàng công nợ gửi từ trang /dang-ky-cong-no. Chỉ tài khoản được phê duyệt mới có chính sách công nợ; hạn mức và thời hạn do người duyệt nhập tay.">
        <div className="adm-tabs" role="tablist" aria-label="Chọn danh sách">
          <button type="button" id="cn-tab-apps" className={tab === 'apps' ? 'active' : ''} onClick={() => setTab('apps')}>Hồ sơ đăng ký</button>
          <button type="button" id="cn-tab-profiles" className={tab === 'profiles' ? 'active' : ''} onClick={() => setTab('profiles')}>Chính sách đã cấp</button>
        </div>
      </ModuleHead>
      {tab === 'apps' ? <ApplicationsTab /> : <ProfilesTab />}
    </>
  );
}

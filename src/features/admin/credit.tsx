// Phân hệ Hồ sơ công nợ (GĐ5): xét duyệt hồ sơ đăng ký mua hàng công nợ + danh sách chính sách đã cấp.
// Không chấm điểm, không gợi ý hạn mức: hạn mức và thời hạn thanh toán do người duyệt NHẬP TAY.
// Tài liệu đính kèm nằm ở kho riêng tư, tải qua API có kiểm tra quyền 'cong-no' (mỗi lần tải được ghi nhật ký).

import { DatePicker } from '../../components/date-picker.tsx';
import { LoadingRow } from '../../components/loading-row.tsx';
import { PageError } from '../../components/page-error.tsx';
import { Icon } from '../../components/icon.tsx';
import { useLoad } from '../../hooks/use-load.ts';
import { toast } from '../../features/toast/store.ts';
import { errorMessage, get, patch, post, put } from '../../lib/api.ts';
import { formatDate } from '../../lib/format.ts';
import { money } from '../../lib/money.ts';
import { canWrite } from '../../admin/perms.ts';
import { downloadPrivateFile, fileSizeText } from '../../services/credit.ts';
import type { CreditApplication, CreditInsurance, CreditInsuranceBenefit, CreditProfile } from '../../services/credit.ts';
import { shortVnd } from '../../components/credit-insurance.tsx';
import { Chip, EmptyRow, Kpi, Modal, ModuleHead, Pager, SearchBox, confirmDialog, promptDialog } from './ui.tsx';

type AdminCredit = CreditApplication & { adminNote: string; reviewedBy: string; approvedBy: string; insurance?: { eligible: boolean; requestedEligible: boolean } };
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
  insuranceProgram?: CreditInsurance | null;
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

/** Nhãn quyền lợi bảo hiểm: đủ điều kiện (hạn mức đã duyệt đạt ngưỡng) hoặc mới chỉ đề nghị đạt ngưỡng. */
function InsuranceChip({ ins }: { ins?: { eligible: boolean; requestedEligible: boolean } }) {
  if (!ins) return null;
  if (ins.eligible) return <span className="cn-ins on" title="Hạn mức đã duyệt đạt ngưỡng quyền lợi bảo hiểm"><Icon name="shield-check" size={12} /> Có quyền lợi BH</span>;
  if (ins.requestedEligible) return <span className="cn-ins" title="Mức đề nghị đạt ngưỡng — quyền lợi chỉ áp dụng khi hạn mức được duyệt đạt ngưỡng"><Icon name="shield" size={12} /> Đề nghị đạt ngưỡng BH</span>;
  return null;
}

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
            {data && data.insuranceProgram ? (
              <Row label="Quyền lợi bảo hiểm">
                <InsuranceChip ins={a.insurance} />
                <div className="tiny muted">
                  {'Ngưỡng: hạn mức được duyệt từ ' + money(data.insuranceProgram.minLimit) + ' → ' + (data.insuranceProgram.programName || 'bảo hiểm') + ' ' + data.insuranceProgram.insurer + ', lên đến ' + shortVnd(data.insuranceProgram.topAmount) + '.'}
                </div>
              </Row>
            ) : null}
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
                  <td><b>{money(p.creditLimit)}</b>{p.insuranceEligible ? <div><InsuranceChip ins={{ eligible: true, requestedEligible: true }} /></div> : null}</td>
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
                  <td className="tiny"><b>{money(a.requestedLimit)}</b><div className="muted">{a.requestedTermDays + ' ngày'}</div><InsuranceChip ins={a.insurance} /></td>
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

// ───────────────────────── Công nợ phải thu (GĐ6) ─────────────────────────

interface AccountRow {
  userId: string; email: string; name: string; businessName: string; taxCode: string;
  creditLimit: number; termDays: number; status: string; statusLabel: string;
  outstanding: number; pendingAmount: number; pendingCount: number; available: number;
  overdue: number; overdueCount: number; openCount: number; nextDueAt: number | null;
}
interface AccountsResponse {
  accounts: AccountRow[];
  summary: { accounts: number; outstanding: number; overdue: number; overdueAccounts: number; pendingAmount: number };
}
interface PaymentRow {
  id: string; amount: number; method: string; methodLabel: string; reference: string; note: string; paidAt: number;
  recordedBy: string; createdAt: number; voided: boolean; voidedAt: number | null; voidedBy: string; voidReason: string;
}
interface ReceivableRow {
  id: string; orderCode: string; amount: number; paidAmount: number; remaining: number; termDays: number;
  recordedAt: number; dueAt: number; status: string; statusLabel: string; overdue: boolean; overdueDays: number;
  lastPaymentId: string | null; payments: PaymentRow[];
}
interface LedgerResponse {
  user: { id: string; email: string; name: string; status: string };
  business: { applicationCode: string; businessName: string; taxCode: string; phone: string } | null;
  account: {
    creditLimit: number; termDays: number; outstanding: number; pendingAmount: number; used: number; available: number;
    overdue: number; overdueCount: number; openCount: number; canOrder: boolean; profile: CreditProfile;
  };
  pendingOrders: { code: string; total: number; status: string; createdAt: number }[];
  receivables: ReceivableRow[];
  reconciliations: { id: string; asOf: number; creditLimit: number; outstanding: number; overdue: number; openCount: number; note: string; confirmedBy: string }[];
  paymentMethods: { key: string; label: string }[];
}

const todayVn = () => new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);

function PaymentForm({ rec, methods, onSaved, onCancel }: {
  rec: ReceivableRow; methods: { key: string; label: string }[]; onSaved: (next: LedgerResponse) => void; onCancel: () => void;
}) {
  const [amount, setAmount] = React.useState(groupDigits(String(rec.remaining)));
  const [method, setMethod] = React.useState('bank');
  const [reference, setReference] = React.useState('');
  const [paidDate, setPaidDate] = React.useState(todayVn());
  const [note, setNote] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [formError, setFormError] = React.useState('');
  const save = async () => {
    setFormError('');
    const value = Number(digits(amount));
    if (!value) { setFormError('Nhập số tiền khách trả.'); return; }
    if (value > rec.remaining) { setFormError('Số tiền vượt quá số còn nợ (' + money(rec.remaining) + ').'); return; }
    if (method === 'bank' && reference.trim().length < 3) { setFormError('Nhập mã giao dịch / nội dung chuyển khoản để đối chiếu.'); return; }
    setBusy(true);
    try {
      const next = await post<LedgerResponse>('/admin/receivables/' + encodeURIComponent(rec.id) + '/payments', {
        amount: digits(amount), method, reference, note, paidDate, version: rec.lastPaymentId || '',
      });
      toast(value === rec.remaining ? 'Đã ghi nhận — đơn ' + rec.orderCode + ' đã thanh toán đủ' : 'Đã ghi nhận khoản thu ' + money(value), 'ok');
      onSaved(next);
    } catch (saveError) {
      setFormError(errorMessage(saveError));
      setBusy(false);
    }
  };
  return (
    <div className="cn-payform" id="cn-payform">
      <b>{'Ghi nhận khách trả cho đơn ' + rec.orderCode + ' · còn nợ ' + money(rec.remaining)}</b>
      <div className="cn-payform-grid">
        <div className="field">
          <label htmlFor="cn-pay-amount">Số tiền (₫)</label>
          <input className="input" id="cn-pay-amount" inputMode="numeric" value={amount} onChange={(e: any) => setAmount(groupDigits(e.target.value))} />
        </div>
        <div className="field">
          <label htmlFor="cn-pay-method">Hình thức</label>
          <select className="input" id="cn-pay-method" value={method} onChange={(e: any) => setMethod(e.target.value)}>
            {methods.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="cn-pay-date">Ngày khách trả</label>
          <DatePicker id="cn-pay-date" max={todayVn()} value={paidDate} onChange={setPaidDate} />
        </div>
        <div className="field">
          <label htmlFor="cn-pay-ref">{method === 'bank' ? 'Mã giao dịch / nội dung CK' : 'Số phiếu thu (nếu có)'}</label>
          <input className="input" id="cn-pay-ref" maxLength={120} value={reference} onChange={(e: any) => setReference(e.target.value)} />
        </div>
      </div>
      <div className="field">
        <label htmlFor="cn-pay-note">Ghi chú nội bộ</label>
        <input className="input" id="cn-pay-note" maxLength={500} value={note} onChange={(e: any) => setNote(e.target.value)} />
      </div>
      {formError ? <p className="field-error" role="alert">{formError}</p> : null}
      <div className="cn-status-row">
        <button type="button" className="btn btn-sm" id="cn-pay-save" disabled={busy} onClick={save}>{busy ? 'Đang lưu…' : 'Ghi nhận khoản thu'}</button>
        <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={onCancel}>Đóng</button>
      </div>
    </div>
  );
}

function LedgerDetail({ userId, onClose, onChanged }: { userId: string; onClose: () => void; onChanged: () => void }) {
  const { data: loaded, error, loading } = useLoad<LedgerResponse>(() => get<LedgerResponse>('/admin/credit-accounts/' + encodeURIComponent(userId)), [userId]);
  const [data, setData] = React.useState<LedgerResponse | null>(null);
  const [paying, setPaying] = React.useState('');
  const [openRec, setOpenRec] = React.useState('');
  const editable = canWrite('cong-no');
  React.useEffect(() => { if (loaded) setData(loaded); }, [loaded]);

  const changed = (next: LedgerResponse) => { setData(next); setPaying(''); onChanged(); };
  const voidPayment = async (rec: ReceivableRow, p: PaymentRow) => {
    const reason = await promptDialog({
      title: 'Huỷ khoản thu ' + money(p.amount) + ' (' + formatDate(p.paidAt) + ')?',
      label: 'Lý do huỷ (lưu vào sổ, không xoá khoản thu)',
      required: true,
      maxLength: 500,
      confirmLabel: 'Huỷ khoản thu',
    });
    if (reason === null) return;
    try {
      const next = await post<LedgerResponse>('/admin/receivables/' + encodeURIComponent(rec.id) + '/payments/' + encodeURIComponent(p.id) + '/void', { reason, version: rec.lastPaymentId || '' });
      toast('Đã huỷ khoản thu', 'ok');
      changed(next);
    } catch (voidError) {
      toast(errorMessage(voidError), 'err');
    }
  };
  const reconcile = async () => {
    if (!data) return;
    const note = await promptDialog({
      title: 'Chốt đối chiếu công nợ tại thời điểm hiện tại?',
      label: 'Ghi chú (ví dụ: đã đối chiếu với khách qua email ngày …)',
      maxLength: 1000,
      confirmLabel: 'Chốt đối chiếu',
    });
    if (note === null) return;
    try {
      changed(await post<LedgerResponse>('/admin/credit-accounts/' + encodeURIComponent(userId) + '/reconciliations', { note }));
      toast('Đã lưu biên bản đối chiếu', 'ok');
    } catch (reconError) {
      toast(errorMessage(reconError), 'err');
    }
  };

  const a = data ? data.account : null;
  const title = data ? 'Sổ công nợ · ' + ((data.business && data.business.businessName) || data.user.name || data.user.email) : 'Sổ công nợ';
  return (
    <Modal title={title} onClose={onClose} size="lg">
      {loading && !data ? <LoadingRow text="Đang tải…" /> : null}
      {error && !data ? <PageError message={error} /> : null}
      {data && a ? (
        <div className="pa-adm" id="cn-ledger">
          <p className="tiny muted" style={{ margin: 0 }}>
            {data.user.email}
            {data.business && data.business.taxCode ? ' · MST ' + data.business.taxCode : ''}
            {data.business && data.business.phone ? ' · ' + data.business.phone : ''}
            {data.business && data.business.applicationCode ? ' · hồ sơ ' + data.business.applicationCode : ''}
          </p>
          <div className="cn-sum">
            <div><span>Hạn mức</span><b>{money(a.creditLimit)}</b><small>{a.termDays + ' ngày · ' + a.profile.statusLabel}</small></div>
            <div><span>Đang nợ</span><b>{money(a.outstanding)}</b><small>{a.openCount + ' khoản'}</small></div>
            <div><span>Đơn chờ xác nhận</span><b>{money(a.pendingAmount)}</b><small>chưa ghi công nợ</small></div>
            <div><span>Còn lại</span><b>{money(a.available)}</b><small>{a.canOrder ? 'được đặt đơn công nợ' : 'không đặt được đơn công nợ'}</small></div>
            <div className={a.overdueCount ? 'is-bad' : ''}><span>Quá hạn</span><b>{money(a.overdue)}</b><small>{a.overdueCount + ' khoản'}</small></div>
          </div>

          {data.pendingOrders.length ? (
            <div className="tiny">
              <b>Đơn công nợ chờ xác nhận: </b>
              {data.pendingOrders.map((o) => o.code + ' (' + money(o.total) + ')').join(' · ')}
              <div className="muted">Công nợ được ghi khi xác nhận đơn ở phân hệ Đơn hàng.</div>
            </div>
          ) : null}

          <div className="tbl-wrap">
            <table className="tbl" id="cn-receivables">
              <thead>
                <tr><th>Đơn</th><th>Hạn thanh toán</th><th>Giá trị</th><th>Đã trả</th><th>Còn nợ</th><th>Trạng thái</th>{editable ? <th /> : null}</tr>
              </thead>
              <tbody>
                {data.receivables.map((r) => (
                  <React.Fragment key={r.id}>
                    <tr data-rec={r.orderCode}>
                      <td><b>{r.orderCode}</b><div className="tiny muted">{'Ghi nhận ' + formatDate(r.recordedAt)}</div></td>
                      <td className="tiny">{formatDate(r.dueAt)}{r.overdue ? <div className="cn-bad">{'Quá ' + r.overdueDays + ' ngày'}</div> : null}</td>
                      <td>{money(r.amount)}</td>
                      <td>
                        {r.payments.length ? (
                          <button type="button" className="link-btn cn-link" onClick={() => setOpenRec(openRec === r.id ? '' : r.id)}>
                            {money(r.paidAmount) + ' · ' + r.payments.length + ' lần'}
                          </button>
                        ) : money(r.paidAmount)}
                      </td>
                      <td><b>{money(r.remaining)}</b></td>
                      <td><Chip tone={r.overdue ? 'red' : r.status === 'paid' ? 'green' : r.status === 'cancelled' ? 'grey' : 'amber'}>{r.statusLabel}</Chip></td>
                      {editable ? (
                        <td>
                          {r.status === 'open' ? (
                            <button type="button" className="btn btn-ghost btn-sm" data-pay-rec={r.orderCode} onClick={() => setPaying(paying === r.id ? '' : r.id)}>Thu tiền</button>
                          ) : null}
                        </td>
                      ) : null}
                    </tr>
                    {openRec === r.id ? (
                      <tr className="cn-subrow"><td colSpan={editable ? 7 : 6}>
                        <ul className="cn-pays">
                          {r.payments.map((p) => (
                            <li key={p.id} className={p.voided ? 'is-void' : ''}>
                              <span>
                                <span><b>{money(p.amount)}</b>{' · ' + p.methodLabel + ' · ' + formatDate(p.paidAt) + (p.reference ? ' · ' + p.reference : '')}</span>
                                <small>{'Ghi bởi ' + p.recordedBy + (p.note ? ' · ' + p.note : '')}</small>
                                {p.voided ? <small className="cn-bad">{'Đã huỷ ' + (p.voidedAt ? formatDate(p.voidedAt) : '') + ' bởi ' + p.voidedBy + ': ' + p.voidReason}</small> : null}
                              </span>
                              {editable && !p.voided && r.status !== 'cancelled' ? (
                                <button type="button" className="btn btn-ghost btn-sm" onClick={() => voidPayment(r, p)}>Huỷ khoản thu</button>
                              ) : null}
                            </li>
                          ))}
                        </ul>
                      </td></tr>
                    ) : null}
                  </React.Fragment>
                ))}
                {!data.receivables.length ? <EmptyRow colSpan={editable ? 7 : 6} text="Chưa có khoản công nợ nào (đơn công nợ được ghi khi xác nhận)." /> : null}
              </tbody>
            </table>
          </div>
          {data.receivables.filter((r) => r.id === paying && r.status === 'open').map((r) => (
            <PaymentForm key={r.id} rec={r} methods={data.paymentMethods} onSaved={changed} onCancel={() => setPaying('')} />
          ))}

          <div className="cn-recon">
            <div className="cn-status-row" style={{ justifyContent: 'space-between' }}>
              <b>Biên bản đối chiếu</b>
              {editable ? <button type="button" className="btn btn-ghost btn-sm" id="cn-reconcile" onClick={reconcile}>Chốt đối chiếu hôm nay</button> : null}
            </div>
            {data.reconciliations.length ? (
              <ul className="cn-pays">
                {data.reconciliations.map((r) => (
                  <li key={r.id}>
                    <span>
                      <span><b>{formatDate(r.asOf, true)}</b>{' · đang nợ ' + money(r.outstanding) + ' · quá hạn ' + money(r.overdue) + ' · hạn mức ' + money(r.creditLimit)}</span>
                      <small>{'Chốt bởi ' + r.confirmedBy + (r.note ? ' · ' + r.note : '')}</small>
                    </span>
                  </li>
                ))}
              </ul>
            ) : <p className="tiny muted" style={{ margin: 0 }}>Chưa chốt đối chiếu lần nào.</p>}
          </div>
        </div>
      ) : null}
    </Modal>
  );
}

function ReceivablesTab() {
  const [input, setInput] = React.useState('');
  const [applied, setApplied] = React.useState('');
  const [filter, setFilter] = React.useState('open');
  const [openId, setOpenId] = React.useState('');
  const { data, error, loading, reload } = useLoad<AccountsResponse>(() => get<AccountsResponse>('/admin/credit-accounts' + qs({ filter, q: applied })), [filter, applied]);

  if (loading && !data) return <LoadingRow text="Đang tải công nợ…" />;
  if (error || !data) return <PageError message={error || 'Vui lòng thử lại.'} />;
  const sm = data.summary;
  return (
    <>
      <div className="adm-kpi">
        <Kpi label="Tổng đang nợ" value={money(sm.outstanding)} tone="accent" icon="wallet" />
        <Kpi label="Quá hạn" value={money(sm.overdue)} sub={sm.overdueAccounts + ' khách'} icon="alarm-clock" />
        <Kpi label="Đơn công nợ chờ xác nhận" value={money(sm.pendingAmount)} tone="dark" icon="hourglass" />
        <Kpi label="Khách trong danh sách" value={sm.accounts} tone="green" icon="users" />
      </div>
      <div className="cust-filters">
        <div className="adm-tabs" role="tablist" aria-label="Lọc công nợ">
          <button type="button" id="cn-f-open" className={filter === 'open' ? 'active' : ''} onClick={() => setFilter('open')}>Đang có công nợ</button>
          <button type="button" id="cn-f-overdue" className={filter === 'overdue' ? 'active' : ''} onClick={() => setFilter('overdue')}>Quá hạn</button>
          <button type="button" id="cn-f-all" className={!filter ? 'active' : ''} onClick={() => setFilter('')}>Tất cả khách được duyệt</button>
        </div>
        <SearchBox id="cn-ar-search" value={input} onChange={setInput} onSubmit={() => setApplied(input.trim())} placeholder="Email / tên / doanh nghiệp / MST" />
      </div>
      <section className="adm-panel adm-table-tight">
        <div className="tbl-wrap" style={{ border: 0, borderRadius: 0 }}>
          <table className="tbl" id="cn-accounts">
            <thead>
              <tr><th>Khách hàng</th><th>Hạn mức</th><th>Đang nợ</th><th>Chờ xác nhận</th><th>Còn lại</th><th>Quá hạn</th><th>Hạn gần nhất</th></tr>
            </thead>
            <tbody>
              {data.accounts.map((r) => (
                <tr key={r.userId} className="cust-row" data-user={r.email} onClick={() => setOpenId(r.userId)}>
                  <td>
                    <button type="button" className="cust-name" onClick={(e: any) => { e.stopPropagation(); setOpenId(r.userId); }}>{r.businessName || r.name || r.email}</button>
                    <div className="tiny muted">{r.email}{r.status !== 'active' ? ' · ' + r.statusLabel : ''}</div>
                  </td>
                  <td className="tiny">{money(r.creditLimit)}<div className="muted">{r.termDays + ' ngày'}</div></td>
                  <td><b>{money(r.outstanding)}</b><div className="tiny muted">{r.openCount + ' khoản'}</div></td>
                  <td className="tiny">{r.pendingCount ? money(r.pendingAmount) + ' · ' + r.pendingCount + ' đơn' : '—'}</td>
                  <td>{money(r.available)}</td>
                  <td>{r.overdueCount ? <Chip tone="red">{money(r.overdue) + ' · ' + r.overdueCount + ' khoản'}</Chip> : <span className="tiny muted">—</span>}</td>
                  <td className="tiny muted">{r.nextDueAt ? formatDate(r.nextDueAt) : '—'}</td>
                </tr>
              ))}
              {!data.accounts.length ? (
                <EmptyRow colSpan={7} text={filter === 'overdue' ? 'Không có khách nào quá hạn.' : filter === 'open' ? 'Chưa có khách nào đang có công nợ.' : 'Chưa có khách nào được duyệt công nợ.'} />
              ) : null}
            </tbody>
          </table>
        </div>
      </section>
      {openId ? <LedgerDetail userId={openId} onClose={() => setOpenId('')} onChanged={reload} /> : null}
    </>
  );
}

interface InsuranceSettings extends CreditInsurance { enabled: boolean }

/** Cấu hình quyền lợi bảo hiểm theo hạn mức công nợ (app_settings 'credit_insurance'). */
function InsuranceTab() {
  const { data, error, loading, reload } = useLoad<{ settings: InsuranceSettings; updatedAt: number; updatedBy: string }>(() => get('/admin/credit-insurance-settings'), []);
  const editable = canWrite('cong-no');
  const [form, setForm] = React.useState<any>(null);
  const [saving, setSaving] = React.useState(false);
  const [formError, setFormError] = React.useState('');
  React.useEffect(() => {
    if (!data) return;
    const s = data.settings;
    setForm({
      enabled: s.enabled, insurer: s.insurer, programName: s.programName, note: s.note,
      minLimit: groupDigits(String(s.minLimit || '')),
      benefits: (s.benefits.length ? s.benefits : [{ code: 'A', title: '', amount: 0 }]).map((b: CreditInsuranceBenefit) => ({ code: b.code, title: b.title, amount: groupDigits(String(b.amount || '')) })),
    });
  }, [data]);

  if (loading && !data) return <LoadingRow text="Đang tải…" />;
  if (error || !data) return <PageError message={error || 'Vui lòng thử lại.'} />;
  if (!form) return null;

  const setBenefit = (i: number, patchValue: Record<string, string>) =>
    setForm((f: any) => ({ ...f, benefits: f.benefits.map((b: any, k: number) => (k === i ? { ...b, ...patchValue } : b)) }));
  const save = async () => {
    setFormError('');
    setSaving(true);
    try {
      await put('/admin/credit-insurance-settings', {
        enabled: form.enabled, insurer: form.insurer.trim(), programName: form.programName.trim(), note: form.note.trim(),
        minLimit: Number(digits(form.minLimit)),
        benefits: form.benefits.map((b: any) => ({ code: b.code.trim(), title: b.title.trim(), amount: Number(digits(b.amount)) })),
      });
      toast('Đã lưu quyền lợi bảo hiểm', 'ok');
      reload();
    } catch (saveError) {
      setFormError(errorMessage(saveError));
    }
    setSaving(false);
  };
  const top = form.benefits.reduce((m: number, b: any) => Math.max(m, Number(digits(b.amount)) || 0), 0);

  return (
    <section className="adm-panel cn-ins-panel" id="cn-insurance">
      <div className="cn-ins-intro">
        <Icon name="shield-check" size={22} />
        <div>
          <b>Khách có hạn mức công nợ <u>được duyệt</u> từ ngưỡng dưới đây được hưởng quyền lợi bảo hiểm.</b>
          <p className="tiny muted">Hiển thị ở trang Đăng ký công nợ, Đại lý, Đăng ký đại lý, Báo giá và menu Đại lý. Hồ sơ đạt ngưỡng có nhãn “Có quyền lợi BH”. Website chưa tự cấp giấy chứng nhận cho quyền lợi này.</p>
        </div>
      </div>
      <fieldset disabled={!editable} className="cn-ins-form">
        <label className="cn-ins-switch">
          <input type="checkbox" id="cn-ins-on" checked={form.enabled} onChange={(e: any) => setForm({ ...form, enabled: e.target.checked })} />
          <span>Đang áp dụng chương trình</span>
        </label>
        <div className="grid-2">
          <div className="field">
            <label htmlFor="cn-ins-min">Ngưỡng hạn mức được duyệt (₫)</label>
            <input className="input" id="cn-ins-min" inputMode="numeric" value={form.minLimit} onChange={(e: any) => setForm({ ...form, minLimit: groupDigits(e.target.value) })} />
          </div>
          <div className="field">
            <label htmlFor="cn-ins-insurer">Đơn vị bảo hiểm</label>
            <input className="input" id="cn-ins-insurer" maxLength={80} value={form.insurer} onChange={(e: any) => setForm({ ...form, insurer: e.target.value })} />
          </div>
        </div>
        <div className="field">
          <label htmlFor="cn-ins-name">Tên gói bảo hiểm</label>
          <input className="input" id="cn-ins-name" maxLength={120} value={form.programName} onChange={(e: any) => setForm({ ...form, programName: e.target.value })} />
        </div>
        <div className="cn-ins-benefits">
          <div className="cn-ins-bh"><span>Mã</span><span>Quyền lợi</span><span>Mức tối đa (₫)</span><span /></div>
          {form.benefits.map((b: any, i: number) => (
            <div className="cn-ins-b" key={i}>
              <input className="input" aria-label="Mã quyền lợi" maxLength={4} value={b.code} onChange={(e: any) => setBenefit(i, { code: e.target.value })} />
              <input className="input" aria-label="Nội dung quyền lợi" maxLength={160} value={b.title} onChange={(e: any) => setBenefit(i, { title: e.target.value })} />
              <input className="input" aria-label="Mức tối đa" inputMode="numeric" value={b.amount} onChange={(e: any) => setBenefit(i, { amount: groupDigits(e.target.value) })} />
              <button type="button" className="btn btn-ghost btn-sm" aria-label="Xoá quyền lợi" disabled={form.benefits.length < 2}
                onClick={() => setForm({ ...form, benefits: form.benefits.filter((_: any, k: number) => k !== i) })}><Icon name="trash-2" size={14} /></button>
            </div>
          ))}
          {form.benefits.length < 6 ? (
            <button type="button" className="btn btn-ghost btn-sm" id="cn-ins-add"
              onClick={() => setForm({ ...form, benefits: [...form.benefits, { code: String.fromCharCode(65 + form.benefits.length), title: '', amount: '' }] })}>
              <Icon name="plus" size={14} /> Thêm quyền lợi
            </button>
          ) : null}
        </div>
        <div className="field">
          <label htmlFor="cn-ins-note">Ghi chú hiển thị cho khách</label>
          <textarea className="input" id="cn-ins-note" rows={2} maxLength={600} value={form.note} onChange={(e: any) => setForm({ ...form, note: e.target.value })} />
        </div>
      </fieldset>
      <div className="cn-ins-foot">
        <span className="tiny muted">
          {'Khách sẽ thấy: “Hạn mức từ ' + shortVnd(Number(digits(form.minLimit)) || 0) + ' — bảo hiểm lên đến ' + shortVnd(top) + '”'}
          {data.updatedAt ? ' · Cập nhật ' + formatDate(data.updatedAt, true) + (data.updatedBy ? ' bởi ' + data.updatedBy : '') : ''}
        </span>
        {editable ? <button type="button" className="btn" id="cn-ins-save" disabled={saving} onClick={save}>{saving ? 'Đang lưu…' : 'Lưu quyền lợi'}</button> : null}
      </div>
      {formError ? <div className="form-error">{formError}</div> : null}
    </section>
  );
}

export function CreditModule() {
  const [tab, setTab] = React.useState<'apps' | 'profiles' | 'receivables' | 'insurance'>('apps');
  return (
    <>
      <ModuleHead title="Công nợ" sub="Hồ sơ đăng ký mua hàng công nợ, chính sách đã cấp và công nợ phải thu. Hạn mức, thời hạn do người duyệt nhập tay; công nợ ghi nhận khi Việt Cam xác nhận đơn, khoản thu do kế toán ghi nhận.">
        <div className="adm-tabs" role="tablist" aria-label="Chọn danh sách">
          <button type="button" id="cn-tab-apps" className={tab === 'apps' ? 'active' : ''} onClick={() => setTab('apps')}>Hồ sơ đăng ký</button>
          <button type="button" id="cn-tab-profiles" className={tab === 'profiles' ? 'active' : ''} onClick={() => setTab('profiles')}>Chính sách đã cấp</button>
          <button type="button" id="cn-tab-receivables" className={tab === 'receivables' ? 'active' : ''} onClick={() => setTab('receivables')}>Công nợ phải thu</button>
          <button type="button" id="cn-tab-insurance" className={tab === 'insurance' ? 'active' : ''} onClick={() => setTab('insurance')}>Quyền lợi bảo hiểm</button>
        </div>
      </ModuleHead>
      {tab === 'apps' ? <ApplicationsTab /> : tab === 'profiles' ? <ProfilesTab /> : tab === 'receivables' ? <ReceivablesTab /> : <InsuranceTab />}
    </>
  );
}

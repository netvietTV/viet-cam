// Admin — Cài đặt → Thanh toán: tài khoản ngân hàng nhận tiền (VietQR), giao dịch SePay, tích hợp SePay.
// Server: server/routes/admin/payments.js. Đổi tài khoản nhận tiền: Quản trị / Quản trị cấp cao; xác nhận liên
// kết SePay: chỉ Quản trị cấp cao (server kiểm tra lại, giao diện chỉ ẩn / hiện nút). Không hiển thị khoá bí mật.

import { LoadingRow } from '../../components/loading-row.tsx';
import { PageError } from '../../components/page-error.tsx';
import { Icon } from '../../components/icon.tsx';
import { useLoad } from '../../hooks/use-load.ts';
import { toast } from '../../features/toast/store.ts';
import { del, errorMessage, get, patch, post } from '../../lib/api.ts';
import { formatDate } from '../../lib/format.ts';
import { money } from '../../lib/money.ts';
import { canWrite } from '../../admin/perms.ts';
import { Chip, EmptyRow, Modal, ModuleHead, Pager, confirmDialog, promptDialog } from './ui.tsx';

interface BankAccount {
  id: string; bankCode: string; bankBin: string; bankName: string; bankFullName: string; accountNumber: string; accountHolder: string;
  branch: string; isActive: boolean; isDefault: boolean; displayOrder: number; sepayLinked: boolean; sepayLinkedBy: string;
  sepayLinkedAt: number | null; updatedBy: string; createdAt: number; updatedAt: number; usage: { orders: number; txns: number };
}
interface AccountsResponse {
  accounts: BankAccount[];
  banks: { code: string; shortName: string; name: string }[];
  sepay: { configured: boolean; webhookUrl: string; authMethod: string; envName: string };
  reviewCount: number;
  canManageAccounts: boolean;
  canManageSepay: boolean;
}
interface Txn {
  id: string; providerTxnId: string; gateway: string; accountNumber: string; subAccount: string; accountHolder: string; bankName: string;
  transferType: string; amount: number; content: string; referenceCode: string; transactionAt: number | null; orderCode: string;
  status: string; reason: string; resolvedBy: string; resolvedAt: number | null; resolveNote: string; createdAt: number;
}
interface TxnResponse { transactions: Txn[]; counts: Record<string, number>; total: number; page: number; hasMore: boolean }

const BASE = '/admin/bank-accounts';
const TXN_LABELS: Record<string, [string, string]> = {
  matched: ['Đã khớp đơn', 'green'],
  review: ['Cần xử lý', 'red'],
  resolved: ['Đã xử lý tay', 'blue'],
  ignored: ['Bỏ qua (tiền ra)', 'grey'],
};

async function copyText(value: string, label: string) {
  try { await navigator.clipboard.writeText(value); toast('Đã sao chép ' + label, 'ok'); } catch (_) { toast('Không sao chép được', 'err'); }
}

function AccountForm({ account, banks, onClose, onSaved }: {
  account: BankAccount | null; banks: AccountsResponse['banks']; onClose: () => void; onSaved: (next: AccountsResponse) => void;
}) {
  const [form, setForm] = React.useState({
    bankCode: account ? account.bankCode : '',
    accountNumber: account ? account.accountNumber : '',
    accountHolder: account ? account.accountHolder : '',
    branch: account ? account.branch : '',
    isDefault: false,
  });
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState('');
  const set = (key: string, value: any) => setForm((current) => ({ ...current, [key]: value }));
  const identityChanged = !!account && account.sepayLinked && (form.bankCode !== account.bankCode || form.accountNumber.replace(/[\s.-]/g, '') !== account.accountNumber);

  const save = async () => {
    setError('');
    if (!form.bankCode) { setError('Chọn ngân hàng.'); return; }
    if (!/^[0-9A-Za-z]{6,19}$/.test(form.accountNumber.replace(/[\s.-]/g, ''))) { setError('Số tài khoản gồm 6–19 chữ số.'); return; }
    if (form.accountHolder.trim().length < 3) { setError('Nhập tên chủ tài khoản.'); return; }
    setBusy(true);
    try {
      const payload = { bankCode: form.bankCode, accountNumber: form.accountNumber, accountHolder: form.accountHolder, branch: form.branch };
      const next = account
        ? await patch<AccountsResponse>(BASE + '/' + encodeURIComponent(account.id), payload)
        : await post<AccountsResponse>(BASE, { ...payload, isDefault: form.isDefault });
      toast(account ? 'Đã cập nhật tài khoản' : 'Đã thêm tài khoản', 'ok');
      onSaved(next);
    } catch (saveError) {
      setError(errorMessage(saveError));
      setBusy(false);
    }
  };

  return (
    <Modal
      title={account ? 'Sửa tài khoản ngân hàng' : 'Thêm tài khoản ngân hàng'}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>Huỷ</button>
          <button type="button" className="btn" id="ba-save" onClick={save} disabled={busy}>{busy ? 'Đang lưu…' : 'Lưu'}</button>
        </>
      }
    >
      <div className="ba-form">
        <div className="field">
          <label htmlFor="ba-bank">Ngân hàng</label>
          <select className="input" id="ba-bank" value={form.bankCode} onChange={(e: any) => set('bankCode', e.target.value)}>
            <option value="">— Chọn ngân hàng —</option>
            {banks.map((b) => <option key={b.code} value={b.code}>{b.shortName + ' — ' + b.name}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="ba-number">Số tài khoản</label>
          <input className="input" id="ba-number" inputMode="numeric" autoComplete="off" maxLength={24} value={form.accountNumber} onChange={(e: any) => set('accountNumber', e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="ba-holder">Tên chủ tài khoản</label>
          <input className="input" id="ba-holder" maxLength={80} value={form.accountHolder} onChange={(e: any) => set('accountHolder', e.target.value)} placeholder="Như trên ngân hàng, ví dụ CONG TY TNHH ..." />
          <small className="tiny muted">Tự chuyển sang chữ in hoa không dấu như trên ngân hàng.</small>
        </div>
        <div className="field">
          <label htmlFor="ba-branch">Chi nhánh (không bắt buộc)</label>
          <input className="input" id="ba-branch" maxLength={120} value={form.branch} onChange={(e: any) => set('branch', e.target.value)} />
        </div>
        {!account ? (
          <label className="ba-check">
            <input type="checkbox" checked={form.isDefault} onChange={(e: any) => set('isDefault', e.target.checked)} />
            <span>Đặt làm tài khoản mặc định (dùng cho đơn chuyển khoản mới)</span>
          </label>
        ) : null}
        {identityChanged ? (
          <p className="ba-warn">Đổi ngân hàng / số tài khoản sẽ bỏ trạng thái "đã liên kết SePay" — cần cấu hình và xác nhận lại trên SePay.</p>
        ) : null}
        {error ? <p className="field-error" role="alert">{error}</p> : null}
      </div>
    </Modal>
  );
}

function AccountsTab({ data, setData }: { data: AccountsResponse; setData: (next: AccountsResponse) => void }) {
  const [editing, setEditing] = React.useState<BankAccount | null | 'new'>(null);
  const manage = data.canManageAccounts && canWrite('thanh-toan');
  const act = async (fn: () => Promise<AccountsResponse>, message: string) => {
    try { setData(await fn()); toast(message, 'ok'); } catch (actError) { toast(errorMessage(actError), 'err'); }
  };
  const label = (a: BankAccount) => a.bankName + ' · ' + a.accountNumber;
  const deactivate = async (a: BankAccount) => {
    const ok = await confirmDialog({
      title: 'Ngừng hoạt động tài khoản ' + label(a) + '?',
      message: (a.isDefault ? 'Đây là tài khoản mặc định — tài khoản hoạt động kế tiếp sẽ thành mặc định. ' : '')
        + 'Đơn mới sẽ không dùng tài khoản này. Đơn cũ giữ nguyên lịch sử; khách chưa thanh toán sẽ thấy tài khoản nhận tiền hiện hành.',
      confirmLabel: 'Ngừng hoạt động',
      tone: 'danger',
    });
    if (ok) act(() => post(BASE + '/' + encodeURIComponent(a.id) + '/deactivate', {}), 'Đã ngừng hoạt động tài khoản');
  };
  const remove = async (a: BankAccount) => {
    const ok = await confirmDialog({ title: 'Xoá tài khoản ' + label(a) + '?', message: 'Chỉ xoá được tài khoản chưa dùng cho đơn hàng / giao dịch nào.', confirmLabel: 'Xoá', tone: 'danger' });
    if (ok) act(() => del(BASE + '/' + encodeURIComponent(a.id)), 'Đã xoá tài khoản');
  };
  const move = (index: number, dir: -1 | 1) => {
    const ids = data.accounts.map((a) => a.id);
    const target = index + dir;
    if (target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target], ids[index]];
    act(() => post(BASE + '/reorder', { ids }), 'Đã đổi thứ tự hiển thị');
  };

  return (
    <>
      <div className="ba-toolbar">
        <p className="tiny muted" style={{ margin: 0 }}>
          Đơn chuyển khoản mới dùng <b>tài khoản mặc định</b> (nếu không có: tài khoản hoạt động đầu tiên theo thứ tự). Mỗi đơn lưu lại tài khoản đã dùng lúc đặt.
        </p>
        {manage ? <button type="button" className="btn btn-sm" id="ba-add" onClick={() => setEditing('new')}><Icon name="plus" size={15} /> Thêm tài khoản</button> : null}
      </div>
      {!data.canManageAccounts ? <p className="tiny muted">Bạn chỉ xem được danh sách — đổi tài khoản nhận tiền cần quyền Quản trị hệ thống.</p> : null}
      <div className="ba-list" id="ba-list">
        {data.accounts.map((a, index) => (
          <article key={a.id} className={'ba-card' + (a.isActive ? '' : ' is-off')} data-account={a.accountNumber}>
            <div className="ba-head">
              <div>
                <b className="ba-bank">{a.bankName}</b>
                <span className="tiny muted">{a.bankFullName}</span>
              </div>
              <div className="ba-chips">
                {a.isDefault ? <Chip tone="blue">Mặc định</Chip> : null}
                <Chip tone={a.isActive ? 'green' : 'grey'}>{a.isActive ? 'Đang hoạt động' : 'Ngừng hoạt động'}</Chip>
                <Chip tone={a.sepayLinked ? 'green' : 'amber'}>{a.sepayLinked ? 'Đã liên kết SePay' : 'Chưa liên kết SePay'}</Chip>
              </div>
            </div>
            <dl className="ba-fields">
              <div><dt>Số tài khoản</dt><dd><b>{a.accountNumber}</b> <button type="button" className="bt-copy" onClick={() => copyText(a.accountNumber, 'số tài khoản')}><Icon name="copy" size={13} /></button></dd></div>
              <div><dt>Chủ tài khoản</dt><dd>{a.accountHolder}</dd></div>
              <div><dt>Chi nhánh</dt><dd>{a.branch || '—'}</dd></div>
              <div><dt>Đã dùng</dt><dd>{a.usage.orders + ' đơn · ' + a.usage.txns + ' giao dịch'}</dd></div>
            </dl>
            <p className="tiny muted" style={{ margin: 0 }}>{'Cập nhật ' + formatDate(a.updatedAt, true) + (a.updatedBy ? ' bởi ' + a.updatedBy : '')}</p>
            {manage ? (
              <div className="ba-actions">
                <button type="button" className="btn btn-ghost btn-sm" aria-label="Lên trên" disabled={index === 0} onClick={() => move(index, -1)}><Icon name="arrow-up" size={14} /></button>
                <button type="button" className="btn btn-ghost btn-sm" aria-label="Xuống dưới" disabled={index === data.accounts.length - 1} onClick={() => move(index, 1)}><Icon name="arrow-down" size={14} /></button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(a)}>Sửa</button>
                {a.isActive && !a.isDefault ? (
                  <button type="button" className="btn btn-ghost btn-sm" data-default={a.accountNumber} onClick={() => act(() => post(BASE + '/' + encodeURIComponent(a.id) + '/default', {}), 'Đã đặt làm mặc định')}>Đặt mặc định</button>
                ) : null}
                {a.isActive ? (
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => deactivate(a)}>Ngừng hoạt động</button>
                ) : (
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => act(() => post(BASE + '/' + encodeURIComponent(a.id) + '/activate', {}), 'Đã bật tài khoản')}>Bật hoạt động</button>
                )}
                {!a.usage.orders && !a.usage.txns ? <button type="button" className="btn btn-ghost btn-sm ba-del" onClick={() => remove(a)}>Xoá</button> : null}
              </div>
            ) : null}
          </article>
        ))}
        {!data.accounts.length ? (
          <div className="card pad center tiny muted">Chưa có tài khoản nhận tiền. Khách chọn chuyển khoản sẽ chưa thấy mã VietQR cho đến khi bạn thêm tài khoản.</div>
        ) : null}
      </div>
      {editing ? (
        <AccountForm
          account={editing === 'new' ? null : editing}
          banks={data.banks}
          onClose={() => setEditing(null)}
          onSaved={(next) => { setData(next); setEditing(null); }}
        />
      ) : null}
    </>
  );
}

function AssignForm({ txn, onClose, onDone }: { txn: Txn; onClose: () => void; onDone: () => void }) {
  const [code, setCode] = React.useState(txn.orderCode);
  const [note, setNote] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState('');
  const save = async () => {
    setError('');
    if (!/^VC[A-Z0-9]{8}$/i.test(code.trim())) { setError('Nhập mã đơn hàng (VC + 8 ký tự).'); return; }
    if (note.trim().length < 5) { setError('Ghi chú lý do (tối thiểu 5 ký tự).'); return; }
    setBusy(true);
    try {
      const result = await post<{ ok: boolean; orderCode: string; amountMatches: boolean }>('/admin/bank-transactions/' + encodeURIComponent(txn.id) + '/resolve', { action: 'assign', orderCode: code.trim(), note });
      toast('Đã ghi nhận thanh toán cho đơn ' + result.orderCode + (result.amountMatches ? '' : ' (số tiền khác tổng đơn — kiểm tra lại)'), result.amountMatches ? 'ok' : 'err');
      onDone();
    } catch (saveError) {
      setError(errorMessage(saveError));
      setBusy(false);
    }
  };
  return (
    <Modal title={'Gắn giao dịch ' + money(txn.amount) + ' vào đơn hàng'} onClose={onClose} size="sm"
      footer={<><button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>Huỷ</button><button type="button" className="btn" id="tx-assign-save" onClick={save} disabled={busy}>Ghi nhận đã thanh toán</button></>}>
      <div className="ba-form">
        <p className="tiny" style={{ margin: 0 }}>{'Nội dung: ' + (txn.content || '—')}</p>
        <div className="field">
          <label htmlFor="tx-order">Mã đơn hàng</label>
          <input className="input" id="tx-order" value={code} onChange={(e: any) => setCode(e.target.value.toUpperCase())} placeholder="VC…" />
        </div>
        <div className="field">
          <label htmlFor="tx-note">Ghi chú (lý do gắn tay)</label>
          <input className="input" id="tx-note" maxLength={500} value={note} onChange={(e: any) => setNote(e.target.value)} placeholder="Ví dụ: khách ghi sai nội dung, đã gọi xác nhận" />
        </div>
        {error ? <p className="field-error" role="alert">{error}</p> : null}
      </div>
    </Modal>
  );
}

function TransactionsTab({ onChanged }: { onChanged: () => void }) {
  const [status, setStatus] = React.useState('review');
  const [rows, setRows] = React.useState<Txn[]>([]);
  const [page, setPage] = React.useState(1);
  const [hasMore, setHasMore] = React.useState(false);
  const [more, setMore] = React.useState(false);
  const [assign, setAssign] = React.useState<Txn | null>(null);
  const editable = canWrite('thanh-toan');
  const fetchPage = (p: number) => get<TxnResponse>('/admin/bank-transactions?page=' + p + (status ? '&status=' + status : ''));
  const { data, error, loading, reload } = useLoad<TxnResponse>(() => fetchPage(1), [status]);
  React.useEffect(() => { if (data) { setRows(data.transactions); setPage(1); setHasMore(data.hasMore); } }, [data]);

  const ignore = async (t: Txn) => {
    const note = await promptDialog({ title: 'Đánh dấu đã xử lý, không gắn đơn?', label: 'Lý do (ví dụ: tiền khác, đã hoàn lại cho người gửi)', required: true, maxLength: 500, confirmLabel: 'Lưu' });
    if (note === null) return;
    try {
      await post('/admin/bank-transactions/' + encodeURIComponent(t.id) + '/resolve', { action: 'ignore', note });
      toast('Đã cập nhật giao dịch', 'ok');
      reload();
      onChanged();
    } catch (actError) { toast(errorMessage(actError), 'err'); }
  };
  const loadMore = async () => {
    setMore(true);
    try { const next = page + 1; const r = await fetchPage(next); setRows((c) => [...c, ...r.transactions]); setPage(next); setHasMore(r.hasMore); } catch (e) { toast(errorMessage(e), 'err'); }
    setMore(false);
  };

  if (loading && !data) return <LoadingRow text="Đang tải giao dịch…" />;
  if (error || !data) return <PageError message={error || 'Vui lòng thử lại.'} />;
  const c = data.counts;
  return (
    <>
      <div className="cust-filters">
        <div className="adm-tabs" role="tablist" aria-label="Lọc giao dịch">
          {[['review', 'Cần xử lý'], ['matched', 'Đã khớp đơn'], ['resolved', 'Đã xử lý tay'], ['ignored', 'Bỏ qua'], ['', 'Tất cả']].map(([key, text]) => (
            <button key={key} type="button" className={status === key ? 'active' : ''} onClick={() => setStatus(key)}>{text + (key && c[key] ? ' (' + c[key] + ')' : '')}</button>
          ))}
        </div>
      </div>
      <section className="adm-panel adm-table-tight">
        <div className="tbl-wrap" style={{ border: 0, borderRadius: 0 }}>
          <table className="tbl" id="tx-table">
            <thead><tr><th>Thời gian</th><th>Tài khoản nhận</th><th>Số tiền</th><th>Nội dung</th><th>Đơn hàng</th><th>Trạng thái</th>{editable && status === 'review' ? <th /> : null}</tr></thead>
            <tbody>
              {rows.map((t) => {
                const [text, tone] = TXN_LABELS[t.status] || [t.status, 'grey'];
                return (
                  <tr key={t.id} data-txn={t.providerTxnId}>
                    <td className="tiny">{t.transactionAt ? formatDate(t.transactionAt, true) : '—'}<div className="muted">{'SePay #' + t.providerTxnId}</div></td>
                    <td className="tiny">{(t.bankName || t.gateway) + ' · ' + (t.accountNumber || '—')}{t.subAccount ? <div className="muted">{'TK ảo ' + t.subAccount}</div> : null}</td>
                    <td><b>{(t.transferType === 'in' ? '+' : '−') + money(t.amount)}</b>{t.referenceCode ? <div className="tiny muted">{t.referenceCode}</div> : null}</td>
                    <td className="tiny tx-content">{t.content || '—'}</td>
                    <td className="tiny">{t.orderCode ? <b>{t.orderCode}</b> : '—'}</td>
                    <td>
                      <Chip tone={tone}>{text}</Chip>
                      {t.reason ? <div className="tiny muted">{t.reason}</div> : null}
                      {t.resolveNote ? <div className="tiny muted">{t.resolveNote + (t.resolvedBy ? ' · ' + t.resolvedBy : '')}</div> : null}
                    </td>
                    {editable && status === 'review' ? (
                      <td>
                        <div className="ba-actions">
                          {t.transferType === 'in' ? <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAssign(t)}>Gắn đơn</button> : null}
                          <button type="button" className="btn btn-ghost btn-sm" onClick={() => ignore(t)}>Không gắn đơn</button>
                        </div>
                      </td>
                    ) : null}
                  </tr>
                );
              })}
              {!rows.length ? <EmptyRow colSpan={editable && status === 'review' ? 7 : 6} text={status === 'review' ? 'Không có giao dịch nào cần xử lý.' : 'Chưa có giao dịch.'} /> : null}
            </tbody>
          </table>
        </div>
        <Pager page={page} hasMore={hasMore} loading={more} onMore={loadMore} total={data.total} />
      </section>
      {assign ? <AssignForm txn={assign} onClose={() => setAssign(null)} onDone={() => { setAssign(null); reload(); onChanged(); }} /> : null}
    </>
  );
}

function SepayTab({ data, setData }: { data: AccountsResponse; setData: (next: AccountsResponse) => void }) {
  const s = data.sepay;
  const toggle = async (a: BankAccount, linked: boolean) => {
    const ok = await confirmDialog({
      title: (linked ? 'Xác nhận đã liên kết SePay cho ' : 'Bỏ liên kết SePay của ') + a.bankName + ' · ' + a.accountNumber + '?',
      message: linked
        ? 'Chỉ xác nhận khi tài khoản này ĐÃ được thêm và kích hoạt trên SePay Dashboard, và webhook đã chọn tài khoản này. Sau khi xác nhận, tiền về tài khoản kèm đúng mã đơn sẽ tự ghi nhận đơn đã thanh toán.'
        : 'Giao dịch về tài khoản này sẽ không tự ghi nhận nữa mà chuyển sang "Cần xử lý".',
      confirmLabel: linked ? 'Xác nhận đã liên kết' : 'Bỏ liên kết',
      tone: linked ? undefined : 'danger',
    });
    if (!ok) return;
    try {
      setData(await post<AccountsResponse>(BASE + '/' + encodeURIComponent(a.id) + '/sepay', { linked, confirm: linked }));
      toast(linked ? 'Đã xác nhận liên kết SePay' : 'Đã bỏ liên kết SePay', 'ok');
    } catch (actError) { toast(errorMessage(actError), 'err'); }
  };
  return (
    <div className="sp-wrap">
      <section className="adm-panel sp-panel">
        <h3>Trạng thái tích hợp</h3>
        <div className="sp-status">
          <Chip tone={s.configured ? 'green' : 'red'}>{s.configured ? 'Đã cấu hình khoá webhook' : 'Chưa cấu hình khoá webhook'}</Chip>
          <span className="tiny muted">{'Chứng thực: ' + s.authMethod}</span>
        </div>
        <div className="field">
          <label>Địa chỉ webhook (dán vào SePay)</label>
          <div className="sp-url"><code id="sp-webhook-url">{s.webhookUrl}</code><button type="button" className="bt-copy" onClick={() => copyText(s.webhookUrl, 'địa chỉ webhook')}><Icon name="copy" size={13} /> Sao chép</button></div>
        </div>
        <p className="tiny muted" style={{ margin: 0 }}>
          {'Khoá xác thực không lưu và không hiển thị trong trang quản trị. Khoá đặt ở biến môi trường máy chủ '}<code>{s.envName}</code>{' (Vercel → Settings → Environment Variables), rồi dán đúng khoá đó vào SePay.'}
        </p>
      </section>
      <section className="adm-panel sp-panel">
        <h3>Các bước liên kết một tài khoản</h3>
        <ol className="sp-steps">
          <li>Thêm tài khoản ở tab <b>Tài khoản ngân hàng</b> (trang này).</li>
          <li>Trên <b>SePay Dashboard</b>: thêm đúng tài khoản ngân hàng đó và hoàn tất kết nối với ngân hàng.</li>
          <li>Tạo webhook: sự kiện <b>Có tiền vào</b>, định dạng <b>JSON</b>, chứng thực <b>API Key</b>, chọn tài khoản này, dán địa chỉ webhook ở trên.</li>
          <li>Quay lại đây, Quản trị cấp cao bấm <b>Xác nhận đã liên kết</b> cho tài khoản.</li>
        </ol>
        <p className="tiny muted" style={{ margin: 0 }}>Thêm tài khoản trên website KHÔNG tự liên kết với SePay. Tiền về tài khoản chưa xác nhận liên kết sẽ nằm ở "Cần xử lý" để kế toán đối soát.</p>
      </section>
      <section className="adm-panel sp-panel">
        <h3>Tài khoản & liên kết SePay</h3>
        {!data.canManageSepay ? <p className="tiny muted">Chỉ Quản trị cấp cao được xác nhận / bỏ liên kết SePay.</p> : null}
        <ul className="sp-accounts">
          {data.accounts.map((a) => (
            <li key={a.id}>
              <span>
                <b>{a.bankName + ' · ' + a.accountNumber}</b>
                <small>{a.accountHolder + (a.isActive ? '' : ' · ngừng hoạt động')}</small>
                {a.sepayLinked ? <small>{'Xác nhận bởi ' + a.sepayLinkedBy + (a.sepayLinkedAt ? ' · ' + formatDate(a.sepayLinkedAt, true) : '')}</small> : null}
              </span>
              <span className="ba-chips">
                <Chip tone={a.sepayLinked ? 'green' : 'amber'}>{a.sepayLinked ? 'Đã liên kết' : 'Chưa liên kết'}</Chip>
                {data.canManageSepay ? (
                  <button type="button" className="btn btn-ghost btn-sm" data-sepay={a.accountNumber} onClick={() => toggle(a, !a.sepayLinked)}>
                    {a.sepayLinked ? 'Bỏ liên kết' : 'Xác nhận đã liên kết'}
                  </button>
                ) : null}
              </span>
            </li>
          ))}
          {!data.accounts.length ? <li className="tiny muted">Chưa có tài khoản.</li> : null}
        </ul>
      </section>
    </div>
  );
}

export function PaymentSettingsModule() {
  const [tab, setTab] = React.useState<'accounts' | 'txns' | 'sepay'>('accounts');
  const { data: loaded, error, loading, reload } = useLoad<AccountsResponse>(() => get<AccountsResponse>(BASE), []);
  const [data, setData] = React.useState<AccountsResponse | null>(null);
  React.useEffect(() => { if (loaded) setData(loaded); }, [loaded]);
  return (
    <>
      <ModuleHead title="Cài đặt thanh toán" sub="Tài khoản ngân hàng nhận tiền (hiển thị VietQR cho khách chọn chuyển khoản), giao dịch SePay gửi về và tích hợp SePay.">
        <div className="adm-tabs" role="tablist" aria-label="Cài đặt thanh toán">
          <button type="button" id="pay-tab-accounts" className={tab === 'accounts' ? 'active' : ''} onClick={() => setTab('accounts')}>Tài khoản ngân hàng</button>
          <button type="button" id="pay-tab-txns" className={tab === 'txns' ? 'active' : ''} onClick={() => setTab('txns')}>
            {'Giao dịch chuyển khoản' + (data && data.reviewCount ? ' (' + data.reviewCount + ' cần xử lý)' : '')}
          </button>
          <button type="button" id="pay-tab-sepay" className={tab === 'sepay' ? 'active' : ''} onClick={() => setTab('sepay')}>Tích hợp SePay</button>
        </div>
      </ModuleHead>
      {loading && !data ? <LoadingRow text="Đang tải…" /> : null}
      {error && !data ? <PageError message={error} /> : null}
      {data && tab === 'accounts' ? <AccountsTab data={data} setData={setData} /> : null}
      {data && tab === 'txns' ? <TransactionsTab onChanged={reload} /> : null}
      {data && tab === 'sepay' ? <SepayTab data={data} setData={setData} /> : null}
    </>
  );
}

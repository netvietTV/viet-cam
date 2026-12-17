// Trang Đăng ký mua hàng công nợ (/dang-ky-cong-no) — GĐ5.
// Website chỉ tiếp nhận hồ sơ; Việt Cam xét duyệt theo quy trình nội bộ. Trang không hứa hạn mức,
// không chấm điểm, không tự cấp công nợ. Gửi hồ sơ không đổi quyền gì của tài khoản.
// Lần tải đầu server dựng sẵn HTML cho Google (server/seo.js · creditPage).

import { Icon } from '../../components/icon.tsx';
import { CreditInsuranceHint, CreditInsuranceShowcase, shortVnd, useCreditInsurance } from '../../components/credit-insurance.tsx';
import { useStore } from '../../hooks/use-store.ts';
import { getSession, subscribeSession } from '../../features/auth/store.ts';
import { toast } from '../../features/toast/store.ts';
import { errorMessage } from '../../lib/api.ts';
import { BRAND, HOTLINE_HREF } from '../../lib/brand.ts';
import { formatDate } from '../../lib/format.ts';
import { money } from '../../lib/money.ts';
import { setSeo } from '../../lib/seo.ts';
import { fetchProfile } from '../../services/account.ts';
import {
  CREDIT_FILE_TYPES, CREDIT_MAX_FILE, CREDIT_MAX_FILES, OPEN_CREDIT, cancelCredit, downloadPrivateFile, fetchMyCredit, fileSizeText,
  removeCreditFile, resubmitCredit, submitCredit, uploadCreditFile,
} from '../../services/credit.ts';
import type { CreditApplication, CreditFile, CreditForm, CreditLedger, CreditProfile, MyCredit } from '../../services/credit.ts';
import type { PageProps } from '../../types/index.ts';

const PATH = '/dang-ky-cong-no';

const AUDIENCE = [
  { icon: 'package', title: 'Khách hàng sỉ', text: 'Bếp ăn, nhà hàng, cửa hàng nhập gạo thường xuyên.' },
  { icon: 'store', title: 'Đại lý', text: 'Điểm bán gạo Việt Cam tại địa phương.' },
  { icon: 'truck', title: 'Nhà phân phối', text: 'Phân phối gạo Việt Cam tới nhiều điểm bán.' },
  { icon: 'building-2', title: 'Doanh nghiệp', text: 'Doanh nghiệp, hộ kinh doanh có nhu cầu mua định kỳ.' },
];
const STEPS = [
  { title: 'Gửi hồ sơ trực tuyến', text: 'Điền thông tin doanh nghiệp, nhu cầu mua hàng và đính kèm tài liệu liên quan.' },
  { title: 'Việt Cam tiếp nhận', text: 'Hệ thống tạo mã hồ sơ; bộ phận phụ trách tiếp nhận và xem xét.' },
  { title: 'Xem xét, bổ sung nếu cần', text: 'Việt Cam có thể đề nghị bổ sung thông tin hoặc tài liệu ngay trong tài khoản.' },
  { title: 'Nhận kết quả', text: 'Kết quả, hạn mức và thời hạn thanh toán được duyệt hiển thị trong tài khoản của bạn.' },
];

const EMPTY: CreditForm = {
  businessName: '', taxCode: '', businessAddress: '', representative: '', contactName: '', phone: '', email: '', website: '',
  products: '', monthlyKg: '', monthlyValue: '', requestedLimit: '', requestedTermDays: '', note: '',
};
const digits = (s: string) => s.replace(/[^\d]/g, '');
const groupDigits = (s: string) => (digits(s) ? Number(digits(s)).toLocaleString('vi-VN') : '');
const TONE: Record<string, string> = {
  new: 'wait', pending: 'wait', reviewing: 'wait', needs_info: 'warn', approved: 'ok', rejected: 'off', cancelled: 'off',
};

function fromApplication(a: CreditApplication): CreditForm {
  return {
    businessName: a.businessName, taxCode: a.taxCode, businessAddress: a.businessAddress, representative: a.representative,
    contactName: a.contactName, phone: a.phone, email: a.email, website: a.website, products: a.products,
    monthlyKg: a.monthlyKg !== null ? String(a.monthlyKg) : '', monthlyValue: a.monthlyValue !== null ? groupDigits(String(a.monthlyValue)) : '',
    requestedLimit: groupDigits(String(a.requestedLimit)), requestedTermDays: String(a.requestedTermDays), note: a.note,
  };
}

const ORDER_STATUS_TEXT: Record<string, string> = { pending: 'Chờ Việt Cam xác nhận', confirmed: 'Đã xác nhận', shipping: 'Đang giao', completed: 'Hoàn thành' };

function ProfileCard({ profile, ledger }: { profile: CreditProfile; ledger: CreditLedger | null }) {
  const active = profile.status === 'active';
  return (
    <div className={'cr-profile ' + (active ? 'is-active' : 'is-paused')} id="cr-profile">
      <div className="cr-profile-head">
        <Icon name={active ? 'badge-check' : 'circle-pause'} size={22} />
        <div>
          <b>Chính sách mua hàng công nợ · {profile.statusLabel}</b>
          <small>{'Phê duyệt ngày ' + formatDate(profile.approvedAt)}</small>
        </div>
      </div>
      <div className="cr-profile-grid">
        <div><span>Hạn mức công nợ</span><b>{money(profile.creditLimit)}</b></div>
        <div><span>Thời hạn thanh toán</span><b>{profile.termDays + ' ngày'}</b></div>
        {ledger ? <div><span>Đang sử dụng</span><b id="cr-used">{money(ledger.used)}</b></div> : null}
        {ledger ? <div><span>Hạn mức còn lại</span><b id="cr-available">{money(ledger.available)}</b></div> : null}
      </div>
      {profile.insuranceEligible ? <ProfileInsurance /> : null}
      {!active && profile.statusNote ? <p className="cr-warn">{'Lý do tạm ngưng: ' + profile.statusNote}</p> : null}
      {ledger && ledger.overdueCount > 0 ? (
        <p className="cr-warn" id="cr-overdue" role="alert">
          {'Bạn có ' + ledger.overdueCount + ' khoản công nợ quá hạn, tổng ' + money(ledger.overdue)
            + '. Đơn hàng công nợ mới tạm thời không đặt được — vui lòng thanh toán khoản quá hạn để tiếp tục.'}
        </p>
      ) : null}
      {active && ledger && ledger.overdueCount === 0 ? (
        <p className="tiny muted">
          Khi đặt hàng, chọn <b>Mua hàng công nợ</b> ở bước thanh toán. Công nợ được ghi nhận khi Việt Cam xác nhận đơn; hạn thanh toán tính từ ngày xác nhận.
        </p>
      ) : null}
      {ledger ? <LedgerList ledger={ledger} /> : null}
    </div>
  );
}

/** Hạn mức đã duyệt đạt ngưỡng → khách được hưởng quyền lợi bảo hiểm (Việt Cam làm thủ tục). */
function ProfileInsurance() {
  const ins = useCreditInsurance();
  if (!ins) return null;
  return (
    <div className="cri-owned" id="cr-profile-insurance">
      <Icon name="shield-check" size={22} />
      <div>
        <b>{'Bạn được hưởng quyền lợi ' + (ins.programName || 'bảo hiểm') + ' · ' + (ins.insurer || '') + ' lên đến ' + shortVnd(ins.topAmount)}</b>
        <small>Việt Cam sẽ liên hệ hướng dẫn thủ tục và cấp giấy chứng nhận cho bạn.</small>
      </div>
    </div>
  );
}

/** Các khoản công nợ (đơn đã xác nhận) + đơn công nợ đang chờ xác nhận. */
function LedgerList({ ledger }: { ledger: CreditLedger }) {
  if (!ledger.receivables.length && !ledger.pendingOrders.length) {
    return <p className="tiny muted" id="cr-ledger-empty">Chưa có đơn hàng công nợ.</p>;
  }
  return (
    <div className="cr-ledger" id="cr-ledger">
      <b>Sổ công nợ</b>
      {ledger.pendingOrders.map((o) => (
        <a className="cr-led-row is-pending" key={o.code} href={'/don-hang/' + encodeURIComponent(o.code)}>
          <span className="cr-led-main">
            <b>{'Đơn ' + o.code}</b>
            <small>{(ORDER_STATUS_TEXT[o.status] || o.status) + ' · đặt ' + formatDate(o.createdAt)}</small>
          </span>
          <span className="cr-led-amt"><b>{money(o.total)}</b><small>Chưa ghi công nợ</small></span>
        </a>
      ))}
      {ledger.receivables.map((r) => (
        <a className={'cr-led-row' + (r.overdue ? ' is-overdue' : r.status === 'paid' ? ' is-paid' : '')} key={r.id} href={'/don-hang/' + encodeURIComponent(r.orderCode)}>
          <span className="cr-led-main">
            <b>{'Đơn ' + r.orderCode}</b>
            <small>
              {r.status === 'paid'
                ? 'Đã thanh toán đủ'
                : (r.overdue ? 'Quá hạn ' + r.overdueDays + ' ngày · ' : '') + 'Hạn thanh toán ' + formatDate(r.dueAt)}
            </small>
            {r.payments.length ? (
              <small>{'Đã trả ' + money(r.paidAmount) + ' (' + r.payments.length + ' lần, gần nhất ' + formatDate(r.payments[r.payments.length - 1].paidAt) + ')'}</small>
            ) : null}
          </span>
          <span className="cr-led-amt">
            <b>{r.status === 'paid' ? money(r.amount) : money(r.remaining)}</b>
            <small>{r.status === 'paid' ? 'Giá trị đơn' : r.paidAmount ? 'Còn nợ / ' + money(r.amount) : 'Còn nợ'}</small>
          </span>
        </a>
      ))}
    </div>
  );
}

function StatusCard({ app, onCancel, busy }: { app: CreditApplication; onCancel: () => void; busy: boolean }) {
  const open = OPEN_CREDIT.includes(app.status);
  return (
    <div className={'pa-status pa-status-' + TONE[app.status]} role="status" id="cr-status">
      <div className="pa-status-head">
        <Icon name={app.status === 'approved' ? 'badge-check' : app.status === 'needs_info' ? 'file-warning' : open ? 'hourglass' : 'circle-alert'} size={22} />
        <div>
          <b>{'Hồ sơ ' + app.code + ' · ' + app.statusLabel}</b>
          <small>{app.businessName + ' · gửi ngày ' + formatDate(app.submittedAt)}{app.reviewedAt ? ' · cập nhật ' + formatDate(app.reviewedAt) : ''}</small>
        </div>
      </div>
      <div className="cr-req">
        <span>{'Đề nghị: hạn mức ' + money(app.requestedLimit) + ' · thanh toán trong ' + app.requestedTermDays + ' ngày'}</span>
        {app.status === 'approved' && app.approvedLimit ? <b>{'Được duyệt: ' + money(app.approvedLimit) + ' · ' + app.approvedTermDays + ' ngày'}</b> : null}
      </div>
      {app.files.length ? (
        <p className="tiny muted">{'Tài liệu đã gửi: ' + app.files.map((f) => f.name).join(', ')}</p>
      ) : null}
      {app.status === 'needs_info' ? <p className="cr-warn"><b>Việt Cam đề nghị bổ sung:</b> {app.reviewNote}</p>
        : app.reviewNote && !open ? <p className="pa-review"><b>Phản hồi từ Việt Cam:</b> {app.reviewNote}</p> : null}
      {open && app.status !== 'needs_info' ? <p>Việt Cam đang xử lý hồ sơ và sẽ liên hệ qua số {app.phone}. Kết quả hiển thị tại đây và trong tài khoản.</p> : null}
      {open ? (
        <button type="button" className="btn btn-outline btn-sm" onClick={onCancel} disabled={busy}>{busy ? 'Đang rút…' : 'Rút hồ sơ'}</button>
      ) : null}
    </div>
  );
}

interface Uploading { key: string; name: string; progress: number }

function FileBox({ files, setFiles }: { files: CreditFile[]; setFiles: (next: CreditFile[]) => void }) {
  const [uploading, setUploading] = React.useState<Uploading[]>([]);
  const [error, setError] = React.useState('');
  const inputRef = React.useRef<HTMLInputElement | null>(null);
  const filesRef = React.useRef(files);
  filesRef.current = files;

  const pick = async (event: any) => {
    const chosen: File[] = Array.from(event.target.files || []);
    event.target.value = '';
    setError('');
    const room = CREDIT_MAX_FILES - filesRef.current.length - uploading.length;
    if (chosen.length > room) { setError('Tối đa ' + CREDIT_MAX_FILES + ' tệp mỗi hồ sơ.'); return; }
    for (const file of chosen) {
      const type = file.type === 'image/jpg' ? 'image/jpeg' : file.type;
      if (!CREDIT_FILE_TYPES.includes(type)) { setError('"' + file.name + '": chỉ nhận PDF, JPG hoặc PNG.'); continue; }
      if (file.size > CREDIT_MAX_FILE) { setError('"' + file.name + '" vượt quá 10MB.'); continue; }
      const key = Math.random().toString(36).slice(2);
      setUploading((list) => [...list, { key, name: file.name, progress: 0 }]);
      try {
        const done = await uploadCreditFile(file, (ratio) => setUploading((list) => list.map((u) => (u.key === key ? { ...u, progress: ratio } : u))));
        setFiles([...filesRef.current, done]);
      } catch (uploadError) {
        setError('"' + file.name + '": ' + errorMessage(uploadError));
      }
      setUploading((list) => list.filter((u) => u.key !== key));
    }
  };

  const remove = async (file: CreditFile) => {
    try {
      await removeCreditFile(file.id);
      setFiles(filesRef.current.filter((f) => f.id !== file.id));
    } catch (removeError) {
      setError(errorMessage(removeError));
    }
  };

  return (
    <div className="cr-files">
      {files.length || uploading.length ? (
        <ul className="cr-file-list" id="cr-file-list">
          {files.map((f) => (
            <li key={f.id}>
              <Icon name={f.contentType === 'application/pdf' ? 'file-text' : 'file-image'} size={18} />
              <button type="button" className="cr-file-name" onClick={() => downloadPrivateFile('/credit-files/' + encodeURIComponent(f.id), f.name).catch((e) => toast(errorMessage(e), 'err'))}>{f.name}</button>
              <small>{fileSizeText(f.size)}</small>
              <button type="button" className="cr-file-x" aria-label={'Gỡ ' + f.name} onClick={() => remove(f)}><Icon name="x" size={15} /></button>
            </li>
          ))}
          {uploading.map((u) => (
            <li key={u.key} className="is-uploading">
              <Icon name="loader" size={18} />
              <span className="cr-file-name">{u.name}</span>
              <span className="cr-bar"><i style={{ width: Math.round(u.progress * 100) + '%' }} /></span>
            </li>
          ))}
        </ul>
      ) : null}
      {files.length + uploading.length < CREDIT_MAX_FILES ? (
        <label className="cr-drop">
          <input ref={inputRef} type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" multiple onChange={pick} id="cr-file-input" />
          <Icon name="upload" size={18} />
          <span><b>Chọn tệp đính kèm</b><small>PDF, JPG, PNG · tối đa 10MB/tệp · tối đa {CREDIT_MAX_FILES} tệp</small></span>
        </label>
      ) : null}
      {error ? <p className="field-error" role="alert">{error}</p> : null}
    </div>
  );
}

function ApplicationForm({ initial, initialFiles, resubmitId, onDone }: {
  initial: CreditForm; initialFiles: CreditFile[]; resubmitId?: string; onDone: (data: MyCredit | null) => void;
}) {
  const [form, setForm] = React.useState<CreditForm>(initial);
  const [files, setFiles] = React.useState<CreditFile[]>(initialFiles);
  const [consent, setConsent] = React.useState(false);
  const [error, setError] = React.useState('');
  const [saving, setSaving] = React.useState(false);
  const field = (key: keyof CreditForm, money = false) => ({
    value: form[key],
    onChange: (e: any) => setForm({ ...form, [key]: money ? groupDigits(e.target.value) : e.target.value }),
  });

  const submit = async (event: Event) => {
    event.preventDefault();
    setError('');
    if (!consent) { setError('Vui lòng tick xác nhận thông tin chính xác và đồng ý chính sách xử lý dữ liệu.'); return; }
    setSaving(true);
    const payload: CreditForm = { ...form, monthlyValue: digits(form.monthlyValue), requestedLimit: digits(form.requestedLimit) };
    try {
      if (resubmitId) {
        const data = await resubmitCredit(resubmitId, payload, files.map((f) => f.id), consent);
        toast('Đã gửi thông tin bổ sung', 'ok');
        onDone(data);
      } else {
        const res = await submitCredit(payload, files.map((f) => f.id), consent);
        toast('Đã gửi hồ sơ ' + res.application.code, 'ok');
        onDone(null);
      }
    } catch (submitError) {
      setError(errorMessage(submitError));
      setSaving(false);
    }
  };

  return (
    <form className="card pad acc-form pa-form qt-form cr-form" onSubmit={submit} noValidate aria-labelledby="cr-form-h">
      <h2 id="cr-form-h">{resubmitId ? 'Bổ sung hồ sơ công nợ' : 'Hồ sơ đăng ký mua hàng công nợ'}</h2>

      <fieldset className="qt-fs">
        <legend>1. Thông tin doanh nghiệp</legend>
        <div className="grid-2">
          <div className="field">
            <label htmlFor="cr-name">Tên doanh nghiệp / hộ kinh doanh *</label>
            <input className="input" id="cr-name" autoComplete="organization" maxLength={200} required {...field('businessName')} />
          </div>
          <div className="field">
            <label htmlFor="cr-tax">Mã số thuế *</label>
            <input className="input" id="cr-tax" inputMode="numeric" maxLength={14} required {...field('taxCode')} />
          </div>
        </div>
        <div className="field">
          <label htmlFor="cr-addr">Địa chỉ đăng ký kinh doanh *</label>
          <input className="input" id="cr-addr" autoComplete="street-address" maxLength={300} required {...field('businessAddress')} />
        </div>
        <div className="grid-2">
          <div className="field">
            <label htmlFor="cr-rep">Người đại diện *</label>
            <input className="input" id="cr-rep" maxLength={100} required {...field('representative')} />
          </div>
          <div className="field">
            <label htmlFor="cr-contact">Người liên hệ *</label>
            <input className="input" id="cr-contact" autoComplete="name" maxLength={100} required {...field('contactName')} />
          </div>
          <div className="field">
            <label htmlFor="cr-phone">Số điện thoại *</label>
            <input className="input" id="cr-phone" type="tel" inputMode="tel" autoComplete="tel" maxLength={15} required {...field('phone')} />
          </div>
          <div className="field">
            <label htmlFor="cr-email">Email *</label>
            <input className="input" id="cr-email" type="email" autoComplete="email" maxLength={160} required {...field('email')} />
          </div>
        </div>
        <div className="field">
          <label htmlFor="cr-web">Website</label>
          <input className="input" id="cr-web" inputMode="url" maxLength={200} placeholder="Nếu có" {...field('website')} />
        </div>
      </fieldset>

      <fieldset className="qt-fs">
        <legend>2. Nhu cầu mua hàng</legend>
        <div className="field">
          <label htmlFor="cr-products">Sản phẩm dự kiến nhập *</label>
          <textarea className="input" id="cr-products" rows={2} maxLength={1500} required placeholder="Loại gạo, quy cách túi…" {...field('products')} />
        </div>
        <div className="grid-2">
          <div className="field">
            <label htmlFor="cr-kg">Sản lượng dự kiến (kg / tháng)</label>
            <input className="input" id="cr-kg" inputMode="numeric" {...field('monthlyKg')} />
          </div>
          <div className="field">
            <label htmlFor="cr-value">Giá trị mua dự kiến (₫ / tháng)</label>
            <input className="input" id="cr-value" inputMode="numeric" {...field('monthlyValue', true)} />
          </div>
          <div className="field">
            <label htmlFor="cr-limit">Hạn mức công nợ mong muốn (₫) *</label>
            <input className="input" id="cr-limit" inputMode="numeric" required {...field('requestedLimit', true)} />
            <CreditInsuranceHint limit={Number(digits(form.requestedLimit)) || 0} />
          </div>
          <div className="field">
            <label htmlFor="cr-term">Thời hạn thanh toán mong muốn (ngày) *</label>
            <input className="input" id="cr-term" type="number" min={1} max={365} step={1} inputMode="numeric" required {...field('requestedTermDays')} />
          </div>
        </div>
        <div className="field">
          <label htmlFor="cr-note">Ghi chú bổ sung</label>
          <textarea className="input" id="cr-note" rows={2} maxLength={2000} {...field('note')} />
        </div>
      </fieldset>

      <fieldset className="qt-fs">
        <legend>3. Tài liệu đính kèm</legend>
        <p className="tiny muted" style={{ margin: 0 }}>Đính kèm tài liệu liên quan (nếu có). Việt Cam sẽ đề nghị bổ sung nếu cần thêm tài liệu khác. Tài liệu chỉ người có thẩm quyền của Việt Cam được xem.</p>
        <FileBox files={files} setFiles={setFiles} />
      </fieldset>

      <label className="acc-check cr-consent">
        <input type="checkbox" id="cr-consent" checked={consent} onChange={(e: any) => setConsent(e.target.checked)} />
        <span>Tôi xác nhận thông tin cung cấp là chính xác và đồng ý với <a href="/chinh-sach-bao-mat" target="_blank" rel="noopener">chính sách xử lý dữ liệu</a> của Việt Cam.</span>
      </label>
      {error ? <p className="field-error" role="alert">{error}</p> : null}
      <div className="acc-form-foot">
        <small className="muted">Gửi hồ sơ không có nghĩa là được cấp công nợ. Kết quả do Việt Cam xét duyệt.</small>
        <button className="btn" type="submit" id="cr-submit" disabled={saving}>{saving ? 'Đang gửi…' : resubmitId ? 'Gửi bổ sung' : 'Gửi hồ sơ'}</button>
      </div>
    </form>
  );
}

function CreditArea() {
  const session = useStore(subscribeSession, getSession);
  const user = session.user;
  const [data, setData] = React.useState<MyCredit | null>(null);
  const [initial, setInitial] = React.useState<CreditForm | null>(null);
  const [error, setError] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [showForm, setShowForm] = React.useState(false);

  const load = React.useCallback(() => {
    Promise.all([fetchMyCredit(), fetchProfile().catch(() => null)])
      .then(([mine, profile]) => {
        setData(mine);
        const base = { ...EMPTY };
        const last = mine.applications[0];
        if (last) Object.assign(base, fromApplication(last));
        else if (profile) {
          const p = profile.profile;
          base.businessName = p.companyName || '';
          base.taxCode = p.taxCode || '';
          base.contactName = p.name || '';
          base.phone = p.phone || '';
          base.email = p.email || '';
          const addr = profile.addresses.find((a) => a.isDefault);
          if (addr) base.businessAddress = addr.fullText;
        }
        setInitial(base);
      })
      .catch((loadError) => setError(errorMessage(loadError)));
  }, []);

  React.useEffect(() => { if (user) load(); }, [user && user.id]);

  if (!session.loaded) return <div className="card pad pa-cta"><div className="spinner" /></div>;
  if (!user) {
    return (
      <div className="card pad pa-cta">
        <Icon name="lock-keyhole" size={28} />
        <h2>Đăng nhập để gửi hồ sơ</h2>
        <p>Hồ sơ được gắn với tài khoản Việt Cam để bạn theo dõi kết quả xét duyệt và bổ sung tài liệu khi cần.</p>
        <div className="dl-actions">
          <a className="btn" href={'/dang-nhap?next=' + encodeURIComponent(PATH)}>Đăng nhập</a>
          <a className="btn btn-outline" href={'/dang-ky?next=' + encodeURIComponent(PATH)}>Tạo tài khoản</a>
        </div>
      </div>
    );
  }
  if (error) return <div className="card pad pa-cta"><p className="field-error">{error}</p></div>;
  if (!data || !initial) return <div className="card pad pa-cta"><div className="spinner" /></div>;

  const latest = data.applications[0];
  const open = data.applications.find((a) => OPEN_CREDIT.includes(a.status));
  const cancel = async () => {
    if (!open) return;
    setBusy(true);
    try { setData(await cancelCredit(open.id)); toast('Đã rút hồ sơ ' + open.code, ''); } catch (e) { toast(errorMessage(e), 'err'); }
    setBusy(false);
  };
  const done = (next: MyCredit | null) => {
    setShowForm(false);
    if (next) setData(next);
    else load();
    window.scrollTo({ top: (document.getElementById('cr-area') as HTMLElement).offsetTop - 120, behavior: 'smooth' });
  };

  const needsInfo = open && open.status === 'needs_info';
  const formVisible = !open && (showForm || !data.profile);
  return (
    <div className="pa-apply" id="cr-area">
      {data.profile ? <ProfileCard profile={data.profile} ledger={data.ledger} /> : null}
      {latest ? <StatusCard app={open || latest} onCancel={cancel} busy={busy} /> : null}
      {needsInfo && open ? <ApplicationForm initial={fromApplication(open)} initialFiles={open.files} resubmitId={open.id} onDone={done} /> : null}
      {!open && data.profile && !showForm ? (
        <button type="button" className="btn btn-outline" onClick={() => setShowForm(true)}>Gửi hồ sơ đề nghị điều chỉnh</button>
      ) : null}
      {formVisible ? <ApplicationForm initial={initial} initialFiles={[]} onDone={done} /> : null}
    </div>
  );
}

export default function CreditPage(_props: PageProps) {
  React.useEffect(() => {
    setSeo({
      title: 'Đăng ký mua hàng công nợ | Việt Cam',
      description: 'Đăng ký mua gạo Việt Cam theo hình thức công nợ dành cho khách sỉ, đại lý, nhà phân phối và doanh nghiệp. Gửi hồ sơ trực tuyến, theo dõi kết quả xét duyệt trong tài khoản.',
      image: '/images/banner-cong-no.jpg',
      path: PATH,
    });
  }, []);

  return (
    <div className="ip pa-page">
      <header className="ip-hero ip-hero-dai-ly dl-art dl-art-credit">
        <img className="ip-hero-img" src="/images/banner-cong-no.jpg" alt="Mua gạo Việt Cam theo hình thức công nợ" width={2400} height={760} fetchPriority="high" />
        <div className="ip-hero-shade" />
        <div className="container ip-hero-inner">
          <nav className="ip-crumbs" aria-label="Breadcrumb">
            <a href="/">Trang chủ</a>
            <Icon name="chevron-right" size={13} />
            <a href="/dai-ly">Đại lý</a>
            <Icon name="chevron-right" size={13} />
            <span aria-current="page">Đăng ký mua hàng công nợ</span>
          </nav>
          <span className="ip-kicker">Dành cho khách sỉ · Đại lý · Doanh nghiệp</span>
          <h1>Đăng ký mua hàng công nợ</h1>
          <p className="ip-lead">
            Gửi hồ sơ đăng ký mua gạo Việt Cam theo hình thức công nợ. Việt Cam xét duyệt theo quy trình nội bộ và thông báo kết quả, hạn mức, thời hạn thanh toán ngay trong tài khoản của bạn.
          </p>
        </div>
      </header>

      <div className="container pa-body">
        <CreditInsuranceShowcase />

        <section aria-labelledby="cr-aud-h">
          <h2 id="cr-aud-h" className="pa-h2">Đối tượng đăng ký</h2>
          <div className="pa-type-grid cr-aud-grid">
            {AUDIENCE.map((a) => (
              <article key={a.title} className="pa-type-card">
                <Icon name={a.icon} size={26} />
                <h3>{a.title}</h3>
                <p>{a.text}</p>
              </article>
            ))}
          </div>
        </section>

        <section aria-labelledby="cr-steps-h">
          <h2 id="cr-steps-h" className="pa-h2">Quy trình xét duyệt</h2>
          <ol className="pa-steps">
            {STEPS.map((step, i) => (
              <li key={step.title}>
                <span className="pa-step-num">{i + 1}</span>
                <div><h3>{step.title}</h3><p>{step.text}</p></div>
              </li>
            ))}
          </ol>
        </section>

        <section className="pa-grid" aria-label="Gửi hồ sơ công nợ">
          <CreditArea />
          <aside className="pa-aside">
            <div className="card pad">
              <h2 className="pa-h3">Lưu ý</h2>
              <ul className="pa-notes">
                <li>Mỗi tài khoản có một hồ sơ đang xét duyệt tại một thời điểm.</li>
                <li>Chỉ sau khi được phê duyệt, tài khoản mới được mua hàng theo công nợ.</li>
                <li>Hạn mức và thời hạn thanh toán do Việt Cam xét duyệt, có thể khác với đề nghị.</li>
                <li>Đăng ký công nợ không thay thế đăng ký đại lý / nhà phân phối.</li>
              </ul>
              <a className="pa-link" href="/dang-ky-dai-ly">Đăng ký đại lý, nhà phân phối →</a>
            </div>
            <div className="card pad">
              <h2 className="pa-h3">Cần tư vấn?</h2>
              <p>Liên hệ bộ phận kinh doanh Việt Cam để được hướng dẫn về hồ sơ.</p>
              <a className="btn btn-block" href={HOTLINE_HREF}><Icon name="phone" size={15} /> {'Gọi ' + BRAND.hotline}</a>
            </div>
          </aside>
        </section>
      </div>
    </div>
  );
}

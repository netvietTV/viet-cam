// Phân hệ "Đăng ký bảo hiểm" — thay cho 3 mục cũ (Chương trình / QR & suất / Phí bảo hiểm).
// Khách mua hàng → điền thông tin người được bảo hiểm ngay lúc đặt (hoặc bổ sung ở trang đơn hàng / QR bao bì).
// Ở đây admin xem đủ các ô của Giấy chứng nhận Bảo Minh, sửa khi khách báo nhầm, tải Giấy chứng nhận (Word)
// từng người và xuất danh sách (CSV mở bằng Excel) để gửi Bảo Minh.

import { INSURER_NAMES, MIC_ENABLED } from '../../lib/insurance-rule.js';
import { Icon } from '../../components/icon.tsx';
import { LoadingRow } from '../../components/loading-row.tsx';
import { PageError } from '../../components/page-error.tsx';
import { InsuredFields, checkInsured, insuredPayload, type InsuredInput } from '../../components/insured-form.tsx';
import { useLoad } from '../../hooks/use-load.ts';
import { downloadPoliciesCsv, fetchPolicies, fetchPolicyCertificate, fetchPolicyProof, reviewPolicy, updatePolicy } from '../../services/admin.ts';
import { toast } from '../../features/toast/store.ts';
import { errorMessage } from '../../lib/api.ts';
import { bmRelationText, downloadBmWord, type BmCertificateData } from '../../lib/bao-minh-word.ts';
import { fillStoredApplicationDocx } from '../../lib/bao-minh-application.ts';
import { saveBlob } from '../../lib/docx-fill.ts';
import { CertificateDocument } from '../../components/bao-minh-certificate-doc.tsx';
import { formatDate } from '../../lib/format.ts';
import { STATUS_MAP } from '../../constants/index.ts';
import { Chip, EmptyRow, Kpi, Modal, ModuleHead, Pager, SearchBox, confirmDialog, promptDialog } from './ui.tsx';
import type { InsurancePolicy, PoliciesResponse, StoredApplication } from '../../types/admin.ts';

const STATUS_TABS: [string, string][] = [
  ['', 'Tất cả'],
  ['review', 'Chờ duyệt (QR bao bì)'],
  ['issued', 'Chờ hiệu lực'],
  ['activated', 'Đang hiệu lực'],
  ['expired', 'Hết hạn'],
  ['cancelled', 'Đã huỷ'],
];

const INFO_TABS: [string, string][] = [
  ['', 'Mọi hồ sơ'],
  ['done', 'Đã điền thông tin'],
  ['missing', 'Chưa điền thông tin'],
];

/** Trạng thái hiển thị: suất 'activated' đã quá hạn tính là hết hạn. */
function statusOf(p: InsurancePolicy): { label: string; tone: string } {
  if (p.lapsed) return { label: 'Quá hạn đăng ký', tone: 'grey' };
  if (p.status === 'activated' && p.expiresAt && p.expiresAt * 1000 <= Date.now()) return { label: 'Hết hạn', tone: 'grey' };
  if (p.status === 'activated') return { label: 'Đang hiệu lực', tone: 'green' };
  if (p.status === 'issued' && p.source === 'packaging') return { label: 'Chờ duyệt', tone: 'amber' };
  if (p.status === 'issued') return p.hasInfo ? { label: 'Chờ xác nhận đơn', tone: 'blue' } : { label: 'Chưa đăng ký', tone: 'amber' };
  if (p.status === 'expired') return { label: 'Hết hạn', tone: 'grey' };
  if (p.status === 'cancelled' && p.reviewNote) return { label: 'Không duyệt', tone: 'red' };
  if (p.status === 'cancelled') return { label: 'Đã huỷ', tone: 'red' };
  return { label: p.status, tone: 'grey' };
}

const orderLabel = (s: string): string => (STATUS_MAP[s] ? STATUS_MAP[s].label : s);

function dobText(iso?: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
  return m ? m[3] + '/' + m[2] + '/' + m[1] : '';
}

async function downloadWordFor(code: string): Promise<void> {
  try {
    const { certificate } = await fetchPolicyCertificate(code);
    await downloadBmWord(certificate);
  } catch (e) {
    toast(errorMessage(e), 'err');
  }
}

/**
 * Xem Giấy chứng nhận ngay trong admin (toàn màn hình) — cùng bản trình bày với trang của khách.
 * In: chỉ in phần giấy (class adm-print-gcn trên body, xem styles/admin.css).
 */
function CertificateViewer({ code, onClose }: { code: string; onClose: () => void }) {
  const [cert, setCert] = React.useState<(BmCertificateData & { status: string }) | null>(null);
  const [error, setError] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => {
    let alive = true;
    fetchPolicyCertificate(code)
      .then((r) => { if (alive) setCert(r.certificate); })
      .catch((e) => { if (alive) setError(errorMessage(e)); });
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    document.body.classList.add('adm-lock');
    return () => { alive = false; document.removeEventListener('keydown', onKey); document.body.classList.remove('adm-lock'); };
  }, [code]);
  const print = () => {
    document.body.classList.add('adm-print-gcn');
    const done = () => { document.body.classList.remove('adm-print-gcn'); window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    window.print();
  };
  const word = async () => {
    if (!cert) return;
    setBusy(true);
    try { await downloadBmWord(cert); } catch (e) { toast(errorMessage(e), 'err'); }
    setBusy(false);
  };
  return ReactDOM.createPortal(
    <div className="adm-gcn-overlay" role="dialog" aria-modal="true" aria-label={'Giấy chứng nhận ' + code}>
      <div className="gcn-wrap">
        <div className="gcn-bar no-print">
          <button type="button" className="btn btn-ghost" onClick={onClose}><Icon name="arrow-left" size={16} /> Đóng</button>
          {cert ? (
            <span className="gcn-actions">
              <button type="button" className="btn btn-ghost" id="adm-gcn-word" disabled={busy} onClick={word}>
                <Icon name="file-text" size={16} /> {busy ? 'Đang tạo…' : 'Tải file Word'}
              </button>
              <button type="button" className="btn" id="adm-gcn-print" onClick={print}><Icon name="printer" size={16} /> In / Lưu PDF</button>
            </span>
          ) : null}
        </div>
        {error ? <section className="card pad">{error}</section> : null}
        {!cert && !error ? <LoadingRow text="Đang tải giấy chứng nhận…" /> : null}
        {cert && cert.status === 'expired' ? <p className="gcn-flag no-print">{'Suất này đã hết thời hạn bảo hiểm (' + formatDate(cert.endAt) + ').'}</p> : null}
        {cert && cert.status === 'issued' ? <p className="gcn-flag no-print">Suất chưa có hiệu lực — thời hạn tính từ khi khách đăng ký xong và đơn đã được xác nhận.</p> : null}
        {cert ? <CertificateDocument cert={cert} /> : null}
      </div>
    </div>,
    document.body,
  );
}

function Info({ label, value }: { label: string; value?: any }) {
  return (
    <div className="adm-insreg-info">
      <span>{label}</span>
      <b>{value || '—'}</b>
    </div>
  );
}

/**
 * Suất từ QR bao bì: ảnh túi gạo / hoá đơn khách gửi + nơi mua + dấu hiệu nghi vấn; duyệt hoặc từ chối.
 * Bao bì dùng chung một mã QR nên đây là chốt chặn một túi gạo đăng ký cho nhiều người.
 */
const insurerName = (p: InsurancePolicy) => (INSURER_NAMES as Record<string, string>)[p.insurer || ''] || 'Chưa chọn bảo hiểm';

function PolicyPhoto({ code, second }: { code: string; second?: boolean }) {
  const [src, setSrc] = React.useState('');
  const [failed, setFailed] = React.useState('');
  React.useEffect(() => {
    let alive = true;
    let url = '';
    fetchPolicyProof(code, second)
      .then((u) => { url = u; if (alive) setSrc(u); else URL.revokeObjectURL(u); })
      .catch((e) => { if (alive) setFailed(errorMessage(e)); });
    return () => { alive = false; if (url) URL.revokeObjectURL(url); };
  }, [code, second]);
  return src ? (
    <a href={src} target="_blank" rel="noopener" title="Mở ảnh cỡ lớn"><img src={src} alt={'Ảnh số seri ' + (second ? 'túi 2 ' : '') + 'suất ' + code} /></a>
  ) : <span className="adm-insreg-noimg">{failed || 'Đang tải ảnh…'}</span>;
}

function dmyText(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
  return m ? m[3] + '/' + m[2] + '/' + m[1] : '';
}

/** Bản yêu cầu bảo hiểm đã lưu → dữ liệu điền mẫu .docx. */
/** Suất đăng ký theo Bản yêu cầu (QR bao bì): seri + ảnh seri, Bên mua bảo hiểm, người thụ hưởng, OTP, tải Bản yêu cầu. */
function ApplicationBlock({ policy }: { policy: InsurancePolicy }) {
  const app = policy.application as StoredApplication;
  const [busy, setBusy] = React.useState(false);
  const isMic = policy.insurer === 'mic';
  const b = app.buyer;
  const ben = app.beneficiary;
  const edited = [[app.serialRead, app.serial], [app.serialRead2, app.serial2]].filter(([read, typed]) => read && read !== typed).map(([read]) => read);
  const download = async () => {
    setBusy(true);
    try {
      const blob = await fillStoredApplicationDocx(app, {
        code: policy.code,
        durationDays: policy.programDurationDays || 30,
        startAt: policy.activatedAt || app.confirmedAt,
        signedAt: policy.phoneVerifiedAt || app.confirmedAt,
      });
      saveBlob(blob, 'Ban-yeu-cau-bao-hiem-' + policy.code + '.docx');
    } catch (e) {
      toast(errorMessage(e), 'err');
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <h4 className="adm-insreg-h">Số seri bao bì &amp; xác nhận</h4>
      <div className="adm-insreg-proof">
        {policy.hasProof ? <PolicyPhoto code={policy.code} /> : <span className="adm-insreg-noimg">{policy.source === 'packaging' ? 'Không có ảnh seri' : 'Suất theo đơn hàng, không cần ảnh seri'}</span>}
        {policy.hasProof2 ? <PolicyPhoto code={policy.code} second /> : null}
        <div style={{ display: 'grid', gap: 8, alignContent: 'start', minWidth: 0 }}>
          {policy.riceType ? <Info label="Loại gạo khách khai" value={policy.riceType === 'tim-than' ? 'Gạo tím than (1 túi 2kg)' : policy.serial2 ? 'Loại khác (2 túi 5kg)' : 'Loại khác'} /> : null}
          <Info label="Số seri" value={[policy.serial, policy.serial2].filter(Boolean).join(' + ')} />
          {edited.length ? <span className="chip chip-amber">{'Khách đã sửa seri — ảnh đọc ra: ' + edited.join(', ')}</span> : null}
          {policy.source === 'packaging' && (!app.serialRead || (app.serial2 && !app.serialRead2)) ? <span className="chip chip-grey">Khách tự nhập seri (hệ thống không đọc được ảnh)</span> : null}
          <Info label="Xác nhận OTP" value={app.otpChannel === 'email' && app.confirmedAt
            ? formatDate(app.confirmedAt, true) + ' · qua email ' + (app.otpEmail || '')
            : policy.phoneVerifiedAt ? formatDate(policy.phoneVerifiedAt, true) + ' · SĐT ' + (app.otpPhone || '') : ''} />
          {isMic ? null : <button className="btn btn-outline btn-sm" type="button" id="adm-insreg-app-word" disabled={busy} onClick={download}>
            <Icon name="file-down" size={14} /> {busy ? 'Đang tạo…' : 'Tải Bản yêu cầu bảo hiểm (Word)'}
          </button>}
        </div>
      </div>
      <h4 className="adm-insreg-h">Bên mua bảo hiểm</h4>
      <div className="adm-insreg-grid">
        <Info label="Họ và tên" value={b.name && b.name.toUpperCase()} />
        <Info label="Ngày sinh" value={dmyText(b.dob)} />
        <Info label="Số CCCD / Hộ chiếu" value={b.idNumber} />
        <Info label="Giới tính" value={b.gender} />
        <Info label="Mã số thuế" value={b.taxCode} />
        <Info label="Điện thoại" value={b.phone} />
        <Info label="Email" value={b.email} />
        <Info label="Địa chỉ" value={b.address} />
      </div>
      <h4 className="adm-insreg-h">Người thụ hưởng</h4>
      <div className="adm-insreg-grid">
        <Info label="Hình thức" value={ben.mode === 'designated' ? 'Theo chỉ định' : 'Theo luật định'} />
        {ben.mode === 'designated' ? <Info label="Họ và tên" value={ben.name} /> : null}
        {ben.mode === 'designated' ? <Info label="Số CCCD / Hộ chiếu" value={ben.idNumber} /> : null}
        {ben.mode === 'designated' ? <Info label="Quan hệ với NĐBH" value={ben.relation} /> : null}
      </div>
    </>
  );
}

function ProofReview({ policy, onDone }: { policy: InsurancePolicy; onDone: () => void }) {
  const [src, setSrc] = React.useState('');
  const [failed, setFailed] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => {
    if (!policy.hasProof) return;
    let alive = true;
    let url = '';
    fetchPolicyProof(policy.code)
      .then((u) => { url = u; if (alive) setSrc(u); else URL.revokeObjectURL(u); })
      .catch((e) => { if (alive) setFailed(errorMessage(e)); });
    return () => { alive = false; if (url) URL.revokeObjectURL(url); };
  }, [policy.code]);

  const approve = async () => {
    setBusy(true);
    try {
      await reviewPolicy(policy.code, 'approve', '');
      toast('Đã duyệt suất ' + policy.code + ' — bảo hiểm có hiệu lực từ bây giờ', 'ok');
      onDone();
    } catch (e) {
      toast(errorMessage(e), 'err');
    } finally {
      setBusy(false);
    }
  };
  const reject = async () => {
    const note = await promptDialog({
      title: 'Từ chối suất ' + policy.code,
      message: 'Khách sẽ thấy lý do này ở trang Bảo hiểm của tôi.',
      label: 'Lý do từ chối',
      placeholder: 'VD: Ảnh không thấy túi gạo Việt Cam / ảnh đã dùng cho suất khác',
      confirmLabel: 'Từ chối',
      required: true,
      maxLength: 300,
    });
    if (!note) return;
    setBusy(true);
    try {
      await reviewPolicy(policy.code, 'reject', note);
      toast('Đã từ chối suất ' + policy.code, 'ok');
      onDone();
    } catch (e) {
      toast(errorMessage(e), 'err');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <h4 className="adm-insreg-h">Bằng chứng mua hàng (QR bao bì)</h4>
      <div className="adm-insreg-proof">
        {src ? (
          <a href={src} target="_blank" rel="noopener" title="Mở ảnh cỡ lớn"><img src={src} alt={'Ảnh mua hàng suất ' + policy.code} /></a>
        ) : (
          <span className="adm-insreg-noimg">{policy.hasProof ? failed || 'Đang tải ảnh…' : 'Suất này không có ảnh (kích hoạt trước khi bắt buộc ảnh)'}</span>
        )}
        <div style={{ display: 'grid', gap: 8, alignContent: 'start', minWidth: 0 }}>
          <Info label="Nơi mua" value={policy.purchasePlace} />
          {policy.proofDuplicates ? (
            <span className="chip chip-red">{'Ảnh trùng hoàn toàn với ' + policy.proofDuplicates + ' suất khác'}</span>
          ) : null}
          {policy.userPackaging30d ? (
            <span className="chip chip-amber">{'Tài khoản này có thêm ' + policy.userPackaging30d + ' suất bao bì trong ±30 ngày'}</span>
          ) : null}
          {policy.reviewedAt ? (
            <span className="tiny muted">{'Đã xử lý ' + formatDate(policy.reviewedAt, true) + (policy.reviewNote ? ' · ' + policy.reviewNote : '')}</span>
          ) : null}
          {policy.awaitingReview ? (
            <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
              <button className="btn btn-green btn-sm" type="button" id="adm-insreg-approve" disabled={busy} onClick={approve}>
                <Icon name="check" size={14} /> Duyệt — kích hoạt bảo hiểm
              </button>
              <button className="btn btn-ghost btn-sm" type="button" id="adm-insreg-reject" disabled={busy} onClick={reject}>
                <Icon name="x" size={14} /> Từ chối
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </>
  );
}

function RegistrationPanel({ policy, onClose, onSaved, onView }: { policy: InsurancePolicy; onClose: () => void; onSaved: () => void; onView: () => void }) {
  const [editing, setEditing] = React.useState(!policy.hasInfo && policy.status !== 'cancelled');
  const [form, setForm] = React.useState<InsuredInput>({
    relation: policy.relation === 'relative' ? 'relative' : 'self',
    name: policy.beneficiaryName || (policy.relation === 'relative' ? '' : policy.customerName),
    dob: policy.beneficiaryDob || '',
    idNumber: policy.beneficiaryId || '',
    gender: (policy.beneficiaryGender as InsuredInput['gender']) || '',
    phone: policy.beneficiaryPhone || (policy.relation === 'relative' ? '' : policy.customerPhone),
    email: policy.beneficiaryEmail || '',
  });
  const [errors, setErrors] = React.useState<Partial<Record<keyof InsuredInput, string>>>({});
  const [saving, setSaving] = React.useState(false);
  const [wordBusy, setWordBusy] = React.useState(false);
  const st = statusOf(policy);
  const buyer = { name: policy.customerName, phone: policy.customerPhone, email: policy.customerEmail };

  const save = async () => {
    const found = checkInsured(form);
    setErrors(found);
    if (Object.keys(found).length) return;
    setSaving(true);
    try {
      await updatePolicy(policy.code, { insured: insuredPayload(form) });
      toast('Đã lưu thông tin suất ' + policy.code, 'ok');
      onSaved();
      onClose();
    } catch (e) {
      toast(errorMessage(e), 'err');
    } finally {
      setSaving(false);
    }
  };

  const cancelPolicy = async () => {
    const ok = await confirmDialog({
      title: 'Huỷ suất bảo hiểm ' + policy.code + '?',
      message: 'Suất bị huỷ không còn được bảo hiểm và không thể tải Giấy chứng nhận.',
      confirmLabel: 'Huỷ suất',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await updatePolicy(policy.code, { status: 'cancelled' });
      toast('Đã huỷ suất ' + policy.code, 'ok');
      onSaved();
      onClose();
    } catch (e) {
      toast(errorMessage(e), 'err');
    }
  };

  const word = async () => {
    setWordBusy(true);
    await downloadWordFor(policy.code);
    setWordBusy(false);
  };

  return (
    <Modal
      title={'Hồ sơ bảo hiểm ' + policy.code}
      onClose={onClose}
      footer={
        <>
          {policy.status !== 'cancelled' ? (
            <button className="btn btn-ghost" type="button" onClick={cancelPolicy}>Huỷ suất</button>
          ) : null}
          <span style={{ flex: 1 }} />
          {editing ? (
            <>
              {policy.hasInfo ? <button className="btn btn-ghost" type="button" onClick={() => setEditing(false)}>Thôi sửa</button> : null}
              <button className="btn" type="button" id="adm-insreg-save" disabled={saving} onClick={save}>{saving ? 'Đang lưu…' : 'Lưu thông tin'}</button>
            </>
          ) : (
            <>
              {policy.status !== 'cancelled' ? (
                <button className="btn btn-ghost" type="button" onClick={() => setEditing(true)}><Icon name="pencil" size={14} /> Sửa</button>
              ) : null}
              {policy.hasInfo && policy.insurer !== 'mic' && policy.status !== 'cancelled' && !policy.awaitingReview ? (
                <button className="btn btn-ghost" type="button" onClick={onView}><Icon name="eye" size={14} /> Xem giấy chứng nhận</button>
              ) : null}
              {policy.insurer === 'mic' ? null : <button className="btn" type="button" disabled={wordBusy || !policy.hasInfo || policy.status === 'cancelled' || !!policy.awaitingReview} onClick={word}>
                <Icon name="file-down" size={14} /> {wordBusy ? 'Đang tạo…' : 'Tải Giấy chứng nhận (Word)'}
              </button>}
            </>
          )}
        </>
      }
    >
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <Chip tone={st.tone}>{st.label}</Chip>
        <span className="chip chip-blue" id="adm-insreg-insurer">{insurerName(policy)}</span>
        <span className="chip chip-grey">{policy.application ? (policy.source === 'packaging' ? 'QR bao bì · seri ' + [policy.serial, policy.serial2].filter(Boolean).join(' + ') : 'Đơn ' + (policy.orderCode || '—') + ' · suất ' + policy.seq) : policy.source === 'packaging' ? 'Kích hoạt từ QR bao bì' : 'Đơn ' + (policy.orderCode || '—') + ' · suất ' + policy.seq}</span>
        {policy.orderStatus ? <span className="chip chip-grey">{'Đơn: ' + orderLabel(policy.orderStatus)}</span> : null}
      </div>

      {policy.application ? <ApplicationBlock policy={policy} /> : policy.source === 'packaging' ? <ProofReview policy={policy} onDone={() => { onSaved(); onClose(); }} /> : null}

      <h4 className="adm-insreg-h">Người được bảo hiểm</h4>
      {editing ? (
        <InsuredFields idPrefix="adm-ins" value={form} onChange={setForm} buyer={buyer} errors={errors} />
      ) : (
        <div className="adm-insreg-grid">
          <Info label="Họ và tên" value={policy.beneficiaryName && policy.beneficiaryName.toUpperCase()} />
          <Info label="Ngày sinh" value={dobText(policy.beneficiaryDob)} />
          <Info label="Số CCCD / Hộ chiếu" value={policy.beneficiaryId} />
          <Info label="Giới tính" value={policy.beneficiaryGender} />
          <Info label="Mối quan hệ với Bên mua BH" value={policy.hasInfo ? (policy.application && policy.application.insured.relation) || bmRelationText(policy.relation || 'self') : ''} />
          <Info label="Điện thoại" value={policy.beneficiaryPhone} />
          <Info label="Email" value={policy.beneficiaryEmail} />
          <Info label="Đồng ý điều khoản" value={policy.consentAt ? formatDate(policy.consentAt, true) + (policy.consentIp ? ' · IP ' + policy.consentIp : '') : ''} />
        </div>
      )}

      <h4 className="adm-insreg-h">Thời hạn bảo hiểm</h4>
      <div className="adm-insreg-grid">
        <Info label="Chương trình" value={policy.programName} />
        <Info label="Từ" value={policy.activatedAt ? formatDate(policy.activatedAt, true) : policy.source === 'packaging' ? 'Khi được duyệt' : 'Khi đơn hàng được xác nhận'} />
        <Info label="Đến" value={policy.expiresAt ? formatDate(policy.expiresAt, true) : ''} />
        <Info label="Ngày cấp suất" value={formatDate(policy.issuedAt, true)} />
      </div>

      <h4 className="adm-insreg-h">{policy.source === 'packaging' ? 'Tài khoản đăng ký' : 'Người mua (khách đặt hàng)'}</h4>
      <div className="adm-insreg-grid">
        <Info label="Họ tên" value={policy.customerName} />
        <Info label="Điện thoại" value={policy.customerPhone} />
        <Info label="Email" value={policy.customerEmail} />
        <Info label="Sản phẩm" value={policy.productName} />
      </div>
      {policy.orderCode ? (
        <a className="tiny bold" href={'/admin/don-hang?q=' + encodeURIComponent(policy.orderCode)} style={{ color: 'var(--blue)' }}>Mở đơn {policy.orderCode} →</a>
      ) : null}
    </Modal>
  );
}

export function InsuranceRegistrationsModule({ initialQuery = '' }: { initialQuery?: string }) {
  const [status, setStatus] = React.useState('');
  const [info, setInfo] = React.useState('');
  const [insurer, setInsurer] = React.useState('');
  const [input, setInput] = React.useState(initialQuery);
  const [applied, setApplied] = React.useState(initialQuery);
  const [page, setPage] = React.useState(1);
  const [rows, setRows] = React.useState<InsurancePolicy[]>([]);
  const [hasMore, setHasMore] = React.useState(false);
  const [loadingMore, setLoadingMore] = React.useState(false);
  const [selected, setSelected] = React.useState<InsurancePolicy | null>(null);
  const [exporting, setExporting] = React.useState(false);
  const [wordCode, setWordCode] = React.useState('');
  const [viewCode, setViewCode] = React.useState('');

  const filters = { status, info, insurer, q: applied };
  const { data, error, loading, reload } = useLoad<PoliciesResponse>(
    () => fetchPolicies({ page: 1, ...filters }),
    [status + '|' + info + '|' + insurer + '|' + applied],
  );

  React.useEffect(() => {
    if (!data) return;
    setRows(data.policies || []);
    setPage(1);
    setHasMore(!!data.hasMore);
  }, [data]);

  if (loading && !data) return <LoadingRow text="Đang tải danh sách đăng ký bảo hiểm…" />;
  if (error || !data) return <PageError message={error || 'Vui lòng thử lại.'} />;

  const loadMore = async () => {
    setLoadingMore(true);
    try {
      const next = page + 1;
      const result = await fetchPolicies({ page: next, ...filters });
      setRows((current) => [...current, ...(result.policies || [])]);
      setPage(next);
      setHasMore(!!result.hasMore);
    } catch (e) {
      toast(errorMessage(e), 'err');
    } finally {
      setLoadingMore(false);
    }
  };

  const exportCsv = async () => {
    setExporting(true);
    try {
      await downloadPoliciesCsv(filters);
    } catch (e) {
      toast(errorMessage(e), 'err');
    } finally {
      setExporting(false);
    }
  };

  const word = async (code: string) => {
    setWordCode(code);
    await downloadWordFor(code);
    setWordCode('');
  };

  const s = data.stats || { total: 0, registered: 0, missing: 0, pending: 0, active: 0, expired: 0, cancelled: 0, last7: 0 };

  return (
    <>
      <ModuleHead
        title="Đăng ký bảo hiểm"
        sub={MIC_ENABLED ? 'Người đăng ký bảo hiểm Bảo Minh hoặc MIC An Tâm. Lọc theo bảo hiểm rồi xuất danh sách gửi từng đơn vị; Giấy chứng nhận (Word) chỉ có với Bảo Minh.' : 'Người đăng ký bảo hiểm Bảo Minh: xem hồ sơ, tải Giấy chứng nhận (Word), xuất danh sách.'}
      >
        <SearchBox
          id="adm-ins-search"
          value={input}
          onChange={setInput}
          onSubmit={() => setApplied(input.trim())}
          placeholder="Tên / CCCD / SĐT / email / mã đơn"
        />
        <button className="btn btn-ghost btn-sm" type="button" id="adm-insreg-export" disabled={exporting} onClick={exportCsv}>
          <Icon name="download" size={14} /> {exporting ? 'Đang xuất…' : 'Xuất Excel (CSV)'}
        </button>
      </ModuleHead>

      <div className="adm-kpi">
        <Kpi label="Đã đăng ký" value={s.registered} sub={s.last7 + ' suất mới trong 7 ngày'} tone="accent" icon="users" />
        <Kpi label="Đang hiệu lực" value={s.active} sub={s.expired + ' đã hết hạn'} tone="green" icon="badge-check" />
        <Kpi label="Chờ duyệt (QR bao bì)" value={s.review || 0} sub={s.pending + ' suất theo đơn chờ hiệu lực'} tone="blue" icon="clock" />
        <Kpi label="Chưa điền thông tin" value={s.missing} sub={s.cancelled + ' suất đã huỷ'} tone="dark" icon="alert-triangle" />
      </div>

      <div className="adm-tabs">
        {STATUS_TABS.map(([value, label]) => (
          <button key={value || 'all'} className={status === value ? 'active' : ''} type="button" onClick={() => setStatus(value)}>
            {label}{value === 'review' && s.review ? ' (' + s.review + ')' : ''}
          </button>
        ))}
      </div>
      <div className="adm-tabs">
        {INFO_TABS.map(([value, label]) => (
          <button key={value || 'all-info'} className={info === value ? 'active' : ''} type="button" onClick={() => setInfo(value)}>
            {label}
          </button>
        ))}
      </div>

      {MIC_ENABLED ? <div className="adm-tabs" id="adm-insreg-insurers">
        {([['', 'Cả hai bảo hiểm'], ['baominh', 'Bảo Minh'], ['mic', 'MIC An Tâm']] as const).map(([value, label]) => (
          <button key={value || 'all-insurer'} className={insurer === value ? 'active' : ''} type="button" onClick={() => setInsurer(value)}>{label}</button>
        ))}
      </div> : null}

      <section className="adm-panel adm-table-tight">
        <div className="tbl-wrap" style={{ border: 0, borderRadius: 0 }}>
          <table className="tbl adm-insreg-tbl">
            <thead>
              <tr>
                <th>Người được bảo hiểm</th>
                <th>Ngày sinh · Giới tính</th>
                <th>CCCD / Hộ chiếu</th>
                <th>Liên hệ</th>
                <th>Quan hệ</th>
                <th>Người mua · Đơn</th>
                <th>Trạng thái · Thời hạn</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => {
                const st = statusOf(p);
                return (
                  <tr key={p.id}>
                    <td>
                      {p.hasInfo ? <b>{p.beneficiaryName}</b> : <span className="chip chip-amber">Chưa điền thông tin</span>}
                      {p.awaitingReview && p.proofDuplicates ? <span className="chip chip-red" style={{ marginLeft: 6 }}>Ảnh trùng</span> : null}
                      <div className="tiny muted adm-code">{p.code}</div>
                      {p.hasInfo ? <div className="tiny">{insurerName(p)}</div> : null}
                    </td>
                    <td className="adm-nowrap">
                      {dobText(p.beneficiaryDob) || '—'}
                      <div className="tiny muted">{p.beneficiaryGender || ''}</div>
                    </td>
                    <td className="adm-nowrap">{p.beneficiaryId || '—'}</td>
                    <td>
                      {p.beneficiaryPhone || '—'}
                      <div className="tiny muted">{p.beneficiaryEmail || ''}</div>
                    </td>
                    <td className="tiny">{p.hasInfo ? (p.relation === 'relative' ? 'Người thân' : 'Bản thân') : '—'}</td>
                    <td>
                      {p.customerName || '—'}
                      <div className="tiny muted">
                        {p.source === 'packaging' ? 'QR bao bì' : (p.orderCode || '—') + (p.orderStatus ? ' · ' + orderLabel(p.orderStatus) : '')}
                      </div>
                    </td>
                    <td>
                      <Chip tone={st.tone}>{st.label}</Chip>
                      <div className="tiny muted adm-nowrap" style={{ marginTop: 3 }}>
                        {p.activatedAt ? formatDate(p.activatedAt) + ' → ' + formatDate(p.expiresAt) : 'Cấp ' + formatDate(p.issuedAt)}
                      </div>
                    </td>
                    <td className="adm-nowrap">
                      <button className="btn btn-ghost btn-sm" type="button" data-ins-open={p.code} onClick={() => setSelected(p)}>
                        {p.awaitingReview ? 'Xem ảnh & duyệt' : p.hasInfo ? 'Chi tiết' : 'Điền'}
                      </button>
                      {p.hasInfo && p.insurer !== 'mic' && p.status !== 'cancelled' && !p.awaitingReview ? (
                        <button className="btn btn-ghost btn-sm" type="button" title="Xem Giấy chứng nhận" data-ins-view={p.code} onClick={() => setViewCode(p.code)}>
                          <Icon name="eye" size={14} /> Xem
                        </button>
                      ) : null}
                      {p.hasInfo && p.insurer !== 'mic' && p.status !== 'cancelled' && !p.awaitingReview ? (
                        <button className="btn btn-ghost btn-sm" type="button" title="Tải Giấy chứng nhận (Word)" data-ins-word={p.code} disabled={wordCode === p.code} onClick={() => word(p.code)}>
                          <Icon name="file-down" size={14} /> Word
                        </button>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
              {!rows.length ? <EmptyRow colSpan={8} text="Chưa có người đăng ký bảo hiểm nào khớp bộ lọc." /> : null}
            </tbody>
          </table>
        </div>
        <Pager page={page} hasMore={hasMore} loading={loadingMore} onMore={loadMore} total={data.total} />
      </section>

      {selected ? <RegistrationPanel policy={selected} onClose={() => setSelected(null)} onSaved={reload} onView={() => { setViewCode(selected.code); setSelected(null); }} /> : null}
      {viewCode ? <CertificateViewer code={viewCode} onClose={() => setViewCode('')} /> : null}
    </>
  );
}

// Đăng ký bảo hiểm (khách chọn Bảo Minh hoặc MIC An Tâm) khi mua gạo tại cửa hàng / đại lý (quét QR trên bao bì → /kich-hoat).
// Theo mẫu "Bản yêu cầu bảo hiểm" (IE_1) của Bảo Minh, 5 bước:
//   1. Ảnh CCCD / VNeID → tự điền (đọc mã QR ngay trên máy; không được thì nhờ AI đọc chữ ở server).
//   2. Kiểm tra & điền form: Bên mua bảo hiểm, Người được bảo hiểm, Người thụ hưởng, đồng ý điều khoản.
//   3. Chụp ảnh số seri trên bao bì → hệ thống đọc seri, khách kiểm tra; seri đã dùng thì không cho đăng ký.
//   4. Xem trước Bản yêu cầu (điền vào đúng mẫu .docx). Sai thì quay lại sửa — dữ liệu được giữ nguyên.
//   5. Nhập mã OTP gửi về số điện thoại (SMS) hoặc email Bên mua bảo hiểm (admin chọn kênh) → suất có hiệu lực ngay.
// Gạo tím than: 1 số seri; các loại túi 5kg: 2 số seri (đủ 10kg). MIC An Tâm chưa có mẫu Bản yêu cầu nên bước xem trước
// hiện bản tóm tắt trên màn hình thay cho file Word.
// Server kiểm tra lại toàn bộ (server/routes/insurance.js → requestOtp / confirmApply).

import { DatePicker, todayIso } from '../../components/date-picker.tsx';
import { DocxViewer } from '../../components/docx-viewer.tsx';
import { Icon } from '../../components/icon.tsx';
import { genderFromCccd } from '../../components/insured-form.tsx';
import { toast } from '../../features/toast/store.ts';
import {
  applicationPayload, checkApplicationInfo, emptyApplication, fillApplicationDocx, normalizeSerial, programBenefitAmounts,
  RELATION_OPTIONS,
} from '../../lib/bao-minh-application.ts';
import type { ApplicationErrors, ApplicationInput, BuyerInput, InsuredPersonInput, Insurer } from '../../lib/bao-minh-application.ts';
import { MIC_BENEFITS, MIC_COMMITMENTS, MIC_ELIGIBILITY, MIC_NAME, MIC_TREATMENT_NOTE } from '../../constants/mic-an-tam.ts';
import { BM_BENEFITS } from '../../constants/bao-minh-certificate.ts';
import { REGISTER_DAYS, insurerOptions, serialsNeeded } from '../../lib/insurance-rule.js';
import { money } from '../../lib/money.ts';
import { readCccdQr } from '../../lib/cccd-qr.ts';
import type { IdCardFields } from '../../lib/cccd-qr.ts';
import { saveBlob } from '../../lib/docx-fill.ts';
import { compressForAi } from '../../lib/image-compress.ts';
import { errorMessage } from '../../lib/api.ts';
import { checkSerialCode, confirmApply, fetchApplyChannel, requestApplyOtp, scanIdImage, scanSerialImage } from '../../services/admin.ts';
import { SerialCamera, cameraSupported, type SerialCapture } from '../../components/serial-camera.tsx';
import type { OrderSlot } from '../../services/admin.ts';
import type { MyPolicy, PublicProgram } from '../../types/admin.ts';

// Bước 1 gộp ảnh CCCD + ảnh số seri (hai ảnh đọc song song), sau đó kiểm tra thông tin → xem trước → OTP.
type Step = 'id' | 'info' | 'preview' | 'otp' | 'done';

const STEPS: { key: Step; label: string }[] = [
  { key: 'id', label: 'Chọn bảo hiểm & ảnh' },
  { key: 'info', label: 'Thông tin' },
  { key: 'preview', label: 'Xem trước' },
  { key: 'otp', label: 'Xác nhận OTP' },
];

const BENEFICIARY_OPTIONS = [
  {
    mode: 'law' as const,
    label: 'Theo luật định',
    desc: 'Tiền chia đều cho người thừa kế theo pháp luật (vợ/chồng, cha mẹ, con). Không cần điền thêm — phần lớn khách chọn cách này.',
  },
  {
    mode: 'designated' as const,
    label: 'Theo chỉ định',
    desc: 'Bạn chọn một người cụ thể nhận tiền (VD: vợ, con, mẹ). Thủ tục nhận tiền nhanh hơn vì Bảo Minh biết sẵn người nhận.',
  },
];

const COMMITMENTS = [
  'Tôi cam đoan tất cả Người được bảo hiểm tham gia không bị thương tật vĩnh viễn từ 50% trở lên; không bị bệnh tâm thần, phong; không có tiền sử hoặc không đang bị bệnh ung thư; không đang trong thời gian điều trị thương tật, bệnh tật.',
  'Những kê khai trong Bản yêu cầu bảo hiểm là đầy đủ và trung thực. Bảo Minh chỉ chịu trách nhiệm phù hợp với điều khoản, điều kiện của Quy tắc bảo hiểm Sức khỏe toàn diện và Giấy chứng nhận bảo hiểm.',
  'Tôi đã được giải thích rõ quyền lợi sản phẩm bảo hiểm và tham gia trên cơ sở tự nguyện. Bên mua bảo hiểm cam đoan đã được Người được bảo hiểm cung cấp đầy đủ thông tin và ủy quyền kê khai.',
  'Tôi đồng ý cho bác sĩ, cơ sở y tế đã điều trị, tư vấn sức khỏe cho tôi cung cấp thông tin cho Bảo Minh nhằm đánh giá rủi ro và giải quyết quyền lợi bảo hiểm.',
  'Điều khoản bảo vệ dữ liệu cá nhân: tôi đã biết Chính sách Bảo vệ dữ liệu cá nhân của Bảo Minh (công bố tại baominh.com.vn) và đồng ý để Việt Cam chuyển thông tin này cho Bảo Minh, Bảo Minh xử lý dữ liệu cá nhân theo chính sách đó.',
];

const fieldOrder = [
  'buyer.name', 'buyer.dob', 'buyer.idNumber', 'buyer.gender', 'buyer.taxCode', 'buyer.phone', 'buyer.email', 'buyer.address',
  'insured.name', 'insured.dob', 'insured.idNumber', 'insured.gender', 'insured.relation', 'insured.phone', 'insured.email',
  'beneficiary.name', 'beneficiary.idNumber', 'beneficiary.relation', 'consent',
];

const fieldId = (key: string) => 'ap-' + key.replace('.', '-');

function scrollTo(id: string) {
  const el = document.getElementById(id);
  if (!el) return;
  el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  try { (el as HTMLElement).focus({ preventScroll: true }); } catch (_) { /* ignore */ }
}

/** Ảnh CCCD / VNeID → thông tin: thử QR trên máy trước, không được thì gửi ảnh (đã nén) cho server đọc. */
async function readIdImage(file: File, onStage: (text: string) => void): Promise<IdCardFields> {
  onStage('Đang tìm mã QR trên ảnh…');
  const fromQr = await readCccdQr(file).catch(() => null);
  if (fromQr) return fromQr;
  onStage('Đang đọc chữ trên ảnh…');
  const image = await compressForAi(file);
  const result = await scanIdImage(image);
  return result.fields;
}

function applyIdFields<T extends BuyerInput | InsuredPersonInput>(person: T, f: IdCardFields): T {
  const next = { ...person };
  if (f.name) next.name = f.name;
  if (f.dob) next.dob = f.dob;
  if (f.idNumber) next.idNumber = f.idNumber;
  if (f.gender) next.gender = f.gender;
  if ('address' in next && f.address) (next as BuyerInput).address = f.address;
  return next;
}

function Steps({ step, choose }: { step: Step; choose: boolean }) {
  const at = STEPS.findIndex((s) => s.key === step);
  return (
    <ol className="ap-steps" aria-label="Các bước đăng ký">
      {STEPS.map((s, i) => (
        <li key={s.key} className={i < at || step === 'done' ? 'done' : i === at ? 'on' : ''}>
          <span className="ap-step-no">{i < at || step === 'done' ? <Icon name="check" size={13} /> : i + 1}</span>
          <span className="ap-step-label">{i === 0 && !choose ? 'Chụp ảnh' : s.label}</span>
        </li>
      ))}
    </ol>
  );
}

/** Nút chọn ảnh: "Chụp ảnh" (mở camera trên điện thoại) + "Chọn ảnh có sẵn" (thư viện / ảnh chụp màn hình VNeID). */
function PhotoButtons({ id, onFile, busy, primary }: { id: string; onFile: (file: File) => void; busy?: boolean; primary?: string }) {
  const pick = (event: any) => {
    const file: File | undefined = event.target.files && event.target.files[0];
    event.target.value = '';
    if (file) onFile(file);
  };
  return (
    <div className="ap-photo-btns">
      <label className={'btn' + (busy ? ' disabled' : '')} id={id + '-camera'}>
        <Icon name="camera" size={16} /> {primary || 'Chụp ảnh'}
        <input type="file" accept="image/*" capture="environment" onChange={pick} hidden disabled={busy} />
      </label>
      <label className={'btn btn-outline' + (busy ? ' disabled' : '')} id={id + '-file'}>
        <Icon name="image" size={16} /> Chọn ảnh có sẵn
        <input type="file" accept="image/*" onChange={pick} hidden disabled={busy} />
      </label>
    </div>
  );
}

interface PersonProps<T> {
  prefix: 'buyer' | 'insured';
  otpChannel?: 'sms' | 'email';
  emailRequired?: boolean;
  value: T;
  errors: ApplicationErrors;
  onChange: (next: T) => void;
}

function PersonFields<T extends BuyerInput | InsuredPersonInput>({ prefix, value, errors, onChange, otpChannel = 'sms', emailRequired }: PersonProps<T>) {
  const set = (key: string, v: string) => {
    const next = { ...value, [key]: v } as T;
    if (key === 'idNumber' && !value.gender) {
      const g = genderFromCccd(v);
      if (g) (next as any).gender = g;
    }
    onChange(next);
  };
  const k = (name: string) => prefix + '.' + name;
  const err = (name: string) => (errors[k(name)] ? <small className="ck-err">{errors[k(name)]}</small> : null);
  const cls = (name: string, base = 'input') => base + (errors[k(name)] ? ' ck-invalid' : '');
  const isBuyer = prefix === 'buyer';
  const v = value as any;
  const [otherRelation, setOtherRelation] = React.useState(() => !isBuyer && !!v.relation && !RELATION_OPTIONS.includes(v.relation));
  return (
    <div className="grid-2">
      <div className="field">
        <label htmlFor={fieldId(k('name'))}>Họ và tên *</label>
        <input className={cls('name')} id={fieldId(k('name'))} value={v.name} onChange={(e: any) => set('name', e.target.value)} placeholder="Như trên CCCD" autoComplete={isBuyer ? 'name' : 'off'} />
        {err('name')}
      </div>
      <div className="field">
        <label htmlFor={fieldId(k('dob'))}>Ngày sinh *</label>
        <DatePicker id={fieldId(k('dob'))} value={v.dob} max={todayIso()} invalid={!!errors[k('dob')]} onChange={(d: string) => set('dob', d)} />
        {err('dob')}
      </div>
      <div className="field">
        <label htmlFor={fieldId(k('idNumber'))}>Số CCCD / Hộ chiếu *</label>
        <input className={cls('idNumber')} id={fieldId(k('idNumber'))} inputMode="text" maxLength={16} autoComplete="off" value={v.idNumber} onChange={(e: any) => set('idNumber', e.target.value)} placeholder="12 số CCCD" />
        {err('idNumber')}
      </div>
      <div className="field">
        <label htmlFor={fieldId(k('gender'))}>Giới tính *</label>
        <select className={cls('gender', 'select')} id={fieldId(k('gender'))} value={v.gender} onChange={(e: any) => set('gender', e.target.value)}>
          <option value="">— Chọn —</option>
          <option value="Nam">Nam</option>
          <option value="Nữ">Nữ</option>
        </select>
        {err('gender')}
      </div>
      {isBuyer ? (
        <div className="field">
          <label htmlFor={fieldId(k('taxCode'))}>Mã số thuế</label>
          <input className={cls('taxCode')} id={fieldId(k('taxCode'))} inputMode="numeric" maxLength={14} value={v.taxCode} onChange={(e: any) => set('taxCode', e.target.value)} placeholder="Không bắt buộc" />
          {err('taxCode')}
        </div>
      ) : (
        <div className="field">
          <label htmlFor={fieldId(k('relation'))}>Mối quan hệ với Bên mua bảo hiểm *</label>
          <select className={cls('relation', 'select')} id={fieldId(k('relation'))} value={otherRelation ? 'other' : v.relation}
            onChange={(e: any) => {
              if (e.target.value === 'other') { setOtherRelation(true); set('relation', ''); } else { setOtherRelation(false); set('relation', e.target.value); }
            }}>
            <option value="">— Chọn —</option>
            {RELATION_OPTIONS.map((r) => <option key={r} value={r}>{r}</option>)}
            <option value="other">Khác…</option>
          </select>
          {otherRelation ? (
            <input className={cls('relation')} id={fieldId(k('relation')) + '-other'} style={{ marginTop: 6 }} maxLength={60} value={v.relation} onChange={(e: any) => set('relation', e.target.value)} placeholder="Ghi rõ mối quan hệ" />
          ) : null}
          {err('relation')}
        </div>
      )}
      <div className="field">
        <label htmlFor={fieldId(k('phone'))}>{isBuyer && otpChannel === 'sms' ? 'Điện thoại * (nhận mã OTP)' : 'Điện thoại *'}</label>
        <input className={cls('phone')} id={fieldId(k('phone'))} inputMode="tel" autoComplete={isBuyer ? 'tel' : 'off'} value={v.phone} onChange={(e: any) => set('phone', e.target.value)} placeholder="0912 345 678" />
        {err('phone')}
      </div>
      <div className="field">
        <label htmlFor={fieldId(k('email'))}>{emailRequired ? 'Email * (nhận Giấy chứng nhận)' : isBuyer && otpChannel === 'email' ? 'Email (nhận mã OTP)' : 'Email'}</label>
        <input className={cls('email')} id={fieldId(k('email'))} inputMode="email" autoComplete={isBuyer ? 'email' : 'off'} value={v.email} onChange={(e: any) => set('email', e.target.value)}
          placeholder={emailRequired ? 'ten@email.com' : isBuyer && otpChannel === 'email' ? 'Để trống thì gửi mã tới email tài khoản' : 'Không bắt buộc'} />
        {err('email')}
      </div>
      {isBuyer ? (
        <div className="field" style={{ gridColumn: '1 / -1' }}>
          <label htmlFor={fieldId(k('address'))}>Địa chỉ *</label>
          <input className={cls('address')} id={fieldId(k('address'))} autoComplete="street-address" maxLength={300} value={v.address} onChange={(e: any) => set('address', e.target.value)} placeholder="Số nhà, đường, phường/xã, tỉnh/thành phố" />
          {err('address')}
        </div>
      ) : null}
    </div>
  );
}

/** Nút "Lấy thông tin từ ảnh CCCD" ngay trong form (cho người được bảo hiểm, hoặc chụp lại cho bên mua). */
function ScanIdInline({ id, onFields, hint }: { id: string; onFields: (f: IdCardFields) => void; hint?: string }) {
  const [stage, setStage] = React.useState('');
  const run = async (file: File) => {
    try {
      const fields = await readIdImage(file, setStage);
      onFields(fields);
      toast('Đã điền thông tin từ ảnh — vui lòng kiểm tra lại', 'ok');
    } catch (e) {
      toast(errorMessage(e), 'err');
    } finally {
      setStage('');
    }
  };
  return (
    <div className="ap-scan-inline">
      {stage ? <span className="tiny muted">{stage}</span> : <span className="tiny muted">{hint || 'Có ảnh CCCD / VNeID? Hệ thống tự điền giúp bạn.'}</span>}
      <PhotoButtons id={id} onFile={run} busy={!!stage} primary="Chụp CCCD" />
    </div>
  );
}

interface SerialSlot {
  photo: string; // ảnh lưu làm bằng chứng
  crop: string; // vùng số seri trong khung ngắm
  serial: string;
  read: string; // số hệ thống đọc từ ảnh
  kind: '' | 'ok' | 'used' | 'manual';
  text: string;
}
const EMPTY_SLOT: SerialSlot = { photo: '', crop: '', serial: '', read: '', kind: '', text: '' };

/** Chụp / đọc số seri của MỘT túi gạo. suffix '' = túi thứ nhất, '-2' = túi thứ hai. */
function SerialBlock({ title, suffix, slot, error, onChange, onBusy }: {
  title: string;
  suffix: '' | '-2';
  slot: SerialSlot;
  error?: string;
  onChange: (patch: Partial<SerialSlot>) => void;
  onBusy: (busy: boolean) => void;
}) {
  const [cameraOpen, setCameraOpen] = React.useState(false);
  const [busy, setBusyState] = React.useState(false);
  const fileRef = React.useRef<HTMLInputElement | null>(null);
  const setBusy = (b: boolean) => { setBusyState(b); onBusy(b); };
  /** photo: ảnh lưu làm bằng chứng; aiImage: ảnh gửi AI đọc (vùng cắt trong khung ngắm); code: mã máy tự quét được. */
  const read = async (photo: string, crop: string, aiImage: string, code?: string) => {
    onChange({ photo, crop, kind: '', text: '' });
    try {
      const r = code ? await checkSerialCode(code) : await scanSerialImage(aiImage);
      onChange({ serial: r.serial, read: r.serial, ...(r.used
        ? { kind: 'used' as const, text: 'Số seri ' + r.serial + ' đã được dùng để đăng ký. Mỗi túi gạo chỉ đăng ký được 01 lần.' }
        : { kind: 'ok' as const, text: (code ? 'Đã quét được mã.' : 'Đã đọc số seri từ ảnh.') + ' Vui lòng so lại với bao bì, sửa nếu chưa đúng.' }) });
    } catch (e: any) {
      onChange({ read: '', kind: 'manual', text: errorMessage(e).replace(/[.!]?$/, '.') + ' Bạn có thể chụp lại hoặc tự nhập số seri bên dưới.' });
    }
  };
  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    try { await work(); } catch (e) { toast(errorMessage(e), 'err'); } finally { setBusy(false); }
  };
  const pick = (event: any) => {
    const file: File | undefined = event.target.files && event.target.files[0];
    event.target.value = '';
    if (file) run(async () => { const image = await compressForAi(file); await read(image, '', image); });
  };
  const onShot = (shot: SerialCapture) => { setCameraOpen(false); run(() => read(shot.photo, shot.crop, shot.crop, shot.code)); };
  const openCamera = () => {
    if (cameraSupported()) setCameraOpen(true);
    else if (fileRef.current) fileRef.current.click();
  };
  return (
    <div className="ap-serial-slot" id={'ap-serial-block' + suffix}>
      {title ? <b className="ap-serial-title">{title}</b> : null}
      <div className={'ka-proof' + (error && !slot.photo ? ' err' : '')} id={'ap-serial-photo' + suffix}>
        {slot.photo ? <img src={slot.crop || slot.photo} className={slot.crop ? 'ap-serial-cropped' : undefined} alt={'Ảnh số seri trên bao bì ' + title} /> : (
          <span className="ka-proof-empty"><Icon name="scan-line" size={26} />{busy ? 'Đang đọc số seri…' : 'Chưa có ảnh'}</span>
        )}
      </div>
      <div className="ap-photo-btns">
        <button type="button" className={'btn' + (busy ? ' disabled' : '')} id={'ap-serial-camera-open' + suffix} disabled={busy} onClick={openCamera}>
          <Icon name="scan-line" size={16} /> {slot.photo ? 'Chụp lại' : 'Chụp số seri'}
        </button>
        <label className={'btn btn-outline' + (busy ? ' disabled' : '')} id={'ap-serial-file' + suffix}>
          <Icon name="image" size={16} /> Chọn ảnh có sẵn
          <input type="file" accept="image/*" hidden disabled={busy} onChange={pick} />
        </label>
        <input ref={fileRef} type="file" accept="image/*" capture="environment" hidden onChange={pick} />
      </div>
      {cameraOpen ? (
        <SerialCamera onCapture={onShot} onClose={() => setCameraOpen(false)}
          onUnavailable={(reason) => { setCameraOpen(false); toast(reason, 'err'); if (fileRef.current) fileRef.current.click(); }} />
      ) : null}
      {busy ? <div className="ap-scan-status" role="status"><span className="spinner" aria-hidden="true" /> Đang đọc số seri…</div> : null}
      {slot.photo && !busy ? (
        <div className="field" style={{ marginTop: 10 }}>
          <label htmlFor={'ap-serial' + suffix}>Số seri *</label>
          <input className={'input ap-serial-input' + (slot.kind === 'used' ? ' ck-invalid' : '')} id={'ap-serial' + suffix} maxLength={40} value={slot.serial}
            autoCapitalize="characters" autoComplete="off"
            onChange={(e: any) => onChange({ serial: e.target.value.toUpperCase(), ...(slot.kind === 'used' ? { kind: 'manual' as const, text: '' } : {}) })}
            placeholder="Như in trên bao bì" />
          {slot.text ? <small className={slot.kind === 'used' ? 'ck-err' : slot.kind === 'ok' ? 'ap-ok' : 'tiny muted'}>{slot.text}</small> : null}
        </div>
      ) : null}
    </div>
  );
}

const INSURER_POINTS: Record<Insurer, string[]> = {
  baominh: [
    ...BM_BENEFITS.map((b) => b.title + ': ' + b.amount),
    'Ốm đau, bệnh tật thông thường có thời gian chờ 30 ngày; tai nạn không phải chờ.',
  ],
  mic: MIC_BENEFITS.map((b) => b.title + ': ' + b.amount.charAt(0).toLowerCase() + b.amount.slice(1)),
};

const INSURER_ROWS: Record<Insurer, { title: string; amount: string }[]> = { baominh: BM_BENEFITS, mic: MIC_BENEFITS };
const INSURER_FOOT: Record<Insurer, string> = {
  baominh: 'Ốm đau, bệnh tật thông thường chờ 30 ngày; tai nạn không phải chờ.',
  mic: '',
};

/** "20.000.000 đồng/người/vụ" → số tiền nổi bật + đơn vị nhỏ; quyền lợi không có số tiền → "Theo tỷ lệ". */
function BenefitRow({ title, amount }: { title: string; amount: string }) {
  const m = /^([\d.]+)\s*đồng(.*)$/.exec(amount);
  return (
    <span className="ins-row">
      <span className="ins-row-name">{title}{m ? null : <small>{amount}</small>}</span>
      <span className="ins-row-amount">{m ? m[1] + '₫' : 'Theo tỷ lệ'}{m && m[2] ? <small>{m[2]}</small> : null}</span>
    </span>
  );
}

/** Bản tóm tắt để khách kiểm tra trước khi nhận OTP (MIC chưa có mẫu Bản yêu cầu dạng file). */
function MicSummary({ app, serials, note }: { app: ApplicationInput; serials: string[]; note: string }) {
  const d = applicationPayload(app);
  const p = d.insured || { ...d.buyer, relation: 'Bản thân' };
  const dmy = (iso: string) => iso.split('-').reverse().join('/');
  const rows: [string, string][] = [
    ['Bảo hiểm', MIC_NAME],
    ['Người được bảo hiểm', p.name.toUpperCase()],
    ['Ngày sinh', dmy(p.dob)],
    ['Số CCCD / Hộ chiếu', p.idNumber],
    ['Giới tính', p.gender],
    ['Quan hệ với người đăng ký', p.relation],
    ['Người đăng ký', d.buyer.name + ' · CCCD ' + d.buyer.idNumber],
    ['Điện thoại', d.buyer.phone],
    ['Email nhận Giấy chứng nhận', d.buyer.email],
    ['Địa chỉ', d.buyer.address],
  ];
  if (serials.length) rows.push(['Số seri', serials.join(' + ')]);
  return (
    <div className="ap-summary" id="ap-mic-summary">
      <dl>{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v || '—'}</dd></div>)}</dl>
      <b>Quyền lợi</b>
      <ul>{INSURER_POINTS.mic.map((t) => <li key={t}>{t}</li>)}</ul>
      <p className="tiny muted">{note}</p>
    </div>
  );
}

export function ApplicationWizard({ program, account, onDone, orderSlot }: {
  program: PublicProgram;
  account: { name: string; phone: string; email: string };
  onDone: () => void;
  /** Đăng ký cho suất của đơn hàng web: không chụp seri, ghi Bản yêu cầu vào suất có sẵn của đơn. */
  orderSlot?: OrderSlot;
}) {
  const forOrder = !!orderSlot;
  const [step, setStep] = React.useState<Step>('id');
  const [app, setApp] = React.useState<ApplicationInput>(() => emptyApplication(account));
  const [errors, setErrors] = React.useState<ApplicationErrors>({});
  const [formError, setFormError] = React.useState('');
  const [scanStage, setScanStage] = React.useState('');
  const [scanError, setScanError] = React.useState('');
  const [filledFromImage, setFilledFromImage] = React.useState(false);
  const [slots, setSlots] = React.useState<SerialSlot[]>([EMPTY_SLOT, EMPTY_SLOT]);
  const [busySlots, setBusySlots] = React.useState<boolean[]>([false, false]);
  const serialBusy = busySlots.some(Boolean);
  const patchSlot = (index: number, patch: Partial<SerialSlot>) => {
    setSlots((list) => list.map((s, i) => (i === index ? { ...s, ...patch } : s)));
    setFormError('');
  };
  const options = React.useMemo(() => insurerOptions(program), [program]);
  // Chỉ có 1 bảo hiểm → chọn sẵn; từ 2 trở lên khách phải tự chọn.
  const insurer = (app.insurer || (options.length === 1 ? options[0].key : '')) as '' | Insurer;
  const isMic = insurer === 'mic';
  const needSerials = forOrder || !app.riceType ? 0 : serialsNeeded(app.riceType, program.minOrderKg);
  /** Bản đăng ký đầy đủ: thêm bảo hiểm đã chọn và số seri các túi. */
  const full: ApplicationInput = {
    ...app,
    insurer,
    serial: needSerials > 0 ? slots[0].serial : '',
    serialRead: needSerials > 0 ? slots[0].read : '',
    serial2: needSerials > 1 ? slots[1].serial : '',
    serialRead2: needSerials > 1 ? slots[1].read : '',
  };
  const serials = [full.serial, full.serial2].map(normalizeSerial).filter(Boolean);
  const [docBlob, setDocBlob] = React.useState<Blob | null>(null);
  const [docError, setDocError] = React.useState('');
  const [otp, setOtp] = React.useState<{ otpId: string; to: string; channel: 'sms' | 'email'; expiresAt: number; devCode?: string } | null>(null);
  const [otpChannel, setOtpChannel] = React.useState<'sms' | 'email'>('sms');
  React.useEffect(() => {
    let alive = true;
    fetchApplyChannel().then((r) => { if (alive && r && (r.channel === 'sms' || r.channel === 'email')) setOtpChannel(r.channel); }).catch(() => {});
    return () => { alive = false; };
  }, []);
  const [otpCode, setOtpCode] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [now, setNow] = React.useState(() => Date.now());
  const [done, setDone] = React.useState<MyPolicy | null>(null);
  const [resendAt, setResendAt] = React.useState(0);
  const topRef = React.useRef<HTMLDivElement | null>(null);

  // Tài khoản tải xong sau khi mở trang → điền SĐT / email / họ tên nếu khách chưa gõ.
  React.useEffect(() => {
    setApp((a) => ({
      ...a,
      buyer: { ...a.buyer, name: a.buyer.name || account.name, phone: a.buyer.phone || account.phone, email: a.buyer.email || account.email },
    }));
  }, [account.name, account.phone, account.email]);

  React.useEffect(() => {
    if (step !== 'otp') return undefined;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [step]);

  const programInfo = React.useMemo(() => programBenefitAmounts(program.durationDays || 30), [program]);

  const go = (next: Step) => {
    setStep(next);
    setFormError('');
    // Cuộn tức thì lên đầu khung (trừ thanh header cố định) sau khi bước mới hiện ra — cuộn "smooth" bị huỷ khi
    // trang ngắn lại đột ngột (bước 2 dài → bước 3 ngắn) và để khách kẹt ở chân trang.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const el = topRef.current;
      if (!el) return;
      const header = document.querySelector('header') as HTMLElement | null;
      const offset = (header ? header.getBoundingClientRect().height : 0) + 12;
      window.scrollTo({ top: Math.max(0, el.getBoundingClientRect().top + window.scrollY - offset), behavior: 'auto' });
    }));
  };

  // ---- bước 1
  const scanBuyer = async (file: File) => {
    setScanError('');
    try {
      const fields = await readIdImage(file, setScanStage);
      setApp((a) => ({ ...a, buyer: applyIdFields(a.buyer, fields) }));
      setFilledFromImage(true);
    } catch (e: any) {
      const code = e && e.data && e.data.code;
      setScanError(code === 'ocr_disabled'
        ? 'Không tìm thấy mã QR trên ảnh. Hãy chụp rõ mặt trước CCCD (thấy rõ mã QR ở góc trên bên phải), hoặc bỏ qua và tự nhập ở bước sau.'
        : errorMessage(e));
    } finally {
      setScanStage('');
    }
  };

  // ---- bước 2
  const showErrors = (found: ApplicationErrors) => {
    setErrors(found);
    const first = fieldOrder.find((f) => found[f]) || Object.keys(found)[0];
    if (!first) return;
    setFormError(found[first]);
    setTimeout(() => scrollTo(first === 'consent' ? 'ap-consent' : fieldId(first)), 30);
  };

  const submitInfo = () => {
    const found = checkApplicationInfo(full);
    if (!app.consent) found.consent = 'Vui lòng đánh dấu đồng ý Điều khoản bảo vệ dữ liệu cá nhân và Cam kết.';
    if (Object.keys(found).length) { showErrors(found); return; }
    setErrors({});
    go('preview');
    buildPreview();
  };

  /** Bước 1 → 2: đã chọn bảo hiểm; mua ngoài thì đủ ảnh + số seri hợp lệ, chưa dùng. Ảnh CCCD không bắt buộc. */
  const submitStart = () => {
    if (scanStage || serialBusy) return;
    const stop = (message: string, id: string) => { setFormError(message); scrollTo(id); };
    if (!insurer) { stop('Vui lòng chọn 1 trong ' + options.length + ' bảo hiểm.', 'ap-insurer'); return; }
    if (!forOrder) {
      if (!app.riceType) { stop('Vui lòng chọn loại gạo bạn đã mua.', 'ap-rice'); return; }
      for (let i = 0; i < needSerials; i += 1) {
        const suffix = i ? '-2' : '';
        const which = needSerials > 1 ? ' của túi thứ ' + (i + 1) : '';
        const slot = slots[i];
        if (!slot.photo) { stop('Vui lòng chụp ảnh số seri' + which + '.', 'ap-serial-photo' + suffix); return; }
        const serial = normalizeSerial(slot.serial);
        if (serial.length < 4 || serial.length > 32) { stop('Số seri' + which + ' gồm 4–32 chữ và số, như in trên bao bì.', 'ap-serial' + suffix); return; }
        if (slot.kind === 'used' && serial === slot.read) { stop(slot.text, 'ap-serial' + suffix); return; }
      }
      if (needSerials > 1 && serials[0] === serials[1]) { stop('Hai số seri đang giống nhau. Vui lòng chụp số seri của 2 túi khác nhau.', 'ap-serial-2'); return; }
    }
    go('info');
  };

  // ---- bước 3
  const buildPreview = () => {
    setDocBlob(null);
    setDocError('');
    if (isMic) return; // MIC: xem bản tóm tắt trên màn hình
    fillApplicationDocx(full, programInfo, {
      startAt: Math.floor(Date.now() / 1000),
      note: orderSlot
        ? 'Bản xem trước · Đơn hàng ' + orderSlot.orderCode + ' · suất ' + orderSlot.seq + (orderSlot.orderConfirmed ? ' · Thời hạn bảo hiểm tính từ lúc bạn xác nhận OTP' : ' · Bảo hiểm có hiệu lực khi Việt Cam xác nhận đơn hàng')
        : 'Bản xem trước · Số seri bao bì: ' + serials.join(' + ') + ' · Thời hạn bảo hiểm tính từ lúc bạn xác nhận OTP',
    })
      .then(setDocBlob)
      .catch((e) => setDocError(errorMessage(e)));
  };

  /** Lỗi server có `field` → đưa khách về đúng bước, đánh dấu ô sai. */
  const routeServerError = (e: any) => {
    const field: string = (e && e.data && e.data.field) || '';
    const code: string = (e && e.data && e.data.code) || '';
    const message = errorMessage(e);
    if (code === 'slot_done' || code === 'slot_closed') {
      setFormError(message);
      return true;
    }
    if (field === 'insurer' || field === 'riceType') {
      go('id');
      setFormError(message);
      return true;
    }
    if (/^serial(Photo)?2?$/.test(field) || code === 'serial_used') {
      go('id');
      patchSlot(/2$/.test(field) ? 1 : 0, { kind: code === 'serial_used' ? 'used' : 'manual', text: message });
      setFormError(message);
      return true;
    }
    if (field && field !== 'code') {
      go('info');
      showErrors({ [field]: message });
      return true;
    }
    return false;
  };

  const photos = { serialPhoto: slots[0].photo, serialPhoto2: needSerials > 1 ? slots[1].photo : undefined };

  const sendOtp = async () => {
    setBusy(true);
    setFormError('');
    try {
      const r = await requestApplyOtp(orderSlot
        ? { application: applicationPayload(full), policyCode: orderSlot.code }
        : { application: applicationPayload(full), ...photos });
      const channel = r.channel === 'email' ? 'email' : 'sms';
      setOtpChannel(channel);
      setOtp({ otpId: r.otpId, to: r.to || r.phone, channel, expiresAt: Date.now() + r.expiresIn * 1000, devCode: r.devCode });
      setOtpCode('');
      setResendAt(Date.now() + 60000);
      setNow(Date.now());
      if (step !== 'otp') go('otp');
      toast('Đã gửi mã OTP tới ' + (r.to || r.phone), 'ok');
    } catch (e) {
      if (!routeServerError(e)) setFormError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  // ---- bước 4
  const submitOtp = async (event?: any) => {
    if (event) event.preventDefault();
    if (!otp) return;
    const code = otpCode.replace(/\D/g, '');
    if (code.length !== 6) { setFormError('Mã OTP gồm 6 chữ số.'); return; }
    setBusy(true);
    setFormError('');
    try {
      const r = await confirmApply(orderSlot
        ? { otpId: otp.otpId, code, application: applicationPayload(full), policyCode: orderSlot.code }
        : { otpId: otp.otpId, code, application: applicationPayload(full), ...photos });
      setDone(r.policy);
      setOtp(null);
      go('done');
      onDone();
    } catch (e: any) {
      const c = e && e.data && e.data.code;
      if (c === 'otp_payload') { go('preview'); buildPreview(); setFormError(errorMessage(e)); }
      else if (!routeServerError(e)) setFormError(errorMessage(e));
      if (c === 'otp_expired') setOtp((o) => (o ? { ...o, expiresAt: 0 } : o));
    } finally {
      setBusy(false);
    }
  };

  const registerAnother = () => {
    setDone(null);
    setSlots([EMPTY_SLOT, EMPTY_SLOT]);
    setApp((a) => ({ ...a, insurer: '', riceType: '', consent: false }));
    setDocBlob(null);
    setScanError('');
    go('id');
  };

  const setBuyer = (buyer: BuyerInput) => { setApp((a) => ({ ...a, buyer })); setErrors({}); };
  const setInsured = (insured: InsuredPersonInput) => { setApp((a) => ({ ...a, insured })); setErrors({}); };
  const ben = app.beneficiary;
  const benErr = (k: string) => (errors['beneficiary.' + k] ? <small className="ck-err">{errors['beneficiary.' + k]}</small> : null);
  const otpLeft = otp ? Math.max(0, Math.round((otp.expiresAt - now) / 1000)) : 0;
  const resendLeft = Math.max(0, Math.round((resendAt - now) / 1000));

  return (
    <div className="card pad ap-wizard" id="ap-wizard" ref={topRef}>
      {step !== 'done' ? <Steps step={step} choose={options.length > 1} /> : null}

      {step === 'id' ? (
        <section className="ap-body" id="ap-step-id">
          <h2 className="ap-title">{options.length > 1 ? 'Bước 1 · Chọn bảo hiểm & chụp ảnh' : 'Bước 1 · Chụp ảnh'}</h2>
          <p className="ap-lead">
            {forOrder
              ? <>Suất này đã gắn với đơn hàng <b>{orderSlot!.orderCode}</b> nên không cần chụp số seri.</>
              : 'Hệ thống tự đọc ảnh CCCD, số seri và điền sẵn — bạn kiểm tra lại ở bước sau.'}
          </p>
          <p className="ap-term" id="ap-term">
            <Icon name="calendar-days" size={17} />
            <span>Thời hạn bảo hiểm <b>{program.durationDays === 30 ? '1 tháng (30 ngày)' : (program.durationDays || 30) + ' ngày'}</b>, tính từ {forOrder && !orderSlot!.orderConfirmed ? 'khi Việt Cam xác nhận đơn hàng' : 'lúc bạn đăng ký xong'}. {orderSlot && orderSlot.registerBy ? <>Đăng ký trước hết ngày <b>{new Date(orderSlot.registerBy * 1000).toLocaleDateString('vi-VN')}</b>.</> : <>Đăng ký trong <b>{REGISTER_DAYS} ngày</b> kể từ khi mua gạo.</>}</span>
          </p>

          {options.length > 1 ? (
            <div className="ap-scan-block" id="ap-insurer" tabIndex={-1}>
              <h3 className="ap-sub">Chọn 1 trong {options.length} bảo hiểm *</h3>
              <div className="ins-cards" role="radiogroup" aria-label="Chọn bảo hiểm">
                {options.map((o) => (
                  <label key={o.key} className={'ins-card' + (insurer === o.key ? ' on' : '')} id={'ap-insurer-' + o.key}>
                    <input type="radio" name="ap-insurer" checked={insurer === o.key}
                      onChange={() => { setApp((a) => ({ ...a, insurer: o.key as Insurer, consent: false })); setFormError(''); setErrors({}); }} />
                    <span className="ins-head">
                      <span className="ins-logo">{o.logo ? <img src={o.logo} alt={o.title} /> : <b>{o.title}</b>}</span>
                      <span className="ins-pick"><i aria-hidden="true"><Icon name="check" size={13} /></i>{insurer === o.key ? 'Đã chọn' : 'Chọn'}</span>
                    </span>
                    {o.amount > 0 ? (
                      <span className="ins-total"><small>Quyền lợi đến</small><b>{money(o.amount)}</b></span>
                    ) : null}
                    <span className="ins-rows">
                      {INSURER_ROWS[o.key as Insurer].map((b) => <BenefitRow key={b.title} title={b.title} amount={b.amount} />)}
                    </span>
                    {INSURER_FOOT[o.key as Insurer] ? <span className="ins-foot">{INSURER_FOOT[o.key as Insurer]}</span> : null}
                  </label>
                ))}
              </div>
              <p className="tiny muted" style={{ margin: '8px 0 0' }}>Mỗi suất chỉ chọn được 1 bảo hiểm, đăng ký xong không đổi được. Điều kiện tham gia xem ở bước sau.</p>
            </div>
          ) : null}

          {forOrder ? null : (
            <div className="ap-scan-block" id="ap-rice" tabIndex={-1}>
              <h3 className="ap-sub">Bạn đã mua loại gạo nào? *</h3>
              <div className="ap-ben-options" role="radiogroup" aria-label="Loại gạo đã mua">
                {([['tim-than', 'Gạo tím than', 'Túi 2kg — mỗi túi 1 suất, chụp 1 số seri.'],
                  ['other', 'Các loại gạo khác', serialsNeeded('other', program.minOrderKg) > 1
                    ? 'Túi 5kg — đủ ' + program.minOrderKg + 'kg được 1 suất, chụp số seri của 2 túi.'
                    : 'Chụp 1 số seri.']] as const).map(([key, label, desc]) => (
                  <label key={key} className={'ap-ben-option' + (app.riceType === key ? ' on' : '')} id={'ap-rice-' + key}>
                    <input type="radio" name="ap-rice" checked={app.riceType === key} disabled={serialBusy}
                      onChange={() => { setApp((a) => ({ ...a, riceType: key })); setFormError(''); }} />
                    <span><b>{label}</b><small>{desc}</small></span>
                  </label>
                ))}
              </div>
            </div>
          )}

          <div className="ap-scan-block" id="ap-id-block">
            <h3 className="ap-sub">Ảnh CCCD hoặc VNeID</h3>
            <p className="tiny muted" style={{ margin: '0 0 8px' }}>
              Mặt trước <b>CCCD gắn chip</b> của người đứng tên đăng ký, hoặc ảnh chụp màn hình <b>thẻ căn cước trên VNeID</b>.
            </p>
            {filledFromImage && !scanStage ? (
              <div className="ap-scan-done" id="ap-id-done">
                <Icon name="check-circle" size={18} />
                <span><b>{app.buyer.name || 'Đã đọc thông tin'}</b>{app.buyer.idNumber ? ' · CCCD ' + app.buyer.idNumber : ''}{app.buyer.dob ? ' · ' + app.buyer.dob.split('-').reverse().join('/') : ''}</span>
              </div>
            ) : null}
            <PhotoButtons id="ap-id" onFile={scanBuyer} busy={!!scanStage} primary={filledFromImage ? 'Chụp lại' : 'Chụp CCCD'} />
            {scanStage ? <div className="ap-scan-status" role="status"><span className="spinner" aria-hidden="true" /> {scanStage}</div> : null}
            {scanError ? <div className="form-error" id="ap-id-error" role="alert">{scanError}</div> : null}
            <p className="tiny muted" style={{ margin: '6px 0 0' }}>
              <Icon name="shield-check" size={13} /> Ảnh CCCD chỉ dùng để đọc thông tin, không được lưu lại. Không chụp được? Bỏ qua và tự nhập ở bước sau.
            </p>
          </div>

          {needSerials > 0 ? (
            <div className="ap-scan-block" id="ap-serials">
              <h3 className="ap-sub">{needSerials > 1 ? 'Số seri trên 2 túi gạo *' : 'Số seri trên bao bì *'}</h3>
              <p className="tiny muted" style={{ margin: '0 0 8px' }}>Bấm <b>Chụp số seri</b>, đưa dãy số in trên túi gạo Việt Cam vào giữa khung rồi chụp. Mỗi số seri chỉ đăng ký bảo hiểm được 01 lần.</p>
              {slots.slice(0, needSerials).map((slot, i) => (
                <SerialBlock key={i} suffix={i ? '-2' : ''} title={needSerials > 1 ? 'Túi thứ ' + (i + 1) : ''} slot={slot} error={formError}
                  onChange={(patch) => patchSlot(i, patch)}
                  onBusy={(b) => setBusySlots((list) => list.map((x, k) => (k === i ? b : x)))} />
              ))}
            </div>
          ) : null}

          {formError ? <div className="form-error" role="alert" id="ap-start-error">{formError}</div> : null}
          <div className="ap-nav">
            <button className="btn btn-lg" type="button" id="ap-start-next" onClick={submitStart} disabled={!!scanStage || serialBusy}>
              {scanStage || serialBusy ? 'Đang đọc ảnh…' : 'Tiếp tục'}
            </button>
          </div>
        </section>
      ) : null}

      {step === 'info' ? (
        <section className="ap-body" id="ap-step-info">
          <h2 className="ap-title">Bước 2 · Kiểm tra thông tin</h2>
          {filledFromImage ? <div className="notice tiny">Đã điền từ ảnh. Vui lòng kiểm tra từng ô, nhất là ngày sinh và số CCCD.</div> : null}

          {isMic ? (
            <div className="ap-eligible" id="ap-mic-eligible">
              <b>Ai được tham gia {MIC_NAME}?</b>
              <ul>{MIC_ELIGIBILITY.map((t) => <li key={t}>{t}</li>)}</ul>
              <p className="tiny muted">{MIC_TREATMENT_NOTE}</p>
            </div>
          ) : null}

          <h3 className="ap-sub">Bên mua bảo hiểm</h3>
          <PersonFields prefix="buyer" value={app.buyer} errors={errors} onChange={setBuyer} otpChannel={otpChannel} emailRequired={isMic} />

          <h3 className="ap-sub">Người được bảo hiểm</h3>
          <label className="ka-consent" id="ap-same">
            <input type="checkbox" checked={app.insuredSameAsBuyer} onChange={(e: any) => { setApp((a) => ({ ...a, insuredSameAsBuyer: e.target.checked })); setErrors({}); }} />
            <span>Bên mua bảo hiểm cũng là người được bảo hiểm</span>
          </label>
          {app.insuredSameAsBuyer ? null : (
            <>
              <ScanIdInline id="ap-insured-scan" onFields={(f) => setApp((a) => ({ ...a, insured: applyIdFields(a.insured, f) }))} />
              <PersonFields prefix="insured" value={app.insured} errors={errors} onChange={setInsured} />
            </>
          )}

          {isMic ? null : <>
          <h3 className="ap-sub">Người thụ hưởng</h3>
          <p className="tiny muted" style={{ margin: '0 0 6px' }}>Người nhận tiền bảo hiểm nếu người được bảo hiểm qua đời. Quyền lợi nằm viện, phẫu thuật, thương tật trả cho chính người được bảo hiểm.</p>
          <div className="ap-ben-options" role="radiogroup" aria-label="Người thụ hưởng">
            {BENEFICIARY_OPTIONS.map(({ mode, label, desc }) => (
              <label key={mode} className={'ap-ben-option' + (ben.mode === mode ? ' on' : '')} id={'ap-ben-' + mode}>
                <input type="radio" name="ap-ben" checked={ben.mode === mode} onChange={() => setApp((a) => ({ ...a, beneficiary: { ...a.beneficiary, mode } }))} />
                <span><b>{label}</b><small>{desc}</small></span>
              </label>
            ))}
          </div>
          {ben.mode === 'designated' ? (
            <>
            <ScanIdInline
              id="ap-beneficiary-scan"
              hint="Có ảnh CCCD / VNeID của người thụ hưởng? Chụp để tự điền họ tên và số CCCD (không bắt buộc)."
              onFields={(f) => setApp((a) => ({ ...a, beneficiary: { ...a.beneficiary, name: f.name || a.beneficiary.name, idNumber: f.idNumber || a.beneficiary.idNumber } }))}
            />
            <div className="grid-2">
              <div className="field">
                <label htmlFor="ap-beneficiary-name">Họ và tên người thụ hưởng *</label>
                <input className={'input' + (errors['beneficiary.name'] ? ' ck-invalid' : '')} id="ap-beneficiary-name" value={ben.name} onChange={(e: any) => setApp((a) => ({ ...a, beneficiary: { ...a.beneficiary, name: e.target.value } }))} />
                {benErr('name')}
              </div>
              <div className="field">
                <label htmlFor="ap-beneficiary-idNumber">Số CCCD / Hộ chiếu *</label>
                <input className={'input' + (errors['beneficiary.idNumber'] ? ' ck-invalid' : '')} id="ap-beneficiary-idNumber" maxLength={16} value={ben.idNumber} onChange={(e: any) => setApp((a) => ({ ...a, beneficiary: { ...a.beneficiary, idNumber: e.target.value } }))} />
                {benErr('idNumber')}
              </div>
              <div className="field" style={{ gridColumn: '1 / -1' }}>
                <label htmlFor="ap-beneficiary-relation">Mối quan hệ với người được bảo hiểm *</label>
                <input className={'input' + (errors['beneficiary.relation'] ? ' ck-invalid' : '')} id="ap-beneficiary-relation" maxLength={60} value={ben.relation} onChange={(e: any) => setApp((a) => ({ ...a, beneficiary: { ...a.beneficiary, relation: e.target.value } }))} placeholder="VD: Vợ, Con, Mẹ…" />
                {benErr('relation')}
              </div>
            </div>
            </>
          ) : null}

          </>}

          <details className="ap-terms">
            <summary>Điều khoản bảo vệ dữ liệu cá nhân &amp; Cam kết (bấm để đọc)</summary>
            <ul>{(isMic ? MIC_COMMITMENTS : COMMITMENTS).map((t) => <li key={t}>{t}</li>)}</ul>
            {isMic ? null : <p className="tiny muted">
              Quy tắc bảo hiểm Sức khỏe toàn diện (Quyết định 0680/2025-BM/CN của Bảo Minh):{' '}
              <a href="https://www.baominh.com.vn/bao-hiem-suc-khoe-toan-dien" target="_blank" rel="noopener">baominh.com.vn</a>.
              Người được bảo hiểm từ đủ 15 ngày tuổi đến 65 tuổi.
            </p>}
          </details>
          <label className={'ka-consent' + (errors.consent ? ' err' : '')} id="ap-consent">
            <input type="checkbox" checked={app.consent} onChange={(e: any) => { setApp((a) => ({ ...a, consent: e.target.checked })); setErrors({}); }} />
            {isMic
              ? <span>Người được bảo hiểm <b>đủ điều kiện tham gia</b> nêu trên; tôi đồng ý các <b>Cam kết</b> và cho Việt Cam chuyển thông tin này cho MIC.</span>
              : <span>Tôi đã đọc, hiểu và đồng ý <b>Điều khoản bảo vệ dữ liệu cá nhân</b> và các <b>Cam kết</b> trong Bản yêu cầu bảo hiểm của Bảo Minh.</span>}
          </label>

          {formError ? <div className="form-error" role="alert" id="ap-info-error">{formError}</div> : null}
          <div className="ap-nav">
            <button className="btn btn-ghost" type="button" onClick={() => go('id')}>Quay lại</button>
            <button className="btn btn-lg" type="button" id="ap-info-next" onClick={submitInfo}>Tiếp tục</button>
          </div>
        </section>
      ) : null}

      {step === 'preview' ? (
        <section className="ap-body" id="ap-step-preview">
          <h2 className="ap-title">{isMic ? 'Bước 3 · Kiểm tra lại thông tin' : 'Bước 3 · Xem trước Bản yêu cầu bảo hiểm'}</h2>
          <p className="ap-lead">{isMic ? 'Đây là thông tin sẽ chuyển cho MIC để cấp bảo hiểm. ' : 'Đây là Bản yêu cầu bảo hiểm của Bảo Minh đã điền thông tin của bạn. '}Kiểm tra kỹ; nếu có sai sót bấm <b>Sửa thông tin</b> — các ô bạn đã nhập vẫn được giữ nguyên.</p>
          {isMic ? <MicSummary app={full} serials={serials} note={'Thời hạn ' + (program.durationDays || 30) + ' ngày. Giấy chứng nhận do MIC cấp và gửi qua email.'} />
            : docError ? <div className="form-error">{docError}</div> : <DocxViewer blob={docBlob} id="ap-docx" />}
          {formError ? <div className="form-error" role="alert" id="ap-preview-error">{formError}</div> : null}
          <div className="ap-nav">
            <button className="btn btn-ghost" type="button" id="ap-preview-edit" onClick={() => go('info')}><Icon name="pencil" size={15} /> Sửa thông tin</button>
            {docBlob ? (
              <button className="btn btn-outline" type="button" onClick={() => saveBlob(docBlob, 'Ban-yeu-cau-bao-hiem-' + (orderSlot ? orderSlot.code : serials.join('-')) + '.docx')}>
                <Icon name="download" size={15} /> Tải file Word
              </button>
            ) : null}
            <button className="btn btn-lg" type="button" id="ap-preview-agree" onClick={sendOtp} disabled={busy || (!isMic && !docBlob)}>
              {busy ? 'Đang gửi mã…' : 'Đồng ý & nhận mã OTP'}
            </button>
          </div>
          <p className="tiny muted">{otpChannel === 'email'
            ? 'Mã OTP sẽ gửi tới email ' + (app.buyer.email.trim() || account.email || 'tài khoản của bạn') + '.'
            : 'Mã OTP sẽ gửi tới số ' + app.buyer.phone + ' (Bên mua bảo hiểm).'}</p>
        </section>
      ) : null}

      {step === 'otp' ? (
        <form className="ap-body" id="ap-step-otp" onSubmit={submitOtp} noValidate>
          <h2 className="ap-title">Bước 4 · Xác nhận bằng mã OTP</h2>
          <p className="ap-lead">{'Nhập mã 6 số vừa gửi tới ' + (otp && otp.channel === 'email' ? 'email ' : 'số ') + (otp ? otp.to : '') + '. ' + (isMic ? 'Xác nhận xong là hoàn tất đăng ký.' : forOrder && !orderSlot!.orderConfirmed ? 'Bảo hiểm có hiệu lực khi Việt Cam xác nhận đơn hàng.' : 'Xác nhận xong, bảo hiểm có hiệu lực ngay.')}</p>
          {otp && otp.channel === 'email' ? <p className="tiny muted">Không thấy thư? Xem cả mục Spam / Quảng cáo, hoặc bấm Gửi lại mã sau 1 phút.</p> : null}
          {otp && otp.devCode ? <div className="notice tiny">{'Chế độ chạy thử — mã OTP: ' + otp.devCode}</div> : null}
          <input className="input ap-otp" id="ap-otp" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={otpCode}
            onChange={(e: any) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="••••••" aria-label="Mã OTP" />
          <p className="tiny muted">{otpLeft > 0 ? 'Mã còn hiệu lực ' + Math.floor(otpLeft / 60) + ':' + String(otpLeft % 60).padStart(2, '0') : 'Mã đã hết hạn — bấm Gửi lại mã.'}</p>
          {formError ? <div className="form-error" role="alert" id="ap-otp-error">{formError}</div> : null}
          <div className="ap-nav">
            <button className="btn btn-ghost" type="button" onClick={() => go('preview')}>Quay lại</button>
            <button className="btn btn-outline" type="button" id="ap-otp-resend" onClick={sendOtp} disabled={busy || resendLeft > 0}>
              {resendLeft > 0 ? 'Gửi lại mã (' + resendLeft + 's)' : 'Gửi lại mã'}
            </button>
            <button className="btn btn-lg" type="submit" id="ap-otp-submit" disabled={busy || otpCode.length !== 6 || otpLeft <= 0}>
              {busy ? 'Đang xác nhận…' : 'Xác nhận đăng ký'}
            </button>
          </div>
        </form>
      ) : null}

      {step === 'done' && done ? (
        <section className="bt-paid" id="ap-done" role="status">
          <span className="bt-paid-icon" aria-hidden="true"><Icon name="check" size={30} /></span>
          <div>
            <b className="bt-paid-title">{'Đăng ký ' + (isMic ? MIC_NAME : 'bảo hiểm Bảo Minh') + ' thành công'}</b>
            <p>{'Người được bảo hiểm: ' + done.beneficiaryName + ' (CCCD ' + done.beneficiaryId + ').'}</p>
            <p className="tiny muted">
              {'Mã suất ' + done.code + (done.serial ? ' · seri ' + done.serial : '') + (done.expiresAt ? ' · hiệu lực đến ' + new Date(done.expiresAt * 1000).toLocaleDateString('vi-VN') : '') + '. '}
              {forOrder && done.status === 'issued'
                ? 'Bảo hiểm có hiệu lực khi Việt Cam xác nhận đơn hàng ' + orderSlot!.orderCode + '. '
                : ''}
              {isMic
                ? 'MIC sẽ gửi Giấy chứng nhận tới email ' + app.buyer.email.trim() + ' sau khi nhận thông tin từ Việt Cam.'
                : 'Bạn xem lại Giấy chứng nhận bất cứ lúc nào tại Tài khoản → Bảo hiểm của tôi.'}
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
              {done.hasCertificate ? <a className="btn btn-sm" href={'/bao-hiem/giay-chung-nhan/' + encodeURIComponent(done.code)} id="ap-cert">Xem giấy chứng nhận</a> : null}
              {done.hasApplication ? <a className="btn btn-outline btn-sm" href={'/bao-hiem/ban-yeu-cau/' + encodeURIComponent(done.code)} id="ap-app-doc">Xem Bản yêu cầu</a> : null}
              {forOrder
                ? <a className="btn btn-ghost btn-sm" href={'/don-hang/' + encodeURIComponent(orderSlot!.orderCode) + '#order-insurance'} id="ap-back-order">Về đơn hàng</a>
                : <button className="btn btn-ghost btn-sm" type="button" id="ap-another" onClick={registerAnother}>Đăng ký túi gạo khác</button>}
            </div>
          </div>
        </section>
      ) : null}
    </div>
  );
}

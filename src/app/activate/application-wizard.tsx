// Đăng ký bảo hiểm Bảo Minh khi mua gạo tại cửa hàng / đại lý (quét QR trên bao bì → /kich-hoat).
// Theo mẫu "Bản yêu cầu bảo hiểm" (IE_1) của Bảo Minh, 5 bước:
//   1. Ảnh CCCD / VNeID → tự điền (đọc mã QR ngay trên máy; không được thì nhờ AI đọc chữ ở server).
//   2. Kiểm tra & điền form: Bên mua bảo hiểm, Người được bảo hiểm, Người thụ hưởng, đồng ý điều khoản.
//   3. Chụp ảnh số seri trên bao bì → hệ thống đọc seri, khách kiểm tra; seri đã dùng thì không cho đăng ký.
//   4. Xem trước Bản yêu cầu (điền vào đúng mẫu .docx). Sai thì quay lại sửa — dữ liệu được giữ nguyên.
//   5. Nhập mã OTP gửi về số điện thoại (SMS) hoặc email Bên mua bảo hiểm (admin chọn kênh) → suất có hiệu lực ngay.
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
import type { ApplicationErrors, ApplicationInput, BuyerInput, InsuredPersonInput } from '../../lib/bao-minh-application.ts';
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
  { key: 'id', label: 'CCCD & số seri' },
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

function Steps({ step, forOrder }: { step: Step; forOrder?: boolean }) {
  const at = STEPS.findIndex((s) => s.key === step);
  return (
    <ol className="ap-steps" aria-label="Các bước đăng ký">
      {STEPS.map((s, i) => (
        <li key={s.key} className={i < at || step === 'done' ? 'done' : i === at ? 'on' : ''}>
          <span className="ap-step-no">{i < at || step === 'done' ? <Icon name="check" size={13} /> : i + 1}</span>
          <span className="ap-step-label">{forOrder && s.key === 'id' ? 'Ảnh CCCD' : s.label}</span>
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
  value: T;
  errors: ApplicationErrors;
  onChange: (next: T) => void;
}

function PersonFields<T extends BuyerInput | InsuredPersonInput>({ prefix, value, errors, onChange, otpChannel = 'sms' }: PersonProps<T>) {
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
        <label htmlFor={fieldId(k('email'))}>{isBuyer && otpChannel === 'email' ? 'Email (nhận mã OTP)' : 'Email'}</label>
        <input className={cls('email')} id={fieldId(k('email'))} inputMode="email" autoComplete={isBuyer ? 'email' : 'off'} value={v.email} onChange={(e: any) => set('email', e.target.value)}
          placeholder={isBuyer && otpChannel === 'email' ? 'Để trống thì gửi mã tới email tài khoản' : 'Không bắt buộc'} />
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
  const [serialPhoto, setSerialPhoto] = React.useState('');
  const [serialCrop, setSerialCrop] = React.useState('');
  const [cameraOpen, setCameraOpen] = React.useState(false);
  const serialFileRef = React.useRef<HTMLInputElement | null>(null);
  const [serialBusy, setSerialBusy] = React.useState(false);
  const [serialState, setSerialState] = React.useState<{ kind: '' | 'ok' | 'used' | 'manual'; text: string }>({ kind: '', text: '' });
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
    const found = checkApplicationInfo(app);
    if (!app.consent) found.consent = 'Vui lòng đánh dấu đồng ý Điều khoản bảo vệ dữ liệu cá nhân và Cam kết.';
    if (Object.keys(found).length) { showErrors(found); return; }
    setErrors({});
    go('preview');
    buildPreview();
  };

  // ---- bước 1 (số seri)
  /** photo: ảnh lưu làm bằng chứng; aiImage: ảnh gửi AI đọc (vùng cắt trong khung ngắm); code: mã máy tự quét được. */
  const readSerialFrom = async (photo: string, aiImage: string, code?: string) => {
    setSerialPhoto(photo);
    try {
      const r = code ? await checkSerialCode(code) : await scanSerialImage(aiImage);
      setApp((a) => ({ ...a, serial: r.serial, serialRead: r.serial }));
      setSerialState(r.used
        ? { kind: 'used', text: 'Số seri ' + r.serial + ' đã được dùng để đăng ký. Mỗi túi gạo chỉ đăng ký được 01 lần.' }
        : { kind: 'ok', text: (code ? 'Đã quét được mã.' : 'Đã đọc số seri từ ảnh.') + ' Vui lòng so lại với bao bì, sửa nếu chưa đúng.' });
    } catch (e: any) {
      setApp((a) => ({ ...a, serialRead: '' }));
      setSerialState({ kind: 'manual', text: errorMessage(e) + ' Bạn có thể chụp lại hoặc tự nhập số seri bên dưới.' });
    }
  };
  const pickSerial = async (file: File) => {
    setSerialBusy(true);
    setSerialState({ kind: '', text: '' });
    setSerialCrop('');
    setFormError('');
    try {
      const image = await compressForAi(file);
      await readSerialFrom(image, image);
    } catch (e) {
      toast(errorMessage(e), 'err');
    } finally {
      setSerialBusy(false);
    }
  };
  const onSerialShot = async (shot: SerialCapture) => {
    setCameraOpen(false);
    setSerialBusy(true);
    setSerialState({ kind: '', text: '' });
    setSerialCrop(shot.crop);
    setFormError('');
    try {
      await readSerialFrom(shot.photo, shot.crop, shot.code);
    } finally {
      setSerialBusy(false);
    }
  };
  const openSerialCamera = () => {
    if (cameraSupported()) setCameraOpen(true);
    else if (serialFileRef.current) serialFileRef.current.click();
  };

  /** Bước 1 → 2: bắt buộc có ảnh + số seri hợp lệ, chưa dùng. Ảnh CCCD không bắt buộc (khách tự nhập ở bước 2). */
  const submitStart = () => {
    if (scanStage || serialBusy) return;
    if (forOrder) { go('info'); return; }
    if (!serialPhoto) { setFormError('Vui lòng chụp ảnh số seri trên bao bì.'); scrollTo('ap-serial-photo'); return; }
    const serial = normalizeSerial(app.serial);
    if (serial.length < 4 || serial.length > 32) { setFormError('Số seri gồm 4–32 chữ và số, như in trên bao bì.'); scrollTo('ap-serial'); return; }
    if (serialState.kind === 'used' && serial === app.serialRead) { setFormError(serialState.text); scrollTo('ap-serial'); return; }
    go('info');
  };

  // ---- bước 3
  const buildPreview = () => {
    setDocBlob(null);
    setDocError('');
    fillApplicationDocx(app, programInfo, {
      startAt: Math.floor(Date.now() / 1000),
      note: orderSlot
        ? 'Bản xem trước · Đơn hàng ' + orderSlot.orderCode + ' · suất ' + orderSlot.seq + ' · Bảo hiểm có hiệu lực khi Việt Cam xác nhận đơn hàng'
        : 'Bản xem trước · Số seri bao bì: ' + normalizeSerial(app.serial) + ' · Thời hạn bảo hiểm tính từ lúc bạn xác nhận OTP',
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
    if (field === 'serial' || field === 'serialPhoto' || code === 'serial_used') {
      go('id');
      setSerialState({ kind: code === 'serial_used' ? 'used' : 'manual', text: message });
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

  const sendOtp = async () => {
    setBusy(true);
    setFormError('');
    try {
      const r = await requestApplyOtp(orderSlot
        ? { application: applicationPayload(app), policyCode: orderSlot.code }
        : { application: applicationPayload(app), serialPhoto });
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
        ? { otpId: otp.otpId, code, application: applicationPayload(app), policyCode: orderSlot.code }
        : { otpId: otp.otpId, code, application: applicationPayload(app), serialPhoto });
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
    setSerialPhoto('');
    setSerialState({ kind: '', text: '' });
    setApp((a) => ({ ...a, serial: '', serialRead: '', consent: false }));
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
      {step !== 'done' ? <Steps step={step} forOrder={forOrder} /> : null}

      {step === 'id' ? (
        <section className="ap-body" id="ap-step-id">
          {forOrder ? (
            <>
              <h2 className="ap-title">Bước 1 · Ảnh CCCD</h2>
              <p className="ap-lead">Chụp <b>CCCD</b> của Bên mua bảo hiểm để hệ thống tự điền sẵn — bạn kiểm tra lại ở bước sau. Không cần chụp số seri vì suất đã gắn với đơn hàng <b>{orderSlot!.orderCode}</b>.</p>
            </>
          ) : (
            <>
              <h2 className="ap-title">Bước 1 · Ảnh CCCD &amp; số seri</h2>
              <p className="ap-lead">Chụp 2 ảnh: <b>CCCD</b> của Bên mua bảo hiểm và <b>số seri</b> trên túi gạo. Hệ thống tự đọc và điền sẵn — bạn kiểm tra lại ở bước sau.</p>
            </>
          )}

          <div className="ap-scan-block" id="ap-id-block">
            <h3 className="ap-sub"><span className="ap-scan-no">1</span> CCCD hoặc VNeID</h3>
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

          {forOrder ? null : <div className="ap-scan-block" id="ap-serial-block">
            <h3 className="ap-sub"><span className="ap-scan-no">2</span> Số seri trên bao bì *</h3>
            <p className="tiny muted" style={{ margin: '0 0 8px' }}>Bấm <b>Chụp số seri</b>, đưa dãy số in trên túi gạo Việt Cam vào giữa khung rồi chụp. Mỗi số seri chỉ đăng ký bảo hiểm được 01 lần.</p>
            <div className={'ka-proof' + (formError && !serialPhoto ? ' err' : '')} id="ap-serial-photo">
              {serialPhoto ? <img src={serialCrop || serialPhoto} className={serialCrop ? 'ap-serial-cropped' : undefined} alt="Ảnh số seri trên bao bì" /> : (
                <span className="ka-proof-empty"><Icon name="scan-line" size={26} />{serialBusy ? 'Đang đọc số seri…' : 'Chưa có ảnh'}</span>
              )}
            </div>
            <div className="ap-photo-btns">
              <button type="button" className={'btn' + (serialBusy ? ' disabled' : '')} id="ap-serial-camera-open" disabled={serialBusy} onClick={openSerialCamera}>
                <Icon name="scan-line" size={16} /> {serialPhoto ? 'Chụp lại' : 'Chụp số seri'}
              </button>
              <label className={'btn btn-outline' + (serialBusy ? ' disabled' : '')} id="ap-serial-file">
                <Icon name="image" size={16} /> Chọn ảnh có sẵn
                <input type="file" accept="image/*" hidden disabled={serialBusy}
                  onChange={(e: any) => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if (f) pickSerial(f); }} />
              </label>
              <input ref={serialFileRef} type="file" accept="image/*" capture="environment" hidden
                onChange={(e: any) => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if (f) pickSerial(f); }} />
            </div>
            {cameraOpen ? (
              <SerialCamera onCapture={onSerialShot} onClose={() => setCameraOpen(false)}
                onUnavailable={(reason) => { setCameraOpen(false); toast(reason, 'err'); if (serialFileRef.current) serialFileRef.current.click(); }} />
            ) : null}
            {serialBusy ? <div className="ap-scan-status" role="status"><span className="spinner" aria-hidden="true" /> Đang đọc số seri…</div> : null}
            {serialPhoto && !serialBusy ? (
              <div className="field" style={{ marginTop: 10 }}>
                <label htmlFor="ap-serial">Số seri *</label>
                <input className={'input ap-serial-input' + (serialState.kind === 'used' ? ' ck-invalid' : '')} id="ap-serial" maxLength={40} value={app.serial}
                  autoCapitalize="characters" autoComplete="off"
                  onChange={(e: any) => { const v = e.target.value.toUpperCase(); setApp((a) => ({ ...a, serial: v })); if (serialState.kind === 'used') setSerialState({ kind: 'manual', text: '' }); }}
                  placeholder="Như in trên bao bì" />
                {serialState.text ? (
                  <small className={serialState.kind === 'used' ? 'ck-err' : serialState.kind === 'ok' ? 'ap-ok' : 'tiny muted'}>{serialState.text}</small>
                ) : null}
              </div>
            ) : null}
          </div>}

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

          <h3 className="ap-sub">Bên mua bảo hiểm</h3>
          <PersonFields prefix="buyer" value={app.buyer} errors={errors} onChange={setBuyer} otpChannel={otpChannel} />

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

          <details className="ap-terms">
            <summary>Điều khoản bảo vệ dữ liệu cá nhân &amp; Cam kết (bấm để đọc)</summary>
            <ul>{COMMITMENTS.map((t) => <li key={t}>{t}</li>)}</ul>
            <p className="tiny muted">
              Quy tắc bảo hiểm Sức khỏe toàn diện (Quyết định 0680/2025-BM/CN của Bảo Minh):{' '}
              <a href="https://www.baominh.com.vn/bao-hiem-suc-khoe-toan-dien" target="_blank" rel="noopener">baominh.com.vn</a>.
              Người được bảo hiểm từ đủ 15 ngày tuổi đến 65 tuổi.
            </p>
          </details>
          <label className={'ka-consent' + (errors.consent ? ' err' : '')} id="ap-consent">
            <input type="checkbox" checked={app.consent} onChange={(e: any) => { setApp((a) => ({ ...a, consent: e.target.checked })); setErrors({}); }} />
            <span>Tôi đã đọc, hiểu và đồng ý <b>Điều khoản bảo vệ dữ liệu cá nhân</b> và các <b>Cam kết</b> trong Bản yêu cầu bảo hiểm của Bảo Minh.</span>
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
          <h2 className="ap-title">Bước 3 · Xem trước Bản yêu cầu bảo hiểm</h2>
          <p className="ap-lead">Đây là Bản yêu cầu bảo hiểm của Bảo Minh đã điền thông tin của bạn. Kiểm tra kỹ; nếu có sai sót bấm <b>Sửa thông tin</b> — các ô bạn đã nhập vẫn được giữ nguyên.</p>
          {docError ? <div className="form-error">{docError}</div> : <DocxViewer blob={docBlob} id="ap-docx" />}
          {formError ? <div className="form-error" role="alert" id="ap-preview-error">{formError}</div> : null}
          <div className="ap-nav">
            <button className="btn btn-ghost" type="button" id="ap-preview-edit" onClick={() => go('info')}><Icon name="pencil" size={15} /> Sửa thông tin</button>
            {docBlob ? (
              <button className="btn btn-outline" type="button" onClick={() => saveBlob(docBlob, 'Ban-yeu-cau-bao-hiem-' + (orderSlot ? orderSlot.code : normalizeSerial(app.serial)) + '.docx')}>
                <Icon name="download" size={15} /> Tải file Word
              </button>
            ) : null}
            <button className="btn btn-lg" type="button" id="ap-preview-agree" onClick={sendOtp} disabled={busy || !docBlob}>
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
          <p className="ap-lead">{'Nhập mã 6 số vừa gửi tới ' + (otp && otp.channel === 'email' ? 'email ' : 'số ') + (otp ? otp.to : '') + '. Xác nhận xong, bảo hiểm có hiệu lực ngay.'}</p>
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
            <b className="bt-paid-title">Đăng ký bảo hiểm thành công</b>
            <p>{'Người được bảo hiểm: ' + done.beneficiaryName + ' (CCCD ' + done.beneficiaryId + ').'}</p>
            <p className="tiny muted">
              {'Mã suất ' + done.code + (done.serial ? ' · seri ' + done.serial : '') + (done.expiresAt ? ' · hiệu lực đến ' + new Date(done.expiresAt * 1000).toLocaleDateString('vi-VN') : '') + '. '}
              {forOrder && done.status === 'issued'
                ? 'Bảo hiểm có hiệu lực khi Việt Cam xác nhận đơn hàng ' + orderSlot!.orderCode + '. '
                : ''}
              Bạn xem lại Giấy chứng nhận bất cứ lúc nào tại Tài khoản → Bảo hiểm của tôi.
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
              {done.hasCertificate ? <a className="btn btn-sm" href={'/bao-hiem/giay-chung-nhan/' + encodeURIComponent(done.code)} id="ap-cert">Xem giấy chứng nhận</a> : null}
              <a className="btn btn-outline btn-sm" href={'/bao-hiem/ban-yeu-cau/' + encodeURIComponent(done.code)} id="ap-app-doc">Xem Bản yêu cầu</a>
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

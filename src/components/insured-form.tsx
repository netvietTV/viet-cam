// Ô nhập "Người được bảo hiểm" — đúng các ô của Giấy chứng nhận Bảo Minh (GIẤY CHỨNG NHẬN BẢO HIỂM-SỨC KHỎE TOÀN DIỆN):
// Họ và tên, Ngày sinh, Số CCCD/Hộ chiếu, Giới tính, Mối quan hệ với Bên mua bảo hiểm, Số điện thoại, Email.
// Thời hạn bảo hiểm và Ngày cấp do hệ thống điền. Dùng chung: trang thanh toán, trang đơn hàng, trang kích hoạt.
// Server kiểm tra lại y hệt (server/lib/insurance.js → validateInsured).

import { DatePicker, todayIso } from './date-picker.tsx';

export type InsuredRelation = 'self' | 'relative';

export interface InsuredInput {
  relation: InsuredRelation;
  name: string;
  dob: string; // YYYY-MM-DD
  idNumber: string;
  gender: '' | 'Nam' | 'Nữ';
  phone: string;
  email: string;
}

export interface BuyerInfo {
  name: string;
  phone: string;
  email: string;
}

export function emptyInsured(relation: InsuredRelation, buyer?: BuyerInfo): InsuredInput {
  const self = relation === 'self' && buyer;
  return {
    relation,
    name: self ? buyer.name : '',
    dob: '',
    idNumber: '',
    gender: '',
    phone: self ? buyer.phone : '',
    email: self ? buyer.email : '',
  };
}

/** Giới tính suy từ CCCD 12 số (chữ số thứ 4: chẵn = Nam, lẻ = Nữ) — để điền sẵn, khách vẫn đổi được. */
export function genderFromCccd(value: string): '' | 'Nam' | 'Nữ' {
  const v = value.replace(/[\s.-]/g, '');
  if (!/^\d{12}$/.test(v)) return '';
  return Number(v[3]) % 2 === 0 ? 'Nam' : 'Nữ';
}

/** CCCD 12 số: chữ số thứ 4 = thế kỷ + giới tính, chữ số 5–6 = 2 số cuối năm sinh. */
export function birthYearFromCccd(value: string): number {
  const v = value.replace(/[\s.-]/g, '');
  if (!/^\d{12}$/.test(v)) return 0;
  const century = [1900, 1900, 2000, 2000, 2100, 2100, 2200, 2200, 1800, 1800][Number(v[3])];
  return century + Number(v.slice(4, 6));
}

/** Thứ tự các ô trên form — để báo / cuộn tới ô sai ĐẦU TIÊN theo đúng thứ tự khách nhìn thấy. */
const FIELD_ORDER: (keyof InsuredInput)[] = ['name', 'dob', 'idNumber', 'gender', 'phone', 'email'];
const FIELD_LABEL: Record<string, string> = {
  name: 'Họ và tên', dob: 'Ngày sinh', idNumber: 'Số CCCD / Hộ chiếu', gender: 'Giới tính', phone: 'Số điện thoại', email: 'Email',
};

/**
 * Ô sai đầu tiên: trả câu báo lỗi cụ thể ("Ngày sinh: Năm sinh không khớp số CCCD…"), cuộn tới ô đó và đặt con trỏ vào.
 * Form dài trên điện thoại: ô sai thường đã cuộn khuất phía trên nút gửi.
 */
export function focusFirstInsuredError(idPrefix: string, errors: Partial<Record<keyof InsuredInput, string>>): string {
  const key = FIELD_ORDER.find((k) => errors[k]);
  if (!key) return '';
  const el = document.getElementById(idPrefix + '-' + key) as HTMLElement | null;
  if (el) {
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    try { el.focus({ preventScroll: true }); } catch (_) { /* ignore */ }
  }
  return FIELD_LABEL[key] + ': ' + errors[key];
}

/** Kiểm tra phía trình duyệt. Trả { ô: lỗi } — rỗng = hợp lệ. */
export function checkInsured(v: InsuredInput): Partial<Record<keyof InsuredInput, string>> {
  const out: Partial<Record<keyof InsuredInput, string>> = {};
  if (v.name.trim().length < 2) out.name = 'Nhập họ tên người được bảo hiểm.';
  const id = v.idNumber.replace(/[\s.-]/g, '').toUpperCase();
  if (!/^[0-9]{12}$/.test(id) && !/^[A-Z][0-9]{7,8}$/.test(id)) out.idNumber = 'CCCD gồm 12 số (hoặc số hộ chiếu, vd. C1234567).';
  const idYear = birthYearFromCccd(id);
  if (!v.dob) out.dob = 'Chọn ngày sinh.';
  else if (v.dob >= todayIso()) out.dob = 'Ngày sinh phải trước ngày hôm nay.';
  else if (idYear && idYear !== Number(v.dob.slice(0, 4))) out.dob = 'Năm sinh không khớp số CCCD (CCCD cho năm sinh ' + idYear + ').';
  if (!v.gender && !genderFromCccd(v.idNumber)) out.gender = 'Chọn giới tính.';
  if (!/^\+?[0-9]{9,12}$/.test(v.phone.replace(/[\s.()-]/g, ''))) out.phone = 'Số điện thoại chưa đúng.';
  if (v.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email.trim())) out.email = 'Email chưa đúng.';
  return out;
}

/** Dữ liệu gửi server (đã làm gọn). */
export function insuredPayload(v: InsuredInput) {
  return {
    relation: v.relation,
    name: v.name.trim(),
    dob: v.dob,
    idNumber: v.idNumber.replace(/[\s.-]/g, '').toUpperCase(),
    gender: v.gender || genderFromCccd(v.idNumber),
    phone: v.phone.replace(/[\s.()-]/g, ''),
    email: v.email.trim(),
  };
}

interface Props {
  idPrefix: string;
  value: InsuredInput;
  onChange: (next: InsuredInput) => void;
  buyer?: BuyerInfo;
  errors?: Partial<Record<keyof InsuredInput, string>>;
  /** Ẩn lựa chọn bản thân / người thân (vd. đã chọn ở ngoài). */
  hideRelation?: boolean;
}

export function InsuredFields({ idPrefix, value, onChange, buyer, errors = {}, hideRelation }: Props) {
  const set = (key: keyof InsuredInput, v: string) => {
    const next = { ...value, [key]: v } as InsuredInput;
    // Nhập CCCD → tự điền giới tính nếu khách chưa chọn.
    if (key === 'idNumber' && !value.gender) {
      const g = genderFromCccd(v);
      if (g) next.gender = g;
    }
    onChange(next);
  };
  const pick = (relation: InsuredRelation) => {
    if (relation === value.relation) return;
    onChange(emptyInsured(relation, buyer));
  };
  const err = (key: keyof InsuredInput) => (errors[key] ? <small className="ck-err">{errors[key]}</small> : null);
  const cls = (key: keyof InsuredInput, base = 'input') => base + (errors[key] ? ' ck-invalid' : '');
  const id = (key: string) => idPrefix + '-' + key;
  return (
    <div className="ins-fields">
      {hideRelation ? null : (
        <div className="ka-relation" role="radiogroup" aria-label="Người được bảo hiểm">
          {([['self', 'Bản thân tôi'], ['relative', 'Người thân']] as const).map(([rel, label]) => (
            <label key={rel} className={'ka-rel' + (value.relation === rel ? ' on' : '')}>
              <input type="radio" name={id('rel')} checked={value.relation === rel} onChange={() => pick(rel)} /> {label}
            </label>
          ))}
        </div>
      )}
      <div className="grid-2">
        <div className="field">
          <label htmlFor={id('name')}>Họ và tên *</label>
          <input className={cls('name')} id={id('name')} data-ins="name" autoComplete={value.relation === 'self' ? 'name' : 'off'} value={value.name} onChange={(e: any) => set('name', e.target.value)} placeholder="Như trên CCCD" />
          {err('name')}
        </div>
        <div className="field">
          <label htmlFor={id('dob')}>Ngày sinh *</label>
          <DatePicker id={id('dob')} value={value.dob} max={todayIso()} invalid={!!errors.dob} onChange={(v: string) => set('dob', v)} />
          {err('dob')}
        </div>
        <div className="field">
          <label htmlFor={id('idNumber')}>Số CCCD / Hộ chiếu *</label>
          <input className={cls('idNumber')} id={id('idNumber')} data-ins="idNumber" inputMode="text" maxLength={16} autoComplete="off" value={value.idNumber} onChange={(e: any) => set('idNumber', e.target.value)} placeholder="12 số CCCD" />
          {err('idNumber')}
        </div>
        <div className="field">
          <label htmlFor={id('gender')}>Giới tính *</label>
          <select className={cls('gender', 'select')} id={id('gender')} data-ins="gender" value={value.gender} onChange={(e: any) => set('gender', e.target.value)}>
            <option value="">— Chọn —</option>
            <option value="Nam">Nam</option>
            <option value="Nữ">Nữ</option>
          </select>
          {err('gender')}
        </div>
        <div className="field">
          <label htmlFor={id('phone')}>Số điện thoại *</label>
          <input className={cls('phone')} id={id('phone')} data-ins="phone" inputMode="tel" autoComplete={value.relation === 'self' ? 'tel' : 'off'} value={value.phone} onChange={(e: any) => set('phone', e.target.value)} placeholder="0912 345 678" />
          {err('phone')}
        </div>
        <div className="field">
          <label htmlFor={id('email')}>Email</label>
          <input className={cls('email')} id={id('email')} data-ins="email" inputMode="email" autoComplete={value.relation === 'self' ? 'email' : 'off'} value={value.email} onChange={(e: any) => set('email', e.target.value)} placeholder="Không bắt buộc" />
          {err('email')}
        </div>
      </div>
      <p className="tiny muted" style={{ margin: 0 }}>
        {'Mối quan hệ với Bên mua bảo hiểm (Việt Cam): '}
        <b>{value.relation === 'relative' ? 'Người thân của khách hàng mua gạo Việt Cam' : 'Khách hàng mua gạo Việt Cam'}</b>
      </p>
    </div>
  );
}

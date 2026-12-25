// Bản yêu cầu bảo hiểm Sức khỏe toàn diện (mẫu IE_1 của Bảo Minh — public/files/ban-yeu-cau-bao-hiem-bao-minh.docx).
//
//  - Kiểu dữ liệu + kiểm tra phía trình duyệt (server kiểm tra lại y hệt: server/lib/insurance.js → validateApplication).
//  - fillApplicationDocx: điền thông tin vào đúng mẫu .docx ngay trên trình duyệt — dùng để khách xem trước trước khi
//    xác nhận OTP, và để admin tải bản yêu cầu của từng suất.
//
// Mẫu không có trường trộn: các ô là dòng chấm "......" nằm ở đoạn văn ngay sau nhãn ("Ngày sinh:", "Email:"…).
// Hàm điền đi lần lượt các đoạn văn, nhớ đang ở phần Bên mua bảo hiểm hay Người được bảo hiểm, rồi thay chữ của
// đoạn chấm (giữ định dạng của lượt chữ đầu tiên). Ô đánh dấu "□" → "☒"; ô Wingdings F0A8 → F0FE.

import { todayIso } from '../components/date-picker.tsx';
import { birthYearFromCccd, genderFromCccd } from '../components/insured-form.tsx';
import { escapeXml, fillDocxTemplate } from './docx-fill.ts';
import { BM_BENEFITS } from '../constants/bao-minh-certificate.ts';

export const APPLICATION_TEMPLATE = '/files/ban-yeu-cau-bao-hiem-bao-minh.docx';

export interface PersonInput {
  name: string;
  dob: string; // YYYY-MM-DD
  idNumber: string;
  gender: '' | 'Nam' | 'Nữ';
  phone: string;
  email: string;
}

export interface BuyerInput extends PersonInput {
  taxCode: string;
  address: string;
}

export interface InsuredPersonInput extends PersonInput {
  relation: string; // mối quan hệ với Bên mua bảo hiểm
}

export interface BeneficiaryInput {
  mode: 'law' | 'designated';
  name: string;
  idNumber: string;
  relation: string; // mối quan hệ với người được bảo hiểm
}

export type Insurer = 'baominh' | 'mic';

export interface ApplicationInput {
  insurer: '' | Insurer; // bảo hiểm khách chọn
  riceType: '' | 'tim-than' | 'other'; // chỉ khi đăng ký từ bao bì
  buyer: BuyerInput;
  insuredSameAsBuyer: boolean;
  insured: InsuredPersonInput;
  beneficiary: BeneficiaryInput;
  serial: string;
  serialRead: string; // seri hệ thống đọc từ ảnh (để đối chiếu nếu khách sửa)
  serial2: string; // túi 5kg thứ hai
  serialRead2: string;
  consent: boolean;
}

/** Thông tin chương trình để điền phần "Nội dung yêu cầu bảo hiểm". */
export interface ApplicationProgramInfo {
  durationDays: number;
  benefitA: number;
  benefitB: number;
  benefitC: number;
}

export const RELATION_OPTIONS = ['Vợ/Chồng', 'Con', 'Bố/Mẹ', 'Anh/Chị/Em', 'Ông/Bà', 'Cháu'];

const emptyPerson = (): PersonInput => ({ name: '', dob: '', idNumber: '', gender: '', phone: '', email: '' });

export function emptyApplication(account?: { name?: string; phone?: string; email?: string }): ApplicationInput {
  return {
    insurer: '',
    riceType: '',
    buyer: { ...emptyPerson(), name: (account && account.name) || '', phone: (account && account.phone) || '', email: (account && account.email) || '', taxCode: '', address: '' },
    insuredSameAsBuyer: false, // mặc định KHÔNG tích; khách tự tích khi Bên mua cũng là người được bảo hiểm
    insured: { ...emptyPerson(), relation: '' },
    beneficiary: { mode: 'law', name: '', idNumber: '', relation: '' },
    serial: '',
    serialRead: '',
    serial2: '',
    serialRead2: '',
    consent: false,
  };
}

export type ApplicationErrors = Record<string, string>;

function ageOn(dob: string, onIso: string): number {
  const [y, m, d] = dob.split('-').map(Number);
  const [ty, tm, td] = onIso.split('-').map(Number);
  return ty - y - (tm < m || (tm === m && td < d) ? 1 : 0);
}

const cleanId = (v: string) => v.replace(/[\s.-]/g, '').toUpperCase();
const cleanPhone = (v: string) => v.replace(/[\s.()-]/g, '').replace(/^\+84/, '0');

function checkPerson(p: PersonInput, prefix: string, out: ApplicationErrors) {
  if (p.name.trim().length < 2) out[prefix + '.name'] = 'Nhập họ và tên.';
  const id = cleanId(p.idNumber);
  if (!/^[0-9]{12}$/.test(id) && !/^[A-Z][0-9]{7,8}$/.test(id)) out[prefix + '.idNumber'] = 'CCCD gồm 12 số (hoặc số hộ chiếu, vd. C1234567).';
  const idYear = birthYearFromCccd(id);
  if (!p.dob) out[prefix + '.dob'] = 'Chọn ngày sinh.';
  else if (p.dob >= todayIso()) out[prefix + '.dob'] = 'Ngày sinh phải trước ngày hôm nay.';
  else if (idYear && idYear !== Number(p.dob.slice(0, 4))) out[prefix + '.dob'] = 'Năm sinh không khớp số CCCD (CCCD cho năm sinh ' + idYear + ').';
  if (!p.gender && !genderFromCccd(p.idNumber)) out[prefix + '.gender'] = 'Chọn giới tính.';
  if (!/^0[0-9]{9}$/.test(cleanPhone(p.phone))) out[prefix + '.phone'] = 'Số điện thoại gồm 10 số, bắt đầu bằng 0.';
  if (p.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.email.trim())) out[prefix + '.email'] = 'Email chưa đúng.';
}

/** Kiểm tra phần thông tin (bước 2). Trả { 'buyer.dob': lỗi, … } — rỗng = hợp lệ. */
export function checkApplicationInfo(a: ApplicationInput): ApplicationErrors {
  const out: ApplicationErrors = {};
  const today = todayIso();
  checkPerson(a.buyer, 'buyer', out);
  if (a.insurer === 'mic' && !a.buyer.email.trim()) out['buyer.email'] = 'Nhập email để MIC gửi Giấy chứng nhận.';
  if (a.buyer.address.trim().length < 5) out['buyer.address'] = 'Nhập địa chỉ.';
  const tax = a.buyer.taxCode.replace(/[\s.]/g, '');
  if (tax && !/^[0-9]{10}(-?[0-9]{3})?$|^[0-9]{12}$/.test(tax)) out['buyer.taxCode'] = 'Mã số thuế gồm 10, 12 hoặc 13 số (để trống nếu không có).';
  if (!out['buyer.dob'] && a.buyer.dob && ageOn(a.buyer.dob, today) < 18) {
    out['buyer.dob'] = 'Bên mua bảo hiểm phải đủ 18 tuổi (người dưới 18 tuổi nhờ bố/mẹ đứng tên).';
  }
  const insuredDob = a.insuredSameAsBuyer ? a.buyer.dob : a.insured.dob;
  const insuredKey = a.insuredSameAsBuyer ? 'buyer.dob' : 'insured.dob';
  if (!a.insuredSameAsBuyer) {
    checkPerson(a.insured, 'insured', out);
    if (a.insured.relation.trim().length < 2) out['insured.relation'] = 'Chọn hoặc ghi mối quan hệ.';
    if (!out['insured.idNumber'] && cleanId(a.insured.idNumber) === cleanId(a.buyer.idNumber)) {
      out['insured.idNumber'] = 'Trùng CCCD Bên mua bảo hiểm — nếu là cùng một người, hãy tích ô "Bên mua bảo hiểm cũng là người được bảo hiểm".';
    }
  }
  if (!out[insuredKey] && insuredDob && insuredDob < today) {
    if (ageOn(insuredDob, today) > 65) out[insuredKey] = 'Người được bảo hiểm phải từ 65 tuổi trở xuống.';
    else if ((Date.parse(today) - Date.parse(insuredDob)) / 86400000 < 15) out[insuredKey] = 'Người được bảo hiểm phải đủ 15 ngày tuổi.';
  }
  if (a.insurer !== 'mic' && a.beneficiary.mode === 'designated') {
    if (a.beneficiary.name.trim().length < 2) out['beneficiary.name'] = 'Nhập họ tên người thụ hưởng.';
    const bid = cleanId(a.beneficiary.idNumber);
    if (!/^[0-9]{12}$/.test(bid) && !/^[A-Z][0-9]{7,8}$/.test(bid)) out['beneficiary.idNumber'] = 'CCCD gồm 12 số (hoặc số hộ chiếu).';
    if (a.beneficiary.relation.trim().length < 2) out['beneficiary.relation'] = 'Ghi mối quan hệ với người được bảo hiểm.';
  }
  return out;
}

/** Dữ liệu gửi server (đã làm gọn). */
export function applicationPayload(a: ApplicationInput) {
  const person = (p: PersonInput) => ({
    name: p.name.replace(/\s+/g, ' ').trim(),
    dob: p.dob,
    idNumber: cleanId(p.idNumber),
    gender: p.gender || genderFromCccd(p.idNumber),
    phone: cleanPhone(p.phone),
    email: p.email.trim(),
  });
  return {
    insurer: a.insurer,
    riceType: a.riceType,
    buyer: { ...person(a.buyer), taxCode: a.buyer.taxCode.replace(/[\s.]/g, ''), address: a.buyer.address.replace(/\s+/g, ' ').trim() },
    insuredSameAsBuyer: a.insuredSameAsBuyer,
    insured: a.insuredSameAsBuyer ? undefined : { ...person(a.insured), relation: a.insured.relation.trim() },
    beneficiary: a.insurer !== 'mic' && a.beneficiary.mode === 'designated'
      ? { mode: 'designated', name: a.beneficiary.name.trim(), idNumber: cleanId(a.beneficiary.idNumber), relation: a.beneficiary.relation.trim() }
      : { mode: 'law' },
    serial: normalizeSerial(a.serial),
    serialRead: a.serialRead,
    serial2: normalizeSerial(a.serial2),
    serialRead2: a.serialRead2,
    consent: a.consent,
  };
}

export function normalizeSerial(value: string): string {
  return String(value || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

// ------------------------------------------------------------ điền mẫu .docx

const pad = (n: number) => String(n).padStart(2, '0');

function dmy(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
  return m ? m[3] + '/' + m[2] + '/' + m[1] : '';
}

function vnParts(seconds: number) {
  // Giờ Việt Nam (UTC+7) không phụ thuộc múi giờ máy khách / máy admin.
  const d = new Date(seconds * 1000 + 7 * 3600 * 1000);
  return { day: pad(d.getUTCDate()), month: pad(d.getUTCMonth() + 1), year: String(d.getUTCFullYear()), hh: pad(d.getUTCHours()), mm: pad(d.getUTCMinutes()) };
}

function vnMoney(n: number): string {
  return Math.round(n).toLocaleString('vi-VN').replace(/,/g, '.');
}

const RUN_RE = /<w:r(?:\s[^>]*)?>[\s\S]*?<\/w:r>/g;
const T_RE = /(<w:t(?:\s[^>]*)?>)([^<]*)(<\/w:t>)/g;

function runText(run: string): string {
  let out = '';
  run.replace(T_RE, (_m, _a, text) => { out += text; return ''; });
  return out;
}

function paraText(p: string): string {
  return (p.match(RUN_RE) || []).map(runText).join('');
}

/** Đặt chữ của lượt chữ thứ `from` (tính trong các lượt CÓ chữ) = text, các lượt chữ sau đó để trống. */
function setRunsFrom(p: string, from: number, text: string, bold = false): string {
  let k = -1;
  return p.replace(RUN_RE, (run) => {
    if (!/<w:t[\s>]/.test(run)) return run;
    k += 1;
    if (k < from) return run;
    let first = true;
    let out = run.replace(T_RE, (_m, _open, _t, close) => {
      if (k === from && first) {
        first = false;
        return '<w:t xml:space="preserve">' + escapeXml(text) + close;
      }
      return '<w:t xml:space="preserve">' + close;
    });
    if (k === from && bold && !/<w:b\/>/.test(out)) {
      out = /<w:rPr>/.test(out) ? out.replace('<w:rPr>', '<w:rPr><w:b/><w:bCs/>') : out.replace(/(<w:r(?:\s[^>]*)?>)/, '$1<w:rPr><w:b/><w:bCs/></w:rPr>');
    }
    return out;
  });
}

/** Chữ của từng lượt (chỉ lượt có chữ) — để tìm vị trí cần điền trong đoạn có nhiều phần. */
function textRuns(p: string): string[] {
  return (p.match(RUN_RE) || []).filter((r) => /<w:t[\s>]/.test(r)).map(runText);
}

/** Thay chữ của MỘT lượt (thứ `index` trong các lượt có chữ). */
function setRun(p: string, index: number, text: string): string {
  let k = -1;
  return p.replace(RUN_RE, (run) => {
    if (!/<w:t[\s>]/.test(run)) return run;
    k += 1;
    if (k !== index) return run;
    let first = true;
    return run.replace(T_RE, (_m, _open, _t, close) => {
      if (first) { first = false; return '<w:t xml:space="preserve">' + escapeXml(text) + close; }
      return '<w:t xml:space="preserve">' + close;
    });
  });
}

const checkBox = (on: boolean) => (on ? '☒' : '☐');
const genderBoxes = (g: string) => checkBox(g === 'Nam') + ' Nam                  ' + checkBox(g === 'Nữ') + ' Nữ';
const isDots = (t: string) => /^[.…\s/]+$/.test(t) && /[.…]/.test(t);

export interface FillOptions {
  /** Thời điểm bắt đầu hiệu lực (giây). Xem trước: lúc hiện tại (thực tế tính từ lúc xác nhận OTP). */
  startAt: number;
  /** Ngày ký (giây) — mặc định = startAt. */
  signedAt?: number;
  /** Chú thích dưới tiêu đề (vd. "Mã suất: BH…" hoặc "Bản xem trước"). */
  note?: string;
}

function fillDocumentXml(xml: string, a: ApplicationInput, program: ApplicationProgramInfo, opt: FillOptions): string {
  const buyer = a.buyer;
  const insured = a.insured;
  const g = (p: PersonInput) => p.gender || genderFromCccd(p.idNumber);
  const buyerValues: Record<string, string> = {
    'Bên mua bảo hiểm:': buyer.name.toUpperCase(),
    'Ngày sinh:': dmy(buyer.dob),
    'Số CCCD/Hộ chiếu:': cleanId(buyer.idNumber),
    'Mã số thuế:': buyer.taxCode.trim() || '',
    'Điện thoại:': cleanPhone(buyer.phone),
    'Email:': buyer.email.trim(),
    'Địa chỉ:': buyer.address.trim(),
  };
  // Bên mua cũng là người được bảo hiểm: mẫu cho phép tích ô và bỏ qua mục II, nhưng vẫn điền lại thông tin
  // (quan hệ "Bản thân") để Bảo Minh và khách đọc không tưởng thiếu.
  const insuredPerson: PersonInput = a.insuredSameAsBuyer ? buyer : insured;
  const insuredValues: Record<string, string> = {
    'Họ và tên:': insuredPerson.name.toUpperCase(),
    'Ngày sinh:': dmy(insuredPerson.dob),
    'Số CCCD/Hộ chiếu:': cleanId(insuredPerson.idNumber),
    'Mối quan hệ với BMBH:': a.insuredSameAsBuyer ? 'Bản thân' : insured.relation.trim(),
    'Điện thoại:': cleanPhone(insuredPerson.phone),
    'Email:': insuredPerson.email.trim(),
  };
  const start = vnParts(opt.startAt);
  const end = vnParts(opt.startAt + program.durationDays * 86400);
  const signed = vnParts(opt.signedAt || opt.startAt);

  let section: 'none' | 'buyer' | 'insured' | 'after' = 'none';
  let pending: string | null = null; // nhãn vừa gặp → đoạn chấm kế tiếp nhận giá trị
  let benefitIndex = 0;
  let dateDone = false;
  let signatureCount = 0;
  const benefits = [program.benefitA, program.benefitB, program.benefitC];

  // Ô đánh dấu (Wingdings F0A8) của "ĐIỀU KHOẢN BẢO VỆ DỮ LIỆU CÁ NHÂN": khách đã đồng ý ở bước 2 → tích (F0FE).
  const privacyAt = xml.indexOf('ĐIỀU KHOẢN BẢO VỆ');
  const commitAt = privacyAt >= 0 ? xml.indexOf('CAM KẾT', privacyAt) : -1;
  if (privacyAt >= 0 && commitAt > privacyAt && a.consent) {
    xml = xml.slice(0, privacyAt) + xml.slice(privacyAt, commitAt).replace('w:char="F0A8"', 'w:char="F0FE"') + xml.slice(commitAt);
  }

  return xml.replace(/<w:p[ >][\s\S]*?<\/w:p>/g, (p) => {
    const text = paraText(p).trim();
    if (!text) return p;
    if (/^BÊN MUA BẢO HIỂM/.test(text)) { section = 'buyer'; return p; }
    if (/^NGƯỜI ĐƯỢC BẢO HIỂM/.test(text)) {
      section = 'insured';
      return a.insuredSameAsBuyer ? p.replace(/□(?![\s\S]*□)/, '☒') : p.replace(/□(?![\s\S]*□)/, '☐');
    }
    if (/^Nếu có từ 2 NĐBH/.test(text)) return p.replace(/□/, '☐');
    if (/^NỘI DUNG\s*YÊU CẦU/.test(text)) { section = 'after'; return p; }

    if (section === 'buyer' || section === 'insured') {
      const values = section === 'buyer' ? buyerValues : insuredValues;
      const label = text.replace(/\s+:/, ':');
      if (label === 'Giới tính:') { pending = 'gender'; return p; }
      if (pending === 'gender' && text.includes('Nam') && text.includes('Nữ')) {
        pending = null;
        const person = section === 'buyer' ? buyer : insuredPerson;
        return person ? setRunsFrom(p, 0, genderBoxes(g(person))) : setRunsFrom(p, 0, genderBoxes(''));
      }
      if (label in values || label in buyerValues || label === 'Họ và tên:' || label === 'Mối quan hệ với BMBH:') {
        pending = label;
        return p;
      }
      if (pending && isDots(text)) {
        const value = values[pending];
        pending = null;
        return value ? setRunsFrom(p, 0, value) : p;
      }
      return p;
    }

    if (section === 'after') {
      if (/^THỜI HẠN\s*BẢO HIỂM/.test(text)) {
        const runs = textRuns(p);
        const at = runs.findIndex((r) => r.trim() === 'Từ');
        const value = 'Từ ' + start.hh + ' giờ ' + start.mm + ' ngày ' + start.day + '/' + start.month + '/' + start.year +
          ' đến ' + end.hh + ' giờ ' + end.mm + ' ngày ' + end.day + '/' + end.month + '/' + end.year;
        return at >= 0 ? setRunsFrom(p, at, value) : p;
      }
      if (/^[.…]+\s*VND\s*\/\s*người/.test(text) && benefitIndex < 3) {
        const amount = benefits[benefitIndex++];
        const unit = text.replace(/^[.…\s]+/, '');
        return amount > 0 ? setRunsFrom(p, 0, vnMoney(amount) + ' ' + unit) : p;
      }
      if (/^PHÍ BẢO HIỂM/.test(text)) {
        const runs = textRuns(p);
        const at = runs.findIndex((r) => isDots(r));
        return at >= 0 ? setRunsFrom(p, at, 'Do Công ty Việt Cam chi trả — tặng kèm khi mua gạo Việt Cam (khách hàng không phải đóng phí)') : p;
      }
      if (/Theo luật định$/.test(text)) {
        return a.beneficiary.mode === 'law' ? p.replace('w:char="F0A8"', 'w:char="F0FE"') : p;
      }
      if (/^Theo chỉ định/.test(text)) {
        return a.beneficiary.mode === 'designated' ? p.replace('w:char="F0A8"', 'w:char="F0FE"') : p;
      }
      if (/^Họ và tên\s*:/.test(text) && /Mối quan hệ với NĐBH/.test(text) && a.beneficiary.mode === 'designated') {
        const ben = a.beneficiary;
        const runs = textRuns(p);
        let next = p;
        let label = '';
        const filled: Record<string, boolean> = {};
        runs.forEach((r, i) => {
          const t = r.trim();
          if (/^Họ và tên/.test(t)) label = 'name';
          else if (/Số CCCD/.test(t)) label = 'id';
          else if (/Mối quan hệ với NĐBH/.test(t)) { label = 'rel'; if (/^\./.test(t)) next = setRun(next, i, ' Mối quan hệ với NĐBH'); }
          else if (isDots(r) && label) {
            const value = label === 'name' ? ben.name.trim() : label === 'id' ? cleanId(ben.idNumber) : ben.relation.trim();
            next = setRun(next, i, filled[label] ? '' : ' ' + value + '   ');
            filled[label] = true;
          }
        });
        return next;
      }
      if (!dateDone && /ngày\s*[.…]+\s*tháng/.test(text)) {
        dateDone = true;
        return setRunsFrom(p, 0, 'TP. Hồ Chí Minh, ngày ' + signed.day + ' tháng ' + signed.month + ' năm ' + signed.year);
      }
      // Dưới "(ký và ghi rõ họ tên)" của Bên mua bảo hiểm và Người được bảo hiểm (trang 1): xác nhận điện tử + họ tên.
      if (text === '(ký và ghi rõ họ tên)' && signatureCount < 2) {
        signatureCount += 1;
        const who = signatureCount === 1 ? buyer.name : a.insuredSameAsBuyer ? buyer.name : insured.name;
        const pPr = (/<w:pPr>[\s\S]*?<\/w:pPr>/.exec(p) || [''])[0];
        const line = (t: string, bold: boolean, size: number) => '<w:p>' + pPr + '<w:r><w:rPr>' + (bold ? '<w:b/><w:bCs/>' : '<w:i/><w:iCs/>') +
          '<w:sz w:val="' + size + '"/><w:szCs w:val="' + size + '"/></w:rPr><w:t xml:space="preserve">' + escapeXml(t) + '</w:t></w:r></w:p>';
        return p + line('Đã xác nhận điện tử bằng mã OTP', false, 18) + line(who.toUpperCase(), true, 22);
      }
    }
    return p;
  }).replace(/(SỨC KHỎE<\/w:t><\/w:r>[\s\S]*?TOÀN DIỆN<\/w:t><\/w:r><\/w:p>)/, (m) => {
    if (!opt.note) return m;
    return m + '<w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:i/><w:iCs/><w:sz w:val="20"/><w:szCs w:val="20"/></w:rPr>' +
      '<w:t xml:space="preserve">' + escapeXml(opt.note) + '</w:t></w:r></w:p>';
  });
}

/** Điền Bản yêu cầu bảo hiểm vào mẫu .docx của Bảo Minh. Trả Blob .docx. */
export function fillApplicationDocx(a: ApplicationInput, program: ApplicationProgramInfo, opt: FillOptions): Promise<Blob> {
  return fillDocxTemplate(APPLICATION_TEMPLATE, {}, (xml) => fillDocumentXml(xml, a, program, opt));
}

/** Bản yêu cầu đã lưu trên server (insurance_policies.application) — dạng tối thiểu cần để điền lại file. */
export interface StoredApplicationLike {
  buyer: { name: string; dob: string; idNumber: string; gender: string; phone: string; email?: string; taxCode?: string; address: string };
  insuredSameAsBuyer: boolean;
  insured: { name: string; dob: string; idNumber: string; gender: string; phone: string; email?: string; relation: string };
  beneficiary: { mode: 'law' | 'designated'; name?: string; idNumber?: string; relation?: string };
  serial: string;
  serialRead?: string;
  serial2?: string;
}

export function storedToApplicationInput(app: StoredApplicationLike): ApplicationInput {
  const g = (v: string) => (v === 'Nam' || v === 'Nữ' ? v : '') as '' | 'Nam' | 'Nữ';
  return {
    insurer: 'baominh',
    riceType: '',
    buyer: { ...app.buyer, gender: g(app.buyer.gender), taxCode: app.buyer.taxCode || '', email: app.buyer.email || '' },
    insuredSameAsBuyer: app.insuredSameAsBuyer,
    insured: { ...app.insured, gender: g(app.insured.gender), email: app.insured.email || '' },
    beneficiary: { mode: app.beneficiary.mode, name: app.beneficiary.name || '', idNumber: app.beneficiary.idNumber || '', relation: app.beneficiary.relation || '' },
    serial: app.serial,
    serialRead: app.serialRead || '',
    serial2: app.serial2 || '',
    serialRead2: '',
    consent: true,
  };
}

/** Điền lại Bản yêu cầu của một suất đã đăng ký (khách xem lại / admin tải về) — đúng nội dung lúc khách ký. */
export function fillStoredApplicationDocx(
  app: StoredApplicationLike,
  meta: { code: string; durationDays: number; startAt: number; signedAt: number },
): Promise<Blob> {
  return fillApplicationDocx(storedToApplicationInput(app), programBenefitAmounts(meta.durationDays || 30), {
    startAt: meta.startAt,
    signedAt: meta.signedAt || meta.startAt,
    note: 'Mã suất: ' + meta.code + (app.serial ? ' · Số seri bao bì: ' + [app.serial, app.serial2].filter(Boolean).join(' + ') : ''),
  });
}

/** Số tiền quyền lợi A / B / C theo mẫu Giấy chứng nhận Bảo Minh (src/constants/bao-minh-certificate.ts). */
export function programBenefitAmounts(durationDays: number): ApplicationProgramInfo {
  const sum = (key: string) => Number((BM_BENEFITS.find((b) => b.key === key) || { sum: 0 }).sum || 0);
  return { durationDays, benefitA: sum('A'), benefitB: sum('B'), benefitC: sum('C') };
}

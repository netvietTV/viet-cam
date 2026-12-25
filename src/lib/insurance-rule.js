// Quy tắc tặng suất bảo hiểm — MỘT nơi duy nhất, dùng chung cho server và giao diện.
//
//  - Gạo tím than (túi 2kg): mỗi túi = 01 suất.
//  - Các loại gạo còn lại (túi 5kg): cộng khối lượng cả đơn, cứ đủ `minOrderKg` (10kg) = 01 suất. Trộn loại được.
//  - minOrderKg = 0 → quy tắc cũ: mỗi túi đủ điều kiện = 01 suất.
//  - minBagKg: túi nhẹ hơn mức này (hoặc chưa khai khối lượng) không được tính.

/** Dấu nhận biết gạo tím than trong mã sản phẩm (vd. gao-tim-than-2kg). */
export const PER_BAG_SLUG = 'tim-than';
/** Túi của các loại gạo còn lại nặng 5kg — để đổi 10kg ra số túi / số seri. */
export const STANDARD_BAG_KG = 5;
/** Đăng ký từ bao bì chụp tối đa 2 số seri, nên mức kg tối đa là 2 túi 5kg. */
export const MAX_MIN_ORDER_KG = 10;

export function isPerBag(productId) {
  return String(productId || '').toLowerCase().includes(PER_BAG_SLUG);
}

/** totals: { perBagBags, otherBags, otherKg } (chỉ tính túi đủ điều kiện). */
export function slotsFromTotals(totals, minOrderKg) {
  const min = Number(minOrderKg) || 0;
  const perBag = Number(totals.perBagBags) || 0;
  const other = min > 0 ? Math.floor((Number(totals.otherKg) || 0) / min + 1e-9) : Number(totals.otherBags) || 0;
  return perBag + other;
}

/** Còn thiếu bao nhiêu kg để có suất đầu tiên (0 = đã có suất, hoặc giỏ không có túi nào được tính). */
export function missingKg(totals, minOrderKg) {
  const min = Number(minOrderKg) || 0;
  const kg = Number(totals.otherKg) || 0;
  if (min <= 0 || kg <= 0 || slotsFromTotals(totals, min) > 0) return 0;
  return Math.round((min - kg) * 100) / 100;
}

/** lines: [{ id, qty, weightKg }] → tổng túi đủ điều kiện. */
export function totalsOf(lines, minBagKg) {
  const out = { perBagBags: 0, otherBags: 0, otherKg: 0 };
  for (const line of lines) {
    const kg = Number(line.weightKg) || 0;
    const qty = Number(line.qty) || 0;
    if (Number(minBagKg) > 0 && kg < Number(minBagKg)) continue;
    if (isPerBag(line.id)) out.perBagBags += qty;
    else { out.otherBags += qty; out.otherKg += qty * kg; }
  }
  return out;
}

/** Số túi (số seri) phải chụp khi đăng ký từ bao bì. */
export function serialsNeeded(riceType, minOrderKg) {
  if (riceType === 'tim-than') return 1;
  return Math.min(2, Math.max(1, Math.ceil((Number(minOrderKg) || 0) / STANDARD_BAG_KG)));
}

const kgText = (n) => String(n).replace('.', ',') + 'kg';

/** Câu quy tắc hiển thị cho khách. */
export function ruleText(minOrderKg, minBagKg) {
  const min = Number(minOrderKg) || 0;
  if (min <= 0) return 'Mỗi túi gạo' + (Number(minBagKg) > 0 ? ' từ ' + kgText(minBagKg) : '') + ' = 01 suất bảo hiểm.';
  const bags = min / STANDARD_BAG_KG;
  return 'Gạo tím than: mỗi túi 2kg = 01 suất. Các loại gạo khác: cứ mua đủ ' + kgText(min)
    + (Number.isInteger(bags) ? ' (' + bags + ' túi 5kg)' : '') + ' = 01 suất.';
}

/** Khách phải đăng ký người được bảo hiểm trong ngần này ngày kể từ khi mua (đặt đơn). */
export const REGISTER_DAYS = 30;
export const REGISTER_RULE = 'Đăng ký trong ' + REGISTER_DAYS + ' ngày kể từ khi mua, quá hạn suất không còn giá trị.';

/** Hạn đăng ký của suất theo đơn: hết ngày thứ REGISTER_DAYS (giờ Việt Nam) sau ngày đặt. 0 = không rõ ngày mua. */
export function registerDeadline(boughtAt) {
  const t = Number(boughtAt) || 0;
  if (!t) return 0;
  const vn = 7 * 3600;
  return (Math.floor((t + vn) / 86400) + REGISTER_DAYS + 1) * 86400 - vn - 1;
}

// ------------------------------------------------------------ đơn vị bảo hiểm khách chọn

/** Gói quyền lợi của chương trình → 'baominh' | 'mic' | ''. */
export function insurerOf(benefit) {
  const text = String((benefit && benefit.title) || '') + ' ' + String((benefit && benefit.note) || '');
  if (/b[ảa]o\s*minh/i.test(text)) return 'baominh';
  if (/\bMIC\b/i.test(text)) return 'mic';
  return '';
}

/** Các bảo hiểm khách được chọn. Chế độ "hưởng tất cả" hoặc không nhận ra gói nào → chỉ Bảo Minh (luồng cũ). */
export function insurerOptions(program) {
  const seen = new Set();
  const list = ((program && program.benefitMode === 'choose' && program.benefits) || [])
    .map((b) => ({ key: insurerOf(b), title: b.title, amount: Number(b.amount) || 0, note: b.note || '', logo: b.logo || '' }))
    .filter((o) => o.key && !seen.has(o.key) && seen.add(o.key));
  if (list.length) return list;
  const bm = ((program && program.benefits) || []).find((b) => insurerOf(b) === 'baominh');
  return [{ key: 'baominh', title: bm ? bm.title : 'BẢO MINH', amount: bm ? Number(bm.amount) || 0 : 0, note: (bm && bm.note) || '', logo: (bm && bm.logo) || '' }];
}

/**
 * MIC An Tâm đang tạm ẩn (25/12/2026) chờ MIC xác nhận: chương trình bỏ gói MIC (migration v81), trang tĩnh và admin không nhắc MIC.
 * Bật lại: đổi thành true và thêm lại gói "MIC AN TÂM" + chế độ 'choose' cho chương trình.
 */
export const MIC_ENABLED = false;

export const INSURER_NAMES = { baominh: 'Bảo Minh', mic: 'MIC An Tâm' };

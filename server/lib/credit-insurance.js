// Quyền lợi bảo hiểm cho khách mua hàng công nợ (app_settings, khoá 'credit_insurance').
// Khách có hạn mức công nợ ĐƯỢC DUYỆT >= minLimit được hưởng gói bảo hiểm (do Việt Cam làm thủ tục với đơn vị bảo hiểm).
// Mọi con số nằm trong cấu hình (Admin → Công nợ → Quyền lợi bảo hiểm) — không viết cứng trong code.
import { cleanText } from './http.js';

const MAX_BENEFITS = 6;
const MAX_AMOUNT = 100_000_000_000;

/** Cấu hình rỗng (tắt) khi chưa có / hỏng dữ liệu: không bao giờ tự bịa quyền lợi. */
export function normalizeCreditInsurance(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const benefits = (Array.isArray(src.benefits) ? src.benefits : [])
    .slice(0, MAX_BENEFITS)
    .map((b) => ({
      code: cleanText(b && b.code, 4) || '',
      title: cleanText(b && b.title, 160) || '',
      amount: Math.max(0, Math.min(MAX_AMOUNT, Math.round(Number(b && b.amount) || 0))),
    }))
    .filter((b) => b.title && b.amount > 0);
  const minLimit = Math.max(0, Math.round(Number(src.minLimit) || 0));
  return {
    enabled: !!src.enabled && minLimit > 0 && benefits.length > 0,
    minLimit,
    insurer: cleanText(src.insurer, 80) || '',
    programName: cleanText(src.programName, 120) || '',
    benefits,
    note: cleanText(src.note, 600) || '',
  };
}

export function validateCreditInsurance(body) {
  if (!body || typeof body !== 'object') return 'Dữ liệu không hợp lệ';
  const min = Number(body.minLimit);
  if (!Number.isFinite(min) || min <= 0) return 'Ngưỡng hạn mức phải lớn hơn 0';
  if (!Array.isArray(body.benefits) || !body.benefits.length) return 'Cần ít nhất một quyền lợi';
  if (body.benefits.length > MAX_BENEFITS) return 'Tối đa ' + MAX_BENEFITS + ' quyền lợi';
  for (const b of body.benefits) {
    if (!b || !cleanText(b.title, 160)) return 'Mỗi quyền lợi cần có nội dung';
    const amount = Number(b.amount);
    if (!Number.isFinite(amount) || amount <= 0 || amount > MAX_AMOUNT) return 'Số tiền quyền lợi không hợp lệ';
  }
  if (!cleanText(body.insurer, 80)) return 'Cần nhập đơn vị bảo hiểm';
  return '';
}

export async function loadCreditInsurance(env) {
  try {
    const row = await env.DB.prepare("SELECT value FROM app_settings WHERE key = 'credit_insurance'").first();
    return normalizeCreditInsurance(row && row.value ? JSON.parse(row.value) : null);
  } catch (_) {
    return normalizeCreditInsurance(null);
  }
}

/** Mức quyền lợi cao nhất (hiển thị "lên đến …"). */
export function topBenefit(config) {
  return config.benefits.reduce((max, b) => Math.max(max, b.amount), 0);
}

/** Hạn mức (đã duyệt) có đủ điều kiện không. Cấu hình tắt → luôn false. */
export function creditInsuranceEligible(config, limit) {
  return !!(config && config.enabled && Number(limit) >= config.minLimit);
}

/** Bản công khai cho trang khách (null khi tắt). */
export function publicCreditInsurance(config) {
  if (!config || !config.enabled) return null;
  return {
    minLimit: config.minLimit,
    insurer: config.insurer,
    programName: config.programName,
    benefits: config.benefits,
    topAmount: topBenefit(config),
    note: config.note,
  };
}

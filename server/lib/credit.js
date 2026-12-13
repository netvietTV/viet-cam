// Đăng ký mua hàng công nợ (GĐ5) — dùng chung cho phía khách (routes/credit.js) và admin
// (routes/admin/credit.js). Website chỉ TIẾP NHẬN hồ sơ và hỗ trợ chủ doanh nghiệp xét duyệt:
// không chấm điểm tín dụng, không tự cấp hay tự đổi hạn mức. Hạn mức / thời hạn được duyệt do
// người có quyền nhập tay khi phê duyệt, lưu riêng với con số khách đề nghị.

import { cleanText } from './http.js';
import { shortCode } from './admin.js';

export const CREDIT_STATUSES = ['new', 'pending', 'reviewing', 'needs_info', 'approved', 'rejected', 'cancelled'];
export const CREDIT_STATUS_LABELS = {
  new: 'Mới đăng ký',
  pending: 'Chờ xét duyệt',
  reviewing: 'Đang xem xét',
  needs_info: 'Cần bổ sung thông tin',
  approved: 'Đã phê duyệt',
  rejected: 'Không được phê duyệt',
  cancelled: 'Đã rút hồ sơ',
};
/** Hồ sơ còn mở (mỗi tài khoản tối đa 1 — ràng buộc DB idx_credit_apps_one_open). */
export const OPEN_CREDIT = ['new', 'pending', 'reviewing', 'needs_info'];
export const PROFILE_STATUS_LABELS = { active: 'Đang áp dụng', suspended: 'Tạm ngưng' };

// Tài liệu đính kèm: PDF / JPG / PNG, tối đa 10MB mỗi tệp, 5 tệp mỗi hồ sơ.
export const FILE_TYPES = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png' };
export const MAX_FILE_BYTES = 10 * 1024 * 1024;
export const MAX_FILES = 5;
/** Mỗi request tải lên ≤ 3MB (Vercel giới hạn thân request ~4,5MB). */
export const CHUNK_BYTES = 3 * 1024 * 1024;
export const MAX_LIMIT_VND = 100_000_000_000;
export const MAX_TERM_DAYS = 365;

export const nowSec = () => Math.floor(Date.now() / 1000);
export const creditCode = () => shortCode('CN', 6);

/** Kiểm tra chữ ký đầu tệp — không tin content-type trình duyệt gửi lên. */
export function sniffType(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (b.length >= 5 && b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46 && b[4] === 0x2d) return 'application/pdf'; // %PDF-
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return 'image/png';
  return '';
}

/** Tên tệp an toàn để hiển thị / Content-Disposition (bỏ ký tự điều khiển, đường dẫn). */
export function safeFileName(name) {
  const base = String(name || '').split(/[\\/]/).pop() || 'tai-lieu';
  return base.replace(/[\u0000-\u001f\u007f"<>|:*?]/g, '').trim().slice(0, 120) || 'tai-lieu';
}

const num = (v) => (v === null || v === undefined || v === '' ? null : Number(v));

function intField(value, { min = 0, max = Number.MAX_SAFE_INTEGER } = {}) {
  if (value === null || value === undefined || String(value).trim() === '') return null;
  const n = Number(String(value).replace(/[.\s,]/g, ''));
  if (!Number.isInteger(n) || n < min || n > max) return NaN;
  return n;
}

/** Kiểm tra dữ liệu form khách gửi. */
export function parseCreditForm(body) {
  const v = {
    businessName: cleanText(body.businessName, 200),
    taxCode: cleanText(body.taxCode, 14).replace(/[^0-9-]/g, ''),
    businessAddress: cleanText(body.businessAddress, 300),
    representative: cleanText(body.representative, 100),
    contactName: cleanText(body.contactName, 100),
    phone: cleanText(body.phone, 20).replace(/[^0-9+]/g, ''),
    email: cleanText(body.email, 160).toLowerCase(),
    website: cleanText(body.website, 200),
    products: cleanText(body.products, 1500),
    monthlyKg: intField(body.monthlyKg, { min: 0, max: 100_000_000 }),
    monthlyValue: intField(body.monthlyValue, { min: 0, max: MAX_LIMIT_VND }),
    requestedLimit: intField(body.requestedLimit, { min: 1, max: MAX_LIMIT_VND }),
    requestedTermDays: intField(body.requestedTermDays, { min: 1, max: MAX_TERM_DAYS }),
    note: cleanText(body.note, 2000),
  };
  if (v.businessName.length < 3) return { error: 'Vui lòng nhập tên doanh nghiệp / hộ kinh doanh' };
  if (!/^\d{10}(-\d{3})?$/.test(v.taxCode)) return { error: 'Mã số thuế gồm 10 số (hoặc 10 số - 3 số chi nhánh)' };
  if (v.businessAddress.length < 8) return { error: 'Vui lòng nhập địa chỉ đăng ký kinh doanh' };
  if (v.representative.length < 2) return { error: 'Vui lòng nhập người đại diện' };
  if (v.contactName.length < 2) return { error: 'Vui lòng nhập người liên hệ' };
  if (!/^\+?\d{9,12}$/.test(v.phone)) return { error: 'Số điện thoại không hợp lệ' };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email)) return { error: 'Email không hợp lệ' };
  if (v.website && !/^(https?:\/\/)?[^\s/$.?#].[^\s]*\.[^\s]{2,}$/i.test(v.website)) return { error: 'Website không hợp lệ' };
  if (v.products.length < 3) return { error: 'Vui lòng cho biết sản phẩm dự kiến nhập' };
  if (Number.isNaN(v.monthlyKg)) return { error: 'Sản lượng hàng tháng phải là số kg' };
  if (Number.isNaN(v.monthlyValue)) return { error: 'Giá trị mua hàng dự kiến phải là số tiền' };
  if (v.requestedLimit === null || Number.isNaN(v.requestedLimit)) return { error: 'Vui lòng nhập hạn mức công nợ mong muốn (số tiền)' };
  if (v.requestedTermDays === null || Number.isNaN(v.requestedTermDays)) return { error: 'Thời hạn thanh toán mong muốn từ 1 đến ' + MAX_TERM_DAYS + ' ngày' };
  if (body.consent !== true) return { error: 'Vui lòng xác nhận thông tin chính xác và đồng ý chính sách xử lý dữ liệu' };
  return { values: v };
}

export function formatFile(row) {
  return {
    id: row.id,
    name: row.name,
    contentType: row.content_type,
    size: Number(row.size),
    status: row.status,
    createdAt: Number(row.created_at),
  };
}

export function formatApplication(row, files = [], { internal = false } = {}) {
  const out = {
    id: row.id,
    code: row.code,
    status: row.status,
    statusLabel: CREDIT_STATUS_LABELS[row.status] || row.status,
    businessName: row.business_name,
    taxCode: row.tax_code,
    businessAddress: row.business_address,
    representative: row.representative,
    contactName: row.contact_name,
    phone: row.phone,
    email: row.email,
    website: row.website || '',
    products: row.products,
    monthlyKg: num(row.monthly_kg),
    monthlyValue: num(row.monthly_value),
    requestedLimit: Number(row.requested_limit),
    requestedTermDays: Number(row.requested_term_days),
    note: row.note || '',
    approvedLimit: num(row.approved_limit),
    approvedTermDays: num(row.approved_term_days),
    reviewNote: row.review_note || '',
    reviewedAt: num(row.reviewed_at),
    approvedAt: num(row.approved_at),
    submittedAt: Number(row.submitted_at),
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
    files: files.map(formatFile),
  };
  if (internal) {
    out.adminNote = row.admin_note || '';
    out.reviewedBy = row.reviewed_by || '';
    out.approvedBy = row.approved_by || '';
  }
  return out;
}

export function formatProfile(row) {
  if (!row) return null;
  return {
    creditLimit: Number(row.credit_limit),
    termDays: Number(row.term_days),
    status: row.status,
    statusLabel: PROFILE_STATUS_LABELS[row.status] || row.status,
    statusNote: row.status_note || '',
    approvedBy: row.approved_by,
    approvedAt: Number(row.approved_at),
    applicationId: row.application_id || null,
    updatedAt: Number(row.updated_at),
  };
}

export async function filesFor(env, applicationIds) {
  if (!applicationIds.length) return {};
  const { results } = await env.DB.prepare(
    `SELECT * FROM credit_files WHERE application_id IN (${applicationIds.map(() => '?').join(',')}) AND status = 'ready' ORDER BY created_at`,
  ).bind(...applicationIds).all();
  const grouped = {};
  for (const r of results || []) (grouped[r.application_id] = grouped[r.application_id] || []).push(r);
  return grouped;
}

/** Trả tệp từ kho riêng tư (đã kiểm tra quyền ở nơi gọi). */
export async function streamFile(env, file) {
  const bucket = env.PRIVATE_STORAGE;
  if (!bucket || !file.storage_key) return new Response(JSON.stringify({ error: 'Không tìm thấy tệp' }), { status: 404, headers: { 'Content-Type': 'application/json; charset=utf-8' } });
  const object = await bucket.get(file.storage_key);
  if (!object) return new Response(JSON.stringify({ error: 'Không tìm thấy tệp' }), { status: 404, headers: { 'Content-Type': 'application/json; charset=utf-8' } });
  const name = safeFileName(file.name);
  const ascii = name.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').replace(/[^\x20-\x7e]/g, '_');
  return new Response(object.body, {
    headers: {
      'Content-Type': file.content_type,
      'Content-Disposition': 'attachment; filename="' + ascii + '"; filename*=UTF-8\'\'' + encodeURIComponent(name),
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
    },
  });
}

// ───────────────────────── Công nợ phải thu (GĐ6) ─────────────────────────
// Quy tắc do chủ doanh nghiệp quyết định:
//  1. Công nợ ghi nhận KHI Việt Cam xác nhận đơn (không phải lúc khách đặt).
//  2. Đơn vượt hạn mức còn lại → không nhận, báo khách giảm đơn.
//  3. Có khoản quá hạn → không nhận đơn công nợ mới cho đến khi trả xong khoản quá hạn.
// Hạn mức "đang dùng" = phần còn nợ của các khoản đang mở + tổng tiền đơn công nợ đã đặt
// nhưng chưa được xác nhận (chưa có khoản phải thu) — để khách không đặt dồn vượt hạn mức.

export const RECEIVABLE_STATUS_LABELS = { open: 'Còn nợ', paid: 'Đã thanh toán', cancelled: 'Đã huỷ' };
export const PAYMENT_METHOD_LABELS = { bank: 'Chuyển khoản', cash: 'Tiền mặt', other: 'Khác' };
export const DAY_SECONDS = 86400;

/** SQL (tham số: userId, userId) — tổng hạn mức đang dùng của một khách. */
export const EXPOSURE_SQL = `(
  COALESCE((SELECT SUM(r.amount - r.paid_amount) FROM receivables r WHERE r.user_id = ? AND r.status = 'open'), 0)
  + COALESCE((SELECT SUM(o.total) FROM orders o WHERE o.user_id = ? AND o.payment_method = 'credit' AND o.status <> 'cancelled'
      AND NOT EXISTS (SELECT 1 FROM receivables r2 WHERE r2.order_id = o.id)), 0)
)`;

/** SQL (tham số: userId, now) — có khoản đang mở đã quá hạn. */
export const OVERDUE_EXISTS_SQL = `EXISTS (SELECT 1 FROM receivables q WHERE q.user_id = ? AND q.status = 'open' AND q.due_at < ?)`;

export function formatReceivable(row, payments = [], now = nowSec()) {
  const amount = Number(row.amount);
  const paid = Number(row.paid_amount);
  const remaining = amount - paid;
  const overdue = row.status === 'open' && remaining > 0 && Number(row.due_at) < now;
  return {
    id: row.id,
    orderCode: row.order_code,
    amount,
    paidAmount: paid,
    remaining: row.status === 'cancelled' ? 0 : remaining,
    termDays: Number(row.term_days),
    recordedAt: Number(row.recorded_at),
    dueAt: Number(row.due_at),
    status: row.status,
    statusLabel: overdue ? 'Quá hạn' : (RECEIVABLE_STATUS_LABELS[row.status] || row.status),
    overdue,
    overdueDays: overdue ? Math.floor((now - Number(row.due_at)) / DAY_SECONDS) + 1 : 0,
    lastPaymentId: row.last_payment_id || null,
    payments: payments.map(formatPayment),
  };
}

export function formatPayment(row) {
  return {
    id: row.id,
    amount: Number(row.amount),
    method: row.method,
    methodLabel: PAYMENT_METHOD_LABELS[row.method] || row.method,
    reference: row.reference || '',
    note: row.note || '',
    paidAt: Number(row.paid_at),
    recordedBy: row.recorded_by,
    createdAt: Number(row.created_at),
    voided: Boolean(row.voided_at),
    voidedAt: row.voided_at === null || row.voided_at === undefined ? null : Number(row.voided_at),
    voidedBy: row.voided_by || '',
    voidReason: row.void_reason || '',
  };
}

/**
 * Tình hình công nợ của một khách: chính sách, đang dùng, còn lại, quá hạn.
 * Trả null nếu khách chưa có chính sách công nợ.
 */
export async function creditAccount(env, userId, now = nowSec()) {
  const [profile, usage, pending] = await Promise.all([
    env.DB.prepare('SELECT * FROM credit_profiles WHERE user_id = ?').bind(userId).first(),
    env.DB.prepare(
      `SELECT COALESCE(SUM(amount - paid_amount), 0) AS outstanding,
              COALESCE(SUM(CASE WHEN due_at < ? THEN amount - paid_amount ELSE 0 END), 0) AS overdue,
              COALESCE(SUM(CASE WHEN due_at < ? THEN 1 ELSE 0 END), 0) AS overdue_count,
              COUNT(*) AS open_count,
              MIN(due_at) AS next_due
       FROM receivables WHERE user_id = ? AND status = 'open'`,
    ).bind(now, now, userId).first(),
    env.DB.prepare(
      `SELECT COALESCE(SUM(o.total), 0) AS amount, COUNT(*) AS n FROM orders o
       WHERE o.user_id = ? AND o.payment_method = 'credit' AND o.status <> 'cancelled'
         AND NOT EXISTS (SELECT 1 FROM receivables r WHERE r.order_id = o.id)`,
    ).bind(userId).first(),
  ]);
  if (!profile) return null;
  const outstanding = Number((usage && usage.outstanding) || 0);
  const pendingAmount = Number((pending && pending.amount) || 0);
  const used = outstanding + pendingAmount;
  const limit = Number(profile.credit_limit);
  const overdue = Number((usage && usage.overdue) || 0);
  const overdueCount = Number((usage && usage.overdue_count) || 0);
  return {
    profile: formatProfile(profile),
    creditLimit: limit,
    termDays: Number(profile.term_days),
    outstanding,
    pendingAmount,
    pendingCount: Number((pending && pending.n) || 0),
    used,
    available: Math.max(0, limit - used),
    overdue,
    overdueCount,
    openCount: Number((usage && usage.open_count) || 0),
    nextDueAt: usage && usage.next_due !== null && usage.next_due !== undefined ? Number(usage.next_due) : null,
    canOrder: profile.status === 'active' && overdueCount === 0 && limit - used > 0,
  };
}

const vnd = (n) => Number(n || 0).toLocaleString('vi-VN') + ' ₫';

/**
 * Kiểm tra trước khi nhận đơn công nợ. Trả { error, status } nếu không được đặt.
 * Server là nơi quyết định — giao diện chỉ báo trước.
 */
export function creditOrderBlock(account, total) {
  if (!account) return { error: 'Tài khoản của bạn chưa được duyệt mua hàng công nợ. Vui lòng chọn hình thức thanh toán khác hoặc đăng ký mua công nợ.', status: 403 };
  if (account.profile.status !== 'active') return { error: 'Chính sách công nợ của bạn đang tạm ngưng. Vui lòng chọn hình thức thanh toán khác hoặc liên hệ Việt Cam.', status: 409 };
  if (account.overdueCount > 0) {
    return {
      error: 'Bạn có ' + account.overdueCount + ' khoản công nợ quá hạn (' + vnd(account.overdue) + '). Vui lòng thanh toán khoản quá hạn để tiếp tục đặt hàng công nợ.',
      status: 409,
      code: 'credit_overdue',
    };
  }
  if (total > account.available) {
    return {
      error: 'Đơn hàng ' + vnd(total) + ' vượt hạn mức công nợ còn lại ' + vnd(account.available) + '. Vui lòng giảm số lượng hoặc giá trị đơn hàng.',
      status: 409,
      code: 'credit_over_limit',
    };
  }
  return null;
}

/**
 * Câu lệnh chạy TRONG giao dịch tạo đơn: khoá dòng chính sách (đơn công nợ của cùng khách xếp hàng),
 * và kiểm tra lại sau khi chèn đơn — không đạt thì chia cho 0 → huỷ cả giao dịch.
 */
export function creditLockStatement(env, userId) {
  return env.DB.prepare('SELECT user_id FROM credit_profiles WHERE user_id = ? FOR UPDATE').bind(userId);
}
export function creditGuardStatement(env, userId, now = nowSec()) {
  return env.DB.prepare(
    `SELECT 1 / COUNT(*) AS credit_ok FROM credit_profiles p
     WHERE p.user_id = ? AND p.status = 'active' AND ${EXPOSURE_SQL} <= p.credit_limit AND NOT ${OVERDUE_EXISTS_SQL}`,
  ).bind(userId, userId, userId, userId, now);
}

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

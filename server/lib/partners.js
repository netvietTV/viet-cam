// Hồ sơ đăng ký đối tác (GĐ2 mục 3): khách mua sỉ / đại lý / nhà phân phối.
// Chỉ thu thập & xét duyệt — KHÔNG tự cấp chiết khấu, hạn mức hay công nợ (các giai đoạn sau, có duyệt riêng).

import { cleanText } from './http.js';
import { normalizePhone, phoneProblem, TYPE_LABELS } from './customers.js';

export const PARTNER_TYPES = ['wholesale', 'agent', 'distributor'];
export const APPLICATION_STATUSES = ['pending', 'approved', 'rejected', 'cancelled', 'revoked'];
export const STATUS_LABELS = {
  pending: 'Chờ duyệt',
  approved: 'Đã duyệt',
  rejected: 'Từ chối',
  cancelled: 'Đã huỷ',
  revoked: 'Đã thu hồi',
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/;
const TAX_RE = /^\d{10}(-\d{3})?$/;

export function parseApplication(body) {
  const requestedType = PARTNER_TYPES.includes(body.requestedType) ? body.requestedType : '';
  if (!requestedType) return { error: 'Vui lòng chọn loại hình hợp tác' };
  const legalName = cleanText(body.legalName, 160);
  if (legalName.length < 2) return { error: 'Vui lòng nhập tên cá nhân / doanh nghiệp' };
  const storeName = cleanText(body.storeName, 160);
  if (storeName.length < 2) return { error: 'Vui lòng nhập tên cửa hàng' };
  const representative = cleanText(body.representative, 80);
  if (representative.length < 2) return { error: 'Vui lòng nhập người đại diện' };
  const phone = normalizePhone(cleanText(body.phone, 20));
  const phoneError = phoneProblem(phone, true);
  if (phoneError) return { error: phoneError };
  const email = cleanText(body.email, 160).toLowerCase();
  if (!EMAIL_RE.test(email)) return { error: 'Email không hợp lệ' };
  const businessAddress = cleanText(body.businessAddress, 240);
  if (businessAddress.length < 6) return { error: 'Vui lòng nhập địa chỉ kinh doanh' };
  const province = cleanText(body.province, 80);
  if (!province) return { error: 'Vui lòng chọn tỉnh / thành phố' };
  const taxCode = cleanText(body.taxCode, 20).replace(/\s/g, '');
  if (taxCode && !TAX_RE.test(taxCode)) return { error: 'Mã số thuế phải gồm 10 số, hoặc 10 số kèm "-" và 3 số của chi nhánh' };
  const businessArea = cleanText(body.businessArea, 240);
  if (businessArea.length < 2) return { error: 'Vui lòng nhập khu vực kinh doanh' };
  const demand = cleanText(body.demand, 1500);
  if (demand.length < 10) return { error: 'Vui lòng mô tả nhu cầu nhập hàng (sản phẩm, quy cách, tần suất…)' };
  let monthlyKg = null;
  if (body.monthlyKg !== undefined && body.monthlyKg !== null && String(body.monthlyKg).trim() !== '') {
    monthlyKg = Math.round(Number(body.monthlyKg));
    if (!Number.isFinite(monthlyKg) || monthlyKg < 0 || monthlyKg > 10_000_000) return { error: 'Sản lượng dự kiến không hợp lệ' };
  }
  return {
    values: {
      requestedType, legalName, storeName, representative, phone, email, businessAddress, province,
      taxCode: taxCode || null, businessArea, demand, monthlyKg, note: cleanText(body.note, 1000) || null,
    },
  };
}

/** Bản cho người nộp: KHÔNG có ghi chú nội bộ của Việt Cam. */
export function formatApplication(row, { internal = false } = {}) {
  const out = {
    id: row.id,
    code: row.code,
    requestedType: row.requested_type,
    requestedTypeLabel: TYPE_LABELS[row.requested_type] || row.requested_type,
    approvedType: row.approved_type || null,
    approvedTypeLabel: row.approved_type ? TYPE_LABELS[row.approved_type] : null,
    legalName: row.legal_name,
    storeName: row.store_name,
    representative: row.representative,
    phone: row.phone,
    email: row.email,
    businessAddress: row.business_address,
    province: row.province,
    taxCode: row.tax_code || '',
    businessArea: row.business_area,
    demand: row.demand,
    monthlyKg: row.monthly_kg === null || row.monthly_kg === undefined ? null : Number(row.monthly_kg),
    note: row.note || '',
    status: row.status,
    statusLabel: STATUS_LABELS[row.status] || row.status,
    reviewNote: row.review_note || '',
    reviewedAt: Number(row.reviewed_at || 0) || null,
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
  };
  if (internal) {
    out.userId = row.user_id;
    out.adminNote = row.admin_note || '';
    out.reviewedBy = row.reviewer_email || row.reviewed_by || '';
    out.agentId = row.agent_id || null;
  }
  return out;
}

export function applicationCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return 'DK' + Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
}

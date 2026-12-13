// Yêu cầu báo giá (RFQ) — GĐ4 mục 3B. Dùng chung cho phía khách (routes/quotations.js) và
// admin (routes/admin/quotations.js).
//
// Vòng đời: requested (khách gửi) → processing (nhân viên tiếp nhận) → quoted (đã gửi báo giá)
//   → ordered (khách đồng ý, đơn hàng được tạo) | declined (khách từ chối) | cancelled (khách / nhân viên huỷ).
// "Hết hạn" không lưu trong DB: báo giá quoted mà valid_until đã qua thì hiển thị là expired và
// không đồng ý được nữa; nhân viên gửi lại báo giá mới (revision + 1) để gia hạn.
// Mọi đơn giá, chiết khấu, phí vận chuyển do nhân viên nhập — không có giá trị mặc định nào.

import { cleanText, clampInt } from './http.js';
import { shortCode } from './admin.js';

export const QUOTE_STATUSES = ['requested', 'processing', 'quoted', 'ordered', 'declined', 'cancelled'];
export const QUOTE_STATUS_LABELS = {
  requested: 'Chờ tiếp nhận',
  processing: 'Đang lập báo giá',
  quoted: 'Đã gửi báo giá',
  expired: 'Hết hiệu lực',
  ordered: 'Đã chuyển đơn hàng',
  declined: 'Khách từ chối',
  cancelled: 'Đã huỷ',
};
/** Trạng thái còn mở: khách còn huỷ được, nhân viên còn sửa được. */
export const OPEN_STATUSES = ['requested', 'processing', 'quoted'];
export const MAX_ITEMS = 30;
export const MAX_QTY = 9999;
/** Khách có tối đa ngần này yêu cầu đang chờ xử lý cùng lúc (chống spam, không phải chính sách giá). */
export const MAX_OPEN_REQUESTS = 5;
export const MAX_VALID_DAYS = 90;

export const nowSec = () => Math.floor(Date.now() / 1000);

export function quoteCode() {
  return shortCode('BQ', 6);
}

export function effectiveStatus(row, now = nowSec()) {
  if (row.status === 'quoted' && row.valid_until && Number(row.valid_until) <= now) return 'expired';
  return row.status;
}

const num = (v) => (v === null || v === undefined ? null : Number(v));

export function formatItem(row, { internal = false, priced = true } = {}) {
  const item = {
    id: row.id,
    productId: row.product_id || null,
    name: row.name,
    thumb: row.thumb || '',
    weightKg: num(row.weight_kg),
    requestedQty: Number(row.requested_qty),
    qty: Number(row.qty),
    unitPrice: priced ? num(row.unit_price) : null,
    lineTotal: priced && row.unit_price ? Number(row.unit_price) * Number(row.qty) : null,
  };
  if (internal) {
    item.retailPrice = num(row.retail_price);
    item.suggestedPrice = num(row.suggested_price);
    item.suggestedSource = row.suggested_source || '';
  }
  return item;
}

/**
 * Định dạng báo giá. Khách chỉ thấy đơn giá / tổng tiền khi báo giá đã được gửi (revision > 0) —
 * bản nháp nhân viên đang lập không lộ ra ngoài.
 */
export function formatQuote(row, items, { internal = false } = {}) {
  const status = effectiveStatus(row);
  const priced = internal || Number(row.revision) > 0;
  const out = {
    id: row.id,
    code: row.code,
    status,
    statusLabel: QUOTE_STATUS_LABELS[status] || status,
    contactName: row.contact_name,
    phone: row.phone,
    email: row.email || '',
    companyName: row.company_name || '',
    taxCode: row.tax_code || '',
    province: row.province,
    district: row.district,
    ward: row.ward,
    detail: row.detail_address,
    address: [row.detail_address, row.ward, row.district, row.province].filter(Boolean).join(', '),
    desiredDate: row.desired_date || '',
    customerNote: row.customer_note || '',
    subtotal: priced ? Number(row.subtotal) : null,
    discount: priced ? Number(row.discount) : null,
    shippingFee: priced ? Number(row.shipping_fee) : null,
    total: priced ? Number(row.total) : null,
    validUntil: priced ? num(row.valid_until) : null,
    terms: priced ? row.terms || '' : '',
    revision: Number(row.revision),
    quotedAt: num(row.quoted_at),
    responseNote: row.response_note || '',
    respondedAt: num(row.responded_at),
    orderCode: row.order_code || '',
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
    items: (items || []).map((it) => formatItem(it, { internal, priced })),
  };
  if (internal) {
    out.adminNote = row.admin_note || '';
    out.assignedTo = row.assigned_to || '';
    out.quotedBy = row.quoted_by || '';
    out.dbStatus = row.status;
  }
  return out;
}

export async function itemsForQuotes(env, ids) {
  if (!ids.length) return {};
  const { results } = await env.DB.prepare(
    `SELECT * FROM quotation_items WHERE quotation_id IN (${ids.map(() => '?').join(',')}) ORDER BY sort, id`,
  ).bind(...ids).all();
  const grouped = {};
  for (const r of results || []) (grouped[r.quotation_id] = grouped[r.quotation_id] || []).push(r);
  return grouped;
}

/** Danh sách { id, qty } từ body: gộp trùng, giới hạn số dòng / số lượng. */
export function parseWanted(rawItems) {
  const wanted = new Map();
  for (const item of (Array.isArray(rawItems) ? rawItems : []).slice(0, MAX_ITEMS * 2)) {
    const id = cleanText(item && (item.id || item.productId), 80);
    if (!id) continue;
    const qty = clampInt(item && item.qty, 1, MAX_QTY, 1);
    wanted.set(id, Math.min(MAX_QTY, (wanted.get(id) || 0) + qty));
  }
  return wanted;
}

/** Kiểm tra thông tin liên hệ + địa điểm giao hàng khách nhập. */
export function parseContact(body) {
  const v = {
    contactName: cleanText(body.contactName, 80),
    phone: cleanText(body.phone, 20).replace(/[^0-9+]/g, ''),
    email: cleanText(body.email, 160).toLowerCase(),
    companyName: cleanText(body.companyName, 160),
    taxCode: cleanText(body.taxCode, 14).replace(/[^0-9-]/g, ''),
    province: cleanText(body.province, 60),
    district: cleanText(body.district, 60),
    ward: cleanText(body.ward, 60),
    detail: cleanText(body.detail, 200),
    desiredDate: cleanText(body.desiredDate, 10),
    note: cleanText(body.note, 1500),
  };
  if (v.contactName.length < 2) return { error: 'Vui lòng nhập họ tên người liên hệ' };
  if (!/^\+?\d{9,12}$/.test(v.phone)) return { error: 'Số điện thoại không hợp lệ' };
  if (v.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email)) return { error: 'Email không hợp lệ' };
  if (v.taxCode && !/^\d{10}(-\d{3})?$/.test(v.taxCode)) return { error: 'Mã số thuế gồm 10 số (hoặc 10 số - 3 số chi nhánh)' };
  if (!v.province || !v.district || !v.ward || v.detail.length < 4) return { error: 'Vui lòng nhập đầy đủ địa điểm giao hàng' };
  if (v.desiredDate) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v.desiredDate) || Number.isNaN(Date.parse(v.desiredDate + 'T00:00:00+07:00'))) {
      return { error: 'Ngày cần hàng không hợp lệ' };
    }
    const today = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
    if (v.desiredDate < today) return { error: 'Ngày cần hàng không được ở quá khứ' };
  }
  return { values: v };
}

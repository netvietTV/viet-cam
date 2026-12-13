// Hồ sơ khách hàng (GĐ2): kiểm tra dữ liệu + định dạng dùng chung cho trang Tài khoản và Admin.
// Loại khách "cá nhân / doanh nghiệp" do khách tự khai. "Khách sỉ / Đại lý / Nhà phân phối" chỉ đến
// từ vai trò được DUYỆT (user_roles) — không bao giờ do khách tự chọn ở đây.

import { cleanText } from './http.js';

export const SELF_TYPES = ['individual', 'business'];
export const TYPE_LABELS = {
  individual: 'Khách hàng cá nhân',
  business: 'Khách hàng doanh nghiệp',
  wholesale: 'Khách mua sỉ',
  agent: 'Đại lý',
  distributor: 'Nhà phân phối',
};
/** Vai trò được duyệt có thứ tự ưu tiên khi hiển thị một "loại khách" duy nhất. */
const APPROVED_TYPES = ['distributor', 'agent', 'wholesale'];
export const MAX_ADDRESSES = 10;

export function customerTypeOf(customerType, roleKeys = []) {
  const approved = APPROVED_TYPES.find((key) => roleKeys.includes(key));
  if (approved) return approved;
  return SELF_TYPES.includes(customerType) ? customerType : 'individual';
}

const PHONE_RE = /^(0|\+84)(3|5|7|8|9)\d{8}$/;
/** Mã số thuế VN: 10 số (doanh nghiệp / cá nhân) hoặc 10 số + "-" + 3 số (chi nhánh). */
const TAX_RE = /^\d{10}(-\d{3})?$/;

export function normalizePhone(value) {
  return String(value || '').replace(/[\s.()-]/g, '');
}

export function phoneProblem(phone, required = false) {
  if (!phone) return required ? 'Vui lòng nhập số điện thoại' : '';
  return PHONE_RE.test(phone) ? '' : 'Số điện thoại không hợp lệ (10 số, bắt đầu bằng 03/05/07/08/09)';
}

/** Kiểm tra phần hồ sơ khách được sửa. Trả { error } hoặc { values } đã làm sạch. */
export function parseProfile(body) {
  const name = cleanText(body.name, 80);
  if (name.length < 2) return { error: 'Vui lòng nhập họ tên (ít nhất 2 ký tự)' };
  const phone = normalizePhone(cleanText(body.phone, 20));
  const phoneError = phoneProblem(phone);
  if (phoneError) return { error: phoneError };
  const customerType = SELF_TYPES.includes(body.customerType) ? body.customerType : 'individual';
  const companyName = cleanText(body.companyName, 160);
  const taxCode = cleanText(body.taxCode, 20).replace(/\s/g, '');
  if (customerType === 'business' && companyName.length < 2) return { error: 'Vui lòng nhập tên doanh nghiệp' };
  if (taxCode && !TAX_RE.test(taxCode)) return { error: 'Mã số thuế phải gồm 10 số, hoặc 10 số kèm "-" và 3 số của chi nhánh' };
  return {
    values: {
      name,
      phone: phone || null,
      customerType,
      companyName: customerType === 'business' ? companyName : null,
      taxCode: taxCode || null,
    },
  };
}

export function parseAddress(body) {
  const recipient = cleanText(body.recipient, 80);
  if (recipient.length < 2) return { error: 'Vui lòng nhập tên người nhận' };
  const phone = normalizePhone(cleanText(body.phone, 20));
  const phoneError = phoneProblem(phone, true);
  if (phoneError) return { error: phoneError };
  const province = cleanText(body.province, 80);
  const district = cleanText(body.district, 80);
  const ward = cleanText(body.ward, 80);
  const detail = cleanText(body.detail, 200);
  if (!province || !district || !ward) return { error: 'Vui lòng nhập đủ Tỉnh/Thành, Quận/Huyện, Phường/Xã' };
  if (detail.length < 4) return { error: 'Vui lòng nhập số nhà, tên đường' };
  return {
    values: { label: cleanText(body.label, 40) || null, recipient, phone, province, district, ward, detail, isDefault: !!body.isDefault },
  };
}

export function formatAddress(row) {
  return {
    id: row.id,
    label: row.label || '',
    recipient: row.recipient,
    phone: row.phone,
    province: row.province,
    district: row.district,
    ward: row.ward,
    detail: row.detail,
    isDefault: Number(row.is_default) === 1,
    fullText: [row.detail, row.ward, row.district, row.province].filter(Boolean).join(', '),
    updatedAt: Number(row.updated_at) || 0,
  };
}

export function formatProfile(row, roleKeys = []) {
  const type = customerTypeOf(row.customer_type, roleKeys);
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    phone: row.phone || '',
    customerType: SELF_TYPES.includes(row.customer_type) ? row.customer_type : 'individual',
    companyName: row.company_name || '',
    taxCode: row.tax_code || '',
    type,
    typeLabel: TYPE_LABELS[type],
    status: row.status || 'active',
    createdAt: Number(row.created_at) || 0,
  };
}

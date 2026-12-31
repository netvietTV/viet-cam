// Quyền của nhân viên đang đăng nhập, theo phân hệ (/admin/<key>). Bảng quyền do server trả về ở
// /api/auth/me (server/lib/roles.js) — UI chỉ dùng để ẩn menu / nút; server vẫn kiểm tra lại.

import { getSession } from '../features/auth/store.ts';

export function permissionOf(key: string): 'r' | 'w' | undefined {
  const perms = getSession().permissions || {};
  return perms[key];
}

export function canRead(key: string): boolean {
  return !!permissionOf(key);
}

export function canWrite(key: string): boolean {
  return permissionOf(key) === 'w';
}

/** Tên hiển thị của từng quyền (khớp server/lib/roles.js MODULE_KEYS). */
export const PERMISSION_LABELS: Record<string, string> = {
  dashboard: 'Tổng quan',
  'san-pham': 'Sản phẩm',
  'ton-kho': 'Tồn kho',
  'don-hang': 'Đơn hàng',
  'thanh-toan': 'Thanh toán (xác nhận thu tiền, tài khoản nhận tiền, giao dịch SePay)',
  'khach-hang': 'Khách hàng',
  'van-chuyen': 'Vận chuyển',
  marketing: 'Marketing & mã giảm giá',
  'flash-sale': 'Flash Sale',
  banner: 'Banner trang chủ',
  'noi-dung': 'Trang thông tin',
  'bai-viet': 'Bài viết (Tin tức)',
  'tao-qr': 'Tạo mã QR',
  'dai-ly': 'Đại lý & KOC',
  'doi-tac': 'Duyệt hồ sơ đối tác',
  'bang-gia': 'Bảng giá sỉ',
  'bao-gia': 'Yêu cầu báo giá',
  'cong-no': 'Công nợ',
  'bao-hiem': 'Đăng ký bảo hiểm',
  'doi-soat': 'Đối soát',
  'bao-cao': 'Báo cáo',
  'nhan-vien': 'Nhân viên',
  'phan-quyen': 'Vai trò & phân quyền',
  'nhat-ky': 'Nhật ký thao tác',
  'sao-luu': 'Sao lưu dữ liệu',
  'tich-hop': 'Tích hợp API',
  'ho-so-tai-san': 'Hồ sơ tài sản & đầu tư (nội bộ)',
  'dau-tu': 'Website đầu tư (dự án, đối tác, giấy tờ, nhà đầu tư quan tâm)',
};

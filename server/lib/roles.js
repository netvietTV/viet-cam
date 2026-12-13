// Phân quyền theo bộ phận / chức vụ cho khu quản trị.
//
// Mỗi tài khoản có một role trong app_users.role. 'customer' là khách mua hàng (không vào được
// /admin); các role còn lại là nhân viên. Quyền được khai báo theo PHÂN HỆ (khớp key trên sidebar
// /admin/<key>), mỗi phân hệ một mức: 'r' = chỉ xem, 'w' = xem + thao tác. Không khai báo = không
// thấy phân hệ đó, API trả 403.
//
// Server là nơi quyết định (requirePermission trong routes/admin.js); UI chỉ dùng cùng bảng này để
// ẩn menu / hiện "chỉ xem" — không bao giờ tin UI.

export const STAFF_ROLES = ['admin', 'manager', 'sales', 'warehouse', 'accountant', 'insurance', 'marketing'];
export const ALL_ROLES = ['customer', ...STAFF_ROLES];

export const ROLE_LABELS = {
  customer: 'Khách hàng',
  admin: 'Quản trị hệ thống',
  manager: 'Ban quản lý',
  sales: 'Bán hàng',
  warehouse: 'Kho vận',
  accountant: 'Kế toán',
  insurance: 'Bảo hiểm',
  marketing: 'Marketing',
};

/** Danh sách phân hệ — key trùng với đường dẫn /admin/<key>. */
export const MODULE_KEYS = [
  'dashboard', 'san-pham', 'ton-kho', 'don-hang', 'thanh-toan', 'khach-hang', 'van-chuyen',
  'marketing', 'flash-sale', 'banner', 'noi-dung', 'bai-viet', 'tao-qr', 'dai-ly', 'chuong-trinh', 'qr', 'phi-bao-hiem', 'doi-soat', 'bao-cao',
  'nhan-vien', 'nhat-ky', 'sao-luu',
];

const ALL_WRITE = Object.fromEntries(MODULE_KEYS.map((key) => [key, 'w']));

export const ROLE_PERMISSIONS = {
  // Toàn quyền, kể cả tạo tài khoản nhân viên, xem nhật ký, sao lưu dữ liệu.
  admin: ALL_WRITE,
  // Điều hành mọi nghiệp vụ; xem (không sửa) danh sách nhân viên; xem nhật ký; không tải bản sao lưu.
  manager: { ...ALL_WRITE, 'nhan-vien': 'r', 'nhat-ky': 'r', 'sao-luu': undefined },
  sales: {
    dashboard: 'r', 'san-pham': 'r', 'ton-kho': 'r', 'don-hang': 'w', 'khach-hang': 'r',
    'van-chuyen': 'w', marketing: 'r', 'flash-sale': 'r', 'tao-qr': 'w',
  },
  warehouse: {
    dashboard: 'r', 'san-pham': 'r', 'ton-kho': 'w', 'don-hang': 'r', 'van-chuyen': 'w',
  },
  accountant: {
    dashboard: 'r', 'don-hang': 'r', 'thanh-toan': 'w', 'khach-hang': 'r', 'ton-kho': 'r',
    'phi-bao-hiem': 'w', 'doi-soat': 'w', 'bao-cao': 'r', 'dai-ly': 'r',
  },
  insurance: {
    dashboard: 'r', 'don-hang': 'r', 'chuong-trinh': 'w', qr: 'w', 'tao-qr': 'w', 'phi-bao-hiem': 'r',
    'dai-ly': 'r', 'bao-cao': 'r',
  },
  marketing: {
    dashboard: 'r', 'san-pham': 'r', marketing: 'w', 'flash-sale': 'w', banner: 'w', 'noi-dung': 'w', 'bai-viet': 'w', 'tao-qr': 'w',
    'dai-ly': 'w', 'khach-hang': 'r',
  },
};

export function isStaffRole(role) {
  return STAFF_ROLES.includes(role);
}

/** Bảng quyền đã làm sạch (bỏ mục undefined) của một role. */
export function permissionsFor(role) {
  const raw = ROLE_PERMISSIONS[role] || {};
  const out = {};
  for (const key of MODULE_KEYS) {
    if (raw[key] === 'r' || raw[key] === 'w') out[key] = raw[key];
  }
  return out;
}

export function can(role, moduleKey, level) {
  const perm = permissionsFor(role)[moduleKey];
  if (!perm) return false;
  return level === 'r' ? true : perm === 'w';
}

/**
 * API /api/admin/<rest…> thuộc phân hệ nào. Trả về danh sách phân hệ được chấp nhận
 * (có quyền ở BẤT KỲ phân hệ nào trong danh sách là đủ).
 */
export function modulesForEndpoint(rest, method) {
  const head = rest[0];
  const read = method === 'GET';
  switch (head) {
    case 'overview': return ['dashboard'];
    case 'reports': return ['bao-cao'];
    case 'reconciliations': return ['doi-soat'];
    case 'products': return ['san-pham'];
    case 'upload': return ['san-pham', 'noi-dung', 'banner', 'bai-viet', 'dai-ly'];
    case 'banners': return ['banner'];
    case 'inventory': return ['ton-kho'];
    case 'orders':
      if (rest[2] === 'payment') return ['thanh-toan'];
      return ['don-hang'];
    case 'customers': return ['khach-hang'];
    case 'shipments': return ['van-chuyen'];
    case 'campaigns':
    case 'vouchers': return ['marketing'];
    // Danh sách sản phẩm (để chọn) dùng chung /products → màn Flash Sale cần đọc được sản phẩm.
    case 'flash-sales': return ['flash-sale'];
    case 'content': return ['noi-dung'];
    case 'posts':
    case 'post-categories': return ['bai-viet'];
    // Tổng quan hiển thị tiến độ chương trình bảo hiểm → ai xem được tổng quan thì đọc được chương trình.
    case 'programs': return read ? ['chuong-trinh', 'dashboard'] : ['chuong-trinh'];
    case 'policies': return ['qr'];
    case 'premiums': return ['phi-bao-hiem'];
    case 'agents': return ['dai-ly'];
    case 'export': return ['sao-luu'];
    case 'staff': return ['nhan-vien'];
    case 'audit': return ['nhat-ky'];
    default: return [];
  }
}

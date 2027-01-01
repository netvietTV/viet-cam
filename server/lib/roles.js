// Danh mục vai trò & phân hệ MẶC ĐỊNH.
//
// Từ v58, vai trò và quyền nằm trong database (roles, role_permissions, user_roles — xem
// server/lib/rbac.js) và quản trị viên sửa được trên /admin/phan-quyen. File này chỉ còn là:
//  - danh sách phân hệ (MODULE_KEYS — khớp /admin/<key>),
//  - bộ quyền KHỞI TẠO cho các vai trò hệ thống (nạp vào database ở migration v58),
//  - hàm can() so một bảng quyền { phân hệ: 'r' | 'w' } với mức cần.
// Mỗi phân hệ một mức: 'r' = chỉ xem, 'w' = xem + thao tác. Không có = không thấy, API trả 403.
// Server là nơi quyết định (routes/admin.js); UI chỉ dùng bảng quyền để ẩn menu — không bao giờ tin UI.

/** Vai trò nhân viên (vào được /admin). super_admin: toàn quyền, kể cả quản lý vai trò quản trị. */
export const STAFF_ROLES = ['super_admin', 'admin', 'manager', 'sales', 'warehouse', 'accountant', 'insurance', 'marketing'];
/** Cấp tài khoản phía khách (không vào /admin). Khách sỉ / đại lý / NPP chỉ có khi được duyệt. */
export const CUSTOMER_ROLES = ['customer', 'wholesale', 'agent', 'distributor'];
export const ALL_ROLES = [...CUSTOMER_ROLES, ...STAFF_ROLES];
/** Vai trò hệ thống: không xoá được; super_admin & admin không sửa được bộ quyền (tránh tự khoá). */
export const SYSTEM_ROLES = ALL_ROLES;
export const LOCKED_PERMISSION_ROLES = ['super_admin', 'admin'];

export const ROLE_LABELS = {
  customer: 'Khách hàng',
  wholesale: 'Khách mua sỉ',
  agent: 'Đại lý',
  distributor: 'Nhà phân phối',
  super_admin: 'Quản trị cấp cao',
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
  'marketing', 'flash-sale', 'banner', 'noi-dung', 'bai-viet', 'tao-qr', 'dai-ly', 'doi-tac', 'bang-gia', 'bao-gia', 'cong-no', 'bao-hiem', 'doi-soat', 'bao-cao',
  'nhan-vien', 'phan-quyen', 'nhat-ky', 'sao-luu', 'tich-hop', 'ho-so-tai-san', 'dau-tu',
];

/**
 * Phân hệ chỉ Quản trị cấp cao có sẵn, và chỉ Quản trị cấp cao mới cấp cho vai trò / người khác được:
 * hồ sơ đất đai, tài sản, bộ hồ sơ ngân hàng. Vai trò 'admin' KHÔNG tự có (đối tác ngoài cũng có thể giữ 'admin').
 */
export const SUPER_ONLY_MODULES = ['ho-so-tai-san'];

const ALL_WRITE = Object.fromEntries(MODULE_KEYS.filter((key) => !SUPER_ONLY_MODULES.includes(key)).map((key) => [key, 'w']));

export const ROLE_PERMISSIONS = {
  super_admin: Object.fromEntries(MODULE_KEYS.map((key) => [key, 'w'])),
  // Toàn quyền trừ SUPER_ONLY_MODULES, kể cả tạo tài khoản nhân viên, xem nhật ký, sao lưu dữ liệu.
  admin: ALL_WRITE,
  // Điều hành mọi nghiệp vụ; xem (không sửa) danh sách nhân viên & vai trò; xem nhật ký; không tải bản sao lưu.
  manager: { ...ALL_WRITE, 'nhan-vien': 'r', 'phan-quyen': 'r', 'nhat-ky': 'r', 'sao-luu': undefined, 'tich-hop': 'r' },
  sales: {
    dashboard: 'r', 'san-pham': 'r', 'ton-kho': 'r', 'don-hang': 'w', 'khach-hang': 'r',
    'van-chuyen': 'w', marketing: 'r', 'flash-sale': 'r', 'tao-qr': 'w', 'doi-tac': 'r', 'bang-gia': 'r', 'bao-gia': 'w', 'cong-no': 'r',
  },
  warehouse: {
    dashboard: 'r', 'san-pham': 'r', 'ton-kho': 'w', 'don-hang': 'r', 'van-chuyen': 'w',
  },
  accountant: {
    dashboard: 'r', 'don-hang': 'r', 'thanh-toan': 'w', 'khach-hang': 'r', 'ton-kho': 'r',
    'bao-hiem': 'r', 'doi-soat': 'w', 'bao-cao': 'r', 'dai-ly': 'r', 'bang-gia': 'r', 'bao-gia': 'r', 'cong-no': 'w',
  },
  insurance: {
    dashboard: 'r', 'don-hang': 'r', 'bao-hiem': 'w', 'tao-qr': 'w',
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

/** Bộ quyền MẶC ĐỊNH (dùng để khởi tạo database) của một vai trò hệ thống. */
export function permissionsFor(role) {
  const raw = ROLE_PERMISSIONS[role] || {};
  const out = {};
  for (const key of MODULE_KEYS) {
    if (raw[key] === 'r' || raw[key] === 'w') out[key] = raw[key];
  }
  return out;
}

/** `permissions` là bảng quyền thực tế của người dùng (rbac.loadAccess). */
export function can(permissions, moduleKey, level) {
  const perm = permissions && permissions[moduleKey];
  if (perm !== 'r' && perm !== 'w') return false;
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
    case 'upload': return ['san-pham', 'noi-dung', 'banner', 'bai-viet', 'dai-ly', 'dau-tu'];
    case 'banners': return ['banner'];
    case 'inventory': return ['ton-kho'];
    case 'orders':
      if (rest[2] === 'payment' || rest[2] === 'invoice') return ['thanh-toan'];
      return ['don-hang'];
    case 'customers': return ['khach-hang'];
    case 'shipments': return ['van-chuyen'];
    case 'shipping-settings': return ['van-chuyen'];
    case 'invoice-settings': return ['thanh-toan'];
    case 'campaigns':
    case 'vouchers': return ['marketing'];
    // Danh sách sản phẩm (để chọn) dùng chung /products → màn Flash Sale cần đọc được sản phẩm.
    case 'flash-sales': return ['flash-sale'];
    case 'content': return ['noi-dung'];
    case 'posts':
    case 'post-categories': return ['bai-viet'];
    // Tổng quan hiển thị tiến độ chương trình bảo hiểm → ai xem được tổng quan thì đọc được chương trình.
    // "Đăng ký bảo hiểm" (21/12/2026) gộp 3 phân hệ cũ: chương trình, QR & suất, phí bảo hiểm.
    case 'programs': return read ? ['bao-hiem', 'dashboard'] : ['bao-hiem'];
    case 'policies':
    case 'premiums': return ['bao-hiem'];
    case 'agents': return ['dai-ly'];
    // Duyệt hồ sơ đăng ký khách sỉ / đại lý / NPP: cấp quyền thương mại → quyền riêng.
    case 'partner-applications': return ['doi-tac'];
    case 'price-lists':
    case 'customer-prices':
    case 'wholesale-prices': return ['bang-gia'];
    // Yêu cầu báo giá (RFQ) của khách sỉ: nhân viên kinh doanh lập báo giá.
    case 'quotations': return ['bao-gia'];
    // Hồ sơ đăng ký mua hàng công nợ + chính sách công nợ đã duyệt (GĐ5).
    case 'credit-applications':
    case 'credit-profiles':
    // Công nợ phải thu (GĐ6): sổ công nợ, ghi nhận khoản thu, đối chiếu.
    case 'credit-accounts':
    // Quyền lợi bảo hiểm theo hạn mức công nợ (cấu hình).
    case 'credit-insurance-settings':
    case 'receivables': return ['cong-no'];
    // Cài đặt → Thanh toán: tài khoản ngân hàng nhận tiền + giao dịch SePay (đổi tài khoản: thêm kiểm tra vai trò trong route).
    case 'bank-accounts':
    case 'bank-transactions': return ['thanh-toan'];
    case 'export': return ['sao-luu'];
    // Khoá API nhà cung cấp AI (đọc ảnh CCCD, số seri) — Admin → Tích hợp API.
    case 'integrations': return ['tich-hop'];
    case 'staff': return ['nhan-vien'];
    case 'roles': return ['phan-quyen'];
    // Thu hồi phiên đăng nhập của khách: thuộc quản lý khách hàng.
    case 'users': return ['khach-hang'];
    case 'audit': return ['nhat-ky'];
    // Trung tâm hồ sơ tài sản & đầu tư — nội bộ.
    case 'assets': return ['ho-so-tai-san'];
    // Website Việt Cam Đầu Tư: dự án, đối tác, nhà đầu tư quan tâm.
    case 'invest': return ['dau-tu'];
    default: return [];
  }
}

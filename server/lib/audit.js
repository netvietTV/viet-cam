// Nhật ký thao tác (audit trail) — ai, lúc nào, làm gì, trên đối tượng nào.
//
// Ghi TỰ ĐỘNG ở router quản trị cho mọi request thay đổi dữ liệu (POST/PATCH/PUT/DELETE), kể cả
// request bị từ chối vì thiếu quyền — để phát hiện người cố làm việc ngoài phạm vi. Bảng audit_logs
// chỉ cho thêm (trigger Postgres chặn UPDATE/DELETE), không có API sửa/xoá.

import { clientIp } from './http.js';

const SENSITIVE_KEYS = /password|passwd|token|secret|salt|hash|apikey|api_key/i;
const MAX_DETAIL = 4000;

const MODULE_LABELS = {
  products: 'Sản phẩm', upload: 'Tải ảnh', inventory: 'Tồn kho', orders: 'Đơn hàng',
  'price-lists': 'Bảng giá', 'customer-prices': 'Giá riêng', 'wholesale-prices': 'Giá sỉ công khai', 'partner-applications': 'Hồ sơ đối tác', quotations: 'Báo giá', 'credit-applications': 'Hồ sơ công nợ', 'credit-profiles': 'Chính sách công nợ', 'credit-accounts': 'Sổ công nợ', receivables: 'Công nợ phải thu', 'bank-accounts': 'Tài khoản ngân hàng', 'bank-transactions': 'Giao dịch chuyển khoản',
  customers: 'Khách hàng', shipments: 'Vận chuyển', 'shipping-settings': 'Phí giao hàng', 'invoice-settings': 'Thuế & hoá đơn', integrations: 'Tích hợp API', campaigns: 'Chiến dịch', vouchers: 'Mã giảm giá',
  content: 'Nội dung', programs: 'Chương trình bảo hiểm', policies: 'Suất bảo hiểm',
  premiums: 'Phí bảo hiểm', agents: 'Đại lý', reconciliations: 'Đối soát', staff: 'Nhân viên',
  export: 'Sao lưu', auth: 'Đăng nhập', banners: 'Banner', posts: 'Bài viết', 'post-categories': 'Chuyên mục bài viết',
  'flash-sales': 'Flash Sale', roles: 'Vai trò & phân quyền', assets: 'Hồ sơ tài sản', invest: 'Website đầu tư', users: 'Tài khoản khách',
};

const METHOD_LABELS = { POST: 'Tạo / thực hiện', PATCH: 'Cập nhật', PUT: 'Cập nhật', DELETE: 'Xoá / ẩn' };

/** Bỏ mật khẩu / token khỏi dữ liệu trước khi lưu, cắt ngắn chuỗi dài. */
export function sanitize(value, depth = 0) {
  if (value === null || value === undefined) return value;
  if (depth > 4) return '…';
  if (Array.isArray(value)) return value.slice(0, 50).map((item) => sanitize(item, depth + 1));
  if (typeof value === 'object') {
    const out = {};
    for (const [key, item] of Object.entries(value)) {
      out[key] = SENSITIVE_KEYS.test(key) ? '***' : sanitize(item, depth + 1);
    }
    return out;
  }
  if (typeof value === 'string' && value.length > 300) return value.slice(0, 300) + '…';
  return value;
}

/** Câu mô tả riêng cho các thao tác hay gặp: "<module> <METHOD> <có id?>". */
const SPECIFIC = {
  'customers PATCH id': 'Sửa hồ sơ khách hàng',
  'partner-applications PATCH id': 'Ghi chú hồ sơ đối tác',
  'price-lists POST': 'Tạo bảng giá',
  'price-lists PUT id': 'Sửa bảng giá',
  'customer-prices POST': 'Đặt giá riêng cho khách',
  'wholesale-prices PUT': 'Cập nhật giá sỉ công khai trên web',
  'products POST': 'Thêm sản phẩm',
  'products PATCH id': 'Sửa sản phẩm',
  'upload POST': 'Tải ảnh lên',
  'inventory POST': 'Nhập / xuất / kiểm kê kho',
  'orders PATCH id': 'Đổi trạng thái đơn',
  'shipments POST': 'Tạo vận đơn',
  'shipments PATCH id': 'Cập nhật vận đơn',
  'shipping-settings PUT': 'Cập nhật phí giao hàng',
  'invoice-settings PUT': 'Cập nhật mức thuế trên hoá đơn',
  'campaigns POST': 'Tạo chiến dịch',
  'campaigns PATCH id': 'Sửa chiến dịch',
  'vouchers PATCH id': 'Sửa mã giảm giá',
  'content PATCH id': 'Sửa nội dung',
  'programs POST': 'Tạo chương trình bảo hiểm',
  'programs PATCH id': 'Sửa chương trình bảo hiểm',
  'policies PATCH id': 'Sửa suất bảo hiểm',
  'agents POST': 'Thêm đại lý',
  'agents PATCH id': 'Sửa đại lý',
  'reconciliations POST': 'Tạo phiếu đối soát',
  'reconciliations PATCH id': 'Cập nhật đối soát',
  'staff POST': 'Thêm nhân viên',
  'staff PATCH id': 'Cập nhật nhân viên',
  'roles POST': 'Tạo vai trò',
  'roles PUT id': 'Sửa vai trò / phân quyền',
  'roles DELETE id': 'Xoá vai trò',
  'export GET': 'Tải bản sao lưu dữ liệu',
  'banners POST': 'Thêm banner',
  'banners PATCH id': 'Sửa banner',
  'banners DELETE id': 'Xoá banner',
  'posts POST': 'Tạo bài viết',
  'posts PUT id': 'Sửa bài viết',
  'posts DELETE id': 'Xoá bài viết',
  'post-categories POST': 'Tạo chuyên mục bài viết',
  'post-categories PUT id': 'Sửa chuyên mục bài viết',
  'post-categories DELETE id': 'Xoá chuyên mục bài viết',
  'vouchers POST': 'Tạo mã giảm giá',
  'vouchers PUT id': 'Sửa mã giảm giá',
  'vouchers DELETE id': 'Xoá mã giảm giá',
};

export function describe(method, rest, url) {
  const head = rest[0] || '';
  const label = MODULE_LABELS[head] || head;
  const target = rest.slice(1).filter((part) => part && !['payment', 'reset-password', 'issue', 'qr', 'reorder', 'import', 'approve', 'reject', 'revoke', 'end', 'claim', 'cancel', 'status', 'suspend', 'resume', 'default', 'activate', 'deactivate', 'sepay', 'resolve', 'refund'].includes(part)).join('/');
  let summary = SPECIFIC[head + ' ' + method + (rest[1] ? ' id' : '')] || '';
  if (head === 'products' && method === 'PATCH' && url && url.searchParams.get('restore')) summary = 'Hiện lại sản phẩm';
  if (head === 'products' && method === 'DELETE') summary = url && url.searchParams.get('hard') ? 'Xoá hẳn sản phẩm' : 'Ẩn sản phẩm';
  if (head === 'programs' && rest[2] === 'issue') summary = 'Cấp suất bảo hiểm';
  if (head === 'policies' && rest[2] === 'qr') summary = 'Tạo lại mã QR';
  if (head === 'premiums' && rest[1] === 'pay') summary = 'Ghi nhận thanh toán phí bảo hiểm';
  if (head === 'orders' && rest[2] === 'payment') summary = 'Cập nhật thanh toán đơn';
  if (head === 'orders' && rest[2] === 'refund') summary = rest[3] === 'approve' ? 'Duyệt huỷ đơn và hoàn tiền' : 'Từ chối yêu cầu hoàn tiền';
  if (head === 'staff' && rest[2] === 'reset-password') summary = 'Đặt lại mật khẩu nhân viên';
  if ((head === 'staff' || head === 'users') && rest[2] === 'revoke-sessions') summary = 'Thu hồi phiên đăng nhập';
  if (head === 'banners' && rest[1] === 'reorder') summary = 'Sắp xếp lại banner';
  if (head === 'flash-sales' && rest[2] === 'status') summary = 'Đổi trạng thái Flash Sale';
  if (head === 'products' && rest[1] === 'import') summary = 'Nhập sản phẩm từ file';
  if (head === 'customer-prices' && rest[2] === 'end') summary = 'Kết thúc giá riêng';
  if (head === 'credit-applications') {
    if (method === 'PATCH') summary = 'Ghi chú hồ sơ công nợ';
    if (method === 'GET' && rest[2] === 'files') summary = 'Tải tài liệu hồ sơ công nợ';
    if (method === 'POST') summary = { status: 'Cập nhật trạng thái hồ sơ công nợ', approve: 'Phê duyệt hồ sơ công nợ', reject: 'Không phê duyệt hồ sơ công nợ' }[rest[2]] || summary;
  }
  if (head === 'credit-profiles' && method === 'POST') summary = rest[2] === 'suspend' ? 'Tạm ngưng chính sách công nợ' : 'Áp dụng lại chính sách công nợ';
  if (head === 'credit-accounts' && method === 'POST' && rest[2] === 'reconciliations') summary = 'Chốt đối chiếu công nợ';
  if (head === 'receivables' && method === 'POST') summary = rest[4] === 'void' ? 'Huỷ khoản thu công nợ' : 'Ghi nhận khoản thu công nợ';
  if (head === 'bank-accounts') {
    if (method === 'POST' && !rest[1]) summary = 'Thêm tài khoản ngân hàng';
    if (method === 'PATCH') summary = 'Sửa tài khoản ngân hàng';
    if (method === 'DELETE') summary = 'Xoá tài khoản ngân hàng';
    if (method === 'POST' && rest[1] === 'reorder') summary = 'Sắp xếp tài khoản ngân hàng';
    if (method === 'POST' && rest[2]) summary = { default: 'Đặt tài khoản ngân hàng mặc định', activate: 'Bật tài khoản ngân hàng', deactivate: 'Ngừng hoạt động tài khoản ngân hàng', sepay: 'Cập nhật liên kết SePay của tài khoản' }[rest[2]] || summary;
  }
  if (head === 'bank-transactions' && method === 'POST') summary = 'Xử lý giao dịch chuyển khoản';
  if (head === 'quotations') {
    if (method === 'PUT') summary = 'Lập / gửi báo giá';
    if (method === 'POST' && rest[2] === 'claim') summary = 'Tiếp nhận yêu cầu báo giá';
    if (method === 'POST' && rest[2] === 'cancel') summary = 'Huỷ yêu cầu báo giá';
  }
  if (head === 'partner-applications' && method === 'POST') {
    summary = { approve: 'Duyệt hồ sơ đối tác', reject: 'Từ chối hồ sơ đối tác', revoke: 'Thu hồi quyền đối tác' }[rest[2]] || summary;
  }
  if (head === 'assets') {
    summary = {
      'records POST': 'Thêm mục hồ sơ tài sản', 'records PUT': 'Cập nhật mục hồ sơ tài sản', 'records DELETE': 'Xoá mục hồ sơ tài sản',
      'files POST': rest[3] === 'complete' ? 'Hoàn tất tải tệp hồ sơ tài sản' : 'Bắt đầu tải tệp hồ sơ tài sản',
      'files GET': 'Mở / tải tệp hồ sơ tài sản', 'files PATCH': 'Sửa thông tin tệp hồ sơ tài sản', 'files DELETE': 'Gỡ tệp hồ sơ tài sản',
      'dossiers POST': 'Xuất bộ hồ sơ ngân hàng',
    }[rest[1] + ' ' + method] || summary;
  }
  if (head === 'invest') {
    const what = { projects: 'dự án', partners: 'đối tác', docs: 'giấy tờ', news: 'bài viết', settings: 'nội dung trang', leads: 'nhà đầu tư' }[rest[1]] || '';
    const verb = rest[2] === 'reorder' ? 'Sắp xếp' : { POST: 'Thêm', PUT: 'Sửa', PATCH: 'Cập nhật', DELETE: 'Xoá' }[method] || 'Xem';
    summary = verb + ' ' + what + ' trên website đầu tư';
  }
  if (!summary) summary = (METHOD_LABELS[method] || (method === 'GET' ? 'Xem' : method)) + ' ' + label.toLowerCase();
  const action = summary;
  if (target && !['pay'].includes(target)) summary += ' ' + target;
  return { module: head || 'admin', action, target, summary };
}

/**
 * Ghi một dòng nhật ký. Không bao giờ ném lỗi ra ngoài: hỏng nhật ký không được làm hỏng
 * nghiệp vụ, nhưng được log ra console để vận hành phát hiện.
 */
export async function writeAudit(env, request, entry) {
  try {
    const actor = entry.actor || null;
    let detail = entry.detail === undefined ? null : JSON.stringify(sanitize(entry.detail));
    if (detail && detail.length > MAX_DETAIL) detail = detail.slice(0, MAX_DETAIL) + '…';
    await env.DB.prepare(
      `INSERT INTO audit_logs (id, actor_id, actor_email, actor_role, module, action, target, summary, detail, ip, status, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
    ).bind(
      crypto.randomUUID(),
      actor ? actor.id : null,
      actor ? actor.email : entry.email || null,
      actor ? actor.role : null,
      entry.module,
      entry.action,
      entry.target || null,
      String(entry.summary || '').slice(0, 300),
      detail,
      clientIp(request) || null,
      entry.status || 200,
      Math.floor(Date.now() / 1000),
    ).run();
  } catch (error) {
    console.error('[audit] write failed: ' + String((error && error.message) || error));
  }
}

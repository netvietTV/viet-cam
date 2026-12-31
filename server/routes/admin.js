// Router khu quản trị — giữ nguyên toàn bộ endpoint cũ (/api/admin/overview, /products, /orders)
// và mở rộng sang các phân hệ của dashboard: tồn kho, khách hàng, vận chuyển, marketing,
// nội dung, chương trình bảo hiểm, QR, đại lý, phí bảo hiểm, đối soát, báo cáo, nhân viên, nhật ký.
//
// File này làm 3 việc trước khi giao cho phân hệ: (1) xác thực nhân viên, (2) kiểm tra quyền theo
// bộ phận (server/lib/roles.js), (3) ghi nhật ký mọi thao tác thay đổi dữ liệu (server/lib/audit.js).

import { adminGuard } from '../lib/admin.js';
import { bad } from '../lib/http.js';
import { can, modulesForEndpoint } from '../lib/roles.js';
import { describe, writeAudit } from '../lib/audit.js';
import * as catalog from './admin/catalog.js';
import * as sales from './admin/sales.js';
import * as insurance from './admin/insurance.js';
import * as marketing from './admin/marketing.js';
import * as reports from './admin/reports.js';
import * as dump from './admin/export.js';
import * as staff from './admin/staff.js';
import * as banners from './admin/banners.js';
import * as posts from './admin/posts.js';
import * as flashSales from './admin/flash-sales.js';
import * as roles from './admin/roles.js';
import * as customers from './admin/customers.js';
import * as partners from './admin/partners.js';
import * as pricing from './admin/pricing.js';
import * as quotations from './admin/quotations.js';
import * as credit from './admin/credit.js';
import * as payments from './admin/payments.js';
import * as notifications from './admin/notifications.js';
import * as settings from './admin/settings.js';
import * as integrations from './admin/integrations.js';
import * as assets from './admin/assets.js';
import * as invest from './admin/invest.js';

const MODULES = [reports, settings, integrations, catalog, sales, customers, partners, pricing, quotations, credit, payments, insurance, marketing, dump, staff, roles, banners, posts, flashSales, assets, invest];

/** GET cũng ghi nhật ký với các API nhạy cảm: tải toàn bộ dữ liệu ra ngoài. */
const AUDITED_READS = new Set(['export']);

export async function handle(request, env, segments, url) {
  if (segments[0] !== 'admin') return null;

  const guard = await adminGuard(request, env);
  if (!guard.ok) return guard.response;

  const rest = segments.slice(1);
  if (!rest.length) return null;

  // Thông báo: mọi nhân viên đều gọi được; server tự lọc theo phân hệ được xem. Đánh dấu đã xem không ghi nhật ký.
  if (rest[0] === 'notifications') return notifications.handle(request, env, rest, url, guard);

  const method = request.method;
  const level = method === 'GET' ? 'r' : 'w';
  const modules = modulesForEndpoint(rest, method);
  const allowed = modules.some((key) => can(guard.permissions, key, level));
  const mutating = method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS';
  // Tải tài liệu hồ sơ công nợ (giấy phép, báo cáo tài chính…) cũng ghi nhật ký: ai đã xem tài liệu nào.
  const audited = (mutating && !(rest[0] === 'assets' && rest[3] === 'chunks')) || AUDITED_READS.has(rest[0]) || (rest[0] === 'credit-applications' && rest[2] === 'files')
    // Xuất danh sách người được bảo hiểm (có đủ CCCD, ngày sinh) ra Excel: ghi ai đã tải.
    || (rest[0] === 'policies' && rest[1] === 'export')
    // Xem ảnh mua hàng của suất bảo hiểm bao bì (có thể chứa thông tin cá nhân trên hoá đơn).
    || (rest[0] === 'policies' && rest[2] === 'proof')
    // Hồ sơ tài sản: ghi ai đã mở / tải tệp nào (tệp lớn tải nhiều phần → chỉ ghi phần đầu).
    || (method === 'GET' && rest[0] === 'assets' && rest[1] === 'files' && !Number(url.searchParams.get('part')));
  const actor = guard.user ? { ...guard.user, role: guard.role } : { id: 'owner', email: 'owner@nexrall', role: 'admin' };

  let body;
  // Hồ sơ tài sản: không chép nội dung (giá trị, số giấy chứng nhận…) vào nhật ký chung — đã có asset_history.
  if (audited && mutating && rest[0] !== 'upload' && rest[0] !== 'assets') {
    try { body = await request.clone().json(); } catch (_) { body = undefined; }
  }
  const info = describe(method, rest, url);

  if (!allowed) {
    if (audited) {
      await writeAudit(env, request, {
        actor, ...info, summary: 'Bị từ chối: ' + info.summary, detail: body, status: 403,
      });
    }
    return bad(
      level === 'w'
        ? 'Tài khoản của bạn chỉ được xem, không được thay đổi dữ liệu ở mục này'
        : 'Tài khoản của bạn không có quyền truy cập mục này',
      403,
    );
  }

  for (const module of MODULES) {
    const response = await module.handle(request, env, rest, url, guard);
    if (response) {
      if (audited) {
        await writeAudit(env, request, { actor, ...info, detail: body, status: response.status });
      }
      return response;
    }
  }

  return null;
}

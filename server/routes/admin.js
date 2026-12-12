// Router khu quản trị — giữ nguyên toàn bộ endpoint cũ (/api/admin/overview, /products, /orders)
// và mở rộng sang các phân hệ của dashboard: tồn kho, khách hàng, vận chuyển, marketing,
// nội dung, chương trình bảo hiểm, QR, đại lý, phí bảo hiểm, đối soát, báo cáo.
//
// Logic từng phân hệ nằm trong server/routes/admin/*.js; file này chỉ kiểm tra quyền và điều phối.

import { adminGuard } from '../lib/admin.js';
import * as catalog from './admin/catalog.js';
import * as sales from './admin/sales.js';
import * as insurance from './admin/insurance.js';
import * as marketing from './admin/marketing.js';
import * as reports from './admin/reports.js';
import * as dump from './admin/export.js';

const MODULES = [reports, catalog, sales, insurance, marketing, dump];

export async function handle(request, env, segments, url) {
  if (segments[0] !== 'admin') return null;

  const guard = await adminGuard(request, env);
  if (!guard.ok) return guard.response;

  const rest = segments.slice(1);
  if (!rest.length) return null;

  for (const module of MODULES) {
    const response = await module.handle(request, env, rest, url);
    if (response) return response;
  }

  return null;
}

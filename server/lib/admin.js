// Helpers dùng chung cho toàn bộ route quản trị (server/routes/admin/*).
// Một chỗ duy nhất quyết định "ai được vào khu quản trị" và cách phân trang.

import { bad, cleanText, clampInt, isOwner } from './http.js';
import { currentUser } from './auth.js';
import { loadAccess } from './rbac.js';
import { permissionsFor } from './roles.js';

/**
 * Ai được vào khu quản trị: chủ app (OWNER_ID — chỉ có khi chạy trên Nexrall) hoặc tài khoản có
 * ít nhất một vai trò NHÂN VIÊN, đăng nhập bằng phiên QUẢN TRỊ (audience 'admin' — phiên mua hàng
 * không dùng được cho /api/admin). Quyền chi tiết theo phân hệ: routes/admin.js + guard.permissions.
 */
export async function adminGuard(request, env) {
  if (isOwner(env)) {
    return { ok: true, user: null, role: 'admin', roles: ['admin'], permissions: permissionsFor('admin'), isSuper: true };
  }
  const user = await currentUser(request, env, ['admin']);
  if (!user) return { ok: false, response: bad('Vui lòng đăng nhập để vào khu quản trị', 401) };
  const access = await loadAccess(env, user.id);
  if (!access.isStaff) return { ok: false, response: bad('Chỉ nhân viên Việt Cam mới truy cập được khu vực này', 403) };
  return {
    ok: true,
    user,
    role: access.primaryRole,
    roles: access.roleKeys,
    permissions: access.permissions,
    isSuper: access.isSuper,
  };
}

export function paging(url, size = 20) {
  const page = clampInt(url.searchParams.get('page'), 1, 2000, 1);
  // ?size= (tối đa 500): nút "Excel/CSV" xin trang lớn để gom TOÀN BỘ dữ liệu theo bộ lọc,
  // thay vì chỉ xuất 20 dòng đang hiện trên màn hình.
  const pageSize = clampInt(url.searchParams.get('size'), 1, 500, size);
  return { page, pageSize, offset: (page - 1) * pageSize };
}

export function searchTerm(url, max = 80) {
  return cleanText(url.searchParams.get('q'), max);
}

/** Khoảng thời gian (unix giây) cho báo cáo — mặc định 30 ngày gần nhất. */
export function rangeOf(url, defaultDays = 30) {
  const now = Math.floor(Date.now() / 1000);
  const fallbackFrom = now - defaultDays * 86400;
  const to = clampInt(url.searchParams.get('to'), 0, 4102444800, now);
  const from = clampInt(url.searchParams.get('from'), 0, 4102444800, fallbackFrom);
  return from <= to ? { from, to } : { from: to - defaultDays * 86400, to };
}

export const CACHE_KEYS = ['cache:home', 'cache:categories'];

export function nowSeconds() {
  return Math.floor(Date.now() / 1000);
}

/** Mã ngắn, không dấu, dùng cho code đơn đối soát / đại lý. */
export function shortCode(prefix, length = 6) {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  let out = '';
  for (let i = 0; i < length; i += 1) out += alphabet[bytes[i] % alphabet.length];
  return prefix + out;
}

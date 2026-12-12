// Helpers dùng chung cho toàn bộ route quản trị (server/routes/admin/*).
// Một chỗ duy nhất quyết định "ai được vào khu quản trị" và cách phân trang.

import { bad, cleanText, clampInt, isOwner } from './http.js';
import { currentUser } from './auth.js';

/** Chủ app (OWNER_ID) hoặc tài khoản trong app_users có role = 'admin'. */
export async function adminGuard(request, env) {
  if (isOwner(env)) return { ok: true, user: null };
  const user = await currentUser(request, env);
  if (user && user.role === 'admin') return { ok: true, user };
  return { ok: false, response: bad('Chỉ quản trị viên mới truy cập được khu vực này', 403) };
}

export function paging(url, size = 20) {
  const page = clampInt(url.searchParams.get('page'), 1, 2000, 1);
  return { page, pageSize: size, offset: (page - 1) * size };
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

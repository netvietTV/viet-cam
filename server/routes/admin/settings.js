// Cài đặt chung của cửa hàng (bảng app_settings).
//   GET /api/admin/shipping-settings   phí giao hàng hiện hành (quyền xem Vận chuyển)
//   PUT /api/admin/shipping-settings   cập nhật phí giao hàng (quyền sửa Vận chuyển; router ghi nhật ký)
import { json, bad } from '../../lib/http.js';
import { nowSeconds } from '../../lib/admin.js';
import { loadShipping, normalizeShipping, validateShipping } from '../../lib/shipping.js';

async function getShipping(env) {
  const config = await loadShipping(env);
  const row = await env.DB.prepare("SELECT updated_at, updated_by FROM app_settings WHERE key = 'shipping'").first().catch(() => null);
  return json({ shipping: config, updatedAt: row ? Number(row.updated_at || 0) : 0, updatedBy: row ? row.updated_by || '' : '' });
}

async function putShipping(request, env, guard) {
  let body;
  try { body = await request.json(); } catch (_) { return bad('Dữ liệu không hợp lệ'); }
  const error = validateShipping(body);
  if (error) return bad(error, 422);
  const config = normalizeShipping(body);
  const who = (guard && guard.user && guard.user.email) || 'owner';
  await env.DB.prepare(
    `INSERT INTO app_settings (key, value, updated_at, updated_by) VALUES ('shipping', ?, ?, ?)
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = EXCLUDED.updated_at, updated_by = EXCLUDED.updated_by`,
  ).bind(JSON.stringify(config), nowSeconds(), who).run();
  return json({ ok: true, shipping: config });
}

export async function handle(request, env, segments, url, guard) {
  if (segments[0] !== 'shipping-settings' || segments.length > 1) return null;
  if (request.method === 'GET') return getShipping(env);
  if (request.method === 'PUT') return putShipping(request, env, guard);
  return null;
}

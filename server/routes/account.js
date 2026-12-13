// Tài khoản của khách (GĐ2 mục 1): hồ sơ, sổ địa chỉ, đổi mật khẩu.
//   GET  /api/account/profile             hồ sơ + sổ địa chỉ + tóm tắt mua hàng
//   PUT  /api/account/profile             sửa họ tên, SĐT, loại khách cá nhân/doanh nghiệp, tên DN, MST
//   POST /api/account/password            đổi mật khẩu (đăng xuất mọi thiết bị khác)
//   GET/POST /api/account/addresses       sổ địa chỉ (tối đa 10)
//   PUT/DELETE /api/account/addresses/:id
//   POST /api/account/addresses/:id/default
// Email là định danh đăng nhập nên không đổi ở đây. Khách KHÔNG tự đặt mình thành sỉ / đại lý / NPP.

import { json, bad, checkRateLimit } from '../lib/http.js';
import { requireUser, hashPassword, verifyPassword, passwordProblem, revokeUserSessions } from '../lib/auth.js';
import { loadAccess } from '../lib/rbac.js';
import { MAX_ADDRESSES, formatAddress, formatProfile, parseAddress, parseProfile } from '../lib/customers.js';

const nowSec = () => Math.floor(Date.now() / 1000);

async function readJson(request) {
  try {
    return await request.json();
  } catch (_) {
    return null;
  }
}

async function listAddresses(env, userId) {
  const res = await env.DB.prepare(
    'SELECT * FROM customer_addresses WHERE user_id = ? ORDER BY is_default DESC, updated_at DESC',
  ).bind(userId).all();
  return (res.results || []).map(formatAddress);
}

async function getProfile(env, user) {
  const [row, access, stats, addresses] = await Promise.all([
    env.DB.prepare('SELECT * FROM app_users WHERE id = ?').bind(user.id).first(),
    loadAccess(env, user.id),
    env.DB.prepare(
      `SELECT COUNT(*) AS orders,
              COALESCE(SUM(CASE WHEN status <> 'cancelled' THEN total ELSE 0 END), 0) AS spend,
              MAX(created_at) AS last_order
       FROM orders WHERE user_id = ?`,
    ).bind(user.id).first(),
    listAddresses(env, user.id),
  ]);
  return json(
    {
      profile: formatProfile(row, access.roleKeys),
      addresses,
      stats: {
        orders: Number((stats && stats.orders) || 0),
        spend: Number((stats && stats.spend) || 0),
        lastOrder: Number((stats && stats.last_order) || 0) || null,
      },
    },
    200,
    { 'Cache-Control': 'no-store' },
  );
}

async function updateProfile(request, env, user) {
  const body = await readJson(request);
  if (!body) return bad('Dữ liệu không hợp lệ');
  const parsed = parseProfile(body);
  if (parsed.error) return bad(parsed.error);
  const v = parsed.values;
  await env.DB.prepare(
    'UPDATE app_users SET name = ?, phone = ?, customer_type = ?, company_name = ?, tax_code = ?, updated_at = ? WHERE id = ?',
  ).bind(v.name, v.phone, v.customerType, v.companyName, v.taxCode, nowSec(), user.id).run();
  return getProfile(env, user);
}

async function changePassword(request, env, user) {
  if (!(await checkRateLimit(request, 'pw-change:' + user.id, 5, 900))) {
    return bad('Bạn thao tác quá nhiều lần, vui lòng thử lại sau ít phút', 429);
  }
  const body = await readJson(request);
  if (!body) return bad('Dữ liệu không hợp lệ');
  const current = String(body.currentPassword || '');
  const next = String(body.newPassword || '');
  const row = await env.DB.prepare('SELECT password_hash, salt FROM app_users WHERE id = ?').bind(user.id).first();
  if (!row || !(await verifyPassword(current, row.salt, row.password_hash))) return bad('Mật khẩu hiện tại không đúng', 400);
  const problem = passwordProblem(next);
  if (problem) return bad(problem);
  if (next === current) return bad('Mật khẩu mới phải khác mật khẩu hiện tại');
  const { hash, salt } = await hashPassword(next);
  await env.DB.prepare('UPDATE app_users SET password_hash = ?, salt = ?, updated_at = ? WHERE id = ?')
    .bind(hash, salt, nowSec(), user.id).run();
  // Giữ phiên đang dùng, đăng xuất mọi thiết bị khác (phòng trường hợp lộ mật khẩu cũ).
  const revoked = await revokeUserSessions(env, user.id, 'password_changed', user.session_id);
  return json({ ok: true, revokedSessions: revoked });
}

/** Lệnh đặt địa chỉ mặc định: bỏ mặc định cũ trước (DB chỉ cho 1 địa chỉ mặc định mỗi khách). */
function defaultStatements(env, userId, addressId) {
  return [
    env.DB.prepare('UPDATE customer_addresses SET is_default = 0 WHERE user_id = ? AND is_default = 1').bind(userId),
    env.DB.prepare('UPDATE customer_addresses SET is_default = 1, updated_at = ? WHERE id = ? AND user_id = ?').bind(nowSec(), addressId, userId),
  ];
}

async function addAddress(request, env, user) {
  const body = await readJson(request);
  if (!body) return bad('Dữ liệu không hợp lệ');
  const parsed = parseAddress(body);
  if (parsed.error) return bad(parsed.error);
  const countRow = await env.DB.prepare('SELECT COUNT(*) AS n FROM customer_addresses WHERE user_id = ?').bind(user.id).first();
  const count = Number((countRow && countRow.n) || 0);
  if (count >= MAX_ADDRESSES) return bad('Sổ địa chỉ đã đủ ' + MAX_ADDRESSES + ' địa chỉ — xoá bớt trước khi thêm', 409);
  const v = parsed.values;
  const id = crypto.randomUUID();
  const now = nowSec();
  const statements = [
    env.DB.prepare(
      `INSERT INTO customer_addresses (id, user_id, label, recipient, phone, province, district, ward, detail, is_default, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,0,?,?)`,
    ).bind(id, user.id, v.label, v.recipient, v.phone, v.province, v.district, v.ward, v.detail, now, now),
  ];
  // Địa chỉ đầu tiên luôn là mặc định.
  if (v.isDefault || count === 0) statements.push(...defaultStatements(env, user.id, id));
  await env.DB.batch(statements);
  return json({ addresses: await listAddresses(env, user.id), id }, 201);
}

async function ownedAddress(env, userId, id) {
  return env.DB.prepare('SELECT * FROM customer_addresses WHERE id = ? AND user_id = ?').bind(id, userId).first();
}

async function updateAddress(request, env, user, id) {
  if (!(await ownedAddress(env, user.id, id))) return bad('Không tìm thấy địa chỉ', 404);
  const body = await readJson(request);
  if (!body) return bad('Dữ liệu không hợp lệ');
  const parsed = parseAddress(body);
  if (parsed.error) return bad(parsed.error);
  const v = parsed.values;
  const statements = [
    env.DB.prepare(
      `UPDATE customer_addresses SET label = ?, recipient = ?, phone = ?, province = ?, district = ?, ward = ?, detail = ?, updated_at = ?
       WHERE id = ? AND user_id = ?`,
    ).bind(v.label, v.recipient, v.phone, v.province, v.district, v.ward, v.detail, nowSec(), id, user.id),
  ];
  if (v.isDefault) statements.push(...defaultStatements(env, user.id, id));
  await env.DB.batch(statements);
  return json({ addresses: await listAddresses(env, user.id) });
}

async function deleteAddress(env, user, id) {
  const row = await ownedAddress(env, user.id, id);
  if (!row) return bad('Không tìm thấy địa chỉ', 404);
  await env.DB.prepare('DELETE FROM customer_addresses WHERE id = ? AND user_id = ?').bind(id, user.id).run();
  // Xoá địa chỉ mặc định → địa chỉ sửa gần nhất thành mặc định.
  if (Number(row.is_default) === 1) {
    const next = await env.DB.prepare('SELECT id FROM customer_addresses WHERE user_id = ? ORDER BY updated_at DESC LIMIT 1').bind(user.id).first();
    if (next) await env.DB.batch(defaultStatements(env, user.id, next.id));
  }
  return json({ addresses: await listAddresses(env, user.id) });
}

async function setDefault(env, user, id) {
  if (!(await ownedAddress(env, user.id, id))) return bad('Không tìm thấy địa chỉ', 404);
  await env.DB.batch(defaultStatements(env, user.id, id));
  return json({ addresses: await listAddresses(env, user.id) });
}

// ------------------------------------------------------------------ ảnh đại diện
// Trình duyệt cắt vuông + thu nhỏ (512px) rồi gửi lên; server vẫn kiểm tra chữ ký tệp thật, không tin Content-Type.
const AVATAR_TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const AVATAR_MAX_BYTES = 2 * 1024 * 1024;

function sniffImage(bytes) {
  const b = new Uint8Array(bytes.slice(0, 12));
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return 'image/webp';
  return '';
}

async function uploadAvatar(request, env, user) {
  const bucket = env.SHARED_STORAGE || env.STORAGE;
  if (!bucket) return bad('Chưa cấu hình kho lưu trữ tệp', 503);
  if (!(await checkRateLimit(request, 'avatar:' + user.id, 20, 86400))) return bad('Bạn đổi ảnh quá nhiều lần hôm nay, vui lòng thử lại sau', 429);
  let form;
  try { form = await request.formData(); } catch (_) { return bad('Dữ liệu tải lên không hợp lệ'); }
  const file = form.get('file');
  if (!file || typeof file === 'string') return bad('Vui lòng chọn ảnh');
  const bytes = await file.arrayBuffer();
  if (!bytes.byteLength) return bad('Tệp ảnh rỗng');
  if (bytes.byteLength > AVATAR_MAX_BYTES) return bad('Ảnh vượt quá 2MB');
  const type = sniffImage(bytes);
  if (!type) return bad('Chỉ nhận ảnh JPG, PNG hoặc WEBP', 415);
  const key = 'avatars/' + crypto.randomUUID() + '.' + AVATAR_TYPES[type];
  await bucket.put(key, bytes, { httpMetadata: { contentType: type } });
  const url = '/api/media/' + key;
  await env.DB.prepare('UPDATE app_users SET avatar_url = ?, updated_at = ? WHERE id = ?').bind(url, Math.floor(Date.now() / 1000), user.id).run();
  return json({ avatarUrl: url }, 201, { 'Cache-Control': 'no-store' });
}

async function removeAvatar(env, user) {
  await env.DB.prepare('UPDATE app_users SET avatar_url = NULL, updated_at = ? WHERE id = ?').bind(Math.floor(Date.now() / 1000), user.id).run();
  return json({ avatarUrl: '' }, 200, { 'Cache-Control': 'no-store' });
}

export async function handle(request, env, segments) {
  if (segments[0] !== 'account') return null;
  const { user, response } = await requireUser(request, env);
  if (response) return response;
  const method = request.method;
  const [, section, id, action] = segments;

  if (section === 'profile' && !id) {
    if (method === 'GET') return getProfile(env, user);
    if (method === 'PUT') return updateProfile(request, env, user);
  }
  if (section === 'password' && !id && method === 'POST') return changePassword(request, env, user);
  if (section === 'avatar' && !id) {
    if (method === 'POST') return uploadAvatar(request, env, user);
    if (method === 'DELETE') return removeAvatar(env, user);
  }
  if (section === 'addresses') {
    if (!id && method === 'GET') return json({ addresses: await listAddresses(env, user.id) }, 200, { 'Cache-Control': 'no-store' });
    if (!id && method === 'POST') return addAddress(request, env, user);
    if (id && action === 'default' && method === 'POST') return setDefault(env, user, id);
    if (id && !action && method === 'PUT') return updateAddress(request, env, user, id);
    if (id && !action && method === 'DELETE') return deleteAddress(env, user, id);
  }
  return null;
}

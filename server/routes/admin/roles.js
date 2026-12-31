// Admin — vai trò & phân quyền (/api/admin/roles), phân hệ 'phan-quyen'.
//
//  GET    /admin/roles          danh sách vai trò (nhân viên + cấp khách), bộ quyền, số người đang giữ
//  POST   /admin/roles          tạo vai trò nhân viên mới (tên, mô tả, bộ quyền)
//  PUT    /admin/roles/:key     sửa tên / mô tả / bộ quyền
//  DELETE /admin/roles/:key     xoá vai trò tự tạo chưa ai giữ
//
// An toàn: 'super_admin' luôn toàn quyền, không sửa được; bộ quyền của 'admin' chỉ Quản trị cấp cao sửa được; vai trò
// phía khách không có quyền vào /admin; vai trò hệ thống không xoá được. Thay đổi bộ quyền có hiệu
// lực ngay ở request kế tiếp (quyền đọc trực tiếp từ database, không cache).

import { json, bad, cleanText } from '../../lib/http.js';
import { nowSeconds } from '../../lib/admin.js';
import { MODULE_KEYS, LOCKED_PERMISSION_ROLES, SUPER_ONLY_MODULES } from '../../lib/roles.js';

function slugKey(label) {
  return String(label || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 30);
}

/** Phân hệ cũ đã gộp vào 'bao-hiem' (21/12/2026) — database còn dòng cũ; bỏ qua khi đọc, tự mất khi lưu vai trò. */
const RETIRED_MODULES = ['chuong-trinh', 'qr', 'phi-bao-hiem'];

/** { phân hệ: 'r' | 'w' } hợp lệ từ body; phân hệ lạ hoặc mức lạ → lỗi. */
function readPermissions(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { error: 'Bộ quyền không hợp lệ' };
  const out = {};
  for (const [key, level] of Object.entries(raw)) {
    if (RETIRED_MODULES.includes(key)) continue;
    if (level === '' || level === null || level === undefined || level === 'none') continue;
    if (!MODULE_KEYS.includes(key)) return { error: 'Phân hệ không hợp lệ: ' + key };
    if (level !== 'r' && level !== 'w') return { error: 'Mức quyền không hợp lệ ở ' + key };
    out[key] = level;
  }
  return { permissions: out };
}

/** super_admin khoá với mọi người (luôn còn người giữ toàn quyền); admin chỉ khoá với người không phải Quản trị cấp cao. */
const permissionsLocked = (key, guard) => LOCKED_PERMISSION_ROLES.includes(key) && (key === 'super_admin' || !guard.isSuper);

/** Phân hệ nội bộ (hồ sơ tài sản): chỉ Quản trị cấp cao được thêm / bớt trong bộ quyền của một vai trò. */
function superOnlyProblem(guard, before, after) {
  if (guard.isSuper || SUPER_ONLY_MODULES.every((key) => (before[key] || '') === (after[key] || ''))) return '';
  return 'Chỉ Quản trị cấp cao mới cấp / gỡ được quyền Hồ sơ tài sản & đầu tư';
}

async function listRoles(env, guard) {
  const [rolesRes, permsRes, countRes] = await Promise.all([
    env.DB.prepare('SELECT key, label, kind, description, is_system, sort_order FROM roles ORDER BY kind DESC, sort_order, label').all(),
    env.DB.prepare('SELECT role_key, module_key, level FROM role_permissions').all(),
    env.DB.prepare(
      `SELECT ur.role_key, COUNT(*) AS n FROM user_roles ur JOIN app_users u ON u.id = ur.user_id
       WHERE u.status = 'active' GROUP BY ur.role_key`,
    ).all(),
  ]);
  const perms = {};
  for (const p of permsRes.results || []) if (MODULE_KEYS.includes(p.module_key)) (perms[p.role_key] = perms[p.role_key] || {})[p.module_key] = p.level;
  const counts = {};
  for (const c of countRes.results || []) counts[c.role_key] = Number(c.n);
  return json({
    roles: (rolesRes.results || []).map((r) => ({
      key: r.key,
      label: r.label,
      kind: r.kind,
      description: r.description || '',
      isSystem: !!Number(r.is_system),
      permissionsLocked: r.kind !== 'staff' || permissionsLocked(r.key, guard),
      permissions: r.kind === 'staff' ? perms[r.key] || {} : {},
      members: counts[r.key] || 0,
    })),
    modules: MODULE_KEYS.filter((key) => guard.isSuper || !SUPER_ONLY_MODULES.includes(key)),
  });
}

function writePermissions(env, key, permissions) {
  return [
    env.DB.prepare('DELETE FROM role_permissions WHERE role_key = ?').bind(key),
    ...Object.entries(permissions).map(([module, level]) =>
      env.DB.prepare('INSERT INTO role_permissions (role_key, module_key, level) VALUES (?,?,?)').bind(key, module, level),
    ),
  ];
}

async function createRole(request, env, guard) {
  let body;
  try { body = await request.json(); } catch (_) { return bad('Dữ liệu không hợp lệ'); }
  const label = cleanText(body.label, 60);
  if (label.length < 2) return bad('Vui lòng nhập tên vai trò');
  const parsed = readPermissions(body.permissions || {});
  if (parsed.error) return bad(parsed.error);
  if (!Object.keys(parsed.permissions).length) return bad('Vai trò cần ít nhất một phân hệ được xem');

  const problem = superOnlyProblem(guard, {}, parsed.permissions);
  if (problem) return bad(problem, 403);

  const base = slugKey(label) || 'vai_tro';
  let key = 'custom_' + base;
  for (let i = 2; await env.DB.prepare('SELECT 1 AS x FROM roles WHERE key = ?').bind(key).first(); i += 1) {
    key = 'custom_' + base + '_' + i;
  }
  const dupe = await env.DB.prepare('SELECT key FROM roles WHERE lower(label) = lower(?)').bind(label).first();
  if (dupe) return bad('Đã có vai trò tên "' + label + '"', 409);

  const now = nowSeconds();
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO roles (key, label, kind, description, is_system, sort_order, created_at, updated_at)
       VALUES (?,?,'staff',?,0,200,?,?)`,
    ).bind(key, label, cleanText(body.description, 200) || null, now, now),
    ...writePermissions(env, key, parsed.permissions),
  ]);
  return json({ ok: true, key }, 201);
}

async function updateRole(request, env, key, guard) {
  let body;
  try { body = await request.json(); } catch (_) { return bad('Dữ liệu không hợp lệ'); }
  const role = await env.DB.prepare('SELECT * FROM roles WHERE key = ?').bind(key).first();
  if (!role) return bad('Không tìm thấy vai trò', 404);
  if (key === 'super_admin') return bad('Vai trò Quản trị cấp cao luôn toàn quyền, không chỉnh sửa được', 409);

  const statements = [];
  if (body.permissions !== undefined) {
    if (role.kind !== 'staff') return bad('Vai trò phía khách không có quyền vào khu quản trị', 409);
    if (permissionsLocked(key, guard)) return bad('Chỉ Quản trị cấp cao mới sửa được bộ quyền của vai trò này', 403);
    const parsed = readPermissions(body.permissions);
    if (parsed.error) return bad(parsed.error);
    // Quản trị hệ thống không thấy phân hệ nội bộ trong bảng quyền ("Đặt nhanh" cũng bỏ nó) → giữ nguyên mức đang có.
    const { results } = await env.DB.prepare('SELECT module_key, level FROM role_permissions WHERE role_key = ?').bind(key).all();
    const before = Object.fromEntries((results || []).map((r) => [r.module_key, r.level]));
    if (!guard.isSuper) {
      for (const m of SUPER_ONLY_MODULES) if (before[m] && !parsed.permissions[m]) parsed.permissions[m] = before[m];
    }
    const problem = superOnlyProblem(guard, before, parsed.permissions);
    if (problem) return bad(problem, 403);
    statements.push(...writePermissions(env, key, parsed.permissions));
  }
  const label = body.label !== undefined ? cleanText(body.label, 60) : role.label;
  if (label.length < 2) return bad('Vui lòng nhập tên vai trò');
  if (label.toLowerCase() !== String(role.label).toLowerCase()) {
    const dupe = await env.DB.prepare('SELECT key FROM roles WHERE lower(label) = lower(?) AND key <> ?').bind(label, key).first();
    if (dupe) return bad('Đã có vai trò tên "' + label + '"', 409);
  }
  const description = body.description !== undefined ? cleanText(body.description, 200) || null : role.description;
  statements.unshift(
    env.DB.prepare('UPDATE roles SET label = ?, description = ?, updated_at = ? WHERE key = ?').bind(label, description, nowSeconds(), key),
  );
  await env.DB.batch(statements);
  return json({ ok: true });
}

async function deleteRole(env, key) {
  const role = await env.DB.prepare('SELECT * FROM roles WHERE key = ?').bind(key).first();
  if (!role) return bad('Không tìm thấy vai trò', 404);
  if (Number(role.is_system)) return bad('Vai trò hệ thống không xoá được', 409);
  const used = await env.DB.prepare('SELECT COUNT(*) AS n FROM user_roles WHERE role_key = ?').bind(key).first();
  if (Number((used && used.n) || 0) > 0) return bad('Vai trò đang được gán cho nhân viên — gỡ khỏi các tài khoản trước khi xoá', 409);
  await env.DB.prepare('DELETE FROM roles WHERE key = ?').bind(key).run();
  return json({ ok: true });
}

export async function handle(request, env, segments, url, guard) {
  if (segments[0] !== 'roles') return null;
  const key = segments[1] ? cleanText(segments[1], 60) : '';
  if (!key && request.method === 'GET') return listRoles(env, guard);
  // Sửa vai trò = cấp quyền gián tiếp → chỉ Quản trị (cấp cao / hệ thống), dù vai trò khác có được 'phan-quyen'.
  if (!guard || (!guard.isSuper && !(guard.roles || []).includes('admin'))) {
    return bad('Chỉ Quản trị hệ thống mới thay đổi được vai trò và phân quyền', 403);
  }
  if (!key && request.method === 'POST') return createRole(request, env, guard);
  if (key && !segments[2] && request.method === 'PUT') return updateRole(request, env, key, guard);
  if (key && !segments[2] && request.method === 'DELETE') return deleteRole(env, key);
  return null;
}

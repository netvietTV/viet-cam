// Admin — tài khoản nhân viên (/api/admin/staff), thu hồi phiên của khách (/api/admin/users/:id/…)
// và nhật ký thao tác (/api/admin/audit).
//
// Quy tắc an toàn:
//  - Một nhân viên có thể có NHIỀU vai trò (user_roles). Vai trò phía khách (sỉ / đại lý / NPP) của
//    cùng tài khoản được giữ nguyên khi sửa vai trò nhân viên.
//  - Không tự đổi vai trò / tự khoá chính mình.
//  - Chỉ Quản trị cấp cao cấp / gỡ được 'super_admin' và sửa được tài khoản Quản trị cấp cao;
//    chỉ Quản trị (cấp cao hoặc hệ thống) cấp / gỡ được 'admin'.
//  - Luôn còn ít nhất một Quản trị cấp cao đang hoạt động.
//  - Khoá tài khoản / đặt lại mật khẩu → thu hồi mọi phiên đăng nhập của tài khoản đó ngay.
//  - Mật khẩu tạo / đặt lại chỉ trả về MỘT lần trong response, không ghi vào nhật ký.

import { json, bad, cleanText } from '../../lib/http.js';
import { paging, searchTerm, rangeOf, nowSeconds } from '../../lib/admin.js';
import { hashPassword, revokeUserSessions } from '../../lib/auth.js';
import { roleCatalog, setUserRoles, activeHolders, primaryRoleOf } from '../../lib/rbac.js';
import { ROLE_LABELS, SUPER_ONLY_MODULES, can } from '../../lib/roles.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function randomPassword() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) out += alphabet[bytes[i] % alphabet.length];
  return out;
}

async function rolesOf(env, userIds) {
  const map = {};
  if (!userIds.length) return map;
  const { results } = await env.DB.prepare(
    `SELECT ur.user_id, r.key, r.label, r.kind FROM user_roles ur JOIN roles r ON r.key = ur.role_key
     WHERE ur.user_id IN (${userIds.map(() => '?').join(',')}) ORDER BY r.sort_order`,
  ).bind(...userIds).all();
  for (const row of results || []) (map[row.user_id] = map[row.user_id] || []).push(row);
  return map;
}

function formatStaff(row, roleRows) {
  const staffRoles = (roleRows || []).filter((r) => r.kind === 'staff');
  const keys = (roleRows || []).map((r) => r.key);
  const primary = primaryRoleOf(keys);
  const primaryRow = (roleRows || []).find((r) => r.key === primary);
  return {
    id: row.id, email: row.email, name: row.name, phone: row.phone || '',
    role: primary,
    roleLabel: primaryRow ? primaryRow.label : ROLE_LABELS[primary] || primary,
    roles: staffRoles.map((r) => r.key),
    roleLabels: staffRoles.map((r) => r.label),
    status: row.status || 'active', createdAt: row.created_at,
    lastActiveAt: Number(row.last_active || 0) || null,
    lastLoginAt: Number(row.last_login_at || 0) || null,
    activeSessions: Number(row.active_sessions || 0),
  };
}

async function loadStaff(env, id) {
  const row = await env.DB.prepare(
    `SELECT u.*, (SELECT COUNT(*) FROM user_sessions s WHERE s.user_id = u.id AND s.revoked_at IS NULL AND s.expires_at > ?) AS active_sessions
     FROM app_users u WHERE u.id = ?`,
  ).bind(nowSeconds(), id).first();
  if (!row) return null;
  const roles = (await rolesOf(env, [id]))[id] || [];
  return { row, roles, staffKeys: roles.filter((r) => r.kind === 'staff').map((r) => r.key), customerKeys: roles.filter((r) => r.kind === 'customer').map((r) => r.key) };
}

async function listStaff(env, url) {
  const q = searchTerm(url);
  const binds = [nowSeconds()];
  let filter = '';
  if (q) {
    filter = ' AND (u.email LIKE ? OR u.name LIKE ? OR u.phone LIKE ?)';
    binds.push('%' + q + '%', '%' + q + '%', '%' + q + '%');
  }
  const { results } = await env.DB.prepare(
    `SELECT u.id, u.email, u.name, u.phone, u.status, u.created_at, u.last_login_at,
            (SELECT MAX(a.created_at) FROM audit_logs a WHERE a.actor_id = u.id) AS last_active,
            (SELECT COUNT(*) FROM user_sessions s WHERE s.user_id = u.id AND s.revoked_at IS NULL AND s.expires_at > ?) AS active_sessions
     FROM app_users u
     WHERE EXISTS (SELECT 1 FROM user_roles ur JOIN roles r ON r.key = ur.role_key AND r.kind = 'staff' WHERE ur.user_id = u.id)${filter}
     ORDER BY CASE WHEN u.status = 'active' THEN 0 ELSE 1 END, u.created_at`,
  ).bind(...binds).all();
  const rows = results || [];
  const roleMap = await rolesOf(env, rows.map((r) => r.id));

  const rolesRes = await env.DB.prepare(
    "SELECT key, label FROM roles WHERE kind = 'staff' ORDER BY sort_order, label",
  ).all();
  const permsRes = await env.DB.prepare('SELECT role_key, module_key, level FROM role_permissions').all();
  const permsByRole = {};
  for (const p of permsRes.results || []) (permsByRole[p.role_key] = permsByRole[p.role_key] || {})[p.module_key] = p.level;

  return json({
    staff: rows.map((row) => formatStaff(row, roleMap[row.id])),
    roles: (rolesRes.results || []).map((r) => ({ key: r.key, label: r.label, permissions: permsByRole[r.key] || {} })),
  });
}

/** Danh sách vai trò nhân viên hợp lệ từ body (body.roles mảng, hoặc body.role cũ). */
async function readStaffRoles(env, body) {
  const raw = Array.isArray(body.roles) ? body.roles : body.role !== undefined ? [body.role] : null;
  if (raw === null) return { keys: null };
  const catalog = await roleCatalog(env);
  const keys = Array.from(new Set(raw.map((k) => cleanText(k, 40)).filter(Boolean)));
  for (const key of keys) {
    if (!catalog[key] || catalog[key].kind !== 'staff') return { error: 'Vai trò không hợp lệ: ' + key };
  }
  return { keys };
}

/** Trong các vai trò `keys` có vai trò nào mở được phân hệ nội bộ (hồ sơ tài sản) không. */
async function hasSuperOnly(env, keys) {
  if (!keys.length) return false;
  return !!(await env.DB.prepare(
    `SELECT 1 AS x FROM role_permissions WHERE role_key IN (${keys.map(() => '?').join(',')}) AND module_key IN (${SUPER_ONLY_MODULES.map(() => '?').join(',')}) LIMIT 1`,
  ).bind(...keys, ...SUPER_ONLY_MODULES).first());
}

/** Người thao tác có được cấp / gỡ các vai trò `changed` không. */
async function privilegeProblem(env, guard, changed) {
  if (changed.includes('super_admin') && !guard.isSuper) return 'Chỉ Quản trị cấp cao mới cấp / gỡ được quyền Quản trị cấp cao';
  if (changed.includes('admin') && !guard.isSuper && !(guard.roles || []).includes('admin')) {
    return 'Chỉ Quản trị hệ thống mới cấp / gỡ được quyền quản trị';
  }
  if (!guard.isSuper && (await hasSuperOnly(env, changed))) return 'Chỉ Quản trị cấp cao mới cấp / gỡ được vai trò có quyền Hồ sơ tài sản & đầu tư';
  return '';
}

async function createStaff(request, env, guard) {
  let body;
  try { body = await request.json(); } catch (_) { return bad('Dữ liệu không hợp lệ'); }
  const email = cleanText(body.email, 160).toLowerCase();
  const name = cleanText(body.name, 60);
  const phone = cleanText(body.phone, 20);
  const picked = await readStaffRoles(env, body);
  if (picked.error) return bad(picked.error);
  const roles = picked.keys || [];

  if (!EMAIL_RE.test(email)) return bad('Email không hợp lệ');
  if (!roles.length) return bad('Vui lòng chọn ít nhất một vai trò');
  const problem = await privilegeProblem(env, guard, roles);
  if (problem) return bad(problem, 403);

  const existing = await env.DB.prepare('SELECT * FROM app_users WHERE email = ?').bind(email).first();
  if (existing) {
    // Email đã có (thường là tài khoản khách của chính nhân viên) → thêm vai trò nhân viên, giữ mật khẩu.
    const current = await loadStaff(env, existing.id);
    if (current.staffKeys.length) return bad('Email này đã là tài khoản nhân viên', 409);
    await env.DB.prepare("UPDATE app_users SET status = 'active', name = ?, phone = COALESCE(?, phone) WHERE id = ?")
      .bind(name || existing.name, phone || null, existing.id).run();
    await setUserRoles(env, existing.id, [...current.customerKeys, ...roles], guard.user ? guard.user.id : null);
    const after = await loadStaff(env, existing.id);
    return json({ staff: formatStaff(after.row, after.roles), promoted: true }, 201);
  }

  if (!name) return bad('Vui lòng nhập họ tên');
  const password = randomPassword();
  const { hash, salt } = await hashPassword(password);
  const id = crypto.randomUUID();
  await env.DB.prepare(
    `INSERT INTO app_users (id, email, password_hash, salt, name, phone, role, status, ref_code, is_affiliate, tier, commission_rate, social, created_at)
     VALUES (?,?,?,?,?,?,?,'active',NULL,0,'ctv',8,NULL,?)`,
  ).bind(id, email, hash, salt, name, phone || null, primaryRoleOf(roles), nowSeconds()).run();
  await setUserRoles(env, id, roles, guard.user ? guard.user.id : null);
  const after = await loadStaff(env, id);
  return json({ staff: formatStaff(after.row, after.roles), password }, 201);
}

async function updateStaff(request, env, id, guard) {
  let body;
  try { body = await request.json(); } catch (_) { return bad('Dữ liệu không hợp lệ'); }
  const current = await loadStaff(env, id);
  if (!current || !current.staffKeys.length) return bad('Không tìm thấy nhân viên', 404);
  const existing = current.row;

  const picked = await readStaffRoles(env, body);
  if (picked.error) return bad(picked.error);
  const nextRoles = picked.keys === null ? current.staffKeys : picked.keys;
  const status = body.status !== undefined ? cleanText(body.status, 10) : existing.status || 'active';
  if (!['active', 'locked'].includes(status)) return bad('Trạng thái không hợp lệ');

  const self = guard.user && guard.user.id === id;
  const rolesChanged = nextRoles.length !== current.staffKeys.length || nextRoles.some((k) => !current.staffKeys.includes(k));
  const statusChanged = status !== (existing.status || 'active');
  if (self && (rolesChanged || statusChanged)) {
    return bad('Không thể tự đổi quyền hoặc tự khoá tài khoản của chính mình', 409);
  }
  if (current.staffKeys.includes('super_admin') && (rolesChanged || statusChanged) && !guard.isSuper) {
    return bad('Chỉ Quản trị cấp cao mới thay đổi được tài khoản Quản trị cấp cao', 403);
  }
  const changed = [
    ...nextRoles.filter((k) => !current.staffKeys.includes(k)),
    ...current.staffKeys.filter((k) => !nextRoles.includes(k)),
  ];
  const problem = await privilegeProblem(env, guard, changed);
  if (problem) return bad(problem, 403);

  const losesSuper = current.staffKeys.includes('super_admin') && (!nextRoles.includes('super_admin') || status !== 'active');
  if (losesSuper && (await activeHolders(env, 'super_admin', id)) === 0) {
    return bad('Phải còn ít nhất một tài khoản Quản trị cấp cao đang hoạt động', 409);
  }

  const name = body.name !== undefined ? cleanText(body.name, 60) || existing.name : existing.name;
  const phone = body.phone !== undefined ? cleanText(body.phone, 20) || null : existing.phone;
  await env.DB.prepare('UPDATE app_users SET status = ?, name = ?, phone = ? WHERE id = ?').bind(status, name, phone, id).run();
  if (rolesChanged) await setUserRoles(env, id, [...current.customerKeys, ...nextRoles], guard.user ? guard.user.id : null);
  let revoked = 0;
  if (statusChanged && status === 'locked') revoked = await revokeUserSessions(env, id, 'locked');

  const after = await loadStaff(env, id);
  return json({ staff: formatStaff(after.row, after.roles), removed: nextRoles.length === 0, revokedSessions: revoked });
}

/** Kiểm tra người thao tác có được động vào tài khoản nhân viên `current` không (đặt mật khẩu, thu hồi phiên). */
async function targetProblem(env, guard, current) {
  if (current.staffKeys.includes('super_admin') && !guard.isSuper) return 'Chỉ Quản trị cấp cao mới thao tác được trên tài khoản Quản trị cấp cao';
  if (current.staffKeys.includes('admin') && !guard.isSuper && !(guard.roles || []).includes('admin')) {
    return 'Chỉ Quản trị hệ thống mới thao tác được trên tài khoản quản trị viên';
  }
  // Đặt lại mật khẩu = vào được tài khoản đó → cũng phải là Quản trị cấp cao.
  if (!guard.isSuper && (await hasSuperOnly(env, current.staffKeys))) return 'Chỉ Quản trị cấp cao mới thao tác được trên tài khoản có quyền Hồ sơ tài sản & đầu tư';
  return '';
}

async function resetStaffPassword(env, id, guard) {
  const current = await loadStaff(env, id);
  if (!current || !current.staffKeys.length) return bad('Không tìm thấy nhân viên', 404);
  const problem = await targetProblem(env, guard, current);
  if (problem) return bad(problem, 403);
  const password = randomPassword();
  const { hash, salt } = await hashPassword(password);
  await env.DB.prepare('UPDATE app_users SET password_hash = ?, salt = ?, failed_logins = 0, locked_until = 0 WHERE id = ?')
    .bind(hash, salt, id).run();
  const revoked = await revokeUserSessions(env, id, 'password_reset');
  return json({ ok: true, password, revokedSessions: revoked });
}

async function revokeStaffSessions(env, id, guard) {
  const current = await loadStaff(env, id);
  if (!current || !current.staffKeys.length) return bad('Không tìm thấy nhân viên', 404);
  const problem = await targetProblem(env, guard, current);
  if (problem) return bad(problem, 403);
  const self = guard.user && guard.user.id === id;
  const revoked = await revokeUserSessions(env, id, 'admin_revoke', self ? guard.user.session_id : '');
  return json({ ok: true, revoked });
}

/** Thu hồi phiên của tài khoản KHÁCH (phân hệ Khách hàng). Tài khoản nhân viên dùng mục Nhân viên. */
async function revokeCustomerSessions(env, id) {
  const current = await loadStaff(env, id);
  if (!current) return bad('Không tìm thấy tài khoản', 404);
  if (current.staffKeys.length) return bad('Đây là tài khoản nhân viên — thu hồi phiên ở mục Nhân viên & phân quyền', 409);
  const revoked = await revokeUserSessions(env, id, 'admin_revoke');
  return json({ ok: true, revoked });
}

async function listAudit(env, url, guard) {
  const { page, pageSize, offset } = paging(url, 30);
  const q = searchTerm(url);
  const module = cleanText(url.searchParams.get('module'), 30);
  const actor = cleanText(url.searchParams.get('actor'), 60);
  const onlyDenied = url.searchParams.get('denied') === '1';
  const { from, to } = rangeOf(url, 30);

  const clauses = ['created_at BETWEEN ? AND ?'];
  const binds = [from, to];
  // Thao tác trên hồ sơ tài sản chỉ hiện với người có quyền vào phân hệ đó.
  const seeAssets = can(guard.permissions, 'ho-so-tai-san', 'r');
  if (!seeAssets) clauses.push("module <> 'assets'");
  if (module) { clauses.push('module = ?'); binds.push(module); }
  if (actor) { clauses.push('actor_id = ?'); binds.push(actor); }
  if (onlyDenied) clauses.push('status = 403');
  if (q) {
    clauses.push('(summary LIKE ? OR actor_email LIKE ? OR target LIKE ?)');
    binds.push('%' + q + '%', '%' + q + '%', '%' + q + '%');
  }
  const where = clauses.join(' AND ');

  const [rows, totalRow, modulesRes] = await Promise.all([
    env.DB.prepare(`SELECT * FROM audit_logs WHERE ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`)
      .bind(...binds, pageSize, offset).all(),
    env.DB.prepare(`SELECT COUNT(*) AS n FROM audit_logs WHERE ${where}`).bind(...binds).first(),
    env.DB.prepare('SELECT DISTINCT module FROM audit_logs ORDER BY module').all(),
  ]);

  const total = Number((totalRow && totalRow.n) || 0);
  return json({
    logs: (rows.results || []).map((r) => ({
      id: r.id, actorId: r.actor_id || '', actorEmail: r.actor_email || '', actorRole: r.actor_role || '',
      actorRoleLabel: ROLE_LABELS[r.actor_role] || r.actor_role || '',
      module: r.module, action: r.action, target: r.target || '', summary: r.summary,
      detail: r.detail || '', ip: r.ip || '', status: Number(r.status), createdAt: r.created_at,
    })),
    modules: (modulesRes.results || []).map((r) => r.module).filter((m) => seeAssets || m !== 'assets'),
    total,
    page,
    hasMore: offset + (rows.results || []).length < total,
  });
}

export async function handle(request, env, segments, url, guard) {
  if (segments[0] === 'users' && segments[1] && segments[2] === 'revoke-sessions' && request.method === 'POST') {
    return revokeCustomerSessions(env, segments[1]);
  }
  if (segments[0] === 'staff') {
    if (!segments[1] && request.method === 'GET') return listStaff(env, url);
    if (!segments[1] && request.method === 'POST') return createStaff(request, env, guard);
    if (segments[1] && segments[2] === 'reset-password' && request.method === 'POST') {
      return resetStaffPassword(env, segments[1], guard);
    }
    if (segments[1] && segments[2] === 'revoke-sessions' && request.method === 'POST') {
      return revokeStaffSessions(env, segments[1], guard);
    }
    if (segments[1] && !segments[2] && request.method === 'PATCH') return updateStaff(request, env, segments[1], guard);
  }
  if (segments[0] === 'audit' && !segments[1] && request.method === 'GET') return listAudit(env, url, guard);
  return null;
}

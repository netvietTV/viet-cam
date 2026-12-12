// Admin — tài khoản nhân viên theo bộ phận (/api/admin/staff) và nhật ký thao tác (/api/admin/audit).
//
// Quy tắc an toàn:
//  - Không tự đổi role / tự khoá chính mình (tránh tự khoá ngoài hệ thống).
//  - Luôn còn ít nhất một "Quản trị hệ thống" đang hoạt động.
//  - Chỉ Quản trị hệ thống mới cấp được role 'admin' (role khác có quyền 'nhan-vien' cũng không).
//  - Mật khẩu tạo / đặt lại chỉ trả về MỘT lần trong response, không ghi vào nhật ký.

import { json, bad, cleanText } from '../../lib/http.js';
import { paging, searchTerm, rangeOf, nowSeconds } from '../../lib/admin.js';
import { hashPassword } from '../../lib/auth.js';
import { ALL_ROLES, STAFF_ROLES, ROLE_LABELS, MODULE_KEYS, permissionsFor } from '../../lib/roles.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function randomPassword() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) out += alphabet[bytes[i] % alphabet.length];
  return out;
}

function formatStaff(row) {
  return {
    id: row.id, email: row.email, name: row.name, phone: row.phone || '',
    role: row.role, roleLabel: ROLE_LABELS[row.role] || row.role,
    status: row.status || 'active', createdAt: row.created_at,
    lastActiveAt: Number(row.last_active || 0) || null,
  };
}

async function activeAdmins(env, exceptId) {
  const row = await env.DB.prepare(
    "SELECT COUNT(*) AS n FROM app_users WHERE role = 'admin' AND status = 'active' AND id <> ?",
  ).bind(exceptId || '').first();
  return Number((row && row.n) || 0);
}

async function listStaff(env, url) {
  const q = searchTerm(url);
  const binds = [...STAFF_ROLES];
  let filter = '';
  if (q) {
    filter = ' AND (u.email LIKE ? OR u.name LIKE ? OR u.phone LIKE ?)';
    binds.push('%' + q + '%', '%' + q + '%', '%' + q + '%');
  }
  const { results } = await env.DB.prepare(
    `SELECT u.id, u.email, u.name, u.phone, u.role, u.status, u.created_at,
            (SELECT MAX(a.created_at) FROM audit_logs a WHERE a.actor_id = u.id) AS last_active
     FROM app_users u
     WHERE u.role IN (${STAFF_ROLES.map(() => '?').join(',')})${filter}
     ORDER BY CASE WHEN u.status = 'active' THEN 0 ELSE 1 END, u.created_at`,
  ).bind(...binds).all();

  return json({
    staff: (results || []).map(formatStaff),
    roles: STAFF_ROLES.map((role) => ({ key: role, label: ROLE_LABELS[role], permissions: permissionsFor(role) })),
    modules: MODULE_KEYS,
  });
}

async function createStaff(request, env, guard) {
  let body;
  try { body = await request.json(); } catch (_) { return bad('Dữ liệu không hợp lệ'); }
  const email = cleanText(body.email, 160).toLowerCase();
  const name = cleanText(body.name, 60);
  const phone = cleanText(body.phone, 20);
  const role = cleanText(body.role, 20);

  if (!EMAIL_RE.test(email)) return bad('Email không hợp lệ');
  if (!STAFF_ROLES.includes(role)) return bad('Vui lòng chọn bộ phận / chức vụ');
  if (role === 'admin' && guard.role !== 'admin') return bad('Chỉ Quản trị hệ thống mới cấp được quyền này', 403);

  const existing = await env.DB.prepare('SELECT * FROM app_users WHERE email = ?').bind(email).first();
  if (existing) {
    // Email đã có (thường là tài khoản khách của chính nhân viên) → nâng thành nhân viên, giữ mật khẩu.
    if (STAFF_ROLES.includes(existing.role)) return bad('Email này đã là tài khoản nhân viên', 409);
    await env.DB.prepare("UPDATE app_users SET role = ?, status = 'active', name = ?, phone = COALESCE(?, phone) WHERE id = ?")
      .bind(role, name || existing.name, phone || null, existing.id).run();
    const row = await env.DB.prepare('SELECT * FROM app_users WHERE id = ?').bind(existing.id).first();
    return json({ staff: formatStaff(row), promoted: true }, 201);
  }

  if (!name) return bad('Vui lòng nhập họ tên');
  const password = randomPassword();
  const { hash, salt } = await hashPassword(password);
  const id = crypto.randomUUID();
  await env.DB.prepare(
    `INSERT INTO app_users (id, email, password_hash, salt, name, phone, role, status, ref_code, is_affiliate, tier, commission_rate, social, created_at)
     VALUES (?,?,?,?,?,?,?,'active',NULL,0,'ctv',8,NULL,?)`,
  ).bind(id, email, hash, salt, name, phone || null, role, nowSeconds()).run();
  const row = await env.DB.prepare('SELECT * FROM app_users WHERE id = ?').bind(id).first();
  return json({ staff: formatStaff(row), password }, 201);
}

async function updateStaff(request, env, id, guard) {
  let body;
  try { body = await request.json(); } catch (_) { return bad('Dữ liệu không hợp lệ'); }
  const existing = await env.DB.prepare('SELECT * FROM app_users WHERE id = ?').bind(id).first();
  if (!existing || !STAFF_ROLES.includes(existing.role)) return bad('Không tìm thấy nhân viên', 404);

  const self = guard.user && guard.user.id === id;
  const role = body.role !== undefined ? cleanText(body.role, 20) : existing.role;
  const status = body.status !== undefined ? cleanText(body.status, 10) : existing.status || 'active';
  if (!ALL_ROLES.includes(role)) return bad('Bộ phận không hợp lệ');
  if (!['active', 'locked'].includes(status)) return bad('Trạng thái không hợp lệ');
  if (self && (role !== existing.role || status !== (existing.status || 'active'))) {
    return bad('Không thể tự đổi quyền hoặc tự khoá tài khoản của chính mình', 409);
  }
  if ((role === 'admin' || existing.role === 'admin') && role !== existing.role && guard.role !== 'admin') {
    return bad('Chỉ Quản trị hệ thống mới thay đổi được quyền quản trị', 403);
  }
  const losesAdmin = existing.role === 'admin' && (role !== 'admin' || status !== 'active');
  if (losesAdmin && (await activeAdmins(env, id)) === 0) {
    return bad('Phải còn ít nhất một tài khoản Quản trị hệ thống đang hoạt động', 409);
  }

  const name = body.name !== undefined ? cleanText(body.name, 60) || existing.name : existing.name;
  const phone = body.phone !== undefined ? cleanText(body.phone, 20) || null : existing.phone;
  await env.DB.prepare('UPDATE app_users SET role = ?, status = ?, name = ?, phone = ? WHERE id = ?')
    .bind(role, status, name, phone, id).run();
  const row = await env.DB.prepare('SELECT * FROM app_users WHERE id = ?').bind(id).first();
  return json({ staff: formatStaff(row), removed: role === 'customer' });
}

async function resetStaffPassword(env, id, guard) {
  const existing = await env.DB.prepare('SELECT * FROM app_users WHERE id = ?').bind(id).first();
  if (!existing || !STAFF_ROLES.includes(existing.role)) return bad('Không tìm thấy nhân viên', 404);
  if (existing.role === 'admin' && guard.role !== 'admin') {
    return bad('Chỉ Quản trị hệ thống mới đặt lại mật khẩu cho quản trị viên', 403);
  }
  const password = randomPassword();
  const { hash, salt } = await hashPassword(password);
  await env.DB.prepare('UPDATE app_users SET password_hash = ?, salt = ? WHERE id = ?').bind(hash, salt, id).run();
  return json({ ok: true, password });
}

async function listAudit(env, url) {
  const { page, pageSize, offset } = paging(url, 30);
  const q = searchTerm(url);
  const module = cleanText(url.searchParams.get('module'), 30);
  const actor = cleanText(url.searchParams.get('actor'), 60);
  const onlyDenied = url.searchParams.get('denied') === '1';
  const { from, to } = rangeOf(url, 30);

  const clauses = ['created_at BETWEEN ? AND ?'];
  const binds = [from, to];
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
    modules: (modulesRes.results || []).map((r) => r.module),
    total,
    page,
    hasMore: offset + (rows.results || []).length < total,
  });
}

export async function handle(request, env, segments, url, guard) {
  if (segments[0] === 'staff') {
    if (!segments[1] && request.method === 'GET') return listStaff(env, url);
    if (!segments[1] && request.method === 'POST') return createStaff(request, env, guard);
    if (segments[1] && segments[2] === 'reset-password' && request.method === 'POST') {
      return resetStaffPassword(env, segments[1], guard);
    }
    if (segments[1] && !segments[2] && request.method === 'PATCH') return updateStaff(request, env, segments[1], guard);
  }
  if (segments[0] === 'audit' && !segments[1] && request.method === 'GET') return listAudit(env, url);
  return null;
}

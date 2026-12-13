// Phân quyền RBAC đọc từ database (v58): roles, role_permissions, user_roles.
//
// - Một tài khoản có thể có NHIỀU vai trò; quyền thực tế = mức cao nhất trên từng phân hệ
//   ('w' > 'r') của mọi vai trò nhân viên đang gán.
// - app_users.role vẫn được giữ như "vai trò chính" (bản sao để hiển thị / dữ liệu cũ); nguồn
//   quyết định quyền luôn là user_roles.

import { STAFF_ROLES, CUSTOMER_ROLES, MODULE_KEYS } from './roles.js';

const CUSTOMER_PRIORITY = ['distributor', 'agent', 'wholesale', 'customer'];

/** Vai trò chính để hiển thị / ghi nhật ký: vai trò nhân viên cao nhất, không có thì cấp khách cao nhất. */
export function primaryRoleOf(roleKeys) {
  for (const key of STAFF_ROLES) if (roleKeys.includes(key)) return key;
  const custom = roleKeys.find((key) => !CUSTOMER_ROLES.includes(key) && !STAFF_ROLES.includes(key));
  if (custom) return custom;
  for (const key of CUSTOMER_PRIORITY) if (roleKeys.includes(key)) return key;
  return 'customer';
}

/** Vai trò + quyền thực tế của một tài khoản. */
export async function loadAccess(env, userId) {
  const [rolesRes, permsRes] = await Promise.all([
    env.DB.prepare(
      `SELECT r.key, r.label, r.kind FROM user_roles ur JOIN roles r ON r.key = ur.role_key
       WHERE ur.user_id = ? ORDER BY r.sort_order, r.key`,
    ).bind(userId).all(),
    env.DB.prepare(
      `SELECT rp.module_key, rp.level FROM user_roles ur
       JOIN roles r ON r.key = ur.role_key AND r.kind = 'staff'
       JOIN role_permissions rp ON rp.role_key = ur.role_key
       WHERE ur.user_id = ?`,
    ).bind(userId).all(),
  ]);
  const roles = (rolesRes.results || []).map((r) => ({ key: r.key, label: r.label, kind: r.kind }));
  const permissions = {};
  for (const row of permsRes.results || []) {
    if (!MODULE_KEYS.includes(row.module_key)) continue;
    if (row.level === 'w' || (row.level === 'r' && permissions[row.module_key] !== 'w')) {
      permissions[row.module_key] = row.level;
    }
  }
  const keys = roles.map((r) => r.key);
  const isStaff = roles.some((r) => r.kind === 'staff');
  const primary = primaryRoleOf(keys);
  const primaryRow = roles.find((r) => r.key === primary);
  return {
    roles,
    roleKeys: keys,
    permissions: isStaff ? permissions : {},
    isStaff,
    isSuper: keys.includes('super_admin'),
    primaryRole: primary,
    primaryLabel: primaryRow ? primaryRow.label : 'Khách hàng',
  };
}

/** Danh sách vai trò hợp lệ trong database (key → { label, kind }). */
export async function roleCatalog(env) {
  const { results } = await env.DB.prepare('SELECT key, label, kind FROM roles').all();
  const out = {};
  for (const r of results || []) out[r.key] = { label: r.label, kind: r.kind };
  return out;
}

/**
 * Gán lại toàn bộ vai trò của tài khoản (thay thế) và đồng bộ app_users.role trong CÙNG giao dịch.
 * Luôn giữ 'customer' để tài khoản vẫn mua hàng được như khách.
 */
export async function setUserRoles(env, userId, roleKeys, grantedBy) {
  const keys = Array.from(new Set(['customer', ...roleKeys]));
  const now = Math.floor(Date.now() / 1000);
  await env.DB.batch([
    env.DB.prepare('DELETE FROM user_roles WHERE user_id = ?').bind(userId),
    ...keys.map((key) =>
      env.DB.prepare('INSERT INTO user_roles (user_id, role_key, granted_by, granted_at) VALUES (?,?,?,?)')
        .bind(userId, key, grantedBy || null, now),
    ),
    env.DB.prepare('UPDATE app_users SET role = ? WHERE id = ?').bind(primaryRoleOf(keys), userId),
  ]);
  return keys;
}

/** Số tài khoản ĐANG HOẠT ĐỘNG có vai trò `roleKey` (trừ `exceptId`). */
export async function activeHolders(env, roleKey, exceptId) {
  const row = await env.DB.prepare(
    `SELECT COUNT(*) AS n FROM user_roles ur JOIN app_users u ON u.id = ur.user_id
     WHERE ur.role_key = ? AND u.status = 'active' AND u.id <> ?`,
  ).bind(roleKey, exceptId || '').first();
  return Number((row && row.n) || 0);
}

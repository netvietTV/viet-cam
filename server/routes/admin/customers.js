// Admin — Khách hàng (GĐ2 mục 1): danh sách có lọc theo loại / trạng thái, hồ sơ chi tiết kèm lịch sử
// mua hàng & sổ địa chỉ, sửa hồ sơ, ghi chú nội bộ, khoá / mở khoá tài khoản khách.
//   GET   /api/admin/customers?q=&type=&status=&page=
//   GET   /api/admin/customers/:id
//   PATCH /api/admin/customers/:id   { name, phone, customerType, companyName, taxCode, adminNote, status }
// Quyền: 'khach-hang' (đọc / ghi) — kiểm tra ở server/routes/admin.js.
// Không cấp vai trò sỉ / đại lý / NPP ở đây: việc đó chỉ qua quy trình duyệt hồ sơ (GĐ2 mục 3).

import { json, bad, cleanText } from '../../lib/http.js';
import { paging, searchTerm, nowSeconds } from '../../lib/admin.js';
import { revokeUserSessions } from '../../lib/auth.js';
import { TYPE_LABELS, formatAddress, formatProfile, parseProfile } from '../../lib/customers.js';

const FILTER_TYPES = ['individual', 'business', 'wholesale', 'agent', 'distributor'];
const APPROVED = ['wholesale', 'agent', 'distributor'];

async function rolesFor(env, ids) {
  const map = {};
  if (!ids.length) return map;
  const res = await env.DB.prepare(
    `SELECT ur.user_id, r.key, r.kind FROM user_roles ur JOIN roles r ON r.key = ur.role_key
     WHERE ur.user_id IN (${ids.map(() => '?').join(',')})`,
  ).bind(...ids).all();
  for (const r of res.results || []) (map[r.user_id] = map[r.user_id] || []).push({ key: r.key, kind: r.kind });
  return map;
}

function typeFilterSql(type) {
  if (APPROVED.includes(type)) {
    return { sql: 'AND EXISTS (SELECT 1 FROM user_roles ur WHERE ur.user_id = u.id AND ur.role_key = ?)', binds: [type] };
  }
  if (type === 'individual' || type === 'business') {
    // Đã được duyệt sỉ / đại lý / NPP thì không còn tính là khách cá nhân / doanh nghiệp thường.
    return {
      sql: `AND u.customer_type = ? AND NOT EXISTS (SELECT 1 FROM user_roles ur WHERE ur.user_id = u.id AND ur.role_key IN ('wholesale','agent','distributor'))`,
      binds: [type],
    };
  }
  return { sql: '', binds: [] };
}

async function listCustomers(env, url) {
  const { page, pageSize, offset } = paging(url, 20);
  const q = searchTerm(url);
  const type = cleanText(url.searchParams.get('type'), 20);
  const status = cleanText(url.searchParams.get('status'), 10);

  const where = [];
  const binds = [];
  if (q) {
    where.push('AND (u.name LIKE ? OR u.email LIKE ? OR u.phone LIKE ? OR u.company_name LIKE ? OR u.tax_code LIKE ?)');
    binds.push(...Array(5).fill('%' + q + '%'));
  }
  if (FILTER_TYPES.includes(type)) {
    const f = typeFilterSql(type);
    where.push(f.sql);
    binds.push(...f.binds);
  }
  if (status === 'active' || status === 'locked') {
    where.push('AND u.status = ?');
    binds.push(status);
  }
  const filter = where.join(' ');

  const [rows, totalRow, sumRow] = await Promise.all([
    env.DB.prepare(
      `SELECT u.id, u.name, u.email, u.phone, u.role, u.status, u.customer_type, u.company_name, u.tax_code,
              u.is_affiliate, u.tier, u.ref_code, u.created_at, u.last_login_at,
              COUNT(o.id) AS orders,
              COALESCE(SUM(CASE WHEN o.status <> 'cancelled' THEN o.total ELSE 0 END),0) AS spend,
              MAX(o.created_at) AS last_order
       FROM app_users u LEFT JOIN orders o ON o.user_id = u.id
       WHERE 1 = 1 ${filter}
       GROUP BY u.id
       ORDER BY u.created_at DESC
       LIMIT ? OFFSET ?`,
    ).bind(...binds, pageSize, offset).all(),
    env.DB.prepare(`SELECT COUNT(*) AS n FROM app_users u WHERE 1 = 1 ${filter}`).bind(...binds).first(),
    env.DB.prepare(
      `SELECT COUNT(*) AS customers,
              COALESCE(SUM(CASE WHEN is_affiliate = 1 THEN 1 ELSE 0 END),0) AS affiliates,
              COALESCE(SUM(CASE WHEN customer_type = 'business' THEN 1 ELSE 0 END),0) AS businesses,
              COALESCE(SUM(CASE WHEN status = 'locked' THEN 1 ELSE 0 END),0) AS locked
       FROM app_users`,
    ).first(),
  ]);

  const list = rows.results || [];
  const roleMap = await rolesFor(env, list.map((c) => c.id));
  const total = Number((totalRow && totalRow.n) || 0);
  return json({
    customers: list.map((c) => {
      const roles = roleMap[c.id] || [];
      const profile = formatProfile(c, roles.map((r) => r.key));
      return {
        id: c.id, name: c.name, email: c.email, phone: c.phone || '', role: c.role,
        isStaff: roles.some((r) => r.kind === 'staff'),
        type: profile.type, typeLabel: profile.typeLabel, companyName: profile.companyName, taxCode: profile.taxCode,
        status: profile.status,
        isAffiliate: c.is_affiliate === 1, tier: c.tier, refCode: c.ref_code || '',
        orders: Number(c.orders || 0), spend: Number(c.spend || 0),
        lastOrder: Number(c.last_order || 0), lastLoginAt: Number(c.last_login_at || 0) || null, createdAt: c.created_at,
      };
    }),
    summary: {
      customers: Number((sumRow && sumRow.customers) || 0),
      affiliates: Number((sumRow && sumRow.affiliates) || 0),
      businesses: Number((sumRow && sumRow.businesses) || 0),
      locked: Number((sumRow && sumRow.locked) || 0),
    },
    types: FILTER_TYPES.map((key) => ({ key, label: TYPE_LABELS[key] })),
    total,
    page,
    hasMore: offset + list.length < total,
  });
}

async function customerDetail(env, id) {
  const row = await env.DB.prepare('SELECT * FROM app_users WHERE id = ?').bind(id).first();
  if (!row) return bad('Không tìm thấy khách hàng', 404);
  const [roleMap, addresses, orders, stats, sessions] = await Promise.all([
    rolesFor(env, [id]),
    env.DB.prepare('SELECT * FROM customer_addresses WHERE user_id = ? ORDER BY is_default DESC, updated_at DESC').bind(id).all(),
    env.DB.prepare(
      `SELECT o.code, o.status, o.total, o.payment_method, o.payment_status, o.created_at,
              (SELECT COALESCE(SUM(qty),0) FROM order_items i WHERE i.order_id = o.id AND COALESCE(i.price_source,'') <> 'wholesale') AS items
       FROM orders o WHERE o.user_id = ? ORDER BY o.created_at DESC LIMIT 50`,
    ).bind(id).all(),
    env.DB.prepare(
      `SELECT COUNT(*) AS orders,
              COALESCE(SUM(CASE WHEN status <> 'cancelled' THEN total ELSE 0 END),0) AS spend,
              COALESCE(SUM(CASE WHEN status = 'cancelled' THEN 1 ELSE 0 END),0) AS cancelled
       FROM orders WHERE user_id = ?`,
    ).bind(id).first(),
    env.DB.prepare('SELECT COUNT(*) AS n FROM user_sessions WHERE user_id = ? AND revoked_at IS NULL AND expires_at > ?')
      .bind(id, nowSeconds()).first(),
  ]);
  const roles = roleMap[id] || [];
  return json({
    customer: {
      ...formatProfile(row, roles.map((r) => r.key)),
      adminNote: row.admin_note || '',
      isStaff: roles.some((r) => r.kind === 'staff'),
      roles: roles.map((r) => r.key),
      isAffiliate: row.is_affiliate === 1,
      refCode: row.ref_code || '',
      lastLoginAt: Number(row.last_login_at || 0) || null,
      activeSessions: Number((sessions && sessions.n) || 0),
    },
    addresses: (addresses.results || []).map(formatAddress),
    orders: (orders.results || []).map((o) => ({
      code: o.code, status: o.status, total: Number(o.total), paymentMethod: o.payment_method,
      paymentStatus: o.payment_status || 'unpaid', items: Number(o.items || 0), createdAt: Number(o.created_at),
    })),
    stats: {
      orders: Number((stats && stats.orders) || 0),
      spend: Number((stats && stats.spend) || 0),
      cancelled: Number((stats && stats.cancelled) || 0),
    },
  }, 200, { 'Cache-Control': 'no-store' });
}

async function updateCustomer(request, env, id, guard) {
  let body;
  try { body = await request.json(); } catch (_) { return bad('Dữ liệu không hợp lệ'); }
  const row = await env.DB.prepare('SELECT * FROM app_users WHERE id = ?').bind(id).first();
  if (!row) return bad('Không tìm thấy khách hàng', 404);
  const roleMap = await rolesFor(env, [id]);
  const isStaff = (roleMap[id] || []).some((r) => r.kind === 'staff');

  const parsed = parseProfile({
    name: body.name !== undefined ? body.name : row.name,
    phone: body.phone !== undefined ? body.phone : row.phone,
    customerType: body.customerType !== undefined ? body.customerType : row.customer_type,
    companyName: body.companyName !== undefined ? body.companyName : row.company_name,
    taxCode: body.taxCode !== undefined ? body.taxCode : row.tax_code,
  });
  if (parsed.error) return bad(parsed.error);
  const v = parsed.values;
  const adminNote = body.adminNote !== undefined ? cleanText(body.adminNote, 1000) || null : row.admin_note;

  let status = row.status || 'active';
  let revoked = 0;
  if (body.status !== undefined) {
    if (body.status !== 'active' && body.status !== 'locked') return bad('Trạng thái không hợp lệ');
    if (body.status !== status) {
      // Tài khoản nhân viên khoá / mở ở mục Nhân viên (có kiểm tra quyền quản trị riêng).
      if (isStaff) return bad('Đây là tài khoản nhân viên — khoá / mở khoá ở mục Nhân viên', 409);
      if (guard.user && guard.user.id === id) return bad('Không tự khoá tài khoản của chính mình', 409);
      status = body.status;
    }
  }

  await env.DB.prepare(
    `UPDATE app_users SET name = ?, phone = ?, customer_type = ?, company_name = ?, tax_code = ?, admin_note = ?, status = ?, updated_at = ?
     WHERE id = ?`,
  ).bind(v.name, v.phone, v.customerType, v.companyName, v.taxCode, adminNote, status, nowSeconds(), id).run();
  if (status === 'locked' && (row.status || 'active') !== 'locked') {
    revoked = await revokeUserSessions(env, id, 'locked_by_admin');
  }
  const detail = await customerDetail(env, id);
  const data = await detail.json();
  return json({ ...data, revokedSessions: revoked });
}

export async function handle(request, env, segments, url, guard) {
  if (segments[0] !== 'customers') return null;
  const id = segments[1] ? cleanText(segments[1], 80) : '';
  if (!id && request.method === 'GET') return listCustomers(env, url);
  if (id && !segments[2] && request.method === 'GET') return customerDetail(env, id);
  if (id && !segments[2] && request.method === 'PATCH') return updateCustomer(request, env, id, guard);
  return null;
}

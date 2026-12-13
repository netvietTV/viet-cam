// Admin — Duyệt hồ sơ đăng ký khách sỉ / đại lý / nhà phân phối (GĐ2 mục 3). Quyền: 'doi-tac'.
//   GET  /api/admin/partner-applications?status=&type=&q=&page=
//   GET  /api/admin/partner-applications/:id
//   POST /api/admin/partner-applications/:id/approve  { type, reviewNote, adminNote, createListing }
//   POST /api/admin/partner-applications/:id/reject   { reviewNote, adminNote }
//   POST /api/admin/partner-applications/:id/revoke   { reviewNote }   thu hồi quyền đã cấp
//   PATCH /api/admin/partner-applications/:id         { adminNote }
// Duyệt = cấp vai trò cho ĐÚNG tài khoản đã nộp hồ sơ. Không cấp chiết khấu / hạn mức / công nợ ở đây.

import { json, bad, cleanText } from '../../lib/http.js';
import { paging, searchTerm, nowSeconds, shortCode } from '../../lib/admin.js';
import { loadAccess, setUserRoles } from '../../lib/rbac.js';
import { APPLICATION_STATUSES, PARTNER_TYPES, STATUS_LABELS, formatApplication } from '../../lib/partners.js';
import { TYPE_LABELS } from '../../lib/customers.js';

const SELECT = `SELECT a.*, u.email AS account_email, u.name AS account_name, u.status AS account_status, r.email AS reviewer_email
  FROM partner_applications a
  JOIN app_users u ON u.id = a.user_id
  LEFT JOIN app_users r ON r.id = a.reviewed_by`;

function present(row) {
  return {
    ...formatApplication(row, { internal: true }),
    account: { id: row.user_id, email: row.account_email, name: row.account_name, status: row.account_status },
  };
}

async function list(env, url) {
  const { page, pageSize, offset } = paging(url, 20);
  const status = cleanText(url.searchParams.get('status'), 12);
  const type = cleanText(url.searchParams.get('type'), 12);
  const q = searchTerm(url);
  const where = ['1 = 1'];
  const binds = [];
  if (APPLICATION_STATUSES.includes(status)) { where.push('a.status = ?'); binds.push(status); }
  if (PARTNER_TYPES.includes(type)) { where.push('a.requested_type = ?'); binds.push(type); }
  if (q) {
    where.push('(a.code LIKE ? OR a.legal_name LIKE ? OR a.store_name LIKE ? OR a.phone LIKE ? OR a.email LIKE ? OR a.tax_code LIKE ? OR a.province LIKE ?)');
    binds.push(...Array(7).fill('%' + q + '%'));
  }
  const clause = where.join(' AND ');
  const [rows, totalRow, countsRes] = await Promise.all([
    env.DB.prepare(`${SELECT} WHERE ${clause} ORDER BY CASE WHEN a.status = 'pending' THEN 0 ELSE 1 END, a.created_at DESC LIMIT ? OFFSET ?`)
      .bind(...binds, pageSize, offset).all(),
    env.DB.prepare(`SELECT COUNT(*) AS n FROM partner_applications a WHERE ${clause}`).bind(...binds).first(),
    env.DB.prepare('SELECT status, COUNT(*) AS n FROM partner_applications GROUP BY status').all(),
  ]);
  const counts = Object.fromEntries(APPLICATION_STATUSES.map((s) => [s, 0]));
  for (const c of countsRes.results || []) counts[c.status] = Number(c.n);
  const items = (rows.results || []).map(present);
  const total = Number((totalRow && totalRow.n) || 0);
  return json({
    applications: items,
    counts,
    statuses: APPLICATION_STATUSES.map((key) => ({ key, label: STATUS_LABELS[key] })),
    types: PARTNER_TYPES.map((key) => ({ key, label: TYPE_LABELS[key] })),
    total,
    page,
    hasMore: offset + items.length < total,
  });
}

async function getRow(env, id) {
  return env.DB.prepare(`${SELECT} WHERE a.id = ?`).bind(id).first();
}

async function detail(env, id) {
  const row = await getRow(env, id);
  if (!row) return bad('Không tìm thấy hồ sơ', 404);
  const [access, stats, history, agent] = await Promise.all([
    loadAccess(env, row.user_id),
    env.DB.prepare(
      `SELECT COUNT(*) AS orders, COALESCE(SUM(CASE WHEN status <> 'cancelled' THEN total ELSE 0 END),0) AS spend
       FROM orders WHERE user_id = ?`,
    ).bind(row.user_id).first(),
    env.DB.prepare('SELECT id, code, requested_type, status, created_at FROM partner_applications WHERE user_id = ? AND id <> ? ORDER BY created_at DESC LIMIT 10')
      .bind(row.user_id, id).all(),
    row.agent_id ? env.DB.prepare('SELECT id, code, name, is_public FROM agents WHERE id = ?').bind(row.agent_id).first() : null,
  ]);
  return json({
    application: present(row),
    accountRoles: access.roleKeys.filter((key) => PARTNER_TYPES.includes(key)).map((key) => ({ key, label: TYPE_LABELS[key] })),
    accountStats: { orders: Number((stats && stats.orders) || 0), spend: Number((stats && stats.spend) || 0) },
    otherApplications: (history.results || []).map((h) => ({
      id: h.id, code: h.code, requestedTypeLabel: TYPE_LABELS[h.requested_type], status: h.status, statusLabel: STATUS_LABELS[h.status], createdAt: Number(h.created_at),
    })),
    listing: agent ? { id: agent.id, code: agent.code, name: agent.name, isPublic: Number(agent.is_public) === 1 } : null,
  }, 200, { 'Cache-Control': 'no-store' });
}

async function readBody(request) {
  try { return (await request.json()) || {}; } catch (_) { return null; }
}

/** Vai trò mới của tài khoản: bỏ các vai trò đối tác khác, giữ nguyên mọi vai trò còn lại. */
async function grantPartnerRole(env, userId, type, actorId) {
  const access = await loadAccess(env, userId);
  const keep = access.roleKeys.filter((key) => !PARTNER_TYPES.includes(key));
  await setUserRoles(env, userId, [...keep, type], actorId);
}

async function removePartnerRole(env, userId, type, actorId) {
  const access = await loadAccess(env, userId);
  if (!access.roleKeys.includes(type)) return;
  await setUserRoles(env, userId, access.roleKeys.filter((key) => key !== type), actorId);
}

/** Mục đại lý trên trang /dai-ly — tạo ở trạng thái ẨN, admin kiểm tra rồi bật ở mục Đại lý & KOC. */
async function createHiddenListing(env, row, applicationId) {
  let code = '';
  for (let attempt = 0; attempt < 5 && !code; attempt += 1) {
    const candidate = shortCode('DL', 6);
    const clash = await env.DB.prepare('SELECT id FROM agents WHERE code = ?').bind(candidate).first();
    if (!clash) code = candidate;
  }
  if (!code) throw new Error('Không tạo được mã đại lý');
  const id = crypto.randomUUID();
  await env.DB.prepare(
    `INSERT INTO agents (id, code, name, type, phone, email, region, status, note, created_at, is_public, address, province, user_id, application_id)
     VALUES (?,?,?,'dealer',?,?,?,'active',?,?,0,?,?,?,?)`,
  ).bind(
    id, code, row.store_name, row.phone, row.email, row.business_area,
    'Tạo từ hồ sơ ' + row.code, nowSeconds(), row.business_address, row.province, row.user_id, applicationId,
  ).run();
  return id;
}

async function approve(request, env, id, guard) {
  const body = await readBody(request);
  if (!body) return bad('Dữ liệu không hợp lệ');
  const row = await getRow(env, id);
  if (!row) return bad('Không tìm thấy hồ sơ', 404);
  if (row.status !== 'pending') return bad('Hồ sơ không còn ở trạng thái chờ duyệt', 409);
  if (row.account_status === 'locked') return bad('Tài khoản người nộp đang bị khoá — mở khoá trước khi duyệt', 409);
  const type = PARTNER_TYPES.includes(body.type) ? body.type : row.requested_type;
  const actorId = guard.user ? guard.user.id : null;
  const now = nowSeconds();

  // Nhận hồ sơ có điều kiện: hai người cùng bấm duyệt thì chỉ một người thành công.
  const claim = await env.DB.prepare(
    `UPDATE partner_applications SET status = 'approved', approved_type = ?, review_note = ?, admin_note = COALESCE(?, admin_note),
       reviewed_by = ?, reviewed_at = ?, updated_at = ? WHERE id = ? AND status = 'pending'`,
  ).bind(type, cleanText(body.reviewNote, 1000) || null, cleanText(body.adminNote, 1000) || null, actorId, now, now, id).run();
  if (!claim.meta || !claim.meta.changes) return bad('Hồ sơ vừa được người khác xử lý', 409);

  try {
    await grantPartnerRole(env, row.user_id, type, actorId);
  } catch (error) {
    await env.DB.prepare("UPDATE partner_applications SET status = 'pending', approved_type = NULL, reviewed_by = NULL, reviewed_at = NULL WHERE id = ?").bind(id).run();
    throw error;
  }

  let agentId = null;
  if (body.createListing && type !== 'wholesale') {
    agentId = await createHiddenListing(env, row, id);
    await env.DB.prepare('UPDATE partner_applications SET agent_id = ? WHERE id = ?').bind(agentId, id).run();
  }
  return detail(env, id);
}

async function reject(request, env, id, guard) {
  const body = await readBody(request);
  if (!body) return bad('Dữ liệu không hợp lệ');
  const reason = cleanText(body.reviewNote, 1000);
  if (reason.length < 5) return bad('Vui lòng ghi lý do từ chối để người nộp biết cần bổ sung gì');
  const now = nowSeconds();
  const result = await env.DB.prepare(
    `UPDATE partner_applications SET status = 'rejected', review_note = ?, admin_note = COALESCE(?, admin_note),
       reviewed_by = ?, reviewed_at = ?, updated_at = ? WHERE id = ? AND status = 'pending'`,
  ).bind(reason, cleanText(body.adminNote, 1000) || null, guard.user ? guard.user.id : null, now, now, id).run();
  if (!result.meta || !result.meta.changes) return bad('Hồ sơ không còn ở trạng thái chờ duyệt', 409);
  return detail(env, id);
}

async function revoke(request, env, id, guard) {
  const body = await readBody(request);
  if (!body) return bad('Dữ liệu không hợp lệ');
  const reason = cleanText(body.reviewNote, 1000);
  if (reason.length < 5) return bad('Vui lòng ghi lý do thu hồi');
  const row = await getRow(env, id);
  if (!row) return bad('Không tìm thấy hồ sơ', 404);
  if (row.status !== 'approved') return bad('Chỉ thu hồi được hồ sơ đã duyệt', 409);
  const now = nowSeconds();
  const result = await env.DB.prepare(
    `UPDATE partner_applications SET status = 'revoked', review_note = ?, reviewed_by = ?, reviewed_at = ?, updated_at = ?
     WHERE id = ? AND status = 'approved'`,
  ).bind(reason, guard.user ? guard.user.id : null, now, now, id).run();
  if (!result.meta || !result.meta.changes) return bad('Hồ sơ vừa được người khác xử lý', 409);
  await removePartnerRole(env, row.user_id, row.approved_type, guard.user ? guard.user.id : null);
  // Ẩn mục đại lý công khai đã tạo từ hồ sơ này (giữ dữ liệu, không xoá).
  if (row.agent_id) await env.DB.prepare('UPDATE agents SET is_public = 0 WHERE id = ?').bind(row.agent_id).run();
  return detail(env, id);
}

async function saveNote(request, env, id) {
  const body = await readBody(request);
  if (!body) return bad('Dữ liệu không hợp lệ');
  const result = await env.DB.prepare('UPDATE partner_applications SET admin_note = ?, updated_at = ? WHERE id = ?')
    .bind(cleanText(body.adminNote, 1000) || null, nowSeconds(), id).run();
  if (!result.meta || !result.meta.changes) return bad('Không tìm thấy hồ sơ', 404);
  return detail(env, id);
}

export async function handle(request, env, segments, url, guard) {
  if (segments[0] !== 'partner-applications') return null;
  const id = segments[1] ? cleanText(segments[1], 80) : '';
  const action = segments[2] || '';
  if (!id && request.method === 'GET') return list(env, url);
  if (id && !action && request.method === 'GET') return detail(env, id);
  if (id && !action && request.method === 'PATCH') return saveNote(request, env, id);
  if (id && request.method === 'POST') {
    if (action === 'approve') return approve(request, env, id, guard);
    if (action === 'reject') return reject(request, env, id, guard);
    if (action === 'revoke') return revoke(request, env, id, guard);
  }
  return null;
}

// Thông báo khu quản trị (server/lib/notify.js ghi; file này cho nhân viên đọc).
//
//   GET  /api/admin/notifications            30 thông báo mới nhất + số chưa đọc
//   GET  /api/admin/notifications?after=<ts> chỉ thông báo từ mốc ts (giây) — Admin hỏi định kỳ
//   POST /api/admin/notifications/seen       đánh dấu đã xem tất cả (theo từng nhân viên)
//
// Mọi nhân viên đều gọi được, nhưng CHỈ nhận thông báo của phân hệ mình có quyền xem (lọc ở server).

import { json, bad } from '../../lib/http.js';
import { can, MODULE_KEYS } from '../../lib/roles.js';

const NO_STORE = { 'Cache-Control': 'no-store' };

function readableModules(guard) {
  return MODULE_KEYS.filter((key) => can(guard.permissions, key, 'r'));
}

function viewerId(guard) {
  return guard.user ? guard.user.id : 'owner';
}

function format(row) {
  return {
    id: row.id,
    type: row.type,
    module: row.module,
    title: row.title,
    body: row.body || '',
    link: row.link || '',
    createdAt: Number(row.created_at),
  };
}

export async function handle(request, env, rest, url, guard) {
  if (rest[0] !== 'notifications') return null;
  const modules = readableModules(guard);
  const me = viewerId(guard);
  const now = Math.floor(Date.now() / 1000);

  if (request.method === 'POST' && rest[1] === 'seen' && rest.length === 2) {
    await env.DB.prepare(
      `INSERT INTO admin_notification_state (user_id, seen_at, updated_at) VALUES (?,?,?)
       ON CONFLICT (user_id) DO UPDATE SET seen_at = excluded.seen_at, updated_at = excluded.updated_at`,
    ).bind(me, now, now).run();
    return json({ ok: true, seenAt: now }, 200, NO_STORE);
  }

  if (request.method !== 'GET' || rest.length !== 1) return bad('Không tìm thấy', 404);
  if (!modules.length) return json({ items: [], unread: 0, seenAt: now, now }, 200, NO_STORE);

  const marks = modules.map(() => '?').join(',');
  const after = Number(url.searchParams.get('after'));
  const state = await env.DB.prepare('SELECT seen_at FROM admin_notification_state WHERE user_id = ?').bind(me).first();
  // Nhân viên mới: chỉ tính chưa đọc trong 7 ngày gần nhất (không bật lên hàng trăm thông báo cũ).
  const seenAt = state ? Number(state.seen_at) : now - 7 * 86400;

  const list = Number.isFinite(after) && after > 0
    // Lấy cả thông báo CÙNG giây với mốc (đơn vị giây) — trình duyệt tự bỏ bản đã có theo id.
    ? await env.DB.prepare(
      `SELECT * FROM admin_notifications WHERE module IN (${marks}) AND created_at >= ? ORDER BY created_at DESC LIMIT 50`,
    ).bind(...modules, Math.floor(after)).all()
    : await env.DB.prepare(
      `SELECT * FROM admin_notifications WHERE module IN (${marks}) ORDER BY created_at DESC LIMIT 30`,
    ).bind(...modules).all();
  const unread = await env.DB.prepare(
    `SELECT COUNT(*) AS n FROM admin_notifications WHERE module IN (${marks}) AND created_at > ?`,
  ).bind(...modules, seenAt).first();

  return json({
    items: (list.results || []).map(format),
    unread: Number((unread && unread.n) || 0),
    seenAt,
    now,
  }, 200, NO_STORE);
}

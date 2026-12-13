// Admin — Hồ sơ đăng ký mua hàng công nợ (GĐ5). Quyền: 'cong-no'.
//   GET   /api/admin/credit-applications?status=&q=&page=     danh sách + đếm theo trạng thái
//   GET   /api/admin/credit-applications/:id                  chi tiết + tài khoản + chính sách hiện có
//   GET   /api/admin/credit-applications/:id/files/:fileId    tải tài liệu đính kèm (không cache)
//   PATCH /api/admin/credit-applications/:id                  ghi chú nội bộ
//   POST  /api/admin/credit-applications/:id/status           chờ xét duyệt / đang xem xét / cần bổ sung (ghi lời nhắn)
//   POST  /api/admin/credit-applications/:id/approve          phê duyệt: NHẬP TAY hạn mức + thời hạn → chính sách công nợ
//   POST  /api/admin/credit-applications/:id/reject           không phê duyệt (ghi lý do — khách thấy)
//   GET   /api/admin/credit-profiles                          tài khoản đang có chính sách công nợ
//   POST  /api/admin/credit-profiles/:userId/suspend|resume   tạm ngưng / áp dụng lại (ghi lý do)
// Không chấm điểm tín dụng, không gợi ý hay tự đặt hạn mức: mọi con số do người duyệt nhập.

import { json, bad, cleanText } from '../../lib/http.js';
import { paging, searchTerm } from '../../lib/admin.js';
import { loadAccess } from '../../lib/rbac.js';
import { TYPE_LABELS } from '../../lib/customers.js';
import { partnerRolesOf } from '../../lib/pricing.js';
import {
  CREDIT_STATUSES, CREDIT_STATUS_LABELS, MAX_LIMIT_VND, MAX_TERM_DAYS, OPEN_CREDIT, filesFor, formatApplication, formatProfile,
  nowSec, streamFile,
} from '../../lib/credit.js';

const whoOf = (guard) => (guard && guard.user ? guard.user.email : 'owner');
const MANUAL_STATUSES = ['pending', 'reviewing', 'needs_info'];
const openIn = OPEN_CREDIT.map(() => '?').join(',');

async function list(env, url) {
  const { page, pageSize, offset } = paging(url, 20);
  const status = cleanText(url.searchParams.get('status'), 20);
  const q = searchTerm(url);
  const clauses = [];
  const binds = [];
  if (status === 'open') { clauses.push(`status IN (${openIn})`); binds.push(...OPEN_CREDIT); }
  else if (CREDIT_STATUSES.includes(status)) { clauses.push('status = ?'); binds.push(status); }
  if (q) {
    clauses.push('(code LIKE ? OR business_name LIKE ? OR tax_code LIKE ? OR phone LIKE ? OR contact_name LIKE ? OR email LIKE ?)');
    for (let i = 0; i < 6; i += 1) binds.push('%' + q + '%');
  }
  const where = clauses.length ? clauses.join(' AND ') : '1 = 1';
  const [rows, totalRow, countRows] = await Promise.all([
    env.DB.prepare(`SELECT * FROM credit_applications WHERE ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`).bind(...binds, pageSize, offset).all(),
    env.DB.prepare(`SELECT COUNT(*) AS n FROM credit_applications WHERE ${where}`).bind(...binds).first(),
    env.DB.prepare('SELECT status, COUNT(*) AS n FROM credit_applications GROUP BY status').all(),
  ]);
  const items = rows.results || [];
  const grouped = await filesFor(env, items.map((r) => r.id));
  const counts = {};
  for (const r of countRows.results || []) counts[r.status] = Number(r.n);
  const total = Number((totalRow && totalRow.n) || 0);
  return json({
    applications: items.map((r) => formatApplication(r, grouped[r.id] || [], { internal: true })),
    counts,
    statuses: CREDIT_STATUSES.map((key) => ({ key, label: CREDIT_STATUS_LABELS[key] })),
    total,
    page,
    hasMore: offset + items.length < total,
  }, 200, { 'Cache-Control': 'private, no-store' });
}

async function detail(env, id) {
  const row = await env.DB.prepare('SELECT * FROM credit_applications WHERE id = ?').bind(id).first();
  if (!row) return bad('Không tìm thấy hồ sơ', 404);
  const [grouped, account, access, profile, stats, others] = await Promise.all([
    filesFor(env, [row.id]),
    env.DB.prepare('SELECT id, email, name, status FROM app_users WHERE id = ?').bind(row.user_id).first(),
    loadAccess(env, row.user_id),
    env.DB.prepare('SELECT * FROM credit_profiles WHERE user_id = ?').bind(row.user_id).first(),
    env.DB.prepare("SELECT COUNT(*) AS n, COALESCE(SUM(total), 0) AS spend FROM orders WHERE user_id = ? AND status <> 'cancelled'").bind(row.user_id).first(),
    env.DB.prepare('SELECT id, code, status, requested_limit, approved_limit, created_at FROM credit_applications WHERE user_id = ? AND id <> ? ORDER BY created_at DESC LIMIT 10').bind(row.user_id, row.id).all(),
  ]);
  return json({
    application: formatApplication(row, grouped[row.id] || [], { internal: true }),
    account: account ? { id: account.id, email: account.email, name: account.name || '', status: account.status } : null,
    partnerRoles: partnerRolesOf(access.roleKeys).map((key) => ({ key, label: TYPE_LABELS[key] })),
    profile: formatProfile(profile),
    accountStats: { orders: Number((stats && stats.n) || 0), spend: Number((stats && stats.spend) || 0) },
    otherApplications: (others.results || []).map((o) => ({
      id: o.id, code: o.code, status: o.status, statusLabel: CREDIT_STATUS_LABELS[o.status],
      requestedLimit: Number(o.requested_limit), approvedLimit: o.approved_limit === null ? null : Number(o.approved_limit), createdAt: Number(o.created_at),
    })),
  }, 200, { 'Cache-Control': 'private, no-store' });
}

async function readBody(request) {
  try { return await request.json(); } catch (_) { return {}; }
}

async function setStatus(request, env, id, guard) {
  const body = await readBody(request);
  const status = cleanText(body.status, 20);
  if (!MANUAL_STATUSES.includes(status)) return bad('Trạng thái không hợp lệ');
  const reviewNote = cleanText(body.reviewNote, 1500);
  if (status === 'needs_info' && reviewNote.length < 5) return bad('Ghi rõ thông tin / tài liệu cần bổ sung (khách sẽ thấy)');
  const now = nowSec();
  const result = await env.DB.prepare(
    `UPDATE credit_applications SET status = ?, review_note = CASE WHEN ? = '' THEN review_note ELSE ? END,
       reviewed_by = ?, reviewed_at = ?, updated_at = ? WHERE id = ? AND status IN (${openIn})`,
  ).bind(status, reviewNote, reviewNote, whoOf(guard), now, now, id, ...OPEN_CREDIT).run();
  if (!result.meta || !result.meta.changes) return bad('Hồ sơ đã đóng (đã duyệt / từ chối / khách rút), không đổi trạng thái được', 409);
  return detail(env, id);
}

function money(value, label, { min = 1, max = MAX_LIMIT_VND } = {}) {
  const n = Number(String(value === undefined || value === null ? '' : value).replace(/[.\s,]/g, ''));
  if (!Number.isInteger(n) || n < min || n > max) return { error: label };
  return { value: n };
}

async function approve(request, env, id, guard) {
  const body = await readBody(request);
  const limit = money(body.approvedLimit, 'Nhập hạn mức được duyệt (số tiền, lớn hơn 0)');
  if (limit.error) return bad(limit.error);
  const term = money(body.approvedTermDays, 'Thời hạn thanh toán được duyệt từ 1 đến ' + MAX_TERM_DAYS + ' ngày', { min: 1, max: MAX_TERM_DAYS });
  if (term.error) return bad(term.error);
  const reviewNote = cleanText(body.reviewNote, 1500);
  const row = await env.DB.prepare('SELECT id, user_id, status FROM credit_applications WHERE id = ?').bind(id).first();
  if (!row) return bad('Không tìm thấy hồ sơ', 404);
  if (!OPEN_CREDIT.includes(row.status)) return bad('Hồ sơ đã đóng, không phê duyệt được', 409);
  const now = nowSec();
  const who = whoOf(guard);
  try {
    await env.DB.batch([
      env.DB.prepare(
        `UPDATE credit_applications SET status = 'approved', approved_limit = ?, approved_term_days = ?, review_note = ?,
           approved_by = ?, approved_at = ?, reviewed_by = ?, reviewed_at = ?, updated_at = ?
         WHERE id = ? AND status IN (${openIn})`,
      ).bind(limit.value, term.value, reviewNote || null, who, now, who, now, now, id, ...OPEN_CREDIT),
      // Khách vừa rút / người khác vừa xử lý → huỷ cả giao dịch, không cấp chính sách.
      env.DB.prepare("SELECT 1 / COUNT(*) AS ok FROM credit_applications WHERE id = ? AND status = 'approved' AND approved_at = ?").bind(id, now),
      env.DB.prepare(
        `INSERT INTO credit_profiles (user_id, application_id, credit_limit, term_days, status, approved_by, approved_at, status_note, updated_by, updated_at)
         VALUES (?,?,?,?,'active',?,?,NULL,?,?)
         ON CONFLICT (user_id) DO UPDATE SET application_id = excluded.application_id, credit_limit = excluded.credit_limit,
           term_days = excluded.term_days, status = 'active', approved_by = excluded.approved_by, approved_at = excluded.approved_at,
           status_note = NULL, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
      ).bind(row.user_id, id, limit.value, term.value, who, now, who, now),
    ]);
  } catch (error) {
    if (/division by zero/i.test(String(error && error.message))) return bad('Hồ sơ vừa thay đổi trạng thái, vui lòng tải lại', 409);
    throw error;
  }
  return detail(env, id);
}

async function reject(request, env, id, guard) {
  const body = await readBody(request);
  const reviewNote = cleanText(body.reviewNote, 1500);
  if (reviewNote.length < 5) return bad('Ghi lý do không phê duyệt (khách sẽ thấy)');
  const now = nowSec();
  const result = await env.DB.prepare(
    `UPDATE credit_applications SET status = 'rejected', review_note = ?, reviewed_by = ?, reviewed_at = ?, updated_at = ?
     WHERE id = ? AND status IN (${openIn})`,
  ).bind(reviewNote, whoOf(guard), now, now, id, ...OPEN_CREDIT).run();
  if (!result.meta || !result.meta.changes) return bad('Hồ sơ đã đóng, không cập nhật được', 409);
  return detail(env, id);
}

async function note(request, env, id) {
  const body = await readBody(request);
  const result = await env.DB.prepare('UPDATE credit_applications SET admin_note = ?, updated_at = ? WHERE id = ?')
    .bind(cleanText(body.adminNote, 2000) || null, nowSec(), id).run();
  if (!result.meta || !result.meta.changes) return bad('Không tìm thấy hồ sơ', 404);
  return detail(env, id);
}

async function download(env, id, fileId) {
  const file = await env.DB.prepare("SELECT * FROM credit_files WHERE id = ? AND application_id = ? AND status = 'ready'").bind(fileId, id).first();
  if (!file) return bad('Không tìm thấy tệp', 404);
  return streamFile(env, file);
}

async function profiles(env, url) {
  const q = searchTerm(url);
  const binds = [];
  let where = '1 = 1';
  if (q) { where = '(u.email LIKE ? OR u.name LIKE ? OR a.business_name LIKE ? OR a.tax_code LIKE ?)'; binds.push('%' + q + '%', '%' + q + '%', '%' + q + '%', '%' + q + '%'); }
  const { results } = await env.DB.prepare(
    `SELECT p.*, u.email, u.name, a.code AS app_code, a.business_name, a.tax_code
     FROM credit_profiles p JOIN app_users u ON u.id = p.user_id LEFT JOIN credit_applications a ON a.id = p.application_id
     WHERE ${where} ORDER BY p.updated_at DESC LIMIT 200`,
  ).bind(...binds).all();
  return json({
    profiles: (results || []).map((r) => ({
      userId: r.user_id, email: r.email, name: r.name || '', applicationCode: r.app_code || '', businessName: r.business_name || '',
      taxCode: r.tax_code || '', ...formatProfile(r), updatedBy: r.updated_by || '',
    })),
  }, 200, { 'Cache-Control': 'private, no-store' });
}

async function toggleProfile(request, env, userId, action, guard) {
  const body = await readBody(request);
  const reason = cleanText(body.reason, 500);
  if (reason.length < 5) return bad(action === 'suspend' ? 'Ghi lý do tạm ngưng (khách sẽ thấy)' : 'Ghi lý do áp dụng lại');
  const from = action === 'suspend' ? 'active' : 'suspended';
  const to = action === 'suspend' ? 'suspended' : 'active';
  const result = await env.DB.prepare(
    'UPDATE credit_profiles SET status = ?, status_note = ?, updated_by = ?, updated_at = ? WHERE user_id = ? AND status = ?',
  ).bind(to, reason, whoOf(guard), nowSec(), userId, from).run();
  if (!result.meta || !result.meta.changes) return bad(action === 'suspend' ? 'Chính sách không ở trạng thái đang áp dụng' : 'Chính sách không ở trạng thái tạm ngưng', 409);
  const row = await env.DB.prepare('SELECT * FROM credit_profiles WHERE user_id = ?').bind(userId).first();
  return json({ profile: formatProfile(row) });
}

export async function handle(request, env, segments, url, guard) {
  const [head, rawId, action, fileId] = segments;
  const id = cleanText(rawId, 80);
  if (head === 'credit-applications') {
    if (!id && request.method === 'GET') return list(env, url);
    if (id && !action && request.method === 'GET') return detail(env, id);
    if (id && !action && request.method === 'PATCH') return note(request, env, id);
    if (id && action === 'files' && fileId && request.method === 'GET') return download(env, id, cleanText(fileId, 80));
    if (id && request.method === 'POST') {
      if (action === 'status') return setStatus(request, env, id, guard);
      if (action === 'approve') return approve(request, env, id, guard);
      if (action === 'reject') return reject(request, env, id, guard);
    }
    return null;
  }
  if (head === 'credit-profiles') {
    if (!id && request.method === 'GET') return profiles(env, url);
    if (id && (action === 'suspend' || action === 'resume') && request.method === 'POST') return toggleProfile(request, env, id, action, guard);
  }
  return null;
}

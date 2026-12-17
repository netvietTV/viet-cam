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
// Công nợ phải thu (GĐ6):
//   GET   /api/admin/credit-accounts?q=&filter=overdue|open   khách có chính sách: hạn mức, đang nợ, còn lại, quá hạn
//   GET   /api/admin/credit-accounts/:userId                  sổ công nợ: các khoản phải thu + khoản thu + biên bản đối chiếu
//   POST  /api/admin/credit-accounts/:userId/reconciliations  chốt đối chiếu công nợ tại thời điểm hiện tại (ghi chú)
//   POST  /api/admin/receivables/:id/payments                 ghi nhận khoản khách trả { amount, method, reference, note, paidDate, version }
//   POST  /api/admin/receivables/:id/payments/:pid/void       huỷ khoản thu nhập nhầm { reason, version } (không xoá)
// Không chấm điểm tín dụng, không gợi ý hay tự đặt hạn mức: mọi con số do người duyệt nhập.

import { json, bad, cleanText } from '../../lib/http.js';
import { paging, searchTerm } from '../../lib/admin.js';
import { loadAccess } from '../../lib/rbac.js';
import { TYPE_LABELS } from '../../lib/customers.js';
import { partnerRolesOf } from '../../lib/pricing.js';
import {
  CREDIT_STATUSES, CREDIT_STATUS_LABELS, MAX_LIMIT_VND, MAX_TERM_DAYS, OPEN_CREDIT, PAYMENT_METHOD_LABELS, creditAccount, filesFor,
  formatApplication, formatPayment, formatProfile, formatReceivable, nowSec, streamFile,
} from '../../lib/credit.js';
import {
  creditInsuranceEligible, loadCreditInsurance, normalizeCreditInsurance, publicCreditInsurance, validateCreditInsurance,
} from '../../lib/credit-insurance.js';

const whoOf = (guard) => (guard && guard.user ? guard.user.email : 'owner');
const MANUAL_STATUSES = ['pending', 'reviewing', 'needs_info'];
const openIn = OPEN_CREDIT.map(() => '?').join(',');

/** Nhãn quyền lợi bảo hiểm trên hồ sơ: đủ điều kiện khi hạn mức ĐÃ DUYỆT đạt ngưỡng; trước khi duyệt chỉ báo "đề nghị đạt ngưỡng". */
function withInsurance(app, config) {
  app.insurance = {
    eligible: app.approvedLimit !== null && creditInsuranceEligible(config, app.approvedLimit),
    requestedEligible: creditInsuranceEligible(config, app.requestedLimit),
  };
  return app;
}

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
  const [rows, totalRow, countRows, insurance] = await Promise.all([
    env.DB.prepare(`SELECT * FROM credit_applications WHERE ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`).bind(...binds, pageSize, offset).all(),
    env.DB.prepare(`SELECT COUNT(*) AS n FROM credit_applications WHERE ${where}`).bind(...binds).first(),
    env.DB.prepare('SELECT status, COUNT(*) AS n FROM credit_applications GROUP BY status').all(),
    loadCreditInsurance(env),
  ]);
  const items = rows.results || [];
  const grouped = await filesFor(env, items.map((r) => r.id));
  const counts = {};
  for (const r of countRows.results || []) counts[r.status] = Number(r.n);
  const total = Number((totalRow && totalRow.n) || 0);
  return json({
    applications: items.map((r) => withInsurance(formatApplication(r, grouped[r.id] || [], { internal: true }), insurance)),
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
  const [grouped, account, access, profile, stats, others, insurance] = await Promise.all([
    filesFor(env, [row.id]),
    env.DB.prepare('SELECT id, email, name, status FROM app_users WHERE id = ?').bind(row.user_id).first(),
    loadAccess(env, row.user_id),
    env.DB.prepare('SELECT * FROM credit_profiles WHERE user_id = ?').bind(row.user_id).first(),
    env.DB.prepare("SELECT COUNT(*) AS n, COALESCE(SUM(total), 0) AS spend FROM orders WHERE user_id = ? AND status <> 'cancelled'").bind(row.user_id).first(),
    env.DB.prepare('SELECT id, code, status, requested_limit, approved_limit, created_at FROM credit_applications WHERE user_id = ? AND id <> ? ORDER BY created_at DESC LIMIT 10').bind(row.user_id, row.id).all(),
    loadCreditInsurance(env),
  ]);
  const formattedProfile = formatProfile(profile);
  if (formattedProfile) formattedProfile.insuranceEligible = creditInsuranceEligible(insurance, formattedProfile.creditLimit);
  return json({
    application: withInsurance(formatApplication(row, grouped[row.id] || [], { internal: true }), insurance),
    insuranceProgram: publicCreditInsurance(insurance),
    account: account ? { id: account.id, email: account.email, name: account.name || '', status: account.status } : null,
    partnerRoles: partnerRolesOf(access.roleKeys).map((key) => ({ key, label: TYPE_LABELS[key] })),
    profile: formattedProfile,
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
  const insurance = await loadCreditInsurance(env);
  const { results } = await env.DB.prepare(
    `SELECT p.*, u.email, u.name, a.code AS app_code, a.business_name, a.tax_code
     FROM credit_profiles p JOIN app_users u ON u.id = p.user_id LEFT JOIN credit_applications a ON a.id = p.application_id
     WHERE ${where} ORDER BY p.updated_at DESC LIMIT 200`,
  ).bind(...binds).all();
  return json({
    profiles: (results || []).map((r) => ({
      userId: r.user_id, email: r.email, name: r.name || '', applicationCode: r.app_code || '', businessName: r.business_name || '',
      taxCode: r.tax_code || '', ...formatProfile(r), updatedBy: r.updated_by || '',
      insuranceEligible: creditInsuranceEligible(insurance, Number(r.credit_limit)),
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

// ───────────────────────── Công nợ phải thu (GĐ6) ─────────────────────────

const NO_STORE = { 'Cache-Control': 'private, no-store' };

async function accounts(env, url) {
  const q = searchTerm(url);
  const filter = cleanText(url.searchParams.get('filter'), 12);
  const now = nowSec();
  const binds = [now, now, now];
  const clauses = [];
  if (q) {
    clauses.push('(u.email LIKE ? OR u.name LIKE ? OR a.business_name LIKE ? OR a.tax_code LIKE ?)');
    binds.push('%' + q + '%', '%' + q + '%', '%' + q + '%', '%' + q + '%');
  }
  if (filter === 'overdue') clauses.push('COALESCE(r.overdue_count, 0) > 0');
  if (filter === 'open') clauses.push('(COALESCE(r.open_count, 0) > 0 OR COALESCE(pd.n, 0) > 0)');
  const where = clauses.length ? clauses.join(' AND ') : '1 = 1';
  const { results } = await env.DB.prepare(
    `SELECT p.*, u.email, u.name, a.business_name, a.tax_code,
       COALESCE(r.outstanding, 0) AS outstanding, COALESCE(r.overdue, 0) AS overdue, COALESCE(r.overdue_count, 0) AS overdue_count,
       COALESCE(r.open_count, 0) AS open_count, r.next_due, COALESCE(pd.amount, 0) AS pending_amount, COALESCE(pd.n, 0) AS pending_count
     FROM credit_profiles p
     JOIN app_users u ON u.id = p.user_id
     LEFT JOIN credit_applications a ON a.id = p.application_id
     LEFT JOIN (
       SELECT user_id, SUM(amount - paid_amount) AS outstanding,
              SUM(CASE WHEN due_at < ? THEN amount - paid_amount ELSE 0 END) AS overdue,
              SUM(CASE WHEN due_at < ? THEN 1 ELSE 0 END) AS overdue_count,
              COUNT(*) AS open_count,
              MIN(CASE WHEN due_at >= ? THEN due_at END) AS next_due
       FROM receivables WHERE status = 'open' GROUP BY user_id
     ) r ON r.user_id = p.user_id
     LEFT JOIN (
       SELECT o.user_id, SUM(o.total) AS amount, COUNT(*) AS n FROM orders o
       WHERE o.payment_method = 'credit' AND o.status <> 'cancelled' AND NOT EXISTS (SELECT 1 FROM receivables x WHERE x.order_id = o.id)
       GROUP BY o.user_id
     ) pd ON pd.user_id = p.user_id
     WHERE ${where}
     ORDER BY COALESCE(r.overdue, 0) DESC, COALESCE(r.outstanding, 0) DESC, p.updated_at DESC LIMIT 300`,
  ).bind(...binds).all();
  const rows = (results || []).map((r) => {
    const limit = Number(r.credit_limit);
    const outstanding = Number(r.outstanding);
    const pendingAmount = Number(r.pending_amount);
    return {
      userId: r.user_id, email: r.email, name: r.name || '', businessName: r.business_name || '', taxCode: r.tax_code || '',
      ...formatProfile(r),
      outstanding, pendingAmount, pendingCount: Number(r.pending_count),
      available: Math.max(0, limit - outstanding - pendingAmount),
      overdue: Number(r.overdue), overdueCount: Number(r.overdue_count), openCount: Number(r.open_count),
      nextDueAt: r.next_due === null || r.next_due === undefined ? null : Number(r.next_due),
    };
  });
  const sum = (key) => rows.reduce((t, r) => t + r[key], 0);
  return json({
    accounts: rows,
    summary: {
      accounts: rows.length,
      outstanding: sum('outstanding'),
      overdue: sum('overdue'),
      overdueAccounts: rows.filter((r) => r.overdueCount > 0).length,
      pendingAmount: sum('pendingAmount'),
    },
  }, 200, NO_STORE);
}

async function ledgerRows(env, userId) {
  const [recs, recons] = await Promise.all([
    env.DB.prepare('SELECT * FROM receivables WHERE user_id = ? ORDER BY recorded_at DESC LIMIT 200').bind(userId).all(),
    env.DB.prepare('SELECT * FROM credit_reconciliations WHERE user_id = ? ORDER BY created_at DESC LIMIT 50').bind(userId).all(),
  ]);
  const receivables = recs.results || [];
  const ids = receivables.map((r) => r.id);
  const grouped = {};
  if (ids.length) {
    const { results } = await env.DB.prepare(
      `SELECT * FROM receivable_payments WHERE receivable_id IN (${ids.map(() => '?').join(',')}) ORDER BY paid_at, created_at`,
    ).bind(...ids).all();
    for (const p of results || []) (grouped[p.receivable_id] = grouped[p.receivable_id] || []).push(p);
  }
  return { receivables, grouped, reconciliations: recons.results || [] };
}

export function formatReconciliation(r) {
  return {
    id: r.id, asOf: Number(r.as_of), creditLimit: Number(r.credit_limit), outstanding: Number(r.outstanding),
    overdue: Number(r.overdue), openCount: Number(r.open_count), note: r.note || '', confirmedBy: r.confirmed_by,
    createdAt: Number(r.created_at),
  };
}

async function accountDetail(env, userId) {
  const now = nowSec();
  const [account, user, pendingOrders, ledger, app] = await Promise.all([
    creditAccount(env, userId, now),
    env.DB.prepare('SELECT id, email, name, status FROM app_users WHERE id = ?').bind(userId).first(),
    env.DB.prepare(
      `SELECT code, total, status, created_at FROM orders o WHERE o.user_id = ? AND o.payment_method = 'credit' AND o.status <> 'cancelled'
         AND NOT EXISTS (SELECT 1 FROM receivables r WHERE r.order_id = o.id) ORDER BY created_at DESC LIMIT 50`,
    ).bind(userId).all(),
    ledgerRows(env, userId),
    env.DB.prepare(
      'SELECT a.code, a.business_name, a.tax_code, a.phone FROM credit_profiles p LEFT JOIN credit_applications a ON a.id = p.application_id WHERE p.user_id = ?',
    ).bind(userId).first(),
  ]);
  if (!account || !user) return bad('Khách chưa có chính sách công nợ', 404);
  return json({
    user: { id: user.id, email: user.email, name: user.name || '', status: user.status },
    business: app ? { applicationCode: app.code || '', businessName: app.business_name || '', taxCode: app.tax_code || '', phone: app.phone || '' } : null,
    account,
    pendingOrders: (pendingOrders.results || []).map((o) => ({ code: o.code, total: Number(o.total), status: o.status, createdAt: Number(o.created_at) })),
    receivables: ledger.receivables.map((r) => formatReceivable(r, ledger.grouped[r.id] || [], now)),
    reconciliations: ledger.reconciliations.map(formatReconciliation),
    paymentMethods: Object.entries(PAYMENT_METHOD_LABELS).map(([key, label]) => ({ key, label })),
  }, 200, NO_STORE);
}

/** Ngày khách trả (YYYY-MM-DD, giờ Việt Nam) → giây; mặc định bây giờ. Không nhận ngày tương lai. */
function paidDate(value, now) {
  const text = cleanText(value, 10);
  if (!text) return { value: now };
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!m) return { error: 'Ngày thanh toán không hợp lệ' };
  const at = Math.floor(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0) / 1000) - 7 * 3600;
  if (!Number.isFinite(at) || at > now + 86400) return { error: 'Ngày thanh toán không được ở tương lai' };
  if (at < now - 3 * 365 * 86400) return { error: 'Ngày thanh toán quá xa' };
  return { value: Math.min(at, now) };
}

async function addPayment(request, env, receivableId, guard) {
  const body = await readBody(request);
  const rec = await env.DB.prepare('SELECT * FROM receivables WHERE id = ?').bind(receivableId).first();
  if (!rec) return bad('Không tìm thấy khoản phải thu', 404);
  if (rec.status !== 'open') return bad(rec.status === 'paid' ? 'Khoản này đã thanh toán đủ' : 'Khoản này đã huỷ', 409);
  const version = cleanText(body.version, 80);
  if (version !== (rec.last_payment_id || '')) return bad('Khoản phải thu vừa được cập nhật, vui lòng tải lại', 409);
  const remaining = Number(rec.amount) - Number(rec.paid_amount);
  const amount = money(body.amount, 'Nhập số tiền khách trả (lớn hơn 0)', { min: 1, max: MAX_LIMIT_VND });
  if (amount.error) return bad(amount.error);
  if (amount.value > remaining) return bad('Số tiền vượt quá số còn nợ của khoản này (' + remaining.toLocaleString('vi-VN') + ' ₫)');
  const method = cleanText(body.method, 10);
  if (!PAYMENT_METHOD_LABELS[method]) return bad('Chọn hình thức thanh toán');
  const reference = cleanText(body.reference, 120);
  if (method === 'bank' && reference.length < 3) return bad('Nhập mã giao dịch / nội dung chuyển khoản để đối chiếu');
  const note = cleanText(body.note, 500);
  const now = nowSec();
  const at = paidDate(body.paidDate, now);
  if (at.error) return bad(at.error);
  const who = whoOf(guard);
  const paymentId = crypto.randomUUID();
  const fullyPaid = amount.value === remaining;
  const statements = [
    env.DB.prepare(
      `UPDATE receivables SET paid_amount = paid_amount + ?, status = ?, last_payment_id = ?, updated_at = ?
       WHERE id = ? AND status = 'open' AND COALESCE(last_payment_id, '') = ?`,
    ).bind(amount.value, fullyPaid ? 'paid' : 'open', paymentId, now, rec.id, version),
    env.DB.prepare('SELECT 1 / COUNT(*) AS ok FROM receivables WHERE id = ? AND last_payment_id = ?').bind(rec.id, paymentId),
    env.DB.prepare(
      `INSERT INTO receivable_payments (id, receivable_id, user_id, amount, method, reference, note, paid_at, recorded_by, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?)`,
    ).bind(paymentId, rec.id, rec.user_id, amount.value, method, reference || null, note || null, at.value, who, now),
  ];
  // Trả đủ → đơn hàng chuyển "đã thanh toán" (ngày = ngày khách trả khoản cuối).
  if (fullyPaid) {
    statements.push(env.DB.prepare('UPDATE orders SET payment_status = ?, paid_at = ?, payment_ref = ?, paid_by = ? WHERE id = ?')
      .bind('paid', at.value, reference || 'Công nợ', who, rec.order_id));
  }
  try {
    await env.DB.batch(statements);
  } catch (error) {
    const msg = String((error && error.message) || '');
    if (/division by zero/i.test(msg)) return bad('Khoản phải thu vừa được cập nhật, vui lòng tải lại', 409);
    if (/receivables_paid_range|check constraint/i.test(msg)) return bad('Số tiền vượt quá số còn nợ', 409);
    throw error;
  }
  return accountDetail(env, rec.user_id);
}

async function voidPayment(request, env, receivableId, paymentId, guard) {
  const body = await readBody(request);
  const reason = cleanText(body.reason, 500);
  if (reason.length < 5) return bad('Ghi lý do huỷ khoản thu');
  const [rec, pay] = await Promise.all([
    env.DB.prepare('SELECT * FROM receivables WHERE id = ?').bind(receivableId).first(),
    env.DB.prepare('SELECT * FROM receivable_payments WHERE id = ? AND receivable_id = ?').bind(paymentId, receivableId).first(),
  ]);
  if (!rec || !pay) return bad('Không tìm thấy khoản thu', 404);
  if (pay.voided_at) return bad('Khoản thu này đã huỷ trước đó', 409);
  if (rec.status === 'cancelled') return bad('Khoản phải thu đã huỷ', 409);
  const version = cleanText(body.version, 80);
  if (version !== (rec.last_payment_id || '')) return bad('Khoản phải thu vừa được cập nhật, vui lòng tải lại', 409);
  const now = nowSec();
  const who = whoOf(guard);
  const token = 'void:' + crypto.randomUUID();
  const statements = [
    env.DB.prepare(
      `UPDATE receivables SET paid_amount = paid_amount - ?, status = 'open', last_payment_id = ?, updated_at = ?
       WHERE id = ? AND status IN ('open', 'paid') AND COALESCE(last_payment_id, '') = ?`,
    ).bind(Number(pay.amount), token, now, rec.id, version),
    env.DB.prepare('SELECT 1 / COUNT(*) AS ok FROM receivables WHERE id = ? AND last_payment_id = ?').bind(rec.id, token),
    env.DB.prepare('UPDATE receivable_payments SET voided_at = ?, voided_by = ?, void_reason = ? WHERE id = ? AND voided_at IS NULL')
      .bind(now, who, reason, pay.id),
    env.DB.prepare('SELECT 1 / COUNT(*) AS ok FROM receivable_payments WHERE id = ? AND voided_at = ? AND void_reason = ?').bind(pay.id, now, reason),
  ];
  if (rec.status === 'paid') {
    statements.push(env.DB.prepare(
      "UPDATE orders SET payment_status = 'unpaid', paid_at = NULL, payment_ref = NULL, paid_by = NULL WHERE id = ? AND payment_method = 'credit'",
    ).bind(rec.order_id));
  }
  try {
    await env.DB.batch(statements);
  } catch (error) {
    const msg = String((error && error.message) || '');
    if (/division by zero/i.test(msg)) return bad('Khoản phải thu vừa được cập nhật, vui lòng tải lại', 409);
    if (/receivables_paid_range|check constraint/i.test(msg)) return bad('Không huỷ được khoản thu (số liệu không khớp), vui lòng tải lại', 409);
    throw error;
  }
  return accountDetail(env, rec.user_id);
}

async function reconcile(request, env, userId, guard) {
  const body = await readBody(request);
  const account = await creditAccount(env, userId);
  if (!account) return bad('Khách chưa có chính sách công nợ', 404);
  const now = nowSec();
  await env.DB.prepare(
    `INSERT INTO credit_reconciliations (id, user_id, as_of, credit_limit, outstanding, overdue, open_count, note, confirmed_by, created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?)`,
  ).bind(crypto.randomUUID(), userId, now, account.creditLimit, account.outstanding, account.overdue, account.openCount,
    cleanText(body.note, 1000) || null, whoOf(guard), now).run();
  return accountDetail(env, userId);
}


/** Cấu hình quyền lợi bảo hiểm theo hạn mức (app_settings 'credit_insurance'). */
async function getInsuranceSettings(env) {
  const [config, row] = await Promise.all([
    loadCreditInsurance(env),
    env.DB.prepare("SELECT value, updated_at, updated_by FROM app_settings WHERE key = 'credit_insurance'").first().catch(() => null),
  ]);
  let raw = null;
  try { raw = row && row.value ? JSON.parse(row.value) : null; } catch (_) { raw = null; }
  // enabled lấy từ dữ liệu gốc để admin thấy đúng công tắc (config.enabled còn phụ thuộc dữ liệu đủ).
  return json({
    settings: { ...config, enabled: !!(raw && raw.enabled) },
    updatedAt: row ? Number(row.updated_at || 0) : 0,
    updatedBy: row ? row.updated_by || '' : '',
  }, 200, { 'Cache-Control': 'private, no-store' });
}

async function putInsuranceSettings(request, env, guard) {
  const body = await readBody(request);
  if (!body) return bad('Dữ liệu không hợp lệ');
  const error = validateCreditInsurance(body);
  if (error) return bad(error, 422);
  const config = normalizeCreditInsurance({ ...body, enabled: !!body.enabled });
  const who = (guard && guard.user && guard.user.email) || 'owner';
  await env.DB.prepare(
    `INSERT INTO app_settings (key, value, updated_at, updated_by) VALUES ('credit_insurance', ?, ?, ?)
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = EXCLUDED.updated_at, updated_by = EXCLUDED.updated_by`,
  ).bind(JSON.stringify({ ...config, enabled: !!body.enabled }), nowSec(), who).run();
  return json({ ok: true, settings: { ...config, enabled: !!body.enabled } });
}

export async function handle(request, env, segments, url, guard) {
  const [head, rawId, action, fileId] = segments;
  if (head === 'credit-insurance-settings' && !rawId) {
    if (request.method === 'GET') return getInsuranceSettings(env);
    if (request.method === 'PUT') return putInsuranceSettings(request, env, guard);
    return null;
  }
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
  if (head === 'credit-accounts') {
    if (!id && request.method === 'GET') return accounts(env, url);
    if (id && !action && request.method === 'GET') return accountDetail(env, id);
    if (id && action === 'reconciliations' && request.method === 'POST') return reconcile(request, env, id, guard);
    return null;
  }
  if (head === 'receivables') {
    if (id && action === 'payments' && request.method === 'POST') {
      if (!fileId) return addPayment(request, env, id, guard);
      if (segments[4] === 'void') return voidPayment(request, env, id, cleanText(fileId, 80), guard);
    }
    return null;
  }
  if (head === 'credit-profiles') {
    if (!id && request.method === 'GET') return profiles(env, url);
    if (id && (action === 'suspend' || action === 'resume') && request.method === 'POST') return toggleProfile(request, env, id, action, guard);
  }
  return null;
}

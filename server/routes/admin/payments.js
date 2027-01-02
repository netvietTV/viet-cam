// Admin — Cài đặt → Thanh toán (quyền 'thanh-toan'; tái dùng quyền "Xác nhận thanh toán" sẵn có).
//   GET    /api/admin/bank-accounts                      danh sách tài khoản + danh sách ngân hàng + trạng thái SePay
//   POST   /api/admin/bank-accounts                      thêm tài khoản                         (Quản trị / Quản trị cấp cao)
//   PATCH  /api/admin/bank-accounts/:id                  sửa thông tin                          (Quản trị / Quản trị cấp cao)
//   POST   /api/admin/bank-accounts/:id/default          đặt làm mặc định                       (Quản trị / Quản trị cấp cao)
//   POST   /api/admin/bank-accounts/:id/activate|deactivate  bật / ngừng hoạt động             (Quản trị / Quản trị cấp cao)
//   POST   /api/admin/bank-accounts/reorder              sắp xếp thứ tự hiển thị { ids }        (Quản trị / Quản trị cấp cao)
//   DELETE /api/admin/bank-accounts/:id                  xoá — chỉ khi chưa có đơn / giao dịch nào tham chiếu
//   POST   /api/admin/bank-accounts/:id/sepay            xác nhận đã liên kết trên SePay { linked } (CHỈ Quản trị cấp cao)
//   GET    /api/admin/bank-transactions?status=          giao dịch SePay gửi về
//   POST   /api/admin/bank-transactions/:id/resolve      xử lý giao dịch cần đối soát { action: assign|ignore, orderCode, note }
// Đổi tài khoản nhận tiền là thao tác nhạy cảm (tiền vào đâu): chỉ Quản trị / Quản trị cấp cao, dù vai trò khác
// có quyền ghi 'thanh-toan' (kế toán vẫn xử lý giao dịch). Không có API nào đọc / ghi khoá bí mật SePay.

import { json, bad, cleanText } from '../../lib/http.js';
import { paging } from '../../lib/admin.js';
import { BANKS, bankByCode } from '../../lib/banks.js';
import { sendPaidEmail } from '../../lib/mail.js';
import { formatBankAccount, sepayConfigured } from '../../lib/payments.js';

const NO_STORE = { 'Cache-Control': 'private, no-store' };
const nowSec = () => Math.floor(Date.now() / 1000);
const whoOf = (guard) => (guard && guard.user ? guard.user.email : 'owner');
const roleKeys = (guard) => (guard && Array.isArray(guard.roles) ? guard.roles : []);
const canManageAccounts = (guard) => Boolean(guard && (guard.isSuper || roleKeys(guard).includes('super_admin') || roleKeys(guard).includes('admin')));
const isSuperAdmin = (guard) => Boolean(guard && (guard.isSuper || roleKeys(guard).includes('super_admin')));
const TXN_STATUSES = ['matched', 'review', 'ignored', 'resolved'];

async function readBody(request) {
  try { return await request.json(); } catch (_) { return {}; }
}

function webhookUrl(env, request) {
  const base = env.SITE_URL || new URL(request.url).origin;
  return base + '/api/webhooks/sepay';
}

async function list(request, env, guard) {
  const { results } = await env.DB.prepare('SELECT * FROM bank_accounts ORDER BY display_order ASC, created_at ASC').all();
  const usage = await env.DB.prepare(
    `SELECT a.id, (SELECT COUNT(*) FROM orders o WHERE o.pay_account_id = a.id) AS orders,
            (SELECT COUNT(*) FROM bank_transactions t WHERE t.bank_account_id = a.id) AS txns
     FROM bank_accounts a`,
  ).all();
  const used = new Map((usage.results || []).map((r) => [r.id, { orders: Number(r.orders), txns: Number(r.txns) }]));
  const review = await env.DB.prepare("SELECT COUNT(*) AS n FROM bank_transactions WHERE status = 'review'").first();
  return json({
    accounts: (results || []).map((r) => ({ ...formatBankAccount(r), usage: used.get(r.id) || { orders: 0, txns: 0 } })),
    banks: BANKS.map((b) => ({ code: b.code, shortName: b.shortName, name: b.name })),
    sepay: {
      // Chỉ cho biết ĐÃ cấu hình hay chưa — không bao giờ trả khoá.
      configured: sepayConfigured(env),
      webhookUrl: webhookUrl(env, request),
      authMethod: 'API Key (header Authorization: Apikey …)',
      envName: 'SEPAY_WEBHOOK_API_KEY',
    },
    reviewCount: Number((review && review.n) || 0),
    canManageAccounts: canManageAccounts(guard),
    canManageSepay: isSuperAdmin(guard),
  }, 200, NO_STORE);
}

function parseAccount(body, { partial = false } = {}) {
  const out = {};
  if (!partial || body.bankCode !== undefined) {
    const bank = bankByCode(cleanText(body.bankCode, 20));
    if (!bank) return { error: 'Chọn ngân hàng trong danh sách' };
    out.bank = bank;
  }
  if (!partial || body.accountNumber !== undefined) {
    const number = String(body.accountNumber || '').replace(/[\s.-]/g, '');
    if (!/^[0-9A-Za-z]{6,19}$/.test(number)) return { error: 'Số tài khoản gồm 6–19 chữ số (không dấu cách)' };
    out.accountNumber = number.toUpperCase();
  }
  if (!partial || body.accountHolder !== undefined) {
    // Tên chủ tài khoản: viết hoa không dấu như trên ngân hàng (VietQR / đối soát dùng dạng này).
    const holder = cleanText(body.accountHolder, 80).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D')
      .toUpperCase().replace(/[^A-Z0-9 .,&-]/g, '').replace(/\s+/g, ' ').trim();
    if (holder.length < 3) return { error: 'Nhập tên chủ tài khoản (như trên ngân hàng)' };
    out.accountHolder = holder;
  }
  if (!partial || body.branch !== undefined) out.branch = cleanText(body.branch, 120);
  if (body.displayOrder !== undefined) {
    const n = Number(body.displayOrder);
    if (!Number.isInteger(n) || n < 0 || n > 9999) return { error: 'Thứ tự hiển thị từ 0 đến 9999' };
    out.displayOrder = n;
  }
  return { values: out };
}

const forbidden = () => bad('Chỉ Quản trị hệ thống / Quản trị cấp cao được thay đổi tài khoản nhận tiền', 403);

async function create(request, env, guard) {
  if (!canManageAccounts(guard)) return forbidden();
  const body = await readBody(request);
  const parsed = parseAccount(body);
  if (parsed.error) return bad(parsed.error);
  const v = parsed.values;
  const now = nowSec();
  const id = crypto.randomUUID();
  const who = whoOf(guard);
  const count = await env.DB.prepare('SELECT COUNT(*) AS n, COALESCE(MAX(display_order), -1) AS maxo, SUM(is_default) AS defs FROM bank_accounts').first();
  // Tài khoản đầu tiên tự làm mặc định để khách có thông tin chuyển khoản ngay.
  const makeDefault = body.isDefault === true || !Number(count && count.defs);
  const order = v.displayOrder !== undefined ? v.displayOrder : Number((count && count.maxo) ?? -1) + 1;
  try {
    await env.DB.batch([
      ...(makeDefault ? [env.DB.prepare('UPDATE bank_accounts SET is_default = 0, updated_at = ?, updated_by = ? WHERE is_default = 1').bind(now, who)] : []),
      env.DB.prepare(
        `INSERT INTO bank_accounts (id, bank_code, bank_bin, bank_name, bank_full_name, account_number, account_holder, branch, is_active,
           is_default, display_order, sepay_linked, created_by, updated_by, created_at, updated_at)
         VALUES (?,?,?,?,?,?,?,?,1,?,?,0,?,?,?,?)`,
      ).bind(id, v.bank.code, v.bank.bin, v.bank.shortName, v.bank.name, v.accountNumber, v.accountHolder, v.branch || null,
        makeDefault ? 1 : 0, order, who, who, now, now),
    ]);
  } catch (error) {
    if (/bank_accounts_unique_number|duplicate key/i.test(String(error && error.message))) return bad('Tài khoản này đã có trong danh sách', 409);
    throw error;
  }
  return list(request, env, guard);
}

async function load(env, id) {
  return env.DB.prepare('SELECT * FROM bank_accounts WHERE id = ?').bind(id).first();
}

async function update(request, env, id, guard) {
  if (!canManageAccounts(guard)) return forbidden();
  const row = await load(env, id);
  if (!row) return bad('Không tìm thấy tài khoản', 404);
  const body = await readBody(request);
  const parsed = parseAccount(body, { partial: true });
  if (parsed.error) return bad(parsed.error);
  const v = parsed.values;
  const bank = v.bank || bankByCode(row.bank_code) || { code: row.bank_code, bin: row.bank_bin, shortName: row.bank_name, name: row.bank_full_name };
  const number = v.accountNumber !== undefined ? v.accountNumber : row.account_number;
  // Đổi ngân hàng / số tài khoản = tài khoản khác → phải xác nhận lại liên kết SePay.
  const identityChanged = bank.code !== row.bank_code || number !== row.account_number;
  try {
    await env.DB.prepare(
      `UPDATE bank_accounts SET bank_code = ?, bank_bin = ?, bank_name = ?, bank_full_name = ?, account_number = ?, account_holder = ?, branch = ?,
         display_order = ?, sepay_linked = CASE WHEN ? = 1 THEN 0 ELSE sepay_linked END,
         sepay_linked_by = CASE WHEN ? = 1 THEN NULL ELSE sepay_linked_by END, sepay_linked_at = CASE WHEN ? = 1 THEN NULL ELSE sepay_linked_at END,
         updated_by = ?, updated_at = ? WHERE id = ?`,
    ).bind(bank.code, bank.bin, bank.shortName, bank.name || null, number,
      v.accountHolder !== undefined ? v.accountHolder : row.account_holder,
      v.branch !== undefined ? (v.branch || null) : row.branch,
      v.displayOrder !== undefined ? v.displayOrder : Number(row.display_order),
      identityChanged ? 1 : 0, identityChanged ? 1 : 0, identityChanged ? 1 : 0, whoOf(guard), nowSec(), id).run();
  } catch (error) {
    if (/bank_accounts_unique_number|duplicate key/i.test(String(error && error.message))) return bad('Tài khoản này đã có trong danh sách', 409);
    throw error;
  }
  return list(request, env, guard);
}

async function setDefault(request, env, id, guard) {
  if (!canManageAccounts(guard)) return forbidden();
  const row = await load(env, id);
  if (!row) return bad('Không tìm thấy tài khoản', 404);
  if (Number(row.is_active) !== 1) return bad('Bật hoạt động cho tài khoản trước khi đặt làm mặc định', 409);
  const now = nowSec();
  const who = whoOf(guard);
  await env.DB.batch([
    env.DB.prepare('UPDATE bank_accounts SET is_default = 0, updated_at = ?, updated_by = ? WHERE is_default = 1 AND id <> ?').bind(now, who, id),
    env.DB.prepare('UPDATE bank_accounts SET is_default = 1, updated_at = ?, updated_by = ? WHERE id = ? AND is_active = 1').bind(now, who, id),
  ]);
  return list(request, env, guard);
}

async function setActive(request, env, id, active, guard) {
  if (!canManageAccounts(guard)) return forbidden();
  const row = await load(env, id);
  if (!row) return bad('Không tìm thấy tài khoản', 404);
  const now = nowSec();
  const who = whoOf(guard);
  if (active) {
    await env.DB.prepare('UPDATE bank_accounts SET is_active = 1, updated_at = ?, updated_by = ? WHERE id = ?').bind(now, who, id).run();
  } else {
    // Ngừng hoạt động tài khoản mặc định → chuyển mặc định sang tài khoản hoạt động kế tiếp (nếu có).
    const next = Number(row.is_default) === 1
      ? await env.DB.prepare('SELECT id FROM bank_accounts WHERE is_active = 1 AND id <> ? ORDER BY display_order, created_at LIMIT 1').bind(id).first()
      : null;
    await env.DB.batch([
      env.DB.prepare('UPDATE bank_accounts SET is_active = 0, is_default = 0, updated_at = ?, updated_by = ? WHERE id = ?').bind(now, who, id),
      ...(next ? [env.DB.prepare('UPDATE bank_accounts SET is_default = 1, updated_at = ?, updated_by = ? WHERE id = ? AND is_active = 1').bind(now, who, next.id)] : []),
    ]);
  }
  return list(request, env, guard);
}

async function reorder(request, env, guard) {
  if (!canManageAccounts(guard)) return forbidden();
  const body = await readBody(request);
  const ids = (Array.isArray(body.ids) ? body.ids : []).map((x) => cleanText(x, 80)).filter(Boolean).slice(0, 100);
  if (!ids.length) return bad('Thiếu danh sách tài khoản');
  const now = nowSec();
  await env.DB.batch(ids.map((id, index) => env.DB.prepare('UPDATE bank_accounts SET display_order = ?, updated_at = ? WHERE id = ?').bind(index, now, id)));
  return list(request, env, guard);
}

async function remove(request, env, id, guard) {
  if (!canManageAccounts(guard)) return forbidden();
  const row = await load(env, id);
  if (!row) return bad('Không tìm thấy tài khoản', 404);
  const refs = await env.DB.prepare(
    `SELECT (SELECT COUNT(*) FROM orders WHERE pay_account_id = ?) AS orders, (SELECT COUNT(*) FROM bank_transactions WHERE bank_account_id = ?) AS txns`,
  ).bind(id, id).first();
  if (Number(refs.orders) > 0 || Number(refs.txns) > 0) {
    return bad('Tài khoản đã được dùng cho ' + Number(refs.orders) + ' đơn hàng / ' + Number(refs.txns) + ' giao dịch — không xoá được để giữ lịch sử. Hãy chuyển sang ngừng hoạt động.', 409);
  }
  // Xoá có điều kiện "không tham chiếu" ngay trong câu lệnh (tránh đơn mới vừa chụp tài khoản này).
  const result = await env.DB.prepare(
    `DELETE FROM bank_accounts WHERE id = ? AND NOT EXISTS (SELECT 1 FROM orders WHERE pay_account_id = ?)
       AND NOT EXISTS (SELECT 1 FROM bank_transactions WHERE bank_account_id = ?)`,
  ).bind(id, id, id).run();
  if (!result.meta || !result.meta.changes) return bad('Tài khoản vừa được dùng cho đơn hàng — hãy chuyển sang ngừng hoạt động.', 409);
  // Xoá tài khoản mặc định → chọn mặc định mới (nếu còn tài khoản hoạt động).
  if (Number(row.is_default) === 1) {
    const next = await env.DB.prepare('SELECT id FROM bank_accounts WHERE is_active = 1 ORDER BY display_order, created_at LIMIT 1').first();
    if (next) await env.DB.prepare('UPDATE bank_accounts SET is_default = 1, updated_at = ? WHERE id = ? AND NOT EXISTS (SELECT 1 FROM bank_accounts WHERE is_default = 1)').bind(nowSec(), next.id).run();
  }
  return list(request, env, guard);
}

async function sepayLink(request, env, id, guard) {
  if (!isSuperAdmin(guard)) return bad('Chỉ Quản trị cấp cao được cấu hình tích hợp SePay', 403);
  const row = await load(env, id);
  if (!row) return bad('Không tìm thấy tài khoản', 404);
  const body = await readBody(request);
  const linked = body.linked === true;
  if (linked && body.confirm !== true) return bad('Xác nhận đã thêm tài khoản và tạo webhook trên SePay Dashboard');
  const now = nowSec();
  await env.DB.prepare(
    'UPDATE bank_accounts SET sepay_linked = ?, sepay_linked_by = ?, sepay_linked_at = ?, updated_by = ?, updated_at = ? WHERE id = ?',
  ).bind(linked ? 1 : 0, linked ? whoOf(guard) : null, linked ? now : null, whoOf(guard), now, id).run();
  return list(request, env, guard);
}

function formatTxn(r) {
  return {
    id: r.id, providerTxnId: r.provider_txn_id, gateway: r.gateway || '', accountNumber: r.account_number || '', subAccount: r.sub_account || '',
    accountHolder: r.account_holder || '', bankName: r.bank_name || '', transferType: r.transfer_type, amount: Number(r.amount),
    content: r.content || '', referenceCode: r.reference_code || '', transactionAt: r.transaction_at === null ? null : Number(r.transaction_at),
    orderCode: r.order_code || '', status: r.status, reason: r.reason || '', resolvedBy: r.resolved_by || '',
    resolvedAt: r.resolved_at === null || r.resolved_at === undefined ? null : Number(r.resolved_at), resolveNote: r.resolve_note || '',
    createdAt: Number(r.created_at),
  };
}

async function transactions(env, url) {
  const { page, pageSize, offset } = paging(url, 30);
  const status = cleanText(url.searchParams.get('status'), 12);
  const where = TXN_STATUSES.includes(status) ? 'status = ?' : '1 = 1';
  const binds = TXN_STATUSES.includes(status) ? [status] : [];
  const [rows, totalRow, counts] = await Promise.all([
    env.DB.prepare(`SELECT * FROM bank_transactions WHERE ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`).bind(...binds, pageSize, offset).all(),
    env.DB.prepare(`SELECT COUNT(*) AS n FROM bank_transactions WHERE ${where}`).bind(...binds).first(),
    env.DB.prepare('SELECT status, COUNT(*) AS n FROM bank_transactions GROUP BY status').all(),
  ]);
  const total = Number((totalRow && totalRow.n) || 0);
  const byStatus = {};
  for (const r of counts.results || []) byStatus[r.status] = Number(r.n);
  return json({
    transactions: (rows.results || []).map(formatTxn),
    counts: byStatus,
    total,
    page,
    hasMore: offset + (rows.results || []).length < total,
  }, 200, NO_STORE);
}

async function resolve(request, env, id, guard) {
  const body = await readBody(request);
  const action = cleanText(body.action, 10);
  const note = cleanText(body.note, 500);
  if (note.length < 5) return bad('Ghi chú lý do xử lý (tối thiểu 5 ký tự)');
  const txn = await env.DB.prepare('SELECT * FROM bank_transactions WHERE id = ?').bind(id).first();
  if (!txn) return bad('Không tìm thấy giao dịch', 404);
  if (txn.status !== 'review') return bad('Giao dịch không ở trạng thái cần xử lý', 409);
  const now = nowSec();
  const who = whoOf(guard);
  if (action === 'ignore') {
    const r = await env.DB.prepare(
      "UPDATE bank_transactions SET status = 'resolved', resolved_by = ?, resolved_at = ?, resolve_note = ? WHERE id = ? AND status = 'review'",
    ).bind(who, now, 'Không gắn đơn: ' + note, id).run();
    if (!r.meta || !r.meta.changes) return bad('Giao dịch vừa được xử lý', 409);
    return json({ ok: true });
  }
  if (action !== 'assign') return bad('Hành động không hợp lệ');
  if (txn.transfer_type !== 'in') return bad('Chỉ gắn đơn cho giao dịch tiền vào', 409);
  const code = cleanText(body.orderCode, 20).toUpperCase();
  const order = await env.DB.prepare('SELECT id, code, total, status, payment_method, payment_status FROM orders WHERE code = ?').bind(code).first();
  if (!order) return bad('Không tìm thấy đơn hàng ' + code, 404);
  if (order.status === 'cancelled') return bad('Đơn đã huỷ', 409);
  if (order.payment_method === 'credit') return bad('Đơn công nợ — ghi nhận khoản thu ở phân hệ Công nợ', 409);
  if ((order.payment_status || 'unpaid') !== 'unpaid') return bad('Đơn đã được ghi nhận thanh toán', 409);
  try {
    await env.DB.batch([
      env.DB.prepare(
        `UPDATE bank_transactions SET status = 'resolved', order_id = ?, order_code = ?, payment_code = COALESCE(payment_code, ?),
           resolved_by = ?, resolved_at = ?, resolve_note = ? WHERE id = ? AND status = 'review'`,
      ).bind(order.id, order.code, order.code, who, now, 'Gắn đơn ' + order.code + ': ' + note, id),
      env.DB.prepare("SELECT 1 / COUNT(*) AS ok FROM bank_transactions WHERE id = ? AND status = 'resolved' AND resolved_at = ?").bind(id, now),
      env.DB.prepare(
        `UPDATE orders SET payment_status = 'paid', paid_at = ?, payment_ref = ?, paid_by = ?, paid_txn_id = ?
         WHERE id = ? AND payment_status = 'unpaid' AND status <> 'cancelled'`,
      ).bind(txn.transaction_at || now, txn.reference_code || ('SePay #' + txn.provider_txn_id), who, txn.id, order.id),
      env.DB.prepare('SELECT 1 / COUNT(*) AS ok FROM orders WHERE id = ? AND paid_txn_id = ?').bind(order.id, txn.id),
    ]);
  } catch (error) {
    if (/division by zero/i.test(String(error && error.message))) return bad('Giao dịch hoặc đơn hàng vừa thay đổi, vui lòng tải lại', 409);
    throw error;
  }
  await sendPaidEmail(env, order.id, { amount: txn.amount, paidAt: txn.transaction_at || now, origin: new URL(request.url).origin });
  return json({ ok: true, orderCode: order.code, amountMatches: Number(order.total) === Number(txn.amount) });
}

export async function handle(request, env, segments, url, guard) {
  const [head, rawId, action] = segments;
  const id = cleanText(rawId, 80);
  if (head === 'bank-accounts') {
    if (!id && request.method === 'GET') return list(request, env, guard);
    if (!id && request.method === 'POST') return create(request, env, guard);
    if (id === 'reorder' && request.method === 'POST') return reorder(request, env, guard);
    if (id && !action && request.method === 'PATCH') return update(request, env, id, guard);
    if (id && !action && request.method === 'DELETE') return remove(request, env, id, guard);
    if (id && request.method === 'POST') {
      if (action === 'default') return setDefault(request, env, id, guard);
      if (action === 'activate') return setActive(request, env, id, true, guard);
      if (action === 'deactivate') return setActive(request, env, id, false, guard);
      if (action === 'sepay') return sepayLink(request, env, id, guard);
    }
    return null;
  }
  if (head === 'bank-transactions') {
    if (!id && request.method === 'GET') return transactions(env, url);
    if (id && action === 'resolve' && request.method === 'POST') return resolve(request, env, id, guard);
  }
  return null;
}

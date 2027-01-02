// Webhook SePay — POST /api/webhooks/sepay
// Cấu hình trên SePay Dashboard: định dạng JSON, chứng thực "API Key" (SePay gửi header
// "Authorization: Apikey <khoá>"), khoá đặt trong biến môi trường SEPAY_WEBHOOK_API_KEY.
//
// Quy trình (mỗi bước không đạt → ghi giao dịch ở trạng thái "cần xử lý" để kế toán đối soát tay,
// KHÔNG tự đánh dấu đơn đã thanh toán):
//  1. Xác thực khoá (so sánh thời gian hằng). Sai → 401, không ghi gì.
//  2. Giao dịch tiền ra (transferType ≠ "in") → ghi "bỏ qua".
//  3. Tài khoản nhận (accountNumber / subAccount) phải là tài khoản của Việt Cam đã được Super Admin
//     xác nhận liên kết SePay.
//  4. Mã thanh toán = mã đơn hàng (VCxxxxxxxx) trong trường code hoặc nội dung chuyển khoản.
//  5. Đơn chuyển khoản, chưa huỷ, chưa thanh toán; số tiền đúng bằng tổng đơn.
//  6. Mã giao dịch SePay (id) là duy nhất → gửi lại / gửi trùng chỉ xử lý một lần.
// Trả {"success": true} cho mọi giao dịch đã ghi nhận (kể cả trùng / cần xử lý) để SePay không gửi lại.

import { cleanText } from '../lib/http.js';
import { sendPaidEmail } from '../lib/mail.js';
import { notify, vnd } from '../lib/notify.js';
import { sepayConfigured } from '../lib/payments.js';

const ok = (extra = {}) => new Response(JSON.stringify({ success: true, ...extra }), { status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8' } });
const fail = (status, message) => new Response(JSON.stringify({ success: false, message }), { status, headers: { 'Content-Type': 'application/json; charset=utf-8' } });

const ORDER_CODE_RE = /VC[A-Z0-9]{8}/g;

/** So sánh chuỗi không lộ thời gian (tránh dò khoá theo độ trễ phản hồi). */
function safeEqual(a, b) {
  const x = new TextEncoder().encode(String(a));
  const y = new TextEncoder().encode(String(b));
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i += 1) diff |= (x[i] || 0) ^ (y[i] || 0);
  return diff === 0;
}

function authorized(request, env) {
  const header = String(request.headers.get('authorization') || '').trim();
  const m = /^apikey\s+(.+)$/i.exec(header);
  return Boolean(m) && safeEqual(m[1].trim(), env.SEPAY_WEBHOOK_API_KEY);
}

const digitsOnly = (v) => String(v === null || v === undefined ? '' : v).replace(/[^0-9A-Za-z]/g, '');

/** "YYYY-MM-DD HH:MM:SS" giờ Việt Nam → giây (UTC). */
function parseVnTime(text) {
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})$/.exec(String(text || '').trim());
  if (!m) return null;
  return Math.floor(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) / 1000) - 7 * 3600;
}

function candidateCodes(code, content) {
  const out = [];
  const add = (text) => { for (const hit of String(text || '').toUpperCase().replace(/[^A-Z0-9]/g, ' ').match(ORDER_CODE_RE) || []) if (!out.includes(hit)) out.push(hit); };
  add(code);
  add(String(content || '').toUpperCase().replace(/\s+/g, ' '));
  // Ngân hàng đôi khi ghép liền mã với chữ khác ("VCLJ27XU78CHUYEN") — thử thêm bản đã bỏ khoảng trắng.
  add(String(content || '').toUpperCase().replace(/[^A-Z0-9]/g, ''));
  return out.slice(0, 10);
}

async function sepay(request, env) {
  if (!sepayConfigured(env)) return fail(503, 'Webhook chưa được cấu hình');
  if (!authorized(request, env)) return fail(401, 'Unauthorized');

  let body;
  try { body = await request.json(); } catch (_) { return fail(400, 'Dữ liệu không hợp lệ (cần JSON)'); }
  if (!body || typeof body !== 'object') return fail(400, 'Dữ liệu không hợp lệ');

  const providerTxnId = cleanText(String(body.id === undefined || body.id === null ? '' : body.id), 64);
  if (!providerTxnId) return fail(400, 'Thiếu mã giao dịch');
  const amount = Number(body.transferAmount);
  const transferType = cleanText(body.transferType, 10).toLowerCase() || 'unknown';
  const accountNumber = digitsOnly(body.accountNumber).slice(0, 40);
  const subAccount = digitsOnly(body.subAccount).slice(0, 40);
  const content = cleanText(body.content, 500);
  const now = Math.floor(Date.now() / 1000);
  const base = {
    id: crypto.randomUUID(),
    providerTxnId,
    gateway: cleanText(body.gateway, 80),
    accountNumber,
    subAccount,
    transferType,
    amount: Number.isFinite(amount) ? Math.round(amount) : 0,
    content,
    referenceCode: cleanText(body.referenceCode, 80),
    transactionAt: parseVnTime(body.transactionDate) || now,
    raw: JSON.stringify(body).slice(0, 4000),
  };

  // Đã xử lý mã giao dịch này → trả thành công, không làm gì thêm.
  const seen = await env.DB.prepare("SELECT status FROM bank_transactions WHERE provider = 'sepay' AND provider_txn_id = ?").bind(providerTxnId).first();
  if (seen) return ok({ duplicate: true });

  const record = async (status, reason, extra = {}) => {
    const row = { ...base, ...extra };
    const result = await env.DB.prepare(
      `INSERT INTO bank_transactions (id, provider, provider_txn_id, bank_account_id, gateway, account_number, sub_account, account_holder,
         bank_name, transfer_type, amount, content, reference_code, transaction_at, payment_code, order_id, order_code, status, reason, raw, created_at)
       VALUES (?,'sepay',?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
       ON CONFLICT (provider, provider_txn_id) DO NOTHING`,
    ).bind(row.id, row.providerTxnId, row.bankAccountId || null, row.gateway || null, row.accountNumber || null, row.subAccount || null,
      row.accountHolder || null, row.bankName || null, row.transferType, row.amount, row.content || null, row.referenceCode || null,
      row.transactionAt, row.paymentCode || null, row.orderId || null, row.orderCode || null, status, reason || null, row.raw, now).run();
    if (status === 'review' && result.meta && result.meta.changes) {
      await notify(env, {
        type: 'payment.review', module: 'thanh-toan', ref: row.id, link: '/admin/thanh-toan',
        title: 'Tiền về cần xử lý: ' + vnd(row.amount), body: reason + (row.orderCode ? ' · đơn ' + row.orderCode : ''),
      });
    }
    return ok({ status, duplicate: !(result.meta && result.meta.changes) });
  };

  if (transferType !== 'in') return record('ignored', 'Giao dịch tiền ra');
  if (!(base.amount > 0)) return record('review', 'Số tiền không hợp lệ');

  // Tài khoản nhận tiền: khớp số tài khoản (hoặc tài khoản ảo) với tài khoản Việt Cam đã khai báo.
  const numbers = [accountNumber, subAccount].filter(Boolean);
  const account = numbers.length
    ? await env.DB.prepare(
      `SELECT * FROM bank_accounts WHERE account_number IN (${numbers.map(() => '?').join(',')}) ORDER BY sepay_linked DESC, is_active DESC LIMIT 1`,
    ).bind(...numbers).first()
    : null;
  const accountExtra = account
    ? { bankAccountId: account.id, accountHolder: account.account_holder, bankName: account.bank_name }
    : {};
  if (!account) return record('review', 'Tài khoản nhận tiền không có trong danh sách tài khoản của Việt Cam');
  if (Number(account.sepay_linked) !== 1) return record('review', 'Tài khoản nhận tiền chưa được xác nhận liên kết SePay', accountExtra);

  // Mã thanh toán: mã đơn hàng.
  const codes = candidateCodes(body.code, content);
  let order = null;
  if (codes.length) {
    const { results } = await env.DB.prepare(
      `SELECT id, code, total, status, payment_method, payment_status FROM orders WHERE code IN (${codes.map(() => '?').join(',')})`,
    ).bind(...codes).all();
    // Nhiều mã trùng khớp (hiếm): ưu tiên đơn chuyển khoản còn chờ thanh toán.
    const rank = (o) => (o.payment_method === 'bank' ? 0 : 2) + ((o.payment_status || 'unpaid') === 'unpaid' && o.status !== 'cancelled' ? 0 : 1);
    order = (results || []).sort((x, y) => rank(x) - rank(y))[0] || null;
  }
  if (!order) return record('review', codes.length ? 'Không tìm thấy đơn hàng theo mã thanh toán' : 'Nội dung chuyển khoản không có mã thanh toán', accountExtra);
  const orderExtra = { ...accountExtra, paymentCode: order.code, orderId: order.id, orderCode: order.code };
  if (order.status === 'cancelled') return record('review', 'Đơn hàng đã huỷ', orderExtra);
  if ((order.payment_status || 'unpaid') !== 'unpaid') return record('review', 'Đơn hàng đã được ghi nhận thanh toán trước đó', orderExtra);
  if (order.payment_method !== 'bank') {
    return record('review', order.payment_method === 'credit' ? 'Đơn mua công nợ — ghi nhận ở phân hệ Công nợ' : 'Đơn không chọn thanh toán chuyển khoản', orderExtra);
  }
  if (base.amount !== Number(order.total)) {
    return record('review', 'Số tiền ' + base.amount.toLocaleString('vi-VN') + ' ₫ khác tổng đơn ' + Number(order.total).toLocaleString('vi-VN') + ' ₫', orderExtra);
  }

  // Khớp: ghi giao dịch + đánh dấu đơn đã thanh toán trong MỘT giao dịch. Hai lần gửi cùng lúc: lần sau vướng
  // ràng buộc duy nhất (provider, provider_txn_id) hoặc điều kiện payment_status = 'unpaid' → huỷ cả lô.
  try {
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO bank_transactions (id, provider, provider_txn_id, bank_account_id, gateway, account_number, sub_account, account_holder,
           bank_name, transfer_type, amount, content, reference_code, transaction_at, payment_code, order_id, order_code, status, reason, raw, created_at)
         VALUES (?,'sepay',?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'matched',NULL,?,?)`,
      ).bind(base.id, providerTxnId, account.id, base.gateway || null, accountNumber || null, subAccount || null, account.account_holder,
        account.bank_name, transferType, base.amount, content || null, base.referenceCode || null, base.transactionAt, order.code, order.id,
        order.code, base.raw, now),
      env.DB.prepare(
        `UPDATE orders SET payment_status = 'paid', paid_at = ?, payment_ref = ?, paid_by = 'SePay', paid_txn_id = ?
         WHERE id = ? AND payment_status = 'unpaid' AND status <> 'cancelled'`,
      ).bind(base.transactionAt, base.referenceCode || ('SePay #' + providerTxnId), base.id, order.id),
      env.DB.prepare('SELECT 1 / COUNT(*) AS ok FROM orders WHERE id = ? AND paid_txn_id = ?').bind(order.id, base.id),
    ]);
  } catch (error) {
    const msg = String((error && error.message) || '');
    if (/duplicate key|unique/i.test(msg)) return ok({ duplicate: true });
    if (/division by zero/i.test(msg)) return record('review', 'Đơn hàng vừa được ghi nhận thanh toán bởi giao dịch khác', orderExtra);
    throw error;
  }
  await notify(env, {
    type: 'order.paid', module: 'don-hang', ref: order.code, link: '/admin/don-hang',
    title: 'Đã nhận thanh toán đơn ' + order.code, body: vnd(base.amount) + ' · chuyển khoản qua SePay',
  });
  await sendPaidEmail(env, order.id, { amount: base.amount, paidAt: base.transactionAt, origin: new URL(request.url).origin });
  return ok({ status: 'matched', order: order.code });
}

export async function handle(request, env, segments) {
  if (segments[0] !== 'webhooks') return null;
  if (segments[1] === 'sepay' && !segments[2]) {
    if (request.method !== 'POST') return fail(405, 'Method Not Allowed');
    return sepay(request, env);
  }
  return null;
}

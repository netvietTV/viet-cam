// Admin — đơn hàng, khách hàng, vận chuyển.

import { json, bad, cleanText, clampInt, cacheDel } from '../../lib/http.js';
import { paging, searchTerm, nowSeconds, CACHE_KEYS } from '../../lib/admin.js';
import { STATUSES, ORDER_TYPES } from '../orders.js';
import { activeProgram, activateOrderPolicies, issueForProgram } from '../../lib/insurance.js';
import { DAY_SECONDS } from '../../lib/credit.js';
import { paidOrder, awaitingOrder } from '../../lib/revenue.js';
import { can } from '../../lib/roles.js';
import { CANCELLED_BY_CUSTOMER, cancelOrder } from '../../lib/order-cancel.js';
import { sepayConfigured } from '../../lib/payments.js';
import { adminRefund, approveStatements, handedOver, latestRefund, openRefund, refundsFor } from '../../lib/refunds.js';
import { sendRefundEmail } from '../../lib/mail.js';
import { notify, vnd } from '../../lib/notify.js';
import { cleanLookupUrl, invoiceOf, invoicesFor } from '../../lib/invoice.js';

const PAYMENT_STATUSES = ['unpaid', 'paid', 'refunded'];

/**
 * Kế toán xác nhận thanh toán — tách khỏi trạng thái giao hàng: đơn COD "hoàn thành" chưa chắc
 * tiền đã về, đơn chuyển khoản có thể đã thu trước khi giao. Lưu người xác nhận + mã giao dịch.
 */
async function updatePayment(request, env, code, guard) {
  let body;
  try { body = await request.json(); } catch (_) { return bad('Dữ liệu không hợp lệ'); }
  const status = cleanText(body.status, 12);
  if (!PAYMENT_STATUSES.includes(status)) return bad('Trạng thái thanh toán không hợp lệ');
  const ref = cleanText(body.ref, 80);

  const order = await env.DB.prepare('SELECT id, code, status, payment_status, payment_method FROM orders WHERE code = ?').bind(code).first();
  if (!order) return bad('Đơn hàng không tồn tại', 404);
  // Đơn công nợ: trạng thái thanh toán đi theo khoản phải thu (ghi nhận tiền ở phân hệ Công nợ).
  if (order.payment_method === 'credit') return bad('Đơn mua công nợ — ghi nhận thanh toán tại phân hệ Công nợ (Công nợ phải thu).', 409);
  if (status === 'paid' && order.status === 'cancelled') return bad('Đơn đã huỷ — không xác nhận thu tiền. Nếu khách đã trả, chọn "Đã hoàn tiền" sau khi hoàn.', 409);
  if (status === 'refunded' && order.payment_status !== 'paid') return bad('Chỉ hoàn tiền được cho đơn đã thanh toán', 409);

  const who = guard && guard.user ? guard.user.email : 'owner';
  const now = nowSeconds();
  const update = env.DB.prepare(
    'UPDATE orders SET payment_status = ?, paid_at = ?, payment_ref = ?, paid_by = ? WHERE code = ?',
  ).bind(
    status,
    status === 'unpaid' ? null : now,
    status === 'unpaid' ? null : ref || null,
    status === 'unpaid' ? null : who,
    code,
  );
  const refund = await latestRefund(env, order.id);
  if (refund && refund.status === 'pending') return bad('Khách đang yêu cầu huỷ và hoàn tiền đơn này. Hãy duyệt hoặc từ chối yêu cầu trước.', 409);
  if (refund && refund.status === 'refunded') return bad('Đơn này đã hoàn tiền cho khách nên không đổi lại được.', 409);
  if (refund && refund.status === 'approved') {
    if (status !== 'refunded') return bad('Đơn này đã duyệt hoàn tiền. Chỉ còn bước ghi nhận đã chuyển tiền cho khách.', 409);
    if (!ref) return bad('Vui lòng nhập mã giao dịch chuyển tiền hoàn');
    // Đơn + yêu cầu hoàn tiền đổi cùng lúc; hai người bấm cùng lúc thì chỉ một người thành công.
    try {
      await env.DB.batch([
        env.DB.prepare("SELECT 1 / COUNT(*) AS ok FROM (SELECT id FROM refund_requests WHERE id = ? AND status = 'approved' FOR UPDATE) r").bind(refund.id),
        update,
        env.DB.prepare("UPDATE refund_requests SET status = 'refunded', refunded_at = ?, refunded_by = ?, refund_ref = ?, updated_at = ? WHERE id = ?")
          .bind(now, who, ref, now, refund.id),
      ]);
    } catch (error) {
      if (/division by zero/i.test(String((error && error.message) || ''))) return bad('Yêu cầu vừa được người khác xử lý, vui lòng tải lại', 409);
      throw error;
    }
    await sendRefundEmail(env, 'refunded', { ...refund, refund_ref: ref }, new URL(request.url).origin);
    return json({ ok: true, paymentStatus: status });
  }
  await update.run();
  return json({ ok: true, paymentStatus: status });
}

const seesBank = (guard) => !guard || !guard.user || can(guard.permissions, 'thanh-toan', 'r');

/** Chi tiết yêu cầu hoàn tiền. Số tài khoản đầy đủ + QR chuyển tiền chỉ trả cho vai trò có quyền Thanh toán. */
async function refundDetail(env, code, guard) {
  const order = await env.DB.prepare('SELECT id FROM orders WHERE code = ?').bind(code).first();
  const row = order && (await latestRefund(env, order.id));
  if (!row) return bad('Đơn này không có yêu cầu hoàn tiền', 404);
  return json({ refund: adminRefund(row, seesBank(guard)) }, 200, { 'Cache-Control': 'private, no-store' });
}

/** Duyệt (huỷ đơn + nhập lại kho, chuyển sang chờ kế toán hoàn tiền) hoặc từ chối yêu cầu. */
async function decideRefund(request, env, code, action, guard) {
  let body;
  try { body = await request.json(); } catch (_) { body = {}; }
  const note = cleanText(body && body.note, 300);
  if (action === 'reject' && note.length < 5) return bad('Vui lòng ghi lý do từ chối để báo cho khách');
  const order = await env.DB.prepare(
    'SELECT id, code, name, total, status, voucher_code, payment_method, payment_status FROM orders WHERE code = ?',
  ).bind(code).first();
  if (!order) return bad('Đơn hàng không tồn tại', 404);
  const row = await openRefund(env, order.id);
  if (!row || row.status !== 'pending') return bad('Yêu cầu đã được xử lý hoặc khách đã rút lại. Vui lòng tải lại.', 409);
  const who = guard && guard.user ? guard.user.email : 'owner';
  const now = nowSeconds();
  const origin = new URL(request.url).origin;

  if (action === 'reject') {
    const result = await env.DB.prepare(
      "UPDATE refund_requests SET status = 'rejected', decided_at = ?, decided_by = ?, decision_note = ?, updated_at = ? WHERE id = ? AND status = 'pending'",
    ).bind(now, who, note, now, row.id).run();
    if (!result.meta || !result.meta.changes) return bad('Yêu cầu vừa được xử lý, vui lòng tải lại', 409);
    await sendRefundEmail(env, 'rejected', { ...row, decision_note: note }, origin);
    return json({ refund: adminRefund(await latestRefund(env, order.id), seesBank(guard)) });
  }

  if (order.status !== 'pending' && order.status !== 'confirmed') return bad('Đơn đã giao hoặc đã huỷ nên không duyệt được. Hãy từ chối yêu cầu và liên hệ khách.', 409);
  if (order.payment_status !== 'paid') return bad('Đơn không còn ở trạng thái đã thu tiền. Vui lòng tải lại.', 409);
  if (await handedOver(env, order.code)) return bad('Đơn đã có vận đơn được lấy hàng nên không duyệt được. Hãy từ chối yêu cầu và liên hệ khách.', 409);
  const done = await cancelOrder(env, order, { by: who, extra: approveStatements(env, row.id, who, now) });
  if (done.error) return bad(done.error, done.status);
  await notify(env, {
    type: 'refund.approved', module: 'thanh-toan', ref: order.code, link: '/admin/don-hang',
    title: 'Cần hoàn tiền đơn ' + order.code, body: order.name + ' · ' + vnd(row.amount) + ' · đã duyệt, chờ chuyển tiền',
  });
  await sendRefundEmail(env, 'approved', row, origin);
  return json({ refund: adminRefund(await latestRefund(env, order.id), seesBank(guard)), restocked: done.restocked, voidedPolicies: done.voidedPolicies });
}

/** Kế toán ghi nhận đã lập hoá đơn trên phần mềm hoá đơn điện tử (hoặc bỏ đánh dấu khi ghi nhầm). */
async function updateInvoice(request, env, code, guard) {
  let body;
  try { body = await request.json(); } catch (_) { return bad('Dữ liệu không hợp lệ'); }
  const issued = body.status === 'issued';
  if (!issued && body.status !== 'requested') return bad('Trạng thái hoá đơn không hợp lệ');
  const invoiceNo = cleanText(body.invoiceNo, 60);
  if (issued && !invoiceNo) return bad('Vui lòng nhập số hoá đơn');
  const lookupUrl = cleanLookupUrl(body.lookupUrl);
  if (lookupUrl === null) return bad('Link tra cứu phải bắt đầu bằng https://');

  const order = await env.DB.prepare('SELECT id, status FROM orders WHERE code = ?').bind(code).first();
  if (!order) return bad('Đơn hàng không tồn tại', 404);
  if (issued && order.status === 'cancelled') return bad('Đơn đã huỷ — không xuất hoá đơn.', 409);
  const now = nowSeconds();
  const result = await env.DB.prepare(
    'UPDATE order_invoices SET status = ?, invoice_no = ?, lookup_url = ?, issued_at = ?, issued_by = ?, updated_at = ? WHERE order_id = ?',
  ).bind(
    body.status, issued ? invoiceNo : null, issued ? lookupUrl || null : null, issued ? now : null,
    issued ? (guard && guard.user ? guard.user.email : 'owner') : null, now, order.id,
  ).run();
  if (!result.meta || !result.meta.changes) return bad('Đơn này chưa có yêu cầu xuất hoá đơn', 404);
  return json({ invoice: await invoiceOf(env, order.id) });
}

const SHIP_STATUSES = ['pending', 'picked', 'in_transit', 'delivered', 'returned', 'cancelled'];

async function listOrders(request, env, url, guard) {
  const { page, pageSize, offset } = paging(url, 20);
  const status = cleanText(url.searchParams.get('status'), 20);
  const q = searchTerm(url);

  const clauses = [];
  const binds = [];
  if (STATUSES.includes(status)) { clauses.push('status = ?'); binds.push(status); }
  const payment = cleanText(url.searchParams.get('payment'), 12);
  if (PAYMENT_STATUSES.includes(payment)) { clauses.push('payment_status = ?'); binds.push(payment); }
  const orderType = cleanText(url.searchParams.get('type'), 12);
  if (ORDER_TYPES.includes(orderType)) { clauses.push('order_type = ?'); binds.push(orderType); }
  const invoice = cleanText(url.searchParams.get('invoice'), 12);
  if (invoice === 'requested' || invoice === 'issued') {
    clauses.push('EXISTS (SELECT 1 FROM order_invoices i WHERE i.order_id = orders.id AND i.status = ?)');
    binds.push(invoice);
    // Đơn huỷ không còn phải xuất hoá đơn.
    if (invoice === 'requested') clauses.push("status <> 'cancelled'");
  }
  if (url.searchParams.get('refund') === 'open') {
    clauses.push("EXISTS (SELECT 1 FROM refund_requests r WHERE r.order_id = orders.id AND r.status IN ('pending', 'approved'))");
  }
  if (q) { clauses.push('(code LIKE ? OR name LIKE ? OR phone LIKE ?)'); binds.push('%' + q + '%', '%' + q + '%', '%' + q + '%'); }
  const where = clauses.length ? clauses.join(' AND ') : '1 = 1';

  const [rows, totalRow, sumRow, linked, refundRow] = await Promise.all([
    env.DB.prepare(`SELECT orders.*, (SELECT string_agg(i.name || ' × ' || CASE WHEN i.price_source = 'wholesale'
        THEN REPLACE(TRIM_SCALE(i.qty / 1000.0)::text, '.', ',') || ' tấn' ELSE i.qty::text END, '; ' ORDER BY i.name)
        FROM order_items i WHERE i.order_id = orders.id) AS lines_text FROM orders WHERE ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`)
      .bind(...binds, pageSize, offset).all(),
    env.DB.prepare(`SELECT COUNT(*) AS n FROM orders WHERE ${where}`).bind(...binds).first(),
    env.DB.prepare(
      `SELECT COALESCE(SUM(CASE WHEN ${paidOrder()} THEN total ELSE 0 END),0) AS revenue,
              COALESCE(SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END),0) AS pending,
              COALESCE(SUM(CASE WHEN status = 'shipping' THEN 1 ELSE 0 END),0) AS shipping,
              COALESCE(SUM(CASE WHEN ${awaitingOrder()} THEN total ELSE 0 END),0) AS unpaid
       FROM orders WHERE ${where}`,
    ).bind(...binds).first(),
    sepayConfigured(env) ? env.DB.prepare('SELECT 1 AS ok FROM bank_accounts WHERE is_active = 1 AND sepay_linked = 1 LIMIT 1').first() : null,
    env.DB.prepare("SELECT COUNT(*) AS n FROM refund_requests WHERE status IN ('pending', 'approved')").first(),
  ]);

  const total = Number((totalRow && totalRow.n) || 0);
  const ids = (rows.results || []).map((o) => o.id);
  const [invoices, refunds] = await Promise.all([invoicesFor(env, ids), refundsFor(env, ids)]);
  // Mã số thuế / CCCD, địa chỉ, email người mua: chỉ bộ phận có quyền Thanh toán xem. Vai trò khác chỉ thấy trạng thái.
  const fullInvoice = seesBank(guard);
  const invoiceView = (inv) => (!inv ? null : fullInvoice ? inv : { status: inv.status });
  return json({
    orders: (rows.results || []).map((o) => ({
      invoice: invoiceView(invoices[o.id]),
      refundStatus: refunds[o.id] ? refunds[o.id].status : '',
      code: o.code, name: o.name, phone: o.phone, address: o.address, total: o.total,
      paymentMethod: o.payment_method, paymentStatus: o.payment_status || 'unpaid',
      paidAt: o.paid_at || null, paymentRef: o.payment_ref || '', paidBy: o.paid_by || '',
      cancelledAt: o.cancelled_at || null, customerCancelled: o.cancelled_by === CANCELLED_BY_CUSTOMER,
      status: o.status, createdAt: o.created_at, orderType: o.order_type || 'retail', linesText: o.lines_text || '',
      commission: o.commission || 0, refCode: o.ref_code || '',
    })),
    summary: {
      revenue: Number((sumRow && sumRow.revenue) || 0),
      pending: Number((sumRow && sumRow.pending) || 0),
      shipping: Number((sumRow && sumRow.shipping) || 0),
      unpaid: Number((sumRow && sumRow.unpaid) || 0),
    },
    total,
    page,
    hasMore: offset + (rows.results || []).length < total,
    // Đơn chuyển khoản tự sang "Đã thu" khi SePay báo tiền về (webhook đã cấu hình + có tài khoản đã liên kết).
    sepayAuto: Boolean(linked),
    // Số yêu cầu hoàn tiền đang chờ duyệt hoặc chờ chuyển tiền (toàn hệ thống).
    refundsOpen: Number((refundRow && refundRow.n) || 0),
  });
}

const RECEIVABLE_STATUSES = ['confirmed', 'shipping', 'completed'];

async function updateOrderStatus(request, env, code, guard) {
  let body;
  try { body = await request.json(); } catch (_) { return bad('Dữ liệu không hợp lệ'); }
  const status = cleanText(body.status, 20);
  if (!STATUSES.includes(status)) return bad('Trạng thái không hợp lệ');

  const order = await env.DB.prepare('SELECT id, user_id, status, voucher_code, payment_method FROM orders WHERE code = ?').bind(code).first();
  if (!order) return bad('Đơn hàng không tồn tại', 404);
  if (order.status === status) return json({ ok: true, status, issued: 0, restocked: 0 });
  // Đơn đã huỷ là trạng thái cuối: hàng đã nhập lại kho, mở lại sẽ làm lệch tồn kho.
  if (order.status === 'cancelled') return bad('Đơn đã huỷ không thể mở lại. Vui lòng tạo đơn mới.', 409);
  // Khách đã nhận hàng: không huỷ. Gạo lỗi / giao sai xử lý theo chính sách đổi trả, kế toán ghi hoàn tiền riêng.
  if (order.status === 'completed' && status === 'cancelled') return bad('Đơn đã hoàn thành nên không huỷ được.', 409);
  if (await openRefund(env, order.id)) return bad('Khách đang yêu cầu huỷ và hoàn tiền đơn này. Hãy bấm "Xem yêu cầu" để duyệt hoặc từ chối trước.', 409);

  const isCredit = order.payment_method === 'credit';
  let receivable = null;
  if (isCredit) {
    receivable = await env.DB.prepare('SELECT id, status, paid_amount FROM receivables WHERE order_id = ?').bind(order.id).first();
    if (status === 'cancelled' && receivable && Number(receivable.paid_amount) > 0) {
      return bad('Đơn công nợ đã có khoản thanh toán — không huỷ được. Huỷ các khoản thu ở phân hệ Công nợ trước nếu ghi nhầm.', 409);
    }
  }
  // Đơn công nợ được Việt Cam xác nhận (hoặc chuyển thẳng sang giao / hoàn thành) → ghi nhận công nợ phải thu.
  const recordReceivable = isCredit && !receivable && RECEIVABLE_STATUSES.includes(status);
  if (recordReceivable) {
    const profile = await env.DB.prepare('SELECT term_days FROM credit_profiles WHERE user_id = ?').bind(order.user_id).first();
    if (!profile) return bad('Khách của đơn này không có chính sách công nợ — không xác nhận đơn công nợ được.', 409);
  }

  let restocked = 0;
  let voidedPolicies = 0;
  let receivableRecorded = false;
  if (status === 'cancelled') {
    const done = await cancelOrder(env, { ...order, code }, { by: guard && guard.user ? guard.user.email : 'owner' });
    if (done.error) return bad(done.error, done.status);
    restocked = done.restocked;
    voidedPolicies = done.voidedPolicies;
  } else if (recordReceivable) {
    // Đổi trạng thái + ghi công nợ trong MỘT giao dịch. Hạn thanh toán = ngày xác nhận + thời hạn trong chính sách.
    const now = nowSeconds();
    const who = guard && guard.user ? guard.user.email : 'owner';
    try {
      await env.DB.batch([
        env.DB.prepare('UPDATE orders SET status = ? WHERE code = ? AND status = ?').bind(status, code, order.status),
        env.DB.prepare('SELECT 1 / COUNT(*) AS ok FROM orders WHERE code = ? AND status = ?').bind(code, status),
        env.DB.prepare(
          `INSERT INTO receivables (id, user_id, order_id, order_code, amount, paid_amount, term_days, recorded_at, due_at, status, recorded_by, updated_at)
           SELECT ?, o.user_id, o.id, o.code, o.total, 0, p.term_days, ?, ? + p.term_days * ?, 'open', ?, ?
           FROM orders o JOIN credit_profiles p ON p.user_id = o.user_id WHERE o.id = ?
           ON CONFLICT (order_id) DO NOTHING`,
        ).bind(crypto.randomUUID(), now, now, DAY_SECONDS, who, now, order.id),
      ]);
      receivableRecorded = true;
    } catch (error) {
      if (/division by zero/i.test(String((error && error.message) || ''))) return bad('Đơn hàng vừa được người khác cập nhật, vui lòng tải lại', 409);
      throw error;
    }
  } else {
    const result = await env.DB.prepare('UPDATE orders SET status = ? WHERE code = ? AND status = ?')
      .bind(status, code, order.status).run();
    if (!result.meta || result.meta.changes === 0) return bad('Đơn hàng vừa được người khác cập nhật, vui lòng tải lại', 409);
  }

  await cacheDel(env, CACHE_KEYS);

  // Đơn vừa được xác nhận → cấp suất bảo hiểm cho các túi hợp lệ ngay (idempotent).
  // Lỗi cấp suất không được làm hỏng việc đổi trạng thái đơn.
  let issued = 0;
  if (status === 'confirmed' || status === 'shipping' || status === 'completed') {
    try {
      // Suất khách đã đăng ký trước có hiệu lực từ lúc xác nhận; suất chưa đăng ký chờ khách đăng ký mới tính ngày.
      issued += await activateOrderPolicies(env, code);
      const program = await activeProgram(env);
      if (program) {
        const result2 = await issueForProgram(env, program.id);
        issued += Number((result2 && result2.created) || 0);
      }
    } catch (error) {
      console.error('[admin] issue policies after status change failed: ' + String((error && error.message) || error));
    }
  }

  return json({ ok: true, status, issued, restocked, voidedPolicies, receivableRecorded });
}

async function listShipments(request, env, url) {
  const { page, pageSize, offset } = paging(url, 20);
  const status = cleanText(url.searchParams.get('status'), 20);
  const where = SHIP_STATUSES.includes(status) ? 's.status = ?' : '1 = 1';
  const binds = SHIP_STATUSES.includes(status) ? [status] : [];

  const [rows, totalRow, sumRow] = await Promise.all([
    env.DB.prepare(
      `SELECT s.*, o.name AS customer, o.phone, o.address, o.total
       FROM shipments s LEFT JOIN orders o ON o.code = s.order_code
       WHERE ${where} ORDER BY s.created_at DESC LIMIT ? OFFSET ?`,
    ).bind(...binds, pageSize, offset).all(),
    env.DB.prepare(`SELECT COUNT(*) AS n FROM shipments s WHERE ${where}`).bind(...binds).first(),
    env.DB.prepare(
      `SELECT COUNT(*) AS total,
              COALESCE(SUM(CASE WHEN status = 'in_transit' THEN 1 ELSE 0 END),0) AS in_transit,
              COALESCE(SUM(CASE WHEN status = 'delivered' THEN 1 ELSE 0 END),0) AS delivered,
              COALESCE(SUM(CASE WHEN status = 'returned' THEN 1 ELSE 0 END),0) AS returned,
              COALESCE(SUM(fee),0) AS fee
       FROM shipments`,
    ).first(),
  ]);

  const total = Number((totalRow && totalRow.n) || 0);
  return json({
    shipments: (rows.results || []).map((s) => ({
      id: s.id, orderCode: s.order_code, carrier: s.carrier || '', trackingCode: s.tracking_code || '',
      status: s.status, fee: Number(s.fee || 0), province: s.province || '', note: s.note || '',
      customer: s.customer || '', phone: s.phone || '', address: s.address || '', total: Number(s.total || 0),
      createdAt: s.created_at, updatedAt: s.updated_at,
    })),
    summary: {
      total: Number((sumRow && sumRow.total) || 0),
      inTransit: Number((sumRow && sumRow.in_transit) || 0),
      delivered: Number((sumRow && sumRow.delivered) || 0),
      returned: Number((sumRow && sumRow.returned) || 0),
      fee: Number((sumRow && sumRow.fee) || 0),
    },
    total,
    page,
    hasMore: offset + (rows.results || []).length < total,
  });
}

async function pendingShipments(request, env) {
  const { results } = await env.DB.prepare(
    `SELECT o.code, o.name, o.phone, o.address, o.total, o.status, o.created_at
     FROM orders o LEFT JOIN shipments s ON s.order_code = o.code
     WHERE s.id IS NULL AND o.status IN ('confirmed','shipping')
     ORDER BY o.created_at DESC LIMIT 50`,
  ).all();

  return json({
    orders: (results || []).map((o) => ({
      code: o.code, name: o.name, phone: o.phone, address: o.address,
      total: o.total, status: o.status, createdAt: o.created_at,
    })),
  });
}

async function saveShipment(request, env) {
  let body;
  try { body = await request.json(); } catch (_) { return bad('Dữ liệu không hợp lệ'); }

  const orderCode = cleanText(body.orderCode, 40);
  if (!orderCode) return bad('Thiếu mã đơn hàng');

  const order = await env.DB.prepare('SELECT code FROM orders WHERE code = ?').bind(orderCode).first();
  if (!order) return bad('Đơn hàng không tồn tại', 404);

  const status = SHIP_STATUSES.includes(cleanText(body.status, 20)) ? cleanText(body.status, 20) : 'pending';
  const now = nowSeconds();

  await env.DB.prepare(
    `INSERT INTO shipments (id, order_code, carrier, tracking_code, status, fee, province, note, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?)
     ON CONFLICT (order_code) DO UPDATE SET
       carrier = excluded.carrier, tracking_code = excluded.tracking_code, status = excluded.status,
       fee = excluded.fee, province = excluded.province, note = excluded.note, updated_at = excluded.updated_at`,
  ).bind(
    crypto.randomUUID(), orderCode, cleanText(body.carrier, 60), cleanText(body.trackingCode, 60),
    status, clampInt(body.fee, 0, 10000000, 0), cleanText(body.province, 60), cleanText(body.note, 300), now, now,
  ).run();

  return json({ ok: true, orderCode, status });
}

async function updateShipment(request, env, id) {
  let body;
  try { body = await request.json(); } catch (_) { return bad('Dữ liệu không hợp lệ'); }

  const existing = await env.DB.prepare('SELECT * FROM shipments WHERE id = ?').bind(id).first();
  if (!existing) return bad('Vận đơn không tồn tại', 404);

  const status = body.status !== undefined && SHIP_STATUSES.includes(cleanText(body.status, 20))
    ? cleanText(body.status, 20)
    : existing.status;

  await env.DB.prepare(
    'UPDATE shipments SET carrier = ?, tracking_code = ?, status = ?, note = ?, updated_at = ? WHERE id = ?',
  ).bind(
    body.carrier !== undefined ? cleanText(body.carrier, 60) : existing.carrier,
    body.trackingCode !== undefined ? cleanText(body.trackingCode, 60) : existing.tracking_code,
    status,
    body.note !== undefined ? cleanText(body.note, 300) : existing.note,
    nowSeconds(), id,
  ).run();

  return json({ ok: true, status });
}

export async function handle(request, env, segments, url, guard) {
  if (segments[0] === 'orders') {
    if (!segments[1] && request.method === 'GET') return listOrders(request, env, url, guard);
    if (segments[1] && segments[2] === 'payment' && request.method === 'PATCH') {
      return updatePayment(request, env, segments[1], guard);
    }
    if (segments[1] && segments[2] === 'invoice' && request.method === 'PATCH') {
      return updateInvoice(request, env, segments[1], guard);
    }
    if (segments[1] && segments[2] === 'refund') {
      if (!segments[3] && request.method === 'GET') return refundDetail(env, segments[1], guard);
      if (['approve', 'reject'].includes(segments[3]) && request.method === 'POST') return decideRefund(request, env, segments[1], segments[3], guard);
    }
    if (segments[1] && !segments[2] && request.method === 'PATCH') return updateOrderStatus(request, env, segments[1], guard);
  }

  if (segments[0] === 'shipments') {
    if (!segments[1] && request.method === 'GET') return listShipments(request, env, url);
    if (!segments[1] && request.method === 'POST') return saveShipment(request, env);
    if (segments[1] === 'pending' && request.method === 'GET') return pendingShipments(request, env);
    if (segments[1] && request.method === 'PATCH') return updateShipment(request, env, segments[1]);
  }

  return null;
}

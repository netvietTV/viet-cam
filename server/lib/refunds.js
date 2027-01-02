// Yêu cầu huỷ đơn và hoàn tiền của khách (đơn đã thanh toán, chưa giao).
//
// Khách gửi (routes/orders.js) → nhân viên duyệt / từ chối → kế toán tự chuyển tiền rồi ghi mã giao dịch (routes/admin/sales.js).
// Web KHÔNG tự chuyển tiền. Duyệt = huỷ đơn + nhập lại kho trong cùng một giao dịch (lib/order-cancel.js).
// Số tài khoản của khách: khách chỉ thấy dạng che bớt; trong Admin chỉ vai trò có quyền Thanh toán xem được đầy đủ.

import { qrSvg } from './payments.js';
import { buildVietQr, transferContent } from './banks.js';
import { refundReasonLabel } from '../../src/lib/refund.js';

const OPEN = "('pending', 'approved')";
const NEWEST = `(status IN ${OPEN}) DESC, created_at DESC, updated_at DESC`;

/** Yêu cầu mới nhất của đơn (khách có thể gửi lại sau khi bị từ chối hoặc đã rút). */
export function latestRefund(env, orderId) {
  return env.DB.prepare(`SELECT * FROM refund_requests WHERE order_id = ? ORDER BY ${NEWEST} LIMIT 1`).bind(orderId).first();
}

export function openRefund(env, orderId) {
  return env.DB.prepare(`SELECT * FROM refund_requests WHERE order_id = ? AND status IN ${OPEN}`).bind(orderId).first();
}

/** { order_id: yêu cầu mới nhất } cho danh sách đơn. */
export async function refundsFor(env, orderIds) {
  if (!orderIds.length) return {};
  const { results } = await env.DB.prepare(
    `SELECT DISTINCT ON (order_id) * FROM refund_requests WHERE order_id IN (${orderIds.map(() => '?').join(',')})
     ORDER BY order_id, ${NEWEST}`,
  ).bind(...orderIds).all();
  return Object.fromEntries((results || []).map((r) => [r.order_id, r]));
}

const num = (v) => (v === null || v === undefined ? null : Number(v));
const maskAccount = (value) => '•••• ' + String(value || '').slice(-4);

/** Bản cho khách. */
export function customerRefund(row) {
  if (!row) return null;
  return {
    status: row.status, amount: Number(row.amount), reason: refundReasonLabel(row.reason), note: row.note || '',
    bankName: row.bank_name, accountMasked: maskAccount(row.account_number), accountHolder: row.account_holder,
    createdAt: Number(row.created_at), decidedAt: num(row.decided_at), decisionNote: row.decision_note || '',
    refundedAt: num(row.refunded_at), refundRef: row.refund_ref || '',
  };
}

/** Bản cho Admin. full = có quyền Thanh toán: số tài khoản đầy đủ + QR chuyển tiền (khi đã duyệt). */
export function adminRefund(row, full) {
  if (!row) return null;
  const view = {
    ...customerRefund(row), id: row.id, decidedBy: row.decided_by || '', refundedBy: row.refunded_by || '', fullBank: full,
  };
  if (!full) return view;
  view.accountNumber = row.account_number;
  if (row.status === 'approved') {
    view.content = transferContent('HOAN TIEN ' + row.order_code);
    view.qrSvg = qrSvg(buildVietQr({ bin: row.bank_bin, accountNumber: row.account_number, amount: Number(row.amount), content: view.content }));
  }
  return view;
}

/** Tạo yêu cầu. Chỉ ghi khi đơn vẫn đã thanh toán và chưa giao tại thời điểm ghi; một đơn chỉ có một yêu cầu đang mở. */
export async function createRefund(env, order, data, bank) {
  const now = Math.floor(Date.now() / 1000);
  try {
    const result = await env.DB.prepare(
      `INSERT INTO refund_requests (id, order_id, order_code, user_id, amount, reason, note, bank_code, bank_bin, bank_name,
         account_number, account_holder, status, created_at, updated_at)
       SELECT ?, o.id, o.code, o.user_id, o.total, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ? FROM orders o
       WHERE o.id = ? AND o.payment_status = 'paid' AND o.status IN ('pending', 'confirmed')`,
    ).bind(crypto.randomUUID(), data.reason, data.note || null, bank.code, bank.bin, bank.shortName, data.accountNumber,
      data.accountHolder, now, now, order.id).run();
    return Boolean(result.meta && result.meta.changes);
  } catch (error) {
    if (/duplicate|unique/i.test(String((error && error.message) || ''))) return false;
    throw error;
  }
}

/** Các câu lệnh duyệt yêu cầu, chạy cùng giao dịch huỷ đơn. Yêu cầu vừa được rút / xử lý → chia cho 0, huỷ cả giao dịch. */
export function approveStatements(env, refundId, who, now) {
  return [
    env.DB.prepare("SELECT 1 / COUNT(*) AS ok FROM (SELECT id FROM refund_requests WHERE id = ? AND status = 'pending' FOR UPDATE) r").bind(refundId),
    env.DB.prepare("UPDATE refund_requests SET status = 'approved', decided_at = ?, decided_by = ?, updated_at = ? WHERE id = ?").bind(now, who, now, refundId),
  ];
}

/** Đơn đã có vận đơn được lấy hàng → không còn hoàn theo lối này. */
export async function handedOver(env, orderCode) {
  return Boolean(await env.DB.prepare(
    "SELECT 1 AS ok FROM shipments WHERE order_code = ? AND status IN ('picked', 'in_transit', 'delivered') LIMIT 1",
  ).bind(orderCode).first());
}

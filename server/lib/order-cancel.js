// Huỷ đơn hàng — dùng chung cho Admin (routes/admin/sales.js) và khách tự huỷ (routes/orders.js).
// Trả hàng về kho + ghi sổ kho, trả suất Flash Sale, trả lượt mã giảm giá, huỷ suất bảo hiểm và khoản công nợ chưa thu,
// tất cả trong MỘT giao dịch. Mã phiếu kho cố định theo dòng hàng nên hai lần huỷ cùng lúc không nhập kho hai lần:
// lần thứ hai vướng khoá chính và cả giao dịch bị huỷ.

import { cacheDel } from './http.js';
import { CACHE_KEYS, nowSeconds } from './admin.js';

/** Người huỷ ghi trong orders.cancelled_by khi khách tự huỷ (nhân viên huỷ: email). */
export const CANCELLED_BY_CUSTOMER = 'customer';

/**
 * order: { id, code, status, voucher_code, payment_method } vừa đọc từ DB.
 * onlyUnpaid: chỉ huỷ khi đơn vẫn chưa thanh toán tại thời điểm ghi (tiền có thể vừa về qua SePay).
 * extra: câu lệnh chạy đầu tiên trong cùng giao dịch (vd. duyệt yêu cầu hoàn tiền).
 * Trả { restocked, voidedPolicies } hoặc { error, status }.
 */
export async function cancelOrder(env, order, { by, onlyUnpaid = false, extra = [] }) {
  const now = nowSeconds();
  const isCredit = order.payment_method === 'credit';
  const { results: items } = await env.DB.prepare(
    'SELECT id, product_id, qty, flash_item_id FROM order_items WHERE order_id = ?',
  ).bind(order.id).all();
  const statements = [
    ...extra,
    env.DB.prepare(
      `UPDATE orders SET status = 'cancelled', cancelled_at = ?, cancelled_by = ? WHERE id = ? AND status = ?${onlyUnpaid ? " AND payment_status = 'unpaid'" : ''}`,
    ).bind(now, by, order.id, order.status),
    // Đơn vừa đổi trạng thái / vừa được thanh toán → câu trên không đổi dòng nào → chia cho 0, huỷ cả giao dịch.
    env.DB.prepare("SELECT 1 / COUNT(*) AS ok FROM orders WHERE id = ? AND status = 'cancelled' AND cancelled_by = ?").bind(order.id, by),
  ];
  let restocked = 0;
  for (const item of items || []) {
    // Dòng mua sỉ theo kg không gắn kho túi: tồn sỉ tự cộng lại vì chỉ tính đơn đã xác nhận (lib/wholesale.js).
    if (!item.product_id) continue;
    statements.push(
      env.DB.prepare('UPDATE products SET stock = stock + ?, sold = GREATEST(sold - ?, 0) WHERE id = ?')
        .bind(item.qty, item.qty, item.product_id),
      env.DB.prepare(
        `INSERT INTO inventory_movements (id, product_id, product_name, kind, qty, stock_after, note, created_at)
         SELECT ?, id, name, 'cancel', ?, stock, ?, ? FROM products WHERE id = ?`,
      ).bind('cancel-' + item.id, item.qty, (by === CANCELLED_BY_CUSTOMER ? 'Khách huỷ đơn ' : 'Huỷ đơn ') + order.code + ' — nhập lại kho', now, item.product_id),
    );
    // Trả lại suất Flash Sale (nếu dòng hàng mua theo giá flash) để khách khác mua tiếp.
    if (item.flash_item_id) {
      statements.push(
        env.DB.prepare('UPDATE flash_sale_items SET sold = GREATEST(sold - ?, 0) WHERE id = ?').bind(item.qty, item.flash_item_id),
      );
    }
    restocked += Number(item.qty) || 0;
  }
  // Trả lại lượt dùng mã giảm giá của đơn huỷ (để khách / khách khác dùng lại).
  if (order.voucher_code) {
    statements.push(
      env.DB.prepare('UPDATE vouchers SET used_count = GREATEST(used_count - 1, 0) WHERE code = ?').bind(order.voucher_code),
    );
  }
  // Đơn công nợ: khoản phải thu (nếu đã ghi nhận, chưa thu đồng nào) huỷ theo; đã có khoản thu → huỷ cả giao dịch.
  if (isCredit) {
    statements.push(
      env.DB.prepare('SELECT 1 / (CASE WHEN EXISTS (SELECT 1 FROM receivables WHERE order_id = ? AND paid_amount > 0) THEN 0 ELSE 1 END) AS ok').bind(order.id),
      env.DB.prepare("UPDATE receivables SET status = 'cancelled', updated_at = ? WHERE order_id = ? AND status = 'open' AND paid_amount = 0").bind(now, order.id),
    );
  }
  statements.push(
    // Suất theo đơn web có hiệu lực từ khi xác nhận đơn → huỷ đơn thì huỷ luôn các suất của đơn.
    env.DB.prepare("UPDATE insurance_policies SET status = 'cancelled' WHERE order_code = ? AND status IN ('issued', 'activated')").bind(order.code),
  );
  let voidedPolicies = 0;
  try {
    const results = await env.DB.batch(statements);
    const last = results && results[results.length - 1];
    voidedPolicies = Number((last && last.meta && last.meta.changes) || 0);
  } catch (error) {
    const msg = String((error && error.message) || '');
    if (/duplicate|unique|already exists/i.test(msg)) return { error: 'Đơn hàng đã được huỷ trước đó', status: 409 };
    if (/division by zero/i.test(msg)) return { error: 'Đơn hàng vừa được cập nhật hoặc vừa có khoản thanh toán — chưa huỷ. Vui lòng tải lại trang.', status: 409 };
    throw error;
  }
  await cacheDel(env, CACHE_KEYS);
  return { restocked, voidedPolicies };
}

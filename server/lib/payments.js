// Thanh toán chuyển khoản / VietQR — dùng chung cho đặt hàng (routes/orders.js), đồng ý báo giá
// (routes/quotations.js), webhook SePay (routes/webhooks.js) và Admin (routes/admin/payments.js).
// Thông tin ngân hàng luôn lấy từ bảng bank_accounts (Admin cấu hình) — không hardcode ở frontend.
// Khoá xác thực SePay chỉ nằm trong biến môi trường SEPAY_WEBHOOK_API_KEY, không bao giờ trả về trình duyệt.

import qrcode from 'qrcode-generator';
import { buildVietQr, transferContent } from './banks.js';

export function sepayConfigured(env) {
  return Boolean(env && typeof env.SEPAY_WEBHOOK_API_KEY === 'string' && env.SEPAY_WEBHOOK_API_KEY.length >= 16);
}

export function formatBankAccount(row) {
  return {
    id: row.id,
    bankCode: row.bank_code,
    bankBin: row.bank_bin,
    bankName: row.bank_name,
    bankFullName: row.bank_full_name || '',
    accountNumber: row.account_number,
    accountHolder: row.account_holder,
    branch: row.branch || '',
    isActive: Number(row.is_active) === 1,
    isDefault: Number(row.is_default) === 1,
    displayOrder: Number(row.display_order),
    sepayLinked: Number(row.sepay_linked) === 1,
    sepayLinkedBy: row.sepay_linked_by || '',
    sepayLinkedAt: row.sepay_linked_at === null || row.sepay_linked_at === undefined ? null : Number(row.sepay_linked_at),
    updatedBy: row.updated_by || '',
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
  };
}

/** Tài khoản nhận tiền cho đơn mới: tài khoản mặc định, nếu không có thì tài khoản hoạt động đầu tiên theo thứ tự. */
export async function paymentTarget(env) {
  return env.DB.prepare(
    'SELECT * FROM bank_accounts WHERE is_active = 1 ORDER BY is_default DESC, display_order ASC, created_at ASC LIMIT 1',
  ).first();
}

/** Lưu ảnh chụp tài khoản nhận tiền vào đơn (chạy trong cùng giao dịch tạo đơn). */
export function snapshotStatement(env, orderId, account) {
  return env.DB.prepare(
    `UPDATE orders SET pay_account_id = ?, pay_bank_code = ?, pay_bank_bin = ?, pay_bank_name = ?, pay_account_number = ?,
       pay_account_holder = ?, pay_branch = ? WHERE id = ?`,
  ).bind(account.id, account.bank_code, account.bank_bin, account.bank_name, account.account_number, account.account_holder,
    account.branch || null, orderId);
}

export function qrSvg(payload) {
  const qr = qrcode(0, 'M');
  qr.addData(payload);
  qr.make();
  return qr.createSvgTag({ cellSize: 5, margin: 3, scalable: true });
}

/**
 * Thông tin chuyển khoản hiển thị cho khách ở trang đơn hàng (chỉ đơn chuyển khoản chưa thanh toán, chưa huỷ).
 * Dùng tài khoản đã chụp lúc đặt đơn; nếu tài khoản đó đã bị Admin ngừng hoạt động thì hiển thị tài khoản nhận
 * tiền hiện hành (không sửa dữ liệu đơn). Webhook chấp nhận tiền về bất kỳ tài khoản nào của Việt Cam đã liên kết SePay.
 */
export async function transferInfo(env, order) {
  if (order.payment_method !== 'bank' || order.status === 'cancelled' || (order.payment_status || 'unpaid') !== 'unpaid') return null;
  let source = null;
  if (order.pay_account_id) {
    const current = await env.DB.prepare('SELECT is_active, sepay_linked FROM bank_accounts WHERE id = ?').bind(order.pay_account_id).first();
    if (current && Number(current.is_active) === 1) {
      source = {
        bank_code: order.pay_bank_code, bank_bin: order.pay_bank_bin, bank_name: order.pay_bank_name,
        account_number: order.pay_account_number, account_holder: order.pay_account_holder, branch: order.pay_branch,
        sepay_linked: current.sepay_linked,
      };
    }
  }
  if (!source) source = await paymentTarget(env);
  if (!source) return null;
  const content = transferContent(order.code);
  const amount = Number(order.total);
  return {
    bankCode: source.bank_code,
    bankName: source.bank_name,
    accountNumber: source.account_number,
    accountHolder: source.account_holder,
    branch: source.branch || '',
    amount,
    content,
    qrSvg: qrSvg(buildVietQr({ bin: source.bank_bin, accountNumber: source.account_number, amount, content })),
    // Tự xác nhận khi tiền về: chỉ khi webhook SePay đã cấu hình và tài khoản đã được xác nhận liên kết.
    autoConfirm: sepayConfigured(env) && Number(source.sepay_linked) === 1,
  };
}

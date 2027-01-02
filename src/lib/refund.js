// Yêu cầu huỷ đơn và hoàn tiền: quy tắc + kiểm tra dữ liệu dùng chung cho web và server.

export const REFUND_REASONS = [
  ['wrong_item', 'Đặt nhầm sản phẩm hoặc số lượng'],
  ['change_info', 'Muốn đổi sản phẩm hoặc địa chỉ nhận'],
  ['too_slow', 'Chờ giao hàng quá lâu'],
  ['no_need', 'Không còn nhu cầu mua'],
  ['other', 'Lý do khác'],
];
export const refundReasonLabel = (key) => (REFUND_REASONS.find((r) => r[0] === key) || ['', ''])[1];

/** pending: chờ duyệt · approved: đã duyệt, chờ chuyển tiền · refunded: đã hoàn · rejected: từ chối · withdrawn: khách rút lại. */
export const REFUND_LABELS = {
  pending: 'Chờ duyệt hoàn tiền',
  approved: 'Đã duyệt, chờ chuyển tiền',
  refunded: 'Đã hoàn tiền',
  rejected: 'Không duyệt hoàn tiền',
  withdrawn: 'Khách đã rút yêu cầu',
};
export const REFUND_DAYS = '3–5 ngày làm việc';

/** Đơn đã thanh toán, chưa giao. Đơn đang giao / hoàn thành / đã huỷ, và đơn công nợ: không gửi yêu cầu trên web được. */
export function refundableOrder(order) {
  return order.paymentStatus === 'paid' && (order.status === 'pending' || order.status === 'confirmed') && order.paymentMethod !== 'credit';
}

/** Tên chủ tài khoản như trên ngân hàng: in hoa, không dấu. */
export function bankHolderName(value) {
  return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D')
    .toUpperCase().replace(/\s+/g, ' ').trim();
}

/** Kiểm tra form của khách. Trả { errors, data }; mã ngân hàng do server đối chiếu danh sách. */
export function validateRefund(input) {
  const src = input || {};
  const errors = {};
  const data = {
    reason: String(src.reason || ''),
    note: String(src.note || '').replace(/\s+/g, ' ').trim().slice(0, 300),
    bankCode: String(src.bankCode || '').trim(),
    accountNumber: String(src.accountNumber || '').replace(/[\s.-]/g, '').toUpperCase(),
    accountHolder: bankHolderName(src.accountHolder),
  };
  if (!refundReasonLabel(data.reason)) errors.reason = 'Vui lòng chọn lý do';
  else if (data.reason === 'other' && data.note.length < 5) errors.note = 'Vui lòng ghi rõ lý do';
  if (!data.bankCode) errors.bankCode = 'Vui lòng chọn ngân hàng';
  if (!/^[0-9A-Z]{6,19}$/.test(data.accountNumber)) errors.accountNumber = 'Số tài khoản gồm 6–19 chữ số hoặc chữ cái';
  if (!/^[A-Z0-9 .,&'()/-]{3,80}$/.test(data.accountHolder) || !/[A-Z]{2}/.test(data.accountHolder)) errors.accountHolder = 'Vui lòng nhập tên chủ tài khoản';
  return { errors, data };
}

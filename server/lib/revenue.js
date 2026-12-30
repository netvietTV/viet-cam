// Quy tắc doanh thu dùng chung cho khu quản trị — một chỗ duy nhất quyết định đơn nào được tính.
//
//   Doanh thu = đơn ĐÃ THU TIỀN (payment_status = 'paid') và không huỷ. Đơn hoàn tiền ('refunded') bị trừ.
//   Chờ thu   = đơn không huỷ, CHƯA thu tiền: chuyển khoản chưa về, COD chưa xác nhận thu, công nợ chưa trả đủ.
// Cả hai xếp theo ngày ĐẶT đơn (created_at), không theo ngày thu.

const col = (alias) => (alias ? alias + '.' : '');

/** Điều kiện SQL: đơn được tính vào doanh thu. */
export const paidOrder = (alias = '') => `(${col(alias)}status <> 'cancelled' AND ${col(alias)}payment_status = 'paid')`;

/** Điều kiện SQL: đơn còn chờ thu tiền. */
export const awaitingOrder = (alias = '') => `(${col(alias)}status <> 'cancelled' AND ${col(alias)}payment_status = 'unpaid')`;

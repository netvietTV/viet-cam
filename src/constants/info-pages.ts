// Nội dung các trang thông tin đã chuyển sang src/constants/info-content.js (dùng chung với server để
// dựng sẵn trang cho Google). File này giữ phần riêng của trang affiliate.

export { INFO_PAGES, INFO_PAGE_ORDER } from './info-content.js';

export const AFFILIATE_FAQ: [string, string][] = [
  ['Hoa hồng được tính trên giá nào?', 'Trên tổng giá trị hàng hoá sau giảm giá của đơn hàng (không gồm phí vận chuyển).'],
  ['Khi nào tôi nhận được tiền?', 'Sau 7 ngày kể từ khi đơn hoàn tất và không phát sinh đổi trả. Chi trả vào ngày 5 và 20 hàng tháng qua chuyển khoản.'],
  ['Tôi có thể tự mua bằng link của mình?', 'Không. Việt Cam không ghi nhận hoa hồng cho đơn hàng của chính chủ link để đảm bảo công bằng.'],
  ['Có giới hạn số đơn được hưởng hoa hồng?', 'Không giới hạn. Bạn càng chia sẻ nhiều, thu nhập càng cao.'],
];

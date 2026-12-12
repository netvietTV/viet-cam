// Nhãn tiếng Việt cho các trạng thái dùng chung trong dashboard.

export const POLICY_STATUS: Record<string, { label: string; tone: string }> = {
  issued: { label: 'Đã cấp', tone: 'blue' },
  activated: { label: 'Đã kích hoạt', tone: 'green' },
  expired: { label: 'Hết hạn', tone: 'grey' },
  cancelled: { label: 'Đã huỷ', tone: 'red' },
};

export const PREMIUM_STATUS: Record<string, { label: string; tone: string }> = {
  pending: { label: 'Chờ thanh toán', tone: 'red' },
  paid: { label: 'Đã thanh toán', tone: 'green' },
};

export const PAYMENT_STATUS: Record<string, { label: string; tone: string }> = {
  unpaid: { label: 'Chưa thu', tone: 'red' },
  paid: { label: 'Đã thu', tone: 'green' },
  refunded: { label: 'Đã hoàn tiền', tone: 'grey' },
};

export const SHIPMENT_STATUS: Record<string, { label: string; tone: string }> = {
  pending: { label: 'Chờ lấy hàng', tone: 'grey' },
  picked: { label: 'Đã lấy hàng', tone: 'blue' },
  in_transit: { label: 'Đang giao', tone: 'blue' },
  delivered: { label: 'Đã giao', tone: 'green' },
  returned: { label: 'Hoàn hàng', tone: 'red' },
  cancelled: { label: 'Đã huỷ', tone: 'grey' },
};

export const CAMPAIGN_STATUS: Record<string, { label: string; tone: string }> = {
  planned: { label: 'Chuẩn bị', tone: 'grey' },
  running: { label: 'Đang chạy', tone: 'green' },
  paused: { label: 'Tạm dừng', tone: 'red' },
  ended: { label: 'Kết thúc', tone: 'blue' },
};

export const PROGRAM_STATUS: Record<string, { label: string; tone: string }> = {
  draft: { label: 'Nháp', tone: 'grey' },
  active: { label: 'Đang chạy', tone: 'green' },
  paused: { label: 'Tạm dừng', tone: 'red' },
  ended: { label: 'Đã kết thúc', tone: 'blue' },
};

export const AGENT_TYPE: Record<string, string> = {
  dealer: 'Đại lý',
  koc: 'KOC / sáng tạo nội dung',
  ctv: 'Cộng tác viên',
};

export const CHANNEL_LABEL: Record<string, string> = {
  facebook: 'Facebook',
  tiktok: 'TikTok',
  google: 'Google',
  zalo: 'Zalo',
  email: 'Email',
  kol: 'KOL / KOC',
  offline: 'Offline',
};

export const RECON_CHANNEL: Record<string, string> = {
  cod: 'COD (đơn vị vận chuyển)',
  bank: 'Chuyển khoản / VietQR',
  insurer: 'Phí bảo hiểm (đơn vị bảo hiểm)',
};

export const MOVEMENT_KIND: Record<string, string> = {
  import: 'Nhập kho',
  export: 'Xuất kho',
  adjust: 'Điều chỉnh',
  sale: 'Bán hàng',
  cancel: 'Huỷ đơn — nhập lại',
};

export const CONTENT_TYPE: Record<string, string> = {
  page: 'Trang thông tin',
  banner: 'Banner',
  faq: 'Câu hỏi thường gặp',
  policy: 'Chính sách',
};

export function labelOf(map: Record<string, { label: string; tone: string }>, key: string): { label: string; tone: string } {
  return map[key] || { label: key, tone: 'grey' };
}

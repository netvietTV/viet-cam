// Shared constants — values that used to be duplicated inside individual views.

export const FREE_SHIP_THRESHOLD = 500000;
export const STANDARD_SHIPPING_FEE = 30000;
export const EXPRESS_SHIPPING_FEE = 45000;

export const STORAGE_KEYS = {
  token: 'vietcam.token',
  cart: 'vietcam.cart',
  ref: 'vietcam.ref',
  refClicked: 'vietcam.refclicked',
} as const;

export const PROVINCES: string[] = [
  'Hà Nội', 'TP. Hồ Chí Minh', 'Đà Nẵng', 'Hải Phòng', 'Cần Thơ', 'Bình Dương', 'Đồng Nai', 'Quảng Ninh',
  'Bắc Ninh', 'Hải Dương', 'Nam Định', 'Thái Bình', 'Nghệ An', 'Thanh Hoá', 'Huế', 'Quảng Nam',
  'Quảng Ngãi', 'Bình Định', 'Khánh Hoà', 'Ninh Bình', 'Vĩnh Phúc', 'Thái Nguyên', 'Lâm Đồng',
  'Đắk Lắk', 'Gia Lai', 'Bà Rịa - Vũng Tàu', 'Long An', 'Tiền Giang', 'An Giang', 'Kiên Giang',
];

export interface ShipOption {
  key: string;
  label: string;
  desc: string;
  fee: number;
}

export const SHIP_OPTIONS: ShipOption[] = [
  { key: 'standard', label: 'Giao tiêu chuẩn', desc: '1–3 ngày · miễn phí từ 500K', fee: STANDARD_SHIPPING_FEE },
  { key: 'express', label: 'Giao nhanh nội thành', desc: 'Trong 24h · áp dụng Hà Nội & TP.HCM', fee: EXPRESS_SHIPPING_FEE },
];

export interface PayOption {
  key: string;
  label: string;
  desc: string;
  icon: string;
}

// TODO(xac-nhan): cổng thanh toán trực tuyến chưa được cấu hình nên UI chỉ mở COD và
// chuyển khoản/VietQR. Khi có merchant + key, thêm lại lựa chọn cổng vào mảng này.
export const PAY_OPTIONS: PayOption[] = [
  { key: 'cod', label: 'Thanh toán khi nhận hàng (COD)', desc: 'Kiểm tra túi gạo trước khi thanh toán', icon: 'banknote' },
  { key: 'bank', label: 'Chuyển khoản / VietQR', desc: 'Quét VietQR bằng app ngân hàng', icon: 'qr-code' },
];

export const PAY_HINTS: Record<string, string> = {
  cod: 'Bạn chỉ thanh toán khi nhận được hàng và đã kiểm tra túi gạo.',
  bank: 'Chuyển khoản hoặc quét VietQR theo thông tin hiển thị sau khi đặt hàng. Đơn được xác nhận sau khi nhận được tiền.',
  credit: 'Đơn được ghi vào công nợ khi Việt Cam xác nhận; hạn thanh toán tính từ ngày xác nhận theo chính sách công nợ của bạn.',
};

/** Chỉ hiện ở trang thanh toán khi tài khoản có chính sách công nợ đã duyệt (server kiểm tra lại khi đặt). */
export const CREDIT_PAY_OPTION: PayOption = {
  key: 'credit', label: 'Mua hàng công nợ', desc: 'Thanh toán sau theo hạn mức công nợ đã được duyệt', icon: 'wallet',
};

export interface SortOption {
  key: string;
  label: string;
}

export const SORT_OPTIONS: SortOption[] = [
  { key: 'popular', label: 'Bán chạy' },
  { key: 'newest', label: 'Mới nhất' },
  { key: 'price-asc', label: 'Giá thấp → cao' },
  { key: 'price-desc', label: 'Giá cao → thấp' },
  { key: 'discount', label: 'Giảm giá nhiều' },
  { key: 'rating', label: 'Đánh giá cao' },
];

export interface PriceFilter {
  key: string;
  label: string;
  min: string;
  max: string;
}

// Ngưỡng giá theo mặt hàng gạo (túi 1kg – 25kg).
export const PRICE_FILTERS: PriceFilter[] = [
  { key: '', label: 'Tất cả giá', min: '', max: '' },
  { key: 'p1', label: 'Dưới 100K', min: '', max: '100000' },
  { key: 'p2', label: '100K – 200K', min: '100000', max: '200000' },
  { key: 'p3', label: '200K – 500K', min: '200000', max: '500000' },
  { key: 'p4', label: 'Trên 500K', min: '500000', max: '' },
];

export const STATUS_MAP: Record<string, { label: string; cls: string }> = {
  pending: { label: 'Chờ xác nhận', cls: 'chip-red' },
  confirmed: { label: 'Đã xác nhận', cls: 'chip-blue' },
  shipping: { label: 'Đang giao', cls: 'chip-blue' },
  completed: { label: 'Hoàn thành', cls: 'chip-green' },
  cancelled: { label: 'Đã huỷ', cls: 'chip-grey' },
};

export const PAYMENT_LABELS: Record<string, string> = {
  cod: 'Thanh toán khi nhận hàng (COD)',
  bank: 'Chuyển khoản / VietQR',
  vnpay: 'Cổng thanh toán trực tuyến',
  credit: 'Mua hàng công nợ',
};

export const ORDER_STATUSES: [string, string][] = [
  ['pending', 'Chờ xác nhận'],
  ['confirmed', 'Đã xác nhận'],
  ['shipping', 'Đang giao'],
  ['completed', 'Hoàn thành'],
  ['cancelled', 'Đã huỷ'],
];

export const AFFILIATE_TIERS: Record<string, { label: string; rate: number; desc: string }> = {
  ctv: { label: 'Cộng tác viên', rate: 8, desc: 'Ai cũng có thể tham gia miễn phí' },
  koc: { label: 'KOC / Nhà sáng tạo nội dung', rate: 12, desc: 'Kênh TikTok, Facebook, YouTube từ 1.000 follow' },
};

export const CATALOG_PAGE_SIZE = 12;

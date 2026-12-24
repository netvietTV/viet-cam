// Thuế GTGT + thông tin xuất hoá đơn — dùng CHUNG cho server (nguồn quyết định) và giao diện (xem trước).
//
// Nguyên tắc: giá bán trên web ĐÃ GỒM thuế GTGT. Lấy hoá đơn không làm khách trả thêm tiền: hoá đơn chỉ TÁCH phần
// thuế ra khỏi tổng tiền. Người bán phải lập hoá đơn cho mọi lần bán (Điều 4 Nghị định 254/2026/NĐ-CP).
//
// Gạo xay xát, đánh bóng, đóng gói = "sơ chế thông thường" (khoản 1, 1b Điều 4 và khoản 3 Điều 19 Nghị định
// 181/2025/NĐ-CP, sửa bởi 359/2025/NĐ-CP), người bán nộp thuế theo phương pháp khấu trừ:
//   - bán cho cá nhân, hộ kinh doanh, tổ chức khác: 5%
//   - bán cho doanh nghiệp, hợp tác xã: không phải kê khai, tính nộp thuế GTGT
// Mức áp dụng chỉnh ở Admin → Đơn hàng → Thuế & hoá đơn (app_settings, khoá 'invoice').

export const INVOICE_DEFAULTS = { goodsRate: 5, companyNoVat: true, shippingRate: 8 };
export const VAT_RATES = [0, 5, 8, 10];

export const BUYER_TYPES = ['individual', 'household', 'company'];
export const BUYER_TYPE_LABELS = {
  individual: 'Cá nhân',
  household: 'Hộ kinh doanh / tổ chức khác',
  company: 'Doanh nghiệp / hợp tác xã',
};

export function normalizeInvoiceConfig(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const rate = (value, fallback) => (VAT_RATES.includes(value) ? value : fallback);
  return {
    goodsRate: rate(src.goodsRate, INVOICE_DEFAULTS.goodsRate),
    companyNoVat: typeof src.companyNoVat === 'boolean' ? src.companyNoVat : INVOICE_DEFAULTS.companyNoVat,
    shippingRate: rate(src.shippingRate, INVOICE_DEFAULTS.shippingRate),
  };
}

function split(gross, rate) {
  const net = rate ? Math.round((gross * 100) / (100 + rate)) : gross;
  return { gross, rate, net, vat: gross - net };
}

/**
 * Tách thuế từ số tiền khách trả. rate = null: không phải kê khai, tính nộp thuế.
 * Giảm giá trừ vào tiền hàng trước, còn dư mới trừ phí giao → tổng luôn đúng bằng tổng thanh toán của đơn.
 */
export function invoiceBreakdown(config, buyerType, amounts) {
  const subtotal = Number(amounts.subtotal) || 0;
  const shippingFee = Number(amounts.shippingFee) || 0;
  const discount = Number(amounts.discount) || 0;
  const goodsGross = Math.max(0, subtotal - discount);
  const shipGross = Math.max(0, shippingFee - Math.max(0, discount - subtotal));
  const goods = split(goodsGross, buyerType === 'company' && config.companyNoVat ? null : config.goodsRate);
  const shipping = split(shipGross, config.shippingRate);
  return { goods, shipping, net: goods.net + shipping.net, vat: goods.vat + shipping.vat, total: goodsGross + shipGross };
}

export function rateLabel(rate) {
  return rate === null || rate === undefined ? 'Không kê khai, tính nộp' : rate + '%';
}

const clean = (value, max) => String(value === undefined || value === null ? '' : value).replace(/\s+/g, ' ').trim().slice(0, max);

/** Kiểm tra thông tin người mua trên hoá đơn. Trả { data, errors } — errors rỗng là hợp lệ. */
export function validateInvoiceBuyer(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const type = BUYER_TYPES.includes(src.type) ? src.type : '';
  const data = {
    type,
    name: clean(src.name, 200),
    taxCode: clean(src.taxCode, 20).replace(/[\s.]/g, ''),
    address: clean(src.address, 300),
    email: clean(src.email, 120),
  };
  const errors = {};
  if (!type) errors.type = 'Chọn loại người mua.';
  if (data.name.length < 2) errors.name = type === 'individual' ? 'Nhập họ tên trên hoá đơn.' : 'Nhập tên đơn vị theo đăng ký kinh doanh.';
  if (type === 'individual') {
    if (data.taxCode && !/^(\d{10}|\d{12})$/.test(data.taxCode)) errors.taxCode = 'Số CCCD gồm 12 số, mã số thuế gồm 10 số.';
  } else if (type === 'household') {
    if (!/^(\d{10}(-\d{3})?|\d{12})$/.test(data.taxCode)) errors.taxCode = 'Mã số thuế gồm 10 số, 10 số-3 số, hoặc 12 số CCCD của chủ hộ.';
  } else if (!/^\d{10}(-\d{3})?$/.test(data.taxCode)) {
    errors.taxCode = 'Mã số thuế gồm 10 số, hoặc 10 số kèm "-" và 3 số của chi nhánh.';
  }
  if (data.address.length < 6) errors.address = 'Nhập địa chỉ ghi trên hoá đơn.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) errors.email = 'Nhập email nhận hoá đơn điện tử.';
  return { data, errors };
}

// Phí giao hàng — cấu hình ở Admin → Vận chuyển → Phí giao hàng (bảng app_settings, khoá 'shipping').
// Server là nơi DUY NHẤT tính phí cho đơn; giao diện chỉ hiển thị theo cấu hình công khai (GET /api/shipping).
// Đơn đã đặt giữ phí đã lưu trong orders.shipping_fee — đổi cấu hình không ảnh hưởng đơn cũ.

export const SHIPPING_KEYS = ['standard', 'express'];

/** Giá trị khởi tạo (đúng mức đang áp dụng trước khi có cấu hình) — chỉ dùng khi DB chưa có dòng cấu hình. */
export const SHIPPING_DEFAULTS = {
  freeThreshold: 500000,
  standard: { enabled: true, label: 'Giao tiêu chuẩn', desc: '2–4 ngày · toàn quốc', fee: 30000 },
  express: { enabled: true, label: 'Giao nhanh nội thành', desc: 'Trong 24h · Hà Nội & TP.HCM', fee: 45000 },
};

const MAX_FEE = 10000000;
const MAX_THRESHOLD = 1000000000;

function text(value, max, fallback) {
  const s = String(value === undefined || value === null ? '' : value).replace(/\s+/g, ' ').trim().slice(0, max);
  return s || fallback;
}

function money(value, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0 || n > max) return fallback;
  return Math.round(n);
}

/** Làm sạch cấu hình (từ DB hoặc từ Admin gửi lên). Thiếu / sai → lấy giá trị khởi tạo. */
export function normalizeShipping(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const out = { freeThreshold: money(src.freeThreshold, MAX_THRESHOLD, SHIPPING_DEFAULTS.freeThreshold) };
  for (const key of SHIPPING_KEYS) {
    const d = SHIPPING_DEFAULTS[key];
    const s = src[key] && typeof src[key] === 'object' ? src[key] : {};
    out[key] = {
      enabled: s.enabled === undefined ? d.enabled : s.enabled === true || s.enabled === 1 || s.enabled === '1',
      label: text(s.label, 60, d.label),
      desc: text(s.desc, 120, d.desc),
      fee: money(s.fee, MAX_FEE, d.fee),
    };
  }
  if (!SHIPPING_KEYS.some((key) => out[key].enabled)) out.standard.enabled = true;
  return out;
}

/** Kiểm tra dữ liệu Admin gửi lên; trả lỗi tiếng Việt thay vì lặng lẽ sửa giá trị. */
export function validateShipping(body) {
  if (!body || typeof body !== 'object') return 'Dữ liệu không hợp lệ';
  const t = Number(body.freeThreshold);
  if (!Number.isFinite(t) || t < 0 || t > MAX_THRESHOLD) return 'Mức miễn phí giao hàng không hợp lệ (0 = không miễn phí)';
  let enabled = 0;
  for (const key of SHIPPING_KEYS) {
    const s = body[key];
    if (!s || typeof s !== 'object') return 'Thiếu cấu hình ' + SHIPPING_DEFAULTS[key].label.toLowerCase();
    const fee = Number(s.fee);
    if (!Number.isFinite(fee) || fee < 0 || fee > MAX_FEE) return 'Phí ' + SHIPPING_DEFAULTS[key].label.toLowerCase() + ' không hợp lệ';
    if (!String(s.label || '').trim()) return 'Vui lòng nhập tên hình thức giao hàng';
    if (s.enabled) enabled += 1;
  }
  if (!enabled) return 'Cần bật ít nhất một hình thức giao hàng';
  return '';
}

export async function loadShipping(env) {
  try {
    const row = await env.DB.prepare("SELECT value FROM app_settings WHERE key = 'shipping'").first();
    return normalizeShipping(row && row.value ? JSON.parse(row.value) : null);
  } catch (_) {
    return normalizeShipping(null);
  }
}

/** Phí cho một đơn. Miễn phí theo ngưỡng chỉ áp cho giao tiêu chuẩn; freeThreshold = 0 → không miễn phí. */
export function shippingFeeOf(config, method, subtotal) {
  const option = config[method];
  if (!option) return config.standard.fee;
  if (method === 'standard' && config.freeThreshold > 0 && subtotal >= config.freeThreshold) return 0;
  return option.fee;
}

/** Hình thức giao hợp lệ: đúng khoá và đang bật; không thì lấy hình thức đầu tiên đang bật. */
export function shippingMethodOf(config, requested) {
  if (SHIPPING_KEYS.includes(requested) && config[requested].enabled) return requested;
  return SHIPPING_KEYS.find((key) => config[key].enabled) || 'standard';
}

const vnd = (n) => new Intl.NumberFormat('vi-VN').format(Number(n) || 0) + '₫';

/** Bảng phí cho trang Chính sách vận chuyển (bản HTML cho Google). */
export function shippingRates(config) {
  return SHIPPING_KEYS.filter((key) => config[key].enabled).map((key) => ({
    name: config[key].label,
    price: vnd(config[key].fee),
    time: config[key].desc,
    note: key === 'standard' && config.freeThreshold > 0 ? 'Miễn phí cho đơn từ ' + vnd(config.freeThreshold) : '',
  }));
}

/** Dạng công khai cho giao diện (giỏ hàng, thanh toán, trang sản phẩm, chính sách giao hàng). */
export function publicShipping(config) {
  return {
    freeThreshold: config.freeThreshold,
    options: SHIPPING_KEYS.filter((key) => config[key].enabled).map((key) => ({
      key, label: config[key].label, desc: config[key].desc, fee: config[key].fee,
      freeFrom: key === 'standard' && config.freeThreshold > 0 ? config.freeThreshold : null,
    })),
  };
}

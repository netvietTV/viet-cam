// Bảng giá sỉ công khai (đồng/kg) — dùng CHUNG cho server và giao diện.
// Chủ dự án chốt 01/01/2027: trên web ghi giá sỉ, bán sỉ. Sửa trong Admin → Bảng giá sỉ → Giá sỉ công khai
// (app_settings, khoá 'wholesale'). Chưa lưu lần nào thì dùng WHOLESALE_DEFAULTS.
// Chỉ là giá THAM KHẢO để khách biết trước; giá chốt theo báo giá. Không ảnh hưởng giá đặt hàng online.

export const WHOLESALE_GROUPS = [
  { key: 'gao', label: 'Gạo' },
  { key: 'lua-kho', label: 'Lúa khô' },
  { key: 'lua-tuoi', label: 'Lúa tươi' },
];
export const WHOLESALE_MAX_ITEMS = 120;
export const WHOLESALE_MAX_PRICE = 1_000_000;
export const WHOLESALE_MAX_TONS = 1_000_000;

const row = (group, name, price, tons, productId = '') => ({ group, name, price, tons, productId });

export const WHOLESALE_DEFAULTS = {
  enabled: true,
  date: '2027-01-01',
  items: [
    row('gao', 'Gạo Đài Thơm 8', 12875, 8500, 'ut-hanh-dai-thom-8-5kg'),
    row('gao', 'Gạo Hương Lài', 19055, 2450),
    row('gao', 'Gạo Sóc', 13390, 2400),
    row('gao', 'Nếp Long An', 11948, 1752, 'ut-hanh-nep-5kg'),
    row('gao', 'Gạo 5451', 12669, 1850, 'ut-hanh-5451-5kg'),
    row('gao', 'Tấm', 12669, 1150),
    row('lua-kho', 'Lúa Đài Thơm 8 Đắk Lắk', 10475, 1652),
    row('lua-kho', 'Lúa Huyết Rồng', 8240, 1100),
    row('lua-kho', 'Nếp khô Long An', 8827, 1270),
    row('lua-kho', 'Lúa Hương Lài', 10341, 2535),
    row('lua-kho', 'Lúa ST vuông tôm', 13411, 1570),
    row('lua-kho', 'Lúa Đài Thơm 8', 10341, 5800),
    row('lua-kho', 'Lúa Sóc', 8940, 2750),
    row('lua-tuoi', 'Lúa Đài Thơm 8 Bạc Liêu', 7828, 1203),
    row('lua-tuoi', 'Lúa OM Bạc Liêu', 7519, 1652),
    row('lua-tuoi', 'Lúa Nàng Hoa Bạc Liêu', 8034, 1800),
    row('lua-tuoi', 'Lúa ST Bạc Liêu', 8549, 1050),
    row('lua-tuoi', 'Lúa Đài Thơm Cà Mau', 7828, 3650),
    row('lua-tuoi', 'Lúa ST Cà Mau', 9064, 1850),
    row('lua-tuoi', 'Lúa Đài Thơm Sóc Trăng', 7983, 1500),
    row('lua-tuoi', 'Lúa ST Sóc Trăng', 9116, 1300),
    row('lua-tuoi', 'Nếp Cẩm Sóc Trăng', 8137, 1465),
    row('lua-tuoi', 'Lúa Nhật Sóc Trăng', 8343, 4800),
    row('lua-tuoi', 'Lúa ST vuông tôm', 9476, 2560),
    row('lua-tuoi', 'Lúa Jasmine', 7107, 2130),
  ],
};

const GROUP_KEYS = WHOLESALE_GROUPS.map((g) => g.key);
const text = (value, max) => String(value === null || value === undefined ? '' : value).replace(/\s+/g, ' ').trim().slice(0, max);
const validDate = (value) => /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;

/** Câu báo lỗi đầu tiên của bảng giá gửi lên, '' nếu hợp lệ. */
export function validateWholesale(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.items)) return 'Dữ liệu bảng giá không hợp lệ';
  if (!validDate(text(raw.date, 20))) return 'Chọn ngày áp dụng của bảng giá';
  if (raw.items.length > WHOLESALE_MAX_ITEMS) return 'Bảng giá tối đa ' + WHOLESALE_MAX_ITEMS + ' dòng';
  const linked = new Set();
  for (const [i, item] of raw.items.entries()) {
    const at = 'Dòng ' + (i + 1) + ': ';
    if (!item || typeof item !== 'object') return at + 'dữ liệu không hợp lệ';
    if (!GROUP_KEYS.includes(item.group)) return at + 'chọn nhóm hàng';
    if (!text(item.name, 120)) return at + 'nhập tên hàng';
    const price = Number(item.price);
    if (!Number.isInteger(price) || price <= 0 || price > WHOLESALE_MAX_PRICE) return at + 'giá phải là số nguyên từ 1 đến 1.000.000 đồng/kg';
    // Số lượng (tấn) không bắt buộc; 0 hoặc để trống → web hiện "Liên hệ".
    const tons = Number(item.tons || 0);
    if (!Number.isFinite(tons) || tons < 0 || tons > WHOLESALE_MAX_TONS) return at + 'số lượng phải từ 0 đến 1.000.000 tấn';
    const productId = text(item.productId, 80);
    if (productId && linked.has(productId)) return at + 'sản phẩm này đã gắn ở dòng khác';
    if (productId) linked.add(productId);
  }
  return '';
}

/** Bảng giá đã chuẩn hoá; dữ liệu lưu bị hỏng → bảng mặc định. */
export function normalizeWholesale(raw) {
  const src = raw && !validateWholesale(raw) ? raw : WHOLESALE_DEFAULTS;
  return {
    enabled: src.enabled !== false,
    date: src.date,
    items: src.items.map((item) => ({
      group: item.group, name: text(item.name, 120), price: Number(item.price), tons: Math.round(Number(item.tons || 0) * 1000) / 1000, productId: text(item.productId, 80),
    })),
  };
}

/** Các nhóm có hàng, đúng thứ tự Gạo → Lúa khô → Lúa tươi. */
export function wholesaleGroups(table) {
  if (!table || !table.enabled) return [];
  return WHOLESALE_GROUPS
    .map((g) => ({ ...g, items: table.items.filter((item) => item.group === g.key) }))
    .filter((g) => g.items.length);
}

/** Giá sỉ đồng/kg gắn với một sản phẩm trên web, 0 nếu chưa gắn. */
export function wholesalePriceOf(table, productId) {
  if (!table || !table.enabled || !productId) return 0;
  const found = table.items.find((item) => item.productId === productId);
  return found ? found.price : 0;
}

/** 1652 → '1.652', 0 → 'Liên hệ' */
export const tonsText = (tons) => (Number(tons) > 0 ? Number(tons).toLocaleString('vi-VN', { maximumFractionDigits: 3 }) : 'Liên hệ');

export const KG_PER_TON = 1000;

/** Số tấn khách gõ: '2,5' = '2.5' = hai tấn rưỡi; '1.000' = một nghìn (dấu chấm + đúng 3 số là hàng nghìn); sai hoặc quá giới hạn → 0. */
export function parseTons(value) {
  let t = String(value || '').trim();
  if (/^[1-9]\d{0,2}(\.\d{3})+(,\d{1,3})?$/.test(t)) t = t.replace(/\./g, '');
  t = t.replace(',', '.');
  if (!/^\d+(\.\d{1,3})?$/.test(t)) return 0;
  const n = Number(t);
  return n > 0 && n <= WHOLESALE_MAX_TONS ? n : 0;
}

/** Thành tiền (đồng) của số tấn theo giá đồng/kg. */
export const tonsAmount = (pricePerKg, tons) => Math.round(Number(pricePerKg) * Math.round(Number(tons) * KG_PER_TON));

/** '2027-01-01' → '01/01/2027' */
export const wholesaleDate = (date) => String(date || '').split('-').reverse().join('/');

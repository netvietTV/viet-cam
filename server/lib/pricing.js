// Bộ tính giá (GĐ4 mục 2). Server là nơi DUY NHẤT quyết định giá — không tin giá do trình duyệt gửi lên.
//
// Thứ tự ưu tiên cho MỖI dòng hàng:
//   1. Giá thoả thuận riêng của khách (customer_prices) đang hiệu lực.
//   2. Giá sỉ theo số lượng: các bảng giá đang bật, trong thời gian áp dụng, được gán cho một nhóm mà
//      tài khoản THUỘC VỀ (wholesale / agent / distributor — chỉ có sau khi hồ sơ được duyệt).
//      Trong các bậc có ngưỡng min_kg mà khối lượng dòng hàng đạt tới (mọi bảng khớp), lấy giá thấp nhất.
//   3. Giá lẻ (kể cả giá Flash Sale nếu đang chạy).
// Flash Sale và mã giảm giá CHỈ dành cho dòng hàng tính giá lẻ: dòng đã có giá sỉ / giá riêng thì không
// cộng thêm Flash Sale; đơn có dòng giá sỉ / giá riêng thì không dùng được mã giảm giá (không cộng dồn).
// Khối lượng dòng hàng = số túi × products.weight_kg. Sản phẩm chưa khai khối lượng chỉ áp được bậc từ 0 kg.

import { PARTNER_TYPES } from './partners.js';

export const PRICE_SOURCES = {
  retail: 'Giá lẻ',
  flash: 'Giá Flash Sale',
  price_list: 'Giá sỉ',
  customer: 'Giá riêng',
};

/** Số túi tối đa một dòng: khách lẻ như cũ, khách đối tác được đặt số lượng lớn (vẫn giới hạn bởi tồn kho). */
export const RETAIL_MAX_QTY = 99;
export const PARTNER_MAX_QTY = 9999;

const nowSec = () => Math.floor(Date.now() / 1000);

export function partnerRolesOf(roleKeys = []) {
  return roleKeys.filter((key) => PARTNER_TYPES.includes(key));
}

/** Khối lượng của một dòng hàng (kg). */
export function lineKg(weightKg, qty) {
  const w = Number(weightKg);
  return Number.isFinite(w) && w > 0 ? Math.round(w * qty * 1000) / 1000 : 0;
}

/**
 * Nạp toàn bộ dữ liệu giá đối tác cần cho các sản phẩm `productIds` của một tài khoản.
 * Trả về { customer: Map<productId, row>, tiers: Map<productId, [{minKg, unitPrice, listId, listName}]> }.
 * Tài khoản không phải đối tác và không có giá riêng → rỗng (không truy vấn bảng giá).
 */
export async function loadPartnerPricing(env, userId, roleKeys, productIds, now = nowSec()) {
  const out = { customer: new Map(), tiers: new Map() };
  if (!userId || !productIds.length) return out;
  const ids = [...new Set(productIds)];
  const ph = ids.map(() => '?').join(',');
  const groups = partnerRolesOf(roleKeys);

  const [customerRes, tierRes] = await Promise.all([
    env.DB.prepare(
      `SELECT product_id, unit_price, ends_at FROM customer_prices
       WHERE user_id = ? AND product_id IN (${ph})
         AND (starts_at IS NULL OR starts_at <= ?) AND (ends_at IS NULL OR ends_at > ?)`,
    ).bind(userId, ...ids, now, now).all(),
    groups.length
      ? env.DB.prepare(
          `SELECT i.product_id, i.min_kg, i.unit_price, l.id AS list_id, l.name AS list_name, l.ends_at
           FROM price_list_items i
           JOIN price_lists l ON l.id = i.price_list_id
           WHERE i.product_id IN (${ph}) AND l.status = 'active'
             AND (l.starts_at IS NULL OR l.starts_at <= ?) AND (l.ends_at IS NULL OR l.ends_at > ?)
             AND EXISTS (SELECT 1 FROM price_list_groups g WHERE g.price_list_id = l.id AND g.role_key IN (${groups.map(() => '?').join(',')}))
           ORDER BY i.product_id, i.min_kg`,
        ).bind(...ids, now, now, ...groups).all()
      : { results: [] },
  ]);

  for (const r of customerRes.results || []) {
    out.customer.set(r.product_id, { unitPrice: Number(r.unit_price), endsAt: r.ends_at ? Number(r.ends_at) : null });
  }
  for (const r of tierRes.results || []) {
    const list = out.tiers.get(r.product_id) || [];
    list.push({ minKg: Number(r.min_kg), unitPrice: Number(r.unit_price), listId: r.list_id, listName: r.list_name });
    out.tiers.set(r.product_id, list);
  }
  return out;
}

/** Bậc giá sỉ áp được cho một dòng (giá thấp nhất trong các bậc đạt ngưỡng), hoặc null. */
export function bestTier(tiers, kg) {
  let best = null;
  for (const t of tiers || []) {
    if (t.minKg > kg) continue;
    if (!best || t.unitPrice < best.unitPrice) best = t;
  }
  return best;
}

/**
 * Giá của một dòng hàng.
 * product: { id, price, weight_kg, fl_price? } — fl_price là giá Flash Sale đang chạy (nếu có).
 * Trả về { unitPrice, source, retailPrice, listName, kg, flash }.
 */
export function priceLine(product, qty, pricing) {
  const retailPrice = Number(product.price);
  const kg = lineKg(product.weight_kg, qty);
  const custom = pricing && pricing.customer.get(product.id);
  if (custom) return { unitPrice: custom.unitPrice, source: 'customer', retailPrice, listName: '', kg, flash: false };
  const tier = pricing ? bestTier(pricing.tiers.get(product.id), kg) : null;
  if (tier) return { unitPrice: tier.unitPrice, source: 'price_list', retailPrice, listName: tier.listName, kg, flash: false };
  if (product.fl_price) return { unitPrice: Number(product.fl_price), source: 'flash', retailPrice, listName: '', kg, flash: true };
  return { unitPrice: retailPrice, source: 'retail', retailPrice, listName: '', kg, flash: false };
}

/** Bảng bậc giá hiển thị cho khách đối tác ở trang sản phẩm: gộp các bảng, mỗi ngưỡng lấy giá thấp nhất. */
export function displayTiers(pricing, productId) {
  const byKg = new Map();
  for (const t of pricing.tiers.get(productId) || []) {
    const cur = byKg.get(t.minKg);
    if (!cur || t.unitPrice < cur.unitPrice) byKg.set(t.minKg, t);
  }
  return [...byKg.values()].sort((a, b) => a.minKg - b.minKg).map((t) => ({ minKg: t.minKg, unitPrice: t.unitPrice }));
}

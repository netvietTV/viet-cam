// Giá cho khách đang đăng nhập (GĐ4 mục 2) — chỉ để HIỂN THỊ; khi đặt hàng server tính lại từ đầu.
//   GET  /api/pricing/products?ids=a,b     bậc giá sỉ + giá riêng của tài khoản cho các sản phẩm
//   GET  /api/pricing/wholesale            bảng giá sỉ công khai (đồng/kg) — ai cũng xem được
//   POST /api/pricing/wholesale/order      khách đăng nhập đặt mua sỉ theo tấn → tạo đơn hàng (giá, tồn do server kiểm tra)
//   POST /api/pricing/quote { items:[{id, qty}] }   đơn giá từng dòng theo đúng quy tắc khi đặt hàng
// Khách chưa đăng nhập / khách lẻ: chỉ nhận giá lẻ (và Flash Sale) như trang sản phẩm.

import { json, bad, cleanText, clampInt } from '../lib/http.js';
import { currentUser } from '../lib/auth.js';
import { loadAccess } from '../lib/rbac.js';
import { LIVE_FLASH } from '../lib/flash.js';
import { createWholesaleOrder, loadStock, publicTable } from '../lib/wholesale.js';
import {
  PARTNER_MAX_QTY, PRICE_SOURCES, RETAIL_MAX_QTY, displayTiers, loadPartnerPricing, partnerRolesOf, priceLine,
} from '../lib/pricing.js';

const NO_STORE = { 'Cache-Control': 'private, no-store' };

async function viewer(request, env) {
  let user = null;
  try { user = await currentUser(request, env); } catch (_) { user = null; }
  if (!user) return { user: null, roleKeys: [], partnerRoles: [] };
  const access = await loadAccess(env, user.id);
  return { user, roleKeys: access.roleKeys, partnerRoles: partnerRolesOf(access.roleKeys) };
}

async function productPricing(request, env, url) {
  const ids = String(url.searchParams.get('ids') || '').split(',').map((s) => cleanText(s, 80)).filter(Boolean).slice(0, 60);
  const v = await viewer(request, env);
  if (!v.user || !ids.length) return json({ partner: false, groups: [], products: {} }, 200, NO_STORE);
  const pricing = await loadPartnerPricing(env, v.user.id, v.roleKeys, ids);
  const { results } = await env.DB.prepare(
    `SELECT id, price, weight_kg FROM products WHERE id IN (${ids.map(() => '?').join(',')})`,
  ).bind(...ids).all();
  const products = {};
  for (const p of results || []) {
    const custom = pricing.customer.get(p.id);
    const tiers = displayTiers(pricing, p.id);
    if (!custom && !tiers.length) continue;
    products[p.id] = {
      retailPrice: Number(p.price),
      weightKg: p.weight_kg ? Number(p.weight_kg) : null,
      customerPrice: custom ? custom.unitPrice : null,
      customerPriceEndsAt: custom ? custom.endsAt : null,
      tiers,
    };
  }
  return json({ partner: v.partnerRoles.length > 0, groups: v.partnerRoles, products }, 200, NO_STORE);
}

async function quote(request, env) {
  let body;
  try { body = await request.json(); } catch (_) { return bad('Dữ liệu không hợp lệ'); }
  const v = await viewer(request, env);
  const maxQty = v.partnerRoles.length ? PARTNER_MAX_QTY : RETAIL_MAX_QTY;
  const wanted = new Map();
  for (const item of (Array.isArray(body.items) ? body.items : []).slice(0, 40)) {
    const id = cleanText(item && item.id, 80);
    if (!id) continue;
    const qty = clampInt(item && item.qty, 1, maxQty, 1);
    wanted.set(id, Math.min(maxQty, (wanted.get(id) || 0) + qty));
  }
  if (!wanted.size) return json({ lines: [], subtotal: 0, hasPartnerPrice: false, hasFlash: false, maxQty }, 200, NO_STORE);
  const ids = [...wanted.keys()];
  const { results } = await env.DB.prepare(
    `SELECT p.id, p.price, p.weight_kg, p.stock, p.active, lf.fl_price
     FROM products p LEFT JOIN ${LIVE_FLASH} lf ON lf.fl_product_id = p.id WHERE p.id IN (${ids.map(() => '?').join(',')})`,
  ).bind(...ids).all();
  const pricing = v.user ? await loadPartnerPricing(env, v.user.id, v.roleKeys, ids) : null;
  const lines = [];
  let subtotal = 0;
  for (const p of results || []) {
    if (Number(p.active) === 0) continue;
    const qty = wanted.get(p.id);
    const q = priceLine(p, qty, pricing);
    subtotal += q.unitPrice * qty;
    lines.push({
      id: p.id, qty, unitPrice: q.unitPrice, retailPrice: q.retailPrice, source: q.source,
      sourceLabel: PRICE_SOURCES[q.source], listName: q.listName, kg: q.kg, lineTotal: q.unitPrice * qty, stock: Number(p.stock),
    });
  }
  const hasPartnerPrice = lines.some((l) => l.source === 'price_list' || l.source === 'customer');
  // Giỏ có dòng giá Flash Sale → không dùng kèm mã giảm giá (server chặn lại khi đặt hàng).
  const hasFlash = lines.some((l) => l.source === 'flash');
  return json({ lines, subtotal, hasPartnerPrice, hasFlash, maxQty, partner: v.partnerRoles.length > 0 }, 200, NO_STORE);
}

export async function handle(request, env, segments, url) {
  if (segments[0] !== 'pricing') return null;
  if (segments[1] === 'products' && request.method === 'GET') return productPricing(request, env, url);
  if (segments[1] === 'wholesale' && !segments[2] && request.method === 'GET') {
    return json({ wholesale: publicTable(await loadStock(env)) }, 200, { 'Cache-Control': 'public, max-age=30' });
  }
  if (segments[1] === 'wholesale' && segments[2] === 'order' && request.method === 'POST') return createWholesaleOrder(request, env);
  if (segments[1] === 'quote' && request.method === 'POST') return quote(request, env);
  return null;
}

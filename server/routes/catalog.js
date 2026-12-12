import { json, bad, cleanText, clampInt, number, cacheGet, cacheSet, checkRateLimit } from '../lib/http.js';
import { requireUser } from '../lib/auth.js';
import { VOUCHER_AVAILABLE_SQL } from './orders.js';

const nowSec = () => Math.floor(Date.now() / 1000);

const EFFECTIVE_PRICE = 'CASE WHEN is_flash = 1 AND flash_price IS NOT NULL THEN flash_price ELSE price END';

const SORTS = {
  popular: 'sold DESC, sort_index ASC',
  newest: 'created_at DESC, sort_index ASC',
  'price-asc': EFFECTIVE_PRICE + ' ASC',
  'price-desc': EFFECTIVE_PRICE + ' DESC',
  discount: '(COALESCE(price_old, price) - ' + EFFECTIVE_PRICE + ') DESC',
  rating: 'rating DESC, review_count DESC',
};

export function mapProduct(row) {
  const finalPrice = row.is_flash && row.flash_price ? row.flash_price : row.price;
  const reference = row.price_old || row.price;
  let images = [];
  try { images = JSON.parse(row.images || '[]'); } catch (_) { images = []; }
  if (!Array.isArray(images) || images.length === 0) images = [row.thumb];
  return {
    id: row.id,
    slug: row.slug || row.id,
    name: row.name,
    categorySlug: row.category_slug,
    brand: row.brand || 'Việt Cam',
    price: row.price,
    priceOld: row.price_old || null,
    flashPrice: row.flash_price || null,
    isFlash: !!row.is_flash,
    finalPrice,
    discountPercent: reference > finalPrice ? Math.round(((reference - finalPrice) / reference) * 100) : 0,
    thumb: row.thumb,
    images,
    badge: row.badge || '',
    short: row.short || '',
    description: row.description || '',
    sold: row.sold || 0,
    rating: row.rating || 0,
    reviewCount: row.review_count || 0,
    stock: row.stock || 0,
    active: row.active !== 0,
    // Bán theo túi; giá/kg chỉ để khách so sánh (làm tròn tới đồng). Chưa khai báo khối lượng → null.
    weightKg: Number(row.weight_kg) > 0 ? Number(row.weight_kg) : null,
    pricePerKg: Number(row.weight_kg) > 0 ? Math.round(finalPrice / Number(row.weight_kg)) : null,
  };
}

export function flashEndsAt() {
  const now = new Date();
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 0);
  if (end.getTime() <= now.getTime()) end.setDate(end.getDate() + 1);
  return end.getTime();
}

async function loadCategories(env) {
  const cached = await cacheGet(env, 'cache:categories');
  if (Array.isArray(cached) && cached.length) return cached;
  const { results } = await env.DB.prepare('SELECT slug, name, icon, tint FROM categories ORDER BY sort_order ASC').all();
  const list = results || [];
  if (list.length) await cacheSet(env, 'cache:categories', list, 600);
  return list;
}

export function mapBanner(b) {
  return {
    id: b.id, placement: b.placement, eyebrow: b.eyebrow || '', title: b.title, sub: b.sub || '',
    image: b.image || '', tone: b.tone || 'red', icon: b.icon || '',
    cta: [
      b.cta1_label && b.cta1_href ? { label: b.cta1_label, href: b.cta1_href } : null,
      b.cta2_label && b.cta2_href ? { label: b.cta2_label, href: b.cta2_href } : null,
    ].filter(Boolean),
  };
}

async function handleHome(env) {
  const cached = await cacheGet(env, 'cache:home');
  if (cached && cached.categories && cached.flash && cached.banners) return json(cached);

  const now = Math.floor(Date.now() / 1000);
  const [categories, bannerRes, flashRes, bestRes, giftRes, voucherRes, statsRes] = await Promise.all([
    loadCategories(env),
    // Banner đang bật và trong khung giờ hẹn (nếu có).
    env.DB.prepare(
      `SELECT * FROM banners WHERE active = 1
         AND (starts_at IS NULL OR starts_at <= ?) AND (ends_at IS NULL OR ends_at >= ?)
       ORDER BY placement, sort_order ASC, created_at ASC`,
    ).bind(now, now).all(),
    env.DB.prepare(
      'SELECT * FROM products WHERE active = 1 AND is_flash = 1 ORDER BY sold DESC LIMIT 8',
    ).all(),
    env.DB.prepare(
      'SELECT * FROM products WHERE active = 1 ORDER BY sold DESC, sort_index ASC LIMIT 8',
    ).all(),
    env.DB.prepare(
      "SELECT * FROM products WHERE active = 1 AND category_slug = 'qua-tang' ORDER BY sort_index ASC LIMIT 4",
    ).all(),
    // Chỉ hiện mã đang dùng được (đã bắt đầu, chưa hết hạn, còn lượt) — trước đây mã hết hạn vẫn hiện.
    env.DB.prepare('SELECT code, kind, value, max_discount, min_order, label FROM vouchers WHERE ' + VOUCHER_AVAILABLE_SQL + ' ORDER BY min_order ASC LIMIT 4')
      .bind(nowSec(), nowSec()).all(),
    env.DB.prepare(
      `SELECT (SELECT COUNT(*) FROM products WHERE active = 1) AS products,
              (SELECT COUNT(*) FROM app_users) AS customers,
              (SELECT COUNT(*) FROM orders) AS orders`,
    ).first(),
  ]);

  const banners = (bannerRes.results || []).map(mapBanner);
  const payload = {
    categories,
    banners: {
      hero: banners.filter((b) => b.placement === 'hero'),
      side: banners.filter((b) => b.placement === 'side').slice(0, 2),
    },
    flash: { endsAt: flashEndsAt(), items: (flashRes.results || []).map(mapProduct) },
    bestsellers: (bestRes.results || []).map(mapProduct),
    giftSets: (giftRes.results || []).map(mapProduct),
    vouchers: voucherRes.results || [],
    stats: {
      products: Number((statsRes && statsRes.products) || 0),
      customers: Number((statsRes && statsRes.customers) || 0),
      orders: Number((statsRes && statsRes.orders) || 0),
    },
  };
  await cacheSet(env, 'cache:home', payload, 45);
  return json(payload);
}

async function handleList(env, url) {
  const params = url.searchParams;
  const page = clampInt(params.get('page'), 1, 500, 1);
  const pageSize = clampInt(params.get('pageSize'), 1, 40, 12);
  const category = cleanText(params.get('category'), 60);
  const q = cleanText(params.get('q'), 80);
  const flash = params.get('flash') === '1';
  const sortKey = SORTS[cleanText(params.get('sort'), 20)] ? cleanText(params.get('sort'), 20) : 'popular';
  const maxPrice = number(params.get('maxPrice'), 0);
  const minPrice = number(params.get('minPrice'), 0);

  const where = ['active = 1'];
  const binds = [];
  if (category && category !== 'all') { where.push('category_slug = ?'); binds.push(category); }
  if (flash) where.push('is_flash = 1');
  if (q) { where.push('(name LIKE ? OR brand LIKE ?)'); binds.push('%' + q + '%', '%' + q + '%'); }
  if (maxPrice > 0) { where.push(EFFECTIVE_PRICE + ' <= ?'); binds.push(maxPrice); }
  if (minPrice > 0) { where.push(EFFECTIVE_PRICE + ' >= ?'); binds.push(minPrice); }

  const whereSql = where.join(' AND ');
  const offset = (page - 1) * pageSize;

  const [rows, totalRow] = await Promise.all([
    env.DB.prepare(
      `SELECT * FROM products WHERE ${whereSql} ORDER BY ${SORTS[sortKey]} LIMIT ? OFFSET ?`,
    ).bind(...binds, pageSize, offset).all(),
    env.DB.prepare(`SELECT COUNT(*) AS n FROM products WHERE ${whereSql}`).bind(...binds).first(),
  ]);

  const total = Number((totalRow && totalRow.n) || 0);
  return json({
    items: (rows.results || []).map(mapProduct),
    page,
    pageSize,
    total,
    hasMore: offset + (rows.results || []).length < total,
    sort: sortKey,
  });
}

async function handleDetail(env, id) {
  const row = await env.DB.prepare('SELECT * FROM products WHERE id = ? AND active = 1').bind(id).first();
  if (!row) return bad('Sản phẩm không tồn tại hoặc đã ngừng kinh doanh', 404);
  const product = mapProduct(row);

  const [reviews, related, vouchers] = await Promise.all([
    env.DB.prepare(
      'SELECT id, name, rating, content, created_at FROM reviews WHERE product_id = ? ORDER BY created_at DESC LIMIT 6',
    ).bind(id).all(),
    env.DB.prepare(
      'SELECT * FROM products WHERE active = 1 AND category_slug = ? AND id <> ? ORDER BY sold DESC LIMIT 6',
    ).bind(row.category_slug, id).all(),
    env.DB.prepare('SELECT code, kind, value, max_discount, min_order, label FROM vouchers WHERE ' + VOUCHER_AVAILABLE_SQL + ' AND min_order <= ? ORDER BY value DESC LIMIT 3')
      .bind(nowSec(), nowSec(), row.price).all(),
  ]);

  return json({
    product,
    reviews: reviews.results || [],
    related: (related.results || []).map(mapProduct),
    vouchers: vouchers.results || [],
  });
}

async function postReview(request, env, productId) {
  const { user, response } = await requireUser(request, env);
  if (!user) return response;

  let body;
  try { body = await request.json(); } catch (_) { return bad('Dữ liệu không hợp lệ'); }
  const content = cleanText(body.content, 800);
  const rating = clampInt(body.rating, 1, 5, 5);
  if (content.length < 5) return bad('Vui lòng nhập nội dung đánh giá (tối thiểu 5 ký tự)');
  if (!(await checkRateLimit(request, 'review:' + user.id, 6, 3600))) {
    return bad('Bạn đã gửi quá nhiều đánh giá, vui lòng thử lại sau', 429);
  }

  const exists = await env.DB.prepare('SELECT id FROM products WHERE id = ?').bind(productId).first();
  if (!exists) return bad('Sản phẩm không tồn tại', 404);

  await env.DB.prepare(
    'INSERT INTO reviews (id, product_id, user_id, name, rating, content, created_at) VALUES (?,?,?,?,?,?,?)',
  ).bind(crypto.randomUUID(), productId, user.id, user.name || 'Khách hàng', rating, content, Math.floor(Date.now() / 1000)).run();

  await env.DB.prepare(
    'UPDATE products SET review_count = review_count + 1 WHERE id = ?',
  ).bind(productId).run();

  return json({ ok: true });
}

export async function handle(request, env, segments, url) {
  if (segments[0] === 'categories' && request.method === 'GET') {
    return json({ categories: await loadCategories(env) });
  }
  if (segments[0] === 'home' && request.method === 'GET') {
    return handleHome(env);
  }
  if (segments[0] === 'products') {
    if (!segments[1] && request.method === 'GET') return handleList(env, url);
    if (segments[1] && !segments[2] && request.method === 'GET') return handleDetail(env, segments[1]);
    if (segments[1] && segments[2] === 'reviews' && request.method === 'POST') {
      return postReview(request, env, segments[1]);
    }
  }
  return null;
}

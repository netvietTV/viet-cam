import { json, bad, cleanText, clampInt, number, cacheGet, cacheSet, checkRateLimit } from '../lib/http.js';
import { notify } from '../lib/notify.js';
import { requireUser } from '../lib/auth.js';
import { VOUCHER_AVAILABLE_SQL } from './orders.js';
import { PRODUCTS_WITH_FLASH, LIVE_FLASH, EFFECTIVE_PRICE, flashOf, nextUpcomingSale } from '../lib/flash.js';

const nowSec = () => Math.floor(Date.now() / 1000);

const SORTS = {
  popular: 'p.sold DESC, p.sort_index ASC',
  newest: 'p.created_at DESC, p.sort_index ASC',
  // Sản phẩm "Giá liên hệ" (giá 0) luôn xếp sau khi sắp theo giá.
  'price-asc': '(p.price <= 0) ASC, ' + EFFECTIVE_PRICE + ' ASC',
  'price-desc': '(p.price <= 0) ASC, ' + EFFECTIVE_PRICE + ' DESC',
  discount: '(COALESCE(p.price_old, p.price) - ' + EFFECTIVE_PRICE + ') DESC',
  rating: 'p.rating DESC, p.review_count DESC',
};

export function mapProduct(row) {
  // Giá flash chỉ đến từ chương trình Flash Sale đang chạy (xem server/lib/flash.js) — không dùng cột cũ
  // products.flash_price / is_flash nữa.
  const flash = flashOf(row);
  const finalPrice = flash ? flash.price : row.price;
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
    flashPrice: flash ? flash.price : null,
    isFlash: !!flash,
    flash,
    finalPrice,
    // Giá bán = 0 → "Giá liên hệ": không bán online (không thêm giỏ, server chặn đặt đơn), khách gọi / nhắn để báo giá.
    contactPrice: !(Number(row.price) > 0),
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
  const [categories, bannerRes, flashRes, bestRes, giftRes, voucherRes, statsRes, upcoming] = await Promise.all([
    loadCategories(env),
    // Banner đang bật và trong khung giờ hẹn (nếu có).
    env.DB.prepare(
      `SELECT * FROM banners WHERE active = 1
         AND (starts_at IS NULL OR starts_at <= ?) AND (ends_at IS NULL OR ends_at >= ?)
       ORDER BY placement, sort_order ASC, created_at ASC`,
    ).bind(now, now).all(),
    env.DB.prepare(
      PRODUCTS_WITH_FLASH + ' WHERE p.active = 1 AND lf.fl_price IS NOT NULL ORDER BY lf.fl_sort ASC, p.sold DESC LIMIT 8',
    ).all(),
    env.DB.prepare(
      PRODUCTS_WITH_FLASH + ' WHERE p.active = 1 ORDER BY p.sold DESC, p.sort_index ASC LIMIT 8',
    ).all(),
    env.DB.prepare(
      PRODUCTS_WITH_FLASH + " WHERE p.active = 1 AND p.category_slug = 'qua-tang' ORDER BY p.sort_index ASC LIMIT 4",
    ).all(),
    // Chỉ hiện mã đang dùng được (đã bắt đầu, chưa hết hạn, còn lượt) — trước đây mã hết hạn vẫn hiện.
    env.DB.prepare('SELECT code, kind, value, max_discount, min_order, label FROM vouchers WHERE ' + VOUCHER_AVAILABLE_SQL + ' ORDER BY min_order ASC LIMIT 4')
      .bind(nowSec(), nowSec()).all(),
    env.DB.prepare(
      `SELECT (SELECT COUNT(*) FROM products WHERE active = 1) AS products,
              (SELECT COUNT(*) FROM app_users) AS customers,
              (SELECT COUNT(*) FROM orders) AS orders`,
    ).first(),
    nextUpcomingSale(env),
  ]);
  const flashItems = (flashRes.results || []).map(mapProduct);
  // Hạn chót thật của chương trình đang chạy (sớm nhất nếu có nhiều) — không còn đồng hồ giả 23:59 mỗi ngày.
  const flashEnds = flashItems.reduce((m, p) => (p.flash && (!m || p.flash.endsAt < m) ? p.flash.endsAt : m), 0);

  const banners = (bannerRes.results || []).map(mapBanner);
  const payload = {
    categories,
    banners: {
      hero: banners.filter((b) => b.placement === 'hero'),
      side: banners.filter((b) => b.placement === 'side').slice(0, 2),
    },
    flash: { endsAt: flashEnds || null, items: flashItems, upcoming: flashItems.length ? null : upcoming },
    bestsellers: (bestRes.results || []).map(mapProduct),
    giftSets: (giftRes.results || []).map(mapProduct),
    vouchers: voucherRes.results || [],
    stats: {
      products: Number((statsRes && statsRes.products) || 0),
      customers: Number((statsRes && statsRes.customers) || 0),
      orders: Number((statsRes && statsRes.orders) || 0),
    },
  };
  // Không giữ cache qua mốc bắt đầu / kết thúc của Flash Sale để trang chủ đổi trạng thái đúng giờ.
  const boundary = [flashEnds, upcoming && upcoming.startsAt].filter(Boolean).map((t) => Math.ceil((t - Date.now()) / 1000));
  const ttl = Math.max(5, Math.min(45, ...boundary.filter((n) => n > 0)));
  await cacheSet(env, 'cache:home', payload, ttl);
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

  const where = ['p.active = 1'];
  const binds = [];
  if (category && category !== 'all') { where.push('p.category_slug = ?'); binds.push(category); }
  if (flash) where.push('lf.fl_price IS NOT NULL');
  if (q) { where.push('(p.name LIKE ? OR p.brand LIKE ?)'); binds.push('%' + q + '%', '%' + q + '%'); }
  // Lọc theo khoảng giá: bỏ sản phẩm "Giá liên hệ" (giá 0) — không thuộc khoảng giá nào.
  if (maxPrice > 0 || minPrice > 0) where.push('p.price > 0');
  if (maxPrice > 0) { where.push(EFFECTIVE_PRICE + ' <= ?'); binds.push(maxPrice); }
  if (minPrice > 0) { where.push(EFFECTIVE_PRICE + ' >= ?'); binds.push(minPrice); }

  const whereSql = where.join(' AND ');
  const offset = (page - 1) * pageSize;

  const [rows, totalRow] = await Promise.all([
    env.DB.prepare(
      `${PRODUCTS_WITH_FLASH} WHERE ${whereSql} ORDER BY ${SORTS[sortKey]} LIMIT ? OFFSET ?`,
    ).bind(...binds, pageSize, offset).all(),
    env.DB.prepare(`SELECT COUNT(*) AS n FROM products p LEFT JOIN ${LIVE_FLASH} lf ON lf.fl_product_id = p.id WHERE ${whereSql}`).bind(...binds).first(),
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
  const row = await env.DB.prepare(PRODUCTS_WITH_FLASH + ' WHERE p.id = ? AND p.active = 1').bind(id).first();
  if (!row) return bad('Sản phẩm không tồn tại hoặc đã ngừng kinh doanh', 404);
  const product = mapProduct(row);

  const [reviews, related, vouchers] = await Promise.all([
    env.DB.prepare(
      'SELECT id, name, rating, content, created_at FROM reviews WHERE product_id = ? ORDER BY created_at DESC LIMIT 6',
    ).bind(id).all(),
    env.DB.prepare(
      PRODUCTS_WITH_FLASH + ' WHERE p.active = 1 AND p.category_slug = ? AND p.id <> ? ORDER BY p.sold DESC LIMIT 6',
    ).bind(row.category_slug, id).all(),
    env.DB.prepare('SELECT code, kind, value, max_discount, min_order, label FROM vouchers WHERE ' + VOUCHER_AVAILABLE_SQL + ' AND min_order <= ? ORDER BY value DESC LIMIT 3')
      .bind(nowSec(), nowSec(), product.finalPrice).all(),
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

  const exists = await env.DB.prepare('SELECT id, name FROM products WHERE id = ?').bind(productId).first();
  if (!exists) return bad('Sản phẩm không tồn tại', 404);

  await env.DB.prepare(
    'INSERT INTO reviews (id, product_id, user_id, name, rating, content, created_at) VALUES (?,?,?,?,?,?,?)',
  ).bind(crypto.randomUUID(), productId, user.id, user.name || 'Khách hàng', rating, content, Math.floor(Date.now() / 1000)).run();

  await env.DB.prepare(
    'UPDATE products SET review_count = review_count + 1 WHERE id = ?',
  ).bind(productId).run();
  await notify(env, {
    type: 'review.new', module: 'san-pham', ref: productId, link: '/admin/san-pham',
    title: 'Đánh giá mới ' + rating + '★ · ' + exists.name, body: (user.name || 'Khách hàng') + ': ' + content.slice(0, 120),
  });

  return json({ ok: true });
}

export async function handle(request, env, segments, url) {
  if (segments[0] === 'categories' && request.method === 'GET') {
    // Kèm số sản phẩm đang bán của từng danh mục + có Flash Sale (đang chạy / sắp diễn ra) hay không,
    // để menu chính ẩn danh mục trống và ẩn mục Flash Sale khi không có chương trình. Không cache phần này
    // để admin bật/tắt sản phẩm hay chương trình là menu đổi theo ngay.
    const [list, countRes, liveRow, upcoming] = await Promise.all([
      loadCategories(env),
      env.DB.prepare('SELECT category_slug AS slug, COUNT(*) AS n FROM products WHERE active = 1 GROUP BY category_slug').all(),
      env.DB.prepare(`SELECT 1 AS ok FROM ${LIVE_FLASH} lf LIMIT 1`).first(),
      nextUpcomingSale(env),
    ]);
    const counts = new Map((countRes.results || []).map((r) => [r.slug, Number(r.n) || 0]));
    return json({
      categories: list.map((c) => ({ ...c, productCount: counts.get(c.slug) || 0 })),
      flash: { live: !!liveRow, upcoming: !!upcoming },
    });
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

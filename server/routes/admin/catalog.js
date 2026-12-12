// Admin — sản phẩm & tồn kho.

import { json, bad, cleanText, clampInt, number, cacheDel } from '../../lib/http.js';
import { paging, searchTerm, nowSeconds, CACHE_KEYS } from '../../lib/admin.js';
import { saveImage } from '../media.js';

/** Bộ ảnh sản phẩm (trang chi tiết): chỉ link nội bộ /api/media/… hoặc https://, tối đa 8, không trùng;
 *  ảnh đại diện luôn đứng đầu. */
function galleryOf(list, thumb) {
  const out = [];
  const push = (value) => {
    const url = String(value || '').trim().slice(0, 500);
    if (!url || !(url.startsWith('/api/media/') || url.startsWith('https://'))) return;
    if (!out.includes(url)) out.push(url);
  };
  push(thumb);
  for (const item of Array.isArray(list) ? list : []) push(item);
  return out.slice(0, 8);
}

function parseImages(raw) {
  try { const list = JSON.parse(raw || '[]'); return Array.isArray(list) ? list : []; } catch (_) { return []; }
}

function productPayload(body) {
  const name = cleanText(body.name, 160);
  const categorySlug = cleanText(body.categorySlug || body.category, 60);
  const price = Math.round(number(body.price, 0));
  const priceOld = Math.round(number(body.priceOld, 0));
  const flashPrice = Math.round(number(body.flashPrice, 0));
  const stock = clampInt(body.stock, 0, 100000, 100);
  return {
    name,
    categorySlug,
    brand: cleanText(body.brand, 60) || 'Việt Cam',
    price,
    priceOld: priceOld > 0 ? priceOld : null,
    flashPrice: flashPrice > 0 ? flashPrice : null,
    isFlash: flashPrice > 0 ? 1 : 0,
    thumb: cleanText(body.thumb, 500),
    badge: cleanText(body.badge, 20),
    short: cleanText(body.short, 300),
    description: cleanText(body.description, 4000),
    stock,
    // Khối lượng tịnh một đơn vị (kg) — dùng cho điều kiện bảo hiểm "túi từ X kg". Trống = chưa khai báo.
    weightKg: (() => { const w = number(body.weightKg, 0); return w > 0 && w <= 1000 ? Math.round(w * 100) / 100 : null; })(),
    // 1 = hiển thị trên cửa hàng, 0 = ẩn. Không gửi → giữ mặc định (tạo mới: hiển thị).
    active: body.active === undefined || body.active === null ? 1 : body.active === false || Number(body.active) === 0 ? 0 : 1,
  };
}

async function listProducts(request, env, url) {
  const { page, pageSize, offset } = paging(url, 20);
  const q = searchTerm(url);
  // ?status=active | hidden — lọc theo trạng thái hiển thị.
  const status = url.searchParams.get('status');
  const conditions = [];
  const binds = [];
  if (q) { conditions.push('name LIKE ?'); binds.push('%' + q + '%'); }
  if (status === 'active') conditions.push('active = 1');
  else if (status === 'hidden') conditions.push('active = 0');
  const where = conditions.length ? conditions.join(' AND ') : '1 = 1';

  const [rows, totalRow, countRow] = await Promise.all([
    env.DB.prepare(`SELECT * FROM products WHERE ${where} ORDER BY sort_index ASC LIMIT ? OFFSET ?`)
      .bind(...binds, pageSize, offset).all(),
    env.DB.prepare(`SELECT COUNT(*) AS n FROM products WHERE ${where}`).bind(...binds).first(),
    // Số đếm cho bộ lọc trạng thái (theo từ khoá tìm kiếm, không theo bộ lọc trạng thái).
    env.DB.prepare(
      `SELECT COUNT(*) AS total, COALESCE(SUM(CASE WHEN active = 1 THEN 1 ELSE 0 END), 0) AS shown
       FROM products WHERE ${q ? 'name LIKE ?' : '1 = 1'}`,
    ).bind(...(q ? ['%' + q + '%'] : [])).first(),
  ]);

  const total = Number((totalRow && totalRow.n) || 0);
  const all = Number((countRow && countRow.total) || 0);
  const shown = Number((countRow && countRow.shown) || 0);
  return json({
    products: (rows.results || []).map((p) => ({
      id: p.id, name: p.name, categorySlug: p.category_slug, brand: p.brand,
      price: p.price, priceOld: p.price_old, flashPrice: p.flash_price, thumb: p.thumb,
      stock: p.stock, sold: p.sold, active: p.active !== 0, badge: p.badge || '',
      short: p.short || '', description: p.description || '',
      weightKg: p.weight_kg === null || p.weight_kg === undefined ? null : Number(p.weight_kg),
    })),
    total,
    counts: { all, active: shown, hidden: all - shown },
    page,
    hasMore: offset + (rows.results || []).length < total,
  });
}

async function createProduct(request, env) {
  let body;
  try { body = await request.json(); } catch (_) { return bad('Dữ liệu không hợp lệ'); }
  const data = productPayload(body);
  if (!data.name) return bad('Vui lòng nhập tên sản phẩm');
  if (!data.categorySlug) return bad('Vui lòng chọn danh mục');
  if (!(data.price > 0)) return bad('Giá bán phải lớn hơn 0');
  if (!data.thumb) return bad('Vui lòng nhập link ảnh sản phẩm');

  const category = await env.DB.prepare('SELECT slug FROM categories WHERE slug = ?').bind(data.categorySlug).first();
  if (!category) return bad('Danh mục không tồn tại');

  const id = cleanText(body.id, 80) || 'sp-' + Date.now().toString(36);
  const maxRow = await env.DB.prepare('SELECT COALESCE(MAX(sort_index), 0) AS m FROM products').first();
  const now = nowSeconds();

  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO products (id, slug, name, category_slug, brand, price, price_old, flash_price, is_flash,
        thumb, images, badge, short, description, sold, rating, review_count, stock, active, sort_index, created_at, weight_kg)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,0,5,0,?,?,?,?,?)`,
    ).bind(
      id, id, data.name, data.categorySlug, data.brand, data.price, data.priceOld, data.flashPrice, data.isFlash,
      data.thumb, JSON.stringify(galleryOf(body.images, data.thumb)), data.badge, data.short, data.description || data.short,
      data.stock, data.active, Number((maxRow && maxRow.m) || 0) + 1, now, data.weightKg,
    ),
    env.DB.prepare(
      `INSERT INTO inventory_movements (id, product_id, product_name, kind, qty, stock_after, note, created_at)
       VALUES (?,?,?,'import',?,?,?,?)`,
    ).bind(crypto.randomUUID(), id, data.name, data.stock, data.stock, 'Tồn kho khởi tạo khi tạo sản phẩm', now),
  ]);

  await cacheDel(env, CACHE_KEYS);
  return json({ ok: true, id }, 201);
}

async function updateProduct(request, env, id, url) {
  if (url.searchParams.get('restore') === '1') {
    const restored = await env.DB.prepare('UPDATE products SET active = 1 WHERE id = ?').bind(id).run();
    await cacheDel(env, CACHE_KEYS);
    if (!restored.meta || restored.meta.changes === 0) return bad('Sản phẩm không tồn tại', 404);
    return json({ ok: true });
  }

  let body;
  try { body = await request.json(); } catch (_) { return bad('Dữ liệu không hợp lệ'); }
  const existing = await env.DB.prepare('SELECT * FROM products WHERE id = ?').bind(id).first();
  if (!existing) return bad('Sản phẩm không tồn tại', 404);

  const data = productPayload({
    name: body.name !== undefined ? body.name : existing.name,
    categorySlug: body.categorySlug !== undefined ? body.categorySlug : existing.category_slug,
    brand: body.brand !== undefined ? body.brand : existing.brand,
    price: body.price !== undefined ? body.price : existing.price,
    priceOld: body.priceOld !== undefined ? body.priceOld : existing.price_old,
    flashPrice: body.flashPrice !== undefined ? body.flashPrice : existing.flash_price,
    thumb: body.thumb !== undefined ? body.thumb : existing.thumb,
    badge: body.badge !== undefined ? body.badge : existing.badge,
    short: body.short !== undefined ? body.short : existing.short,
    description: body.description !== undefined ? body.description : existing.description,
    stock: body.stock !== undefined ? body.stock : existing.stock,
    active: body.active !== undefined ? body.active : existing.active,
    weightKg: body.weightKg !== undefined ? body.weightKg : existing.weight_kg,
  });

  // Bộ ảnh: gửi `images` → thay cả bộ; chỉ đổi ảnh đại diện → ảnh mới thay ảnh đại diện cũ trong bộ
  // (trước đây bộ ảnh không bao giờ được cập nhật nên trang chi tiết vẫn hiện ảnh cũ).
  const oldImages = parseImages(existing.images);
  const images = body.images !== undefined
    ? galleryOf(body.images, data.thumb)
    : galleryOf(oldImages.filter((url) => url !== existing.thumb), data.thumb);

  await env.DB.prepare(
    `UPDATE products SET name = ?, category_slug = ?, brand = ?, price = ?, price_old = ?, flash_price = ?,
      is_flash = ?, thumb = ?, images = ?, badge = ?, short = ?, description = ?, stock = ?, active = ?, weight_kg = ? WHERE id = ?`,
  ).bind(
    data.name, data.categorySlug, data.brand, data.price, data.priceOld, data.flashPrice,
    data.isFlash, data.thumb, JSON.stringify(images), data.badge, data.short, data.description, data.stock, data.active, data.weightKg, id,
  ).run();

  await cacheDel(env, CACHE_KEYS);
  return json({ ok: true });
}

async function archiveProduct(request, env, id) {
  const result = await env.DB.prepare('UPDATE products SET active = 0 WHERE id = ?').bind(id).run();
  await cacheDel(env, CACHE_KEYS);
  if (!result.meta || result.meta.changes === 0) return bad('Sản phẩm không tồn tại', 404);
  return json({ ok: true });
}

// Xoá vĩnh viễn. Đơn hàng cũ không bị ảnh hưởng: order_items đã lưu sẵn tên/ảnh/giá tại
// thời điểm mua, nên chỉ dọn các dòng phụ thuộc trực tiếp vào sản phẩm.
async function deleteProduct(request, env, id) {
  const existing = await env.DB.prepare('SELECT id, name FROM products WHERE id = ?').bind(id).first();
  if (!existing) return bad('Sản phẩm không tồn tại', 404);

  await env.DB.batch([
    env.DB.prepare('DELETE FROM reviews WHERE product_id = ?').bind(id),
    env.DB.prepare('DELETE FROM inventory_movements WHERE product_id = ?').bind(id),
    env.DB.prepare('DELETE FROM products WHERE id = ?').bind(id),
  ]);

  await cacheDel(env, CACHE_KEYS);
  return json({ ok: true, deleted: existing.name });
}

// ------------------------------------------------------------------ tồn kho

const LOW_STOCK = 60;

async function listInventory(request, env, url) {
  const { page, pageSize, offset } = paging(url, 20);
  const q = searchTerm(url);
  const where = q ? 'name LIKE ?' : '1 = 1';
  const binds = q ? ['%' + q + '%'] : [];

  const [rows, totalRow, summaryRow] = await Promise.all([
    env.DB.prepare(
      `SELECT id, name, thumb, category_slug, price, stock, sold, active
       FROM products WHERE ${where} ORDER BY stock ASC, sort_index ASC LIMIT ? OFFSET ?`,
    ).bind(...binds, pageSize, offset).all(),
    env.DB.prepare(`SELECT COUNT(*) AS n FROM products WHERE ${where}`).bind(...binds).first(),
    env.DB.prepare(
      `SELECT COUNT(*) AS skus,
              COALESCE(SUM(stock),0) AS stock,
              COALESCE(SUM(stock * price),0) AS value,
              COALESCE(SUM(CASE WHEN stock = 0 THEN 1 ELSE 0 END),0) AS out_of_stock,
              COALESCE(SUM(CASE WHEN stock > 0 AND stock < ${LOW_STOCK} THEN 1 ELSE 0 END),0) AS low
       FROM products WHERE active = 1`,
    ).first(),
  ]);

  const total = Number((totalRow && totalRow.n) || 0);
  return json({
    items: (rows.results || []).map((p) => ({
      id: p.id, name: p.name, thumb: p.thumb, categorySlug: p.category_slug,
      price: p.price, stock: p.stock, sold: p.sold, active: p.active !== 0,
    })),
    summary: {
      skus: Number((summaryRow && summaryRow.skus) || 0),
      stock: Number((summaryRow && summaryRow.stock) || 0),
      value: Number((summaryRow && summaryRow.value) || 0),
      outOfStock: Number((summaryRow && summaryRow.out_of_stock) || 0),
      low: Number((summaryRow && summaryRow.low) || 0),
    },
    total,
    page,
    hasMore: offset + (rows.results || []).length < total,
  });
}

async function listMovements(request, env, url) {
  const { page, pageSize, offset } = paging(url, 25);
  const [rows, totalRow] = await Promise.all([
    env.DB.prepare('SELECT * FROM inventory_movements ORDER BY created_at DESC LIMIT ? OFFSET ?')
      .bind(pageSize, offset).all(),
    env.DB.prepare('SELECT COUNT(*) AS n FROM inventory_movements').first(),
  ]);
  const total = Number((totalRow && totalRow.n) || 0);
  return json({
    movements: (rows.results || []).map((m) => ({
      id: m.id, productId: m.product_id, productName: m.product_name, kind: m.kind,
      qty: m.qty, stockAfter: m.stock_after, note: m.note || '', createdAt: m.created_at,
    })),
    total,
    page,
    hasMore: offset + (rows.results || []).length < total,
  });
}

async function adjustStock(request, env) {
  let body;
  try { body = await request.json(); } catch (_) { return bad('Dữ liệu không hợp lệ'); }

  const productId = cleanText(body.productId, 80);
  const kind = cleanText(body.kind, 10);
  if (!['import', 'export', 'adjust'].includes(kind)) return bad('Loại biến động không hợp lệ');
  if (!productId) return bad('Thiếu sản phẩm');

  const product = await env.DB.prepare('SELECT id, name, stock FROM products WHERE id = ?').bind(productId).first();
  if (!product) return bad('Sản phẩm không tồn tại', 404);

  const qty = clampInt(body.qty, 0, 1000000, -1);
  if (qty < 0) return bad('Số lượng không hợp lệ');

  const current = Number(product.stock) || 0;
  let next;
  if (kind === 'import') next = current + qty;
  else if (kind === 'export') {
    if (qty > current) return bad('Không đủ tồn kho (hiện còn ' + current + ')');
    next = current - qty;
  } else next = qty;

  const delta = next - current;
  if (kind !== 'adjust' && qty === 0) return bad('Số lượng phải lớn hơn 0');

  // Nhập / xuất cộng trừ TƯƠNG ĐỐI trên DB (không ghi đè bằng số đã đọc) để không làm mất các đơn
  // bán ra xen giữa lúc đọc và lúc ghi; kiểm kê (adjust) mới đặt số tuyệt đối.
  const note = cleanText(body.note, 200) || (kind === 'adjust' ? 'Điều chỉnh tồn kho' : '');
  try {
    await env.DB.batch([
      kind === 'adjust'
        ? env.DB.prepare('UPDATE products SET stock = ? WHERE id = ?').bind(next, productId)
        : env.DB.prepare('UPDATE products SET stock = stock + ? WHERE id = ?').bind(delta, productId),
      env.DB.prepare(
        `INSERT INTO inventory_movements (id, product_id, product_name, kind, qty, stock_after, note, created_at)
         SELECT ?, id, name, ?, ?, stock, ?, ? FROM products WHERE id = ?`,
      ).bind(crypto.randomUUID(), kind, delta, note, nowSeconds(), productId),
    ]);
  } catch (error) {
    if (/products_stock_nonneg|check constraint/i.test(String((error && error.message) || ''))) {
      return bad('Không đủ tồn kho để xuất (vừa có đơn bán ra). Vui lòng tải lại và thử lại.', 409);
    }
    throw error;
  }

  const after = await env.DB.prepare('SELECT stock FROM products WHERE id = ?').bind(productId).first();
  await cacheDel(env, CACHE_KEYS);
  return json({ ok: true, stock: Number((after && after.stock) || 0), delta });
}

export async function handle(request, env, segments) {
  const url = new URL(request.url);

  if (segments[0] === 'products') {
    if (!segments[1] && request.method === 'GET') return listProducts(request, env, url);
    if (!segments[1] && request.method === 'POST') return createProduct(request, env);
    if (segments[1] && request.method === 'PATCH') return updateProduct(request, env, segments[1], url);
    if (segments[1] && request.method === 'DELETE') {
      if (url.searchParams.get('hard') === '1') return deleteProduct(request, env, segments[1]);
      return archiveProduct(request, env, segments[1]);
    }
  }

  // Tải ảnh sản phẩm từ máy tính của quản trị viên (multipart/form-data, field "file").
  if (segments[0] === 'upload' && !segments[1] && request.method === 'POST') {
    return saveImage(request, env, 'products');
  }

  if (segments[0] === 'inventory') {
    if (!segments[1] && request.method === 'GET') return listInventory(request, env, url);
    if (!segments[1] && request.method === 'POST') return adjustStock(request, env);
    if (segments[1] === 'movements' && request.method === 'GET') return listMovements(request, env, url);
  }

  return null;
}

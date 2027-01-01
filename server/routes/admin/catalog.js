// Admin — sản phẩm & tồn kho.

import { json, bad, cleanText, clampInt, number, cacheDel } from '../../lib/http.js';
import { paging, searchTerm, nowSeconds, CACHE_KEYS } from '../../lib/admin.js';
import { saveImage } from '../media.js';
import { loadStock } from '../../lib/wholesale.js';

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
  // Giá 0 = "Giá liên hệ" (không bán online); giá âm không hợp lệ.
  if (!(data.price >= 0)) return bad('Giá bán không hợp lệ');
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

  const [rows, totalRow, summaryRow, bulk] = await Promise.all([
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
    // Lúa, gạo bán theo tấn: cùng nguồn với Bảng giá sỉ, không lưu thêm bản thứ hai để số liệu không lệch nhau.
    page === 1 ? loadStock(env) : null,
  ]);

  const total = Number((totalRow && totalRow.n) || 0);
  return json({
    bulk: bulk ? bulk.items.map((item) => ({ group: item.group, name: item.name, price: item.price, tons: item.tons, soldTons: item.soldKg / 1000 })) : [],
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

// ------------------------------------------------------------------ nhập sản phẩm từ file (CSV / Excel)
// Trình duyệt đọc file thành các dòng { id, name, category, price, ... } (chuỗi thô), server kiểm tra
// từng dòng. dryRun = true → chỉ trả bản xem trước; false → ghi các dòng HỢP LỆ trong MỘT giao dịch
// (lỗi giữa chừng thì không dòng nào được ghi). Ô trống khi cập nhật = giữ nguyên giá trị cũ.

const IMPORT_MAX_ROWS = 500;

const intCell = (value) => {
  const raw = String(value === null || value === undefined ? '' : value).trim();
  if (!raw) return { empty: true };
  const digits = raw.replace(/[^\d-]/g, '');
  if (!/^-?\d+$/.test(digits)) return { error: true };
  return { value: Number(digits) };
};

const kgCell = (value) => {
  const raw = String(value === null || value === undefined ? '' : value).trim().toLowerCase().replace(/kg$/, '').trim();
  if (!raw) return { empty: true };
  const n = Number(raw.replace(',', '.'));
  if (!Number.isFinite(n) || n <= 0 || n > 1000) return { error: true };
  return { value: Math.round(n * 100) / 100 };
};

const activeCell = (value) => {
  const raw = String(value === null || value === undefined ? '' : value).trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd');
  if (!raw) return { empty: true };
  if (['1', 'co', 'yes', 'true', 'hien', 'hien thi', 'dang hien thi', 'dang ban'].includes(raw)) return { value: 1 };
  if (['0', 'khong', 'no', 'false', 'an', 'da an', 'ngung ban'].includes(raw)) return { value: 0 };
  return { error: true };
};

const keyName = (value) => String(value || '').trim().toLowerCase().normalize('NFC');

async function importProducts(request, env) {
  let body;
  try { body = await request.json(); } catch (_) { return bad('Dữ liệu không hợp lệ'); }
  const input = Array.isArray(body && body.rows) ? body.rows : null;
  if (!input || !input.length) return bad('File không có dòng dữ liệu nào');
  if (input.length > IMPORT_MAX_ROWS) return bad('Mỗi lần nhập tối đa ' + IMPORT_MAX_ROWS + ' dòng (file có ' + input.length + ' dòng)');
  const dryRun = body.dryRun !== false;

  const [{ results: products }, { results: categories }] = await Promise.all([
    env.DB.prepare('SELECT id, name, category_slug, brand, price, price_old, thumb, badge, short, description, stock, active, weight_kg, images FROM products').all(),
    env.DB.prepare('SELECT slug, name FROM categories').all(),
  ]);
  const byId = new Map((products || []).map((p) => [p.id, p]));
  const byName = new Map();
  for (const p of products || []) { if (!byName.has(keyName(p.name))) byName.set(keyName(p.name), p); }
  const catBySlug = new Map((categories || []).map((c) => [c.slug, c.slug]));
  const catByName = new Map((categories || []).map((c) => [keyName(c.name), c.slug]));

  const seen = new Map();
  const preview = [];
  for (let i = 0; i < input.length; i += 1) {
    const raw = input[i] || {};
    const rowNo = Number(raw.__row) || i + 2;
    const errors = [];
    const id = cleanText(raw.id, 80);
    const name = cleanText(raw.name, 160);
    if (!id && !name) { preview.push({ row: rowNo, action: 'skip', name: '', errors: [], changes: [] }); continue; }

    const existing = (id && byId.get(id)) || (!id && name ? byName.get(keyName(name)) : null) || null;
    if (id && !byId.get(id)) {
      preview.push({ row: rowNo, action: 'error', id: '', name, errors: ['Không có sản phẩm mã "' + id + '" (để trống cột Mã SP nếu muốn tạo mới)'], changes: [] });
      continue;
    }
    const dupKey = existing ? 'id:' + existing.id : 'name:' + keyName(name);
    if (seen.has(dupKey)) errors.push('Trùng với dòng ' + seen.get(dupKey) + ' trong file');
    else seen.set(dupKey, rowNo);

    const next = {};
    const changes = [];
    const setField = (key, label, value, oldValue) => {
      next[key] = value;
      if (existing && String(oldValue ?? '') !== String(value ?? '')) changes.push(label);
    };

    if (name) setField('name', 'tên', name, existing && existing.name);
    else if (!existing) errors.push('Thiếu tên sản phẩm');

    const catRaw = cleanText(raw.category, 80);
    if (catRaw) {
      const slug = catBySlug.get(catRaw) || catByName.get(keyName(catRaw));
      if (!slug) errors.push('Danh mục "' + catRaw + '" không tồn tại');
      else setField('category_slug', 'danh mục', slug, existing && existing.category_slug);
    } else if (!existing) errors.push('Thiếu danh mục');

    const price = intCell(raw.price);
    if (price.error || (!price.empty && price.value < 0)) errors.push('Giá bán không hợp lệ');
    else if (!price.empty) setField('price', 'giá', price.value, existing && existing.price);
    else if (!existing) errors.push('Thiếu giá bán');

    const priceOld = intCell(raw.priceOld);
    if (priceOld.error || (!priceOld.empty && priceOld.value < 0)) errors.push('Giá gốc không hợp lệ');
    else if (!priceOld.empty) setField('price_old', 'giá gốc', priceOld.value > 0 ? priceOld.value : null, existing && existing.price_old);

    const stock = intCell(raw.stock);
    if (stock.error || (!stock.empty && (stock.value < 0 || stock.value > 100000))) errors.push('Tồn kho phải từ 0 đến 100.000');
    else if (!stock.empty) setField('stock', 'tồn kho', stock.value, existing && existing.stock);

    const kg = kgCell(raw.weightKg);
    if (kg.error) errors.push('Khối lượng (kg) không hợp lệ');
    else if (!kg.empty) setField('weight_kg', 'khối lượng', kg.value, existing && existing.weight_kg !== null && existing.weight_kg !== undefined ? Number(existing.weight_kg) : null);

    const active = activeCell(raw.active);
    if (active.error) errors.push('Trạng thái chỉ nhận "Đang hiển thị" hoặc "Đã ẩn"');
    else if (!active.empty) setField('active', 'hiển thị', active.value, existing && existing.active);

    const thumb = cleanText(raw.thumb, 500);
    if (thumb) {
      if (!(thumb.startsWith('https://') || thumb.startsWith('/api/media/') || thumb.startsWith('/images/'))) errors.push('Link ảnh phải bắt đầu bằng https://');
      else setField('thumb', 'ảnh', thumb, existing && existing.thumb);
    } else if (!existing) errors.push('Thiếu link ảnh (sản phẩm mới cần ảnh)');

    for (const [key, col, label, max] of [['brand', 'brand', 'thương hiệu', 60], ['badge', 'badge', 'nhãn', 20], ['short', 'short', 'mô tả ngắn', 300], ['description', 'description', 'mô tả', 4000]]) {
      const value = cleanText(raw[key], max);
      if (value) setField(col, label, value, existing && existing[col]);
    }

    const action = errors.length ? 'error' : existing ? (changes.length ? 'update' : 'same') : 'create';
    preview.push({
      row: rowNo, action, id: existing ? existing.id : '', name: name || (existing && existing.name) || '',
      errors, changes, next, stockBefore: existing ? Number(existing.stock) : null,
    });
  }

  const summary = {
    total: preview.length,
    create: preview.filter((r) => r.action === 'create').length,
    update: preview.filter((r) => r.action === 'update').length,
    same: preview.filter((r) => r.action === 'same' || r.action === 'skip').length,
    error: preview.filter((r) => r.action === 'error').length,
  };
  const publicRows = preview.map(({ next, ...rest }) => rest);
  if (dryRun) return json({ dryRun: true, summary, rows: publicRows });
  if (!summary.create && !summary.update) return bad('Không có dòng hợp lệ nào để nhập', 422, { summary, rows: publicRows });

  const now = nowSeconds();
  const maxRow = await env.DB.prepare('SELECT COALESCE(MAX(sort_index), 0) AS m FROM products').first();
  let sort = Number((maxRow && maxRow.m) || 0);
  const statements = [];
  const created = [];
  for (const r of preview) {
    if (r.action === 'create') {
      const n = r.next;
      const id = 'sp-' + now.toString(36) + '-' + r.row;
      sort += 1;
      const stockValue = n.stock !== undefined ? n.stock : 0;
      statements.push(env.DB.prepare(
        `INSERT INTO products (id, slug, name, category_slug, brand, price, price_old, flash_price, is_flash,
          thumb, images, badge, short, description, sold, rating, review_count, stock, active, sort_index, created_at, weight_kg)
         VALUES (?,?,?,?,?,?,?,NULL,0,?,?,?,?,?,0,5,0,?,?,?,?,?)`,
      ).bind(
        id, id, n.name, n.category_slug, n.brand || 'Việt Cam', n.price, n.price_old || null,
        n.thumb, JSON.stringify([n.thumb]), n.badge || '', n.short || '', n.description || n.short || '',
        stockValue, n.active !== undefined ? n.active : 0, sort, now, n.weight_kg !== undefined ? n.weight_kg : null,
      ));
      statements.push(env.DB.prepare(
        `INSERT INTO inventory_movements (id, product_id, product_name, kind, qty, stock_after, note, created_at)
         VALUES (?,?,?,'import',?,?,?,?)`,
      ).bind(crypto.randomUUID(), id, n.name, stockValue, stockValue, 'Tồn kho khởi tạo (nhập từ file)', now));
      created.push(id);
    } else if (r.action === 'update') {
      const n = { ...r.next };
      const stockValue = n.stock;
      delete n.stock;
      // Ghi sổ kho TRƯỚC khi đặt tồn mới: qty = mới − hiện tại (đọc trong cùng giao dịch).
      if (stockValue !== undefined && stockValue !== r.stockBefore) {
        statements.push(env.DB.prepare(
          `INSERT INTO inventory_movements (id, product_id, product_name, kind, qty, stock_after, note, created_at)
           SELECT ?, id, name, 'adjust', ? - stock, ?, ?, ? FROM products WHERE id = ?`,
        ).bind(crypto.randomUUID(), stockValue, stockValue, 'Kiểm kê (nhập từ file)', now, r.id));
        statements.push(env.DB.prepare('UPDATE products SET stock = ? WHERE id = ?').bind(stockValue, r.id));
      }
      if (n.thumb) {
        const old = byId.get(r.id);
        n.images = JSON.stringify(galleryOf(parseImages(old && old.images).filter((u) => u !== (old && old.thumb)), n.thumb));
      }
      const cols = Object.keys(n);
      if (cols.length) {
        statements.push(env.DB.prepare('UPDATE products SET ' + cols.map((c) => c + ' = ?').join(', ') + ' WHERE id = ?')
          .bind(...cols.map((c) => n[c]), r.id));
      }
    }
  }
  try {
    await env.DB.batch(statements);
  } catch (error) {
    console.error('[import] failed', String((error && error.message) || error));
    return bad('Nhập thất bại, không dòng nào được lưu. Vui lòng thử lại.', 500);
  }
  await cacheDel(env, CACHE_KEYS);
  return json({ ok: true, summary, rows: publicRows, created });
}

export async function handle(request, env, segments) {
  const url = new URL(request.url);

  if (segments[0] === 'products') {
    if (segments[1] === 'import' && !segments[2] && request.method === 'POST') return importProducts(request, env);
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

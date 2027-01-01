// Admin — Chính sách giá sỉ (GĐ4 mục 2). Quyền: 'bang-gia'.
//   GET  /api/admin/price-lists                 danh sách bảng giá (+ trạng thái hiệu lực)
//   GET  /api/admin/price-lists/:id             chi tiết + bậc giá (+ danh sách sản phẩm để nhập)
//   POST /api/admin/price-lists                 tạo
//   PUT  /api/admin/price-lists/:id             sửa toàn bộ (thông tin, nhóm khách, bậc giá) trong một giao dịch
//   GET  /api/admin/customer-prices?q=          giá thoả thuận riêng
//   POST /api/admin/customer-prices             tạo / cập nhật giá riêng (khách + sản phẩm)
//   POST /api/admin/customer-prices/:id/end     kết thúc giá riêng (không xoá — giữ lịch sử)
//   GET | PUT /api/admin/wholesale-prices      bảng giá sỉ công khai trên web (app_settings, khoá 'wholesale')
// Mọi con số do admin nhập. Bảng giá không xoá được (chỉ tắt) để giữ lịch sử chính sách.

import { json, bad, cleanText } from '../../lib/http.js';
import { nowSeconds, shortCode } from '../../lib/admin.js';
import { PARTNER_TYPES } from '../../lib/partners.js';
import { TYPE_LABELS } from '../../lib/customers.js';
import { loadStock, soldByLine } from '../../lib/wholesale.js';
import { normalizeWholesale, validateWholesale, wholesaleLineName } from '../../../src/lib/wholesale.js';

const MAX_ITEMS = 500;
const MAX_PRICE = 1_000_000_000;

function toSeconds(value) {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number' && Number.isFinite(value)) return value > 1e12 ? Math.floor(value / 1000) : Math.floor(value);
  const t = Date.parse(String(value));
  return Number.isFinite(t) ? Math.floor(t / 1000) : null;
}

/** Trạng thái hiệu lực hiển thị: đang áp dụng / sắp áp dụng / hết hạn / đang tắt. */
function effectiveStatus(row, now) {
  if (row.status !== 'active') return 'inactive';
  if (row.starts_at && Number(row.starts_at) > now) return 'scheduled';
  if (row.ends_at && Number(row.ends_at) <= now) return 'expired';
  return 'live';
}
const EFFECTIVE_LABELS = { live: 'Đang áp dụng', scheduled: 'Sắp áp dụng', expired: 'Hết hạn', inactive: 'Đang tắt' };

function formatList(row, groups, itemCount, productCount, now) {
  const effective = effectiveStatus(row, now);
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    description: row.description || '',
    status: row.status,
    effective,
    effectiveLabel: EFFECTIVE_LABELS[effective],
    startsAt: row.starts_at ? Number(row.starts_at) : null,
    endsAt: row.ends_at ? Number(row.ends_at) : null,
    groups: groups.map((key) => ({ key, label: TYPE_LABELS[key] })),
    itemCount,
    productCount,
    updatedAt: Number(row.updated_at),
  };
}

async function readBody(request) {
  try { return (await request.json()) || {}; } catch (_) { return null; }
}

async function lists(env) {
  const now = nowSeconds();
  const [rows, groups, counts] = await Promise.all([
    env.DB.prepare('SELECT * FROM price_lists ORDER BY CASE WHEN status = \'active\' THEN 0 ELSE 1 END, updated_at DESC LIMIT 200').all(),
    env.DB.prepare('SELECT price_list_id, role_key FROM price_list_groups').all(),
    env.DB.prepare('SELECT price_list_id, COUNT(*) AS n, COUNT(DISTINCT product_id) AS p FROM price_list_items GROUP BY price_list_id').all(),
  ]);
  const groupMap = {};
  for (const g of groups.results || []) (groupMap[g.price_list_id] = groupMap[g.price_list_id] || []).push(g.role_key);
  const countMap = Object.fromEntries((counts.results || []).map((c) => [c.price_list_id, c]));
  return json({
    priceLists: (rows.results || []).map((r) => formatList(r, groupMap[r.id] || [], Number((countMap[r.id] || {}).n || 0), Number((countMap[r.id] || {}).p || 0), now)),
    groups: PARTNER_TYPES.map((key) => ({ key, label: TYPE_LABELS[key] })),
  });
}

async function products(env) {
  const { results } = await env.DB.prepare(
    'SELECT id, name, thumb, price, weight_kg, active FROM products ORDER BY active DESC, name LIMIT 500',
  ).all();
  return (results || []).map((p) => ({
    id: p.id, name: p.name, thumb: p.thumb, retailPrice: Number(p.price), weightKg: p.weight_kg ? Number(p.weight_kg) : null, active: Number(p.active) === 1,
  }));
}

async function detail(env, id) {
  const row = await env.DB.prepare('SELECT * FROM price_lists WHERE id = ?').bind(id).first();
  if (!row) return bad('Không tìm thấy bảng giá', 404);
  const [groups, items, productList] = await Promise.all([
    env.DB.prepare('SELECT role_key FROM price_list_groups WHERE price_list_id = ?').bind(id).all(),
    env.DB.prepare('SELECT product_id, min_kg, unit_price FROM price_list_items WHERE price_list_id = ? ORDER BY product_id, min_kg').bind(id).all(),
    products(env),
  ]);
  const itemRows = items.results || [];
  return json({
    priceList: formatList(row, (groups.results || []).map((g) => g.role_key), itemRows.length, new Set(itemRows.map((i) => i.product_id)).size, nowSeconds()),
    items: itemRows.map((i) => ({ productId: i.product_id, minKg: Number(i.min_kg), unitPrice: Number(i.unit_price) })),
    products: productList,
  }, 200, { 'Cache-Control': 'no-store' });
}

async function parseList(env, body, existingId) {
  const name = cleanText(body.name, 120);
  if (name.length < 2) return { error: 'Vui lòng nhập tên bảng giá' };
  const code = cleanText(body.code, 30).toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  const status = body.status === 'active' ? 'active' : 'inactive';
  const startsAt = toSeconds(body.startsAt);
  const endsAt = toSeconds(body.endsAt);
  if (startsAt && endsAt && endsAt <= startsAt) return { error: 'Ngày kết thúc phải sau ngày bắt đầu' };
  const groups = [...new Set((Array.isArray(body.groups) ? body.groups : []).filter((g) => PARTNER_TYPES.includes(g)))];
  if (status === 'active' && !groups.length) return { error: 'Chọn ít nhất một nhóm khách hàng áp dụng trước khi bật bảng giá' };

  const raw = Array.isArray(body.items) ? body.items : [];
  if (raw.length > MAX_ITEMS) return { error: 'Một bảng giá tối đa ' + MAX_ITEMS + ' dòng' };
  const productIds = [...new Set(raw.map((i) => cleanText(i && i.productId, 80)).filter(Boolean))];
  const known = new Set();
  if (productIds.length) {
    const { results } = await env.DB.prepare(`SELECT id FROM products WHERE id IN (${productIds.map(() => '?').join(',')})`).bind(...productIds).all();
    for (const r of results || []) known.add(r.id);
  }
  const items = [];
  const seen = new Set();
  for (const [index, i] of raw.entries()) {
    const productId = cleanText(i && i.productId, 80);
    const minKg = Number(i && i.minKg);
    const unitPrice = Math.round(Number(i && i.unitPrice));
    const row = 'Dòng ' + (index + 1) + ': ';
    if (!known.has(productId)) return { error: row + 'sản phẩm không tồn tại' };
    if (!Number.isFinite(minKg) || minKg < 0 || minKg > 1_000_000) return { error: row + 'ngưỡng số lượng (kg) không hợp lệ' };
    if (!Number.isFinite(unitPrice) || unitPrice <= 0 || unitPrice > MAX_PRICE) return { error: row + 'đơn giá phải lớn hơn 0' };
    const key = productId + '|' + minKg;
    if (seen.has(key)) return { error: row + 'trùng ngưỡng ' + minKg + ' kg cho cùng sản phẩm' };
    seen.add(key);
    items.push({ productId, minKg, unitPrice });
  }
  if (status === 'active' && !items.length) return { error: 'Bảng giá đang bật cần có ít nhất một mức giá' };
  if (code) {
    const clash = await env.DB.prepare('SELECT id FROM price_lists WHERE code = ? AND id <> ?').bind(code, existingId || '').first();
    if (clash) return { error: 'Mã bảng giá ' + code + ' đã được dùng' };
  }
  return { values: { name, code, status, startsAt, endsAt, groups, items, description: cleanText(body.description, 500) || null } };
}

function writeStatements(env, id, v) {
  return [
    env.DB.prepare('DELETE FROM price_list_groups WHERE price_list_id = ?').bind(id),
    env.DB.prepare('DELETE FROM price_list_items WHERE price_list_id = ?').bind(id),
    ...v.groups.map((g) => env.DB.prepare('INSERT INTO price_list_groups (price_list_id, role_key) VALUES (?,?)').bind(id, g)),
    ...v.items.map((i) =>
      env.DB.prepare('INSERT INTO price_list_items (id, price_list_id, product_id, min_kg, unit_price) VALUES (?,?,?,?,?)')
        .bind(crypto.randomUUID(), id, i.productId, i.minKg, i.unitPrice)),
  ];
}

async function create(request, env, guard) {
  const body = await readBody(request);
  if (!body) return bad('Dữ liệu không hợp lệ');
  const parsed = await parseList(env, body, null);
  if (parsed.error) return bad(parsed.error);
  const v = parsed.values;
  const id = crypto.randomUUID();
  const now = nowSeconds();
  const code = v.code || shortCode('BG', 6);
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO price_lists (id, code, name, description, status, starts_at, ends_at, created_by, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?)`,
    ).bind(id, code, v.name, v.description, v.status, v.startsAt, v.endsAt, guard.user ? guard.user.id : null, now, now),
    ...writeStatements(env, id, v),
  ]);
  return detail(env, id);
}

async function update(request, env, id) {
  const body = await readBody(request);
  if (!body) return bad('Dữ liệu không hợp lệ');
  const existing = await env.DB.prepare('SELECT id, code FROM price_lists WHERE id = ?').bind(id).first();
  if (!existing) return bad('Không tìm thấy bảng giá', 404);
  const parsed = await parseList(env, body, id);
  if (parsed.error) return bad(parsed.error);
  const v = parsed.values;
  await env.DB.batch([
    env.DB.prepare(
      'UPDATE price_lists SET code = ?, name = ?, description = ?, status = ?, starts_at = ?, ends_at = ?, updated_at = ? WHERE id = ?',
    ).bind(v.code || existing.code, v.name, v.description, v.status, v.startsAt, v.endsAt, nowSeconds(), id),
    ...writeStatements(env, id, v),
  ]);
  return detail(env, id);
}

// ------------------------------------------------------------------ giá riêng từng khách
function formatCustomerPrice(r, now) {
  const active = (!r.starts_at || Number(r.starts_at) <= now) && (!r.ends_at || Number(r.ends_at) > now);
  return {
    id: r.id,
    userId: r.user_id,
    customerName: r.customer_name,
    customerEmail: r.customer_email,
    productId: r.product_id,
    productName: r.product_name,
    retailPrice: Number(r.retail_price),
    weightKg: r.weight_kg ? Number(r.weight_kg) : null,
    unitPrice: Number(r.unit_price),
    startsAt: r.starts_at ? Number(r.starts_at) : null,
    endsAt: r.ends_at ? Number(r.ends_at) : null,
    note: r.note || '',
    active,
    updatedAt: Number(r.updated_at),
  };
}

const CP_SELECT = `SELECT c.*, u.name AS customer_name, u.email AS customer_email, p.name AS product_name, p.price AS retail_price, p.weight_kg
  FROM customer_prices c JOIN app_users u ON u.id = c.user_id JOIN products p ON p.id = c.product_id`;

async function customerPrices(env, url) {
  const q = cleanText(url.searchParams.get('q'), 80);
  const binds = [];
  let where = '1 = 1';
  if (q) {
    where = '(u.email LIKE ? OR u.name LIKE ? OR u.phone LIKE ? OR p.name LIKE ?)';
    binds.push(...Array(4).fill('%' + q + '%'));
  }
  const { results } = await env.DB.prepare(`${CP_SELECT} WHERE ${where} ORDER BY c.updated_at DESC LIMIT 300`).bind(...binds).all();
  const now = nowSeconds();
  return json({ customerPrices: (results || []).map((r) => formatCustomerPrice(r, now)), products: await products(env) });
}

async function saveCustomerPrice(request, env, guard) {
  const body = await readBody(request);
  if (!body) return bad('Dữ liệu không hợp lệ');
  const email = cleanText(body.email, 160).toLowerCase();
  const productId = cleanText(body.productId, 80);
  const unitPrice = Math.round(Number(body.unitPrice));
  const startsAt = toSeconds(body.startsAt);
  const endsAt = toSeconds(body.endsAt);
  if (!email) return bad('Nhập email tài khoản khách hàng');
  if (!Number.isFinite(unitPrice) || unitPrice <= 0 || unitPrice > MAX_PRICE) return bad('Đơn giá phải lớn hơn 0');
  if (startsAt && endsAt && endsAt <= startsAt) return bad('Ngày kết thúc phải sau ngày bắt đầu');
  const user = await env.DB.prepare('SELECT id FROM app_users WHERE lower(email) = ?').bind(email).first();
  if (!user) return bad('Không tìm thấy tài khoản ' + email, 404);
  const staff = await env.DB.prepare(
    "SELECT 1 FROM user_roles ur JOIN roles r ON r.key = ur.role_key WHERE ur.user_id = ? AND r.kind = 'staff' LIMIT 1",
  ).bind(user.id).first();
  if (staff) return bad('Không đặt giá riêng cho tài khoản nhân viên', 409);
  const product = await env.DB.prepare('SELECT id FROM products WHERE id = ?').bind(productId).first();
  if (!product) return bad('Sản phẩm không tồn tại');
  const now = nowSeconds();
  const note = cleanText(body.note, 300) || null;
  await env.DB.prepare(
    `INSERT INTO customer_prices (id, user_id, product_id, unit_price, starts_at, ends_at, note, created_by, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?)
     ON CONFLICT (user_id, product_id) DO UPDATE SET unit_price = excluded.unit_price, starts_at = excluded.starts_at,
       ends_at = excluded.ends_at, note = excluded.note, updated_at = excluded.updated_at`,
  ).bind(crypto.randomUUID(), user.id, productId, unitPrice, startsAt, endsAt, note, guard.user ? guard.user.id : null, now, now).run();
  const row = await env.DB.prepare(`${CP_SELECT} WHERE c.user_id = ? AND c.product_id = ?`).bind(user.id, productId).first();
  return json({ customerPrice: formatCustomerPrice(row, now) }, 201);
}

async function endCustomerPrice(env, id) {
  const now = nowSeconds();
  const result = await env.DB.prepare(
    'UPDATE customer_prices SET ends_at = ?, updated_at = ? WHERE id = ? AND (ends_at IS NULL OR ends_at > ?)',
  ).bind(now, now, id, now).run();
  if (!result.meta || !result.meta.changes) return bad('Giá riêng không tồn tại hoặc đã kết thúc', 404);
  const row = await env.DB.prepare(`${CP_SELECT} WHERE c.id = ?`).bind(id).first();
  return json({ customerPrice: formatCustomerPrice(row, now) });
}

async function getWholesale(env) {
  const row = await env.DB.prepare("SELECT updated_at, updated_by FROM app_settings WHERE key = 'wholesale'").first();
  return json({
    // tons = số còn lại; line + soldKg gửi kèm để lúc lưu biết số này tính tới đơn nào.
    wholesale: await loadStock(env), products: await products(env),
    updatedAt: row ? Number(row.updated_at || 0) : 0, updatedBy: row ? row.updated_by || '' : '',
  });
}

async function putWholesale(request, env, guard) {
  let body;
  try { body = await request.json(); } catch (_) { return bad('Dữ liệu không hợp lệ'); }
  const error = validateWholesale(body);
  if (error) return bad(error, 422);
  const table = normalizeWholesale(body);
  // Đơn được xác nhận trong lúc admin đang sửa vẫn bị trừ: mốc là tổng đã bán lúc MỞ trang, không phải lúc lưu.
  const sold = await soldByLine(env);
  table.items.forEach((item, i) => {
    const line = wholesaleLineName(item);
    const now = sold.get(line) || 0;
    const sent = body.items[i];
    item.soldKg = sent.line === line && Number.isFinite(Number(sent.soldKg)) ? Math.max(0, Math.round(Number(sent.soldKg))) : now;
  });
  const known = new Set((await products(env)).map((p) => p.id));
  const unknown = table.items.find((item) => item.productId && !known.has(item.productId));
  if (unknown) return bad('Sản phẩm gắn với "' + unknown.name + '" không còn tồn tại', 422);
  await env.DB.prepare(
    `INSERT INTO app_settings (key, value, updated_at, updated_by) VALUES ('wholesale', ?, ?, ?)
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = EXCLUDED.updated_at, updated_by = EXCLUDED.updated_by`,
  ).bind(JSON.stringify(table), nowSeconds(), (guard && guard.user && guard.user.email) || 'owner').run();
  return json({ ok: true, wholesale: await loadStock(env) });
}

export async function handle(request, env, segments, url, guard) {
  const [head, id, action] = segments;
  if (head === 'wholesale-prices' && !id) {
    if (request.method === 'GET') return getWholesale(env);
    if (request.method === 'PUT') return putWholesale(request, env, guard);
    return null;
  }
  if (head === 'price-lists') {
    if (!id && request.method === 'GET') return lists(env);
    if (!id && request.method === 'POST') return create(request, env, guard);
    if (id === 'products' && request.method === 'GET') return json({ products: await products(env) });
    if (id && !action && request.method === 'GET') return detail(env, cleanText(id, 80));
    if (id && !action && request.method === 'PUT') return update(request, env, cleanText(id, 80));
    return null;
  }
  if (head === 'customer-prices') {
    if (!id && request.method === 'GET') return customerPrices(env, url);
    if (!id && request.method === 'POST') return saveCustomerPrice(request, env, guard);
    if (id && action === 'end' && request.method === 'POST') return endCustomerPrice(env, cleanText(id, 80));
  }
  return null;
}

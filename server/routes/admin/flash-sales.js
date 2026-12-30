// Quản lý chương trình Flash Sale (/api/admin/flash-sales).
//
// Một chương trình = tên + khung giờ + danh sách sản phẩm (giá flash, số suất, giới hạn mỗi đơn).
// Không cần tác vụ định kỳ: giá flash được áp theo giờ hiện tại ngay trong truy vấn (server/lib/flash.js),
// nên chương trình tự bắt đầu / kết thúc đúng giờ. Admin có thể tạm dừng, chạy lại hoặc kết thúc sớm.

import { json, bad, cleanText, clampInt, cacheDel } from '../../lib/http.js';
import { paidOrder } from '../../lib/revenue.js';
import { saleStatus } from '../../lib/flash.js';

const nowSec = () => Math.floor(Date.now() / 1000);
const MAX_ITEMS = 60;

async function readJson(request) {
  try { return await request.json(); } catch (_) { return null; }
}

/** Nhận thời điểm (ms, giây hoặc chuỗi ISO) → giây; null nếu không hợp lệ. */
function toSeconds(value) {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number' && Number.isFinite(value)) return value > 1e12 ? Math.floor(value / 1000) : Math.floor(value);
  const t = Date.parse(String(value));
  return Number.isFinite(t) ? Math.floor(t / 1000) : null;
}

async function itemsOf(env, saleIds) {
  if (!saleIds.length) return {};
  const ph = saleIds.map(() => '?').join(',');
  const { results } = await env.DB.prepare(
    `SELECT i.*, p.name AS product_name, p.thumb AS product_thumb, p.price AS product_price, p.stock AS product_stock,
            p.active AS product_active,
            (SELECT COALESCE(SUM(oi.qty * oi.price),0) FROM order_items oi JOIN orders o ON o.id = oi.order_id
              WHERE oi.flash_item_id = i.id AND ${paidOrder('o')}) AS paid_revenue
     FROM flash_sale_items i LEFT JOIN products p ON p.id = i.product_id
     WHERE i.sale_id IN (${ph}) ORDER BY i.sort ASC, p.name ASC`,
  ).bind(...saleIds).all();
  const out = {};
  for (const r of results || []) {
    (out[r.sale_id] = out[r.sale_id] || []).push({
      id: r.id,
      productId: r.product_id,
      productName: r.product_name || '(sản phẩm đã xoá)',
      productThumb: r.product_thumb || '',
      productPrice: Number(r.product_price) || 0,
      productStock: Number(r.product_stock) || 0,
      productActive: Number(r.product_active) === 1,
      flashPrice: Number(r.flash_price),
      quota: Number(r.quota),
      sold: Number(r.sold),
      revenue: Number(r.paid_revenue) || 0,
      perOrderLimit: Number(r.per_order_limit) || 0,
    });
  }
  return out;
}

function mapSale(row, items, now) {
  const list = items || [];
  const quota = list.reduce((s, i) => s + i.quota, 0);
  const sold = list.reduce((s, i) => s + i.sold, 0);
  let status = saleStatus(row, now);
  if (status === 'running' && list.length && list.every((i) => i.sold >= i.quota)) status = 'sold-out';
  return {
    id: row.id,
    name: row.name,
    note: row.note || '',
    startsAt: Number(row.starts_at) * 1000,
    endsAt: Number(row.ends_at) * 1000,
    state: row.status,
    status,
    quota,
    sold,
    revenue: list.reduce((s, i) => s + i.revenue, 0),
    items: list,
    createdAt: Number(row.created_at) * 1000,
    updatedAt: Number(row.updated_at) * 1000,
  };
}

async function listSales(env, url) {
  const filter = cleanText(url.searchParams.get('status'), 20);
  const { results } = await env.DB.prepare('SELECT * FROM flash_sales ORDER BY starts_at DESC LIMIT 200').all();
  const rows = results || [];
  const items = await itemsOf(env, rows.map((r) => r.id));
  const now = nowSec();
  let sales = rows.map((r) => mapSale(r, items[r.id], now));
  const counts = { all: sales.length };
  for (const s of sales) counts[s.status] = (counts[s.status] || 0) + 1;
  if (filter && filter !== 'all') sales = sales.filter((s) => s.status === filter);
  // Đang chạy → sắp diễn ra → tạm dừng → còn lại.
  const rank = { running: 0, 'sold-out': 1, scheduled: 2, paused: 3, ended: 4 };
  sales.sort((a, b) => (rank[a.status] - rank[b.status]) || (a.status === 'ended' ? b.endsAt - a.endsAt : a.startsAt - b.startsAt));
  return json({ sales, counts, serverTime: Date.now() });
}

async function getSale(env, id) {
  const row = await env.DB.prepare('SELECT * FROM flash_sales WHERE id = ?').bind(id).first();
  if (!row) return null;
  const items = await itemsOf(env, [id]);
  return mapSale(row, items[id], nowSec());
}

/**
 * Kiểm tra và chuẩn hoá dữ liệu gửi lên. `existing` = chương trình đang sửa (kèm items) hoặc null.
 * Trả { data } hoặc { error, field }.
 */
async function readSale(env, body, existing) {
  const name = cleanText(body.name, 120);
  if (name.length < 3) return { error: 'Tên chương trình cần ít nhất 3 ký tự', field: 'name' };
  const startsAt = toSeconds(body.startsAt);
  const endsAt = toSeconds(body.endsAt);
  if (!startsAt) return { error: 'Vui lòng chọn thời gian bắt đầu', field: 'startsAt' };
  if (!endsAt) return { error: 'Vui lòng chọn thời gian kết thúc', field: 'endsAt' };
  if (endsAt <= startsAt) return { error: 'Thời gian kết thúc phải sau thời gian bắt đầu', field: 'endsAt' };
  if (endsAt - startsAt > 31 * 86400) return { error: 'Một chương trình Flash Sale kéo dài tối đa 31 ngày', field: 'endsAt' };
  if (!existing && endsAt <= nowSec()) return { error: 'Thời gian kết thúc đã qua', field: 'endsAt' };
  const note = cleanText(body.note, 300);

  const raw = Array.isArray(body.items) ? body.items : [];
  if (!raw.length) return { error: 'Chọn ít nhất một sản phẩm tham gia', field: 'items' };
  if (raw.length > MAX_ITEMS) return { error: 'Tối đa ' + MAX_ITEMS + ' sản phẩm mỗi chương trình', field: 'items' };

  const ids = [...new Set(raw.map((i) => cleanText(i && i.productId, 80)).filter(Boolean))];
  if (ids.length !== raw.length) return { error: 'Mỗi sản phẩm chỉ được thêm một lần', field: 'items' };
  const ph = ids.map(() => '?').join(',');
  const { results: products } = await env.DB.prepare(
    `SELECT id, name, price, stock FROM products WHERE id IN (${ph})`,
  ).bind(...ids).all();
  const byId = new Map((products || []).map((p) => [p.id, p]));
  const soldBefore = new Map(((existing && existing.items) || []).map((i) => [i.productId, i.sold]));

  const items = [];
  for (let idx = 0; idx < raw.length; idx++) {
    const it = raw[idx];
    const product = byId.get(ids[idx]);
    if (!product) return { error: 'Sản phẩm không tồn tại (dòng ' + (idx + 1) + ')', field: 'items' };
    const label = '"' + product.name + '"';
    const flashPrice = Math.round(Number(it.flashPrice));
    if (!Number.isFinite(flashPrice) || flashPrice <= 0) return { error: 'Nhập giá Flash Sale cho ' + label, field: 'items' };
    if (flashPrice >= Number(product.price)) {
      return { error: 'Giá Flash Sale của ' + label + ' phải thấp hơn giá bán hiện tại (' + Number(product.price).toLocaleString('vi-VN') + '₫)', field: 'items' };
    }
    const quota = clampInt(it.quota, 0, 100000, 0);
    if (quota < 1) return { error: 'Nhập số suất (số lượng bán giá flash) cho ' + label, field: 'items' };
    const sold = soldBefore.get(product.id) || 0;
    if (quota < sold) return { error: 'Số suất của ' + label + ' không được nhỏ hơn số đã bán (' + sold + ')', field: 'items' };
    const perOrderLimit = clampInt(it.perOrderLimit, 0, 99, 0);
    items.push({ productId: product.id, name: product.name, flashPrice, quota, perOrderLimit, sort: idx });
  }

  // Không cho một sản phẩm nằm trong 2 chương trình có khung giờ chồng nhau (chưa kết thúc) — tránh
  // khách thấy hai giá flash khác nhau và việc đếm suất bị lẫn.
  const overlap = await env.DB.prepare(
    `SELECT s.name, i.product_id FROM flash_sale_items i JOIN flash_sales s ON s.id = i.sale_id
     WHERE s.id <> ? AND s.status <> 'ended' AND s.ends_at > ? AND s.starts_at < ? AND s.ends_at > ?
       AND i.product_id IN (${ph}) LIMIT 1`,
  ).bind(existing ? existing.id : '', startsAt, endsAt, nowSec(), ...ids).first();
  if (overlap) {
    const p = byId.get(overlap.product_id);
    return { error: '"' + (p ? p.name : overlap.product_id) + '" đã nằm trong chương trình "' + overlap.name + '" trùng khung giờ', field: 'items' };
  }
  return { data: { name, startsAt, endsAt, note, items } };
}

function itemStatements(env, saleId, items) {
  return items.map((i) =>
    env.DB.prepare(
      `INSERT INTO flash_sale_items (id, sale_id, product_id, flash_price, quota, sold, per_order_limit, sort)
       VALUES (?,?,?,?,?,0,?,?)
       ON CONFLICT (sale_id, product_id) DO UPDATE SET flash_price = EXCLUDED.flash_price, quota = EXCLUDED.quota,
         per_order_limit = EXCLUDED.per_order_limit, sort = EXCLUDED.sort`,
    ).bind(crypto.randomUUID(), saleId, i.productId, i.flashPrice, i.quota, i.perOrderLimit, i.sort),
  );
}

async function invalidate(env) {
  await cacheDel(env, ['cache:home']);
}

async function createSale(request, env) {
  const body = await readJson(request);
  if (!body) return bad('Dữ liệu không hợp lệ');
  const { data, error, field } = await readSale(env, body, null);
  if (error) return bad(error, 400, { field });
  const id = crypto.randomUUID();
  const now = nowSec();
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO flash_sales (id, name, starts_at, ends_at, status, note, created_at, updated_at)
       VALUES (?,?,?,?,'active',?,?,?)`,
    ).bind(id, data.name, data.startsAt, data.endsAt, data.note || null, now, now),
    ...itemStatements(env, id, data.items),
  ]);
  await invalidate(env);
  return json({ ok: true, sale: await getSale(env, id) }, 201);
}

async function updateSale(request, env, id) {
  const existing = await getSale(env, id);
  if (!existing) return bad('Chương trình không tồn tại', 404);
  if (existing.status === 'ended') return bad('Chương trình đã kết thúc — không sửa được. Hãy tạo chương trình mới.', 409);
  const body = await readJson(request);
  if (!body) return bad('Dữ liệu không hợp lệ');
  const { data, error, field } = await readSale(env, body, existing);
  if (error) return bad(error, 400, { field });

  const keep = new Set(data.items.map((i) => i.productId));
  const removed = existing.items.filter((i) => !keep.has(i.productId));
  const soldRemoved = removed.find((i) => i.sold > 0);
  if (soldRemoved) {
    return bad('Không thể bỏ "' + soldRemoved.productName + '" vì đã bán ' + soldRemoved.sold + ' suất — hãy giữ lại (có thể giảm số suất bằng số đã bán).', 409, { field: 'items' });
  }
  await env.DB.batch([
    env.DB.prepare('UPDATE flash_sales SET name = ?, starts_at = ?, ends_at = ?, note = ?, updated_at = ? WHERE id = ?')
      .bind(data.name, data.startsAt, data.endsAt, data.note || null, nowSec(), id),
    ...removed.map((i) => env.DB.prepare('DELETE FROM flash_sale_items WHERE id = ? AND sold = 0').bind(i.id)),
    ...itemStatements(env, id, data.items),
  ]);
  await invalidate(env);
  return json({ ok: true, sale: await getSale(env, id) });
}

async function changeStatus(request, env, id) {
  const existing = await getSale(env, id);
  if (!existing) return bad('Chương trình không tồn tại', 404);
  const body = (await readJson(request)) || {};
  const action = cleanText(body.action, 10);
  const now = nowSec();
  if (existing.status === 'ended') return bad('Chương trình đã kết thúc', 409);
  if (action === 'pause') {
    if (existing.state === 'paused') return json({ ok: true, sale: existing });
    await env.DB.prepare("UPDATE flash_sales SET status = 'paused', updated_at = ? WHERE id = ?").bind(now, id).run();
  } else if (action === 'resume') {
    await env.DB.prepare("UPDATE flash_sales SET status = 'active', updated_at = ? WHERE id = ?").bind(now, id).run();
  } else if (action === 'end') {
    // Kết thúc ngay: chốt giờ kết thúc = bây giờ (nếu chưa tới giờ bắt đầu thì giữ nguyên khung giờ cũ).
    const endsAt = Math.max(Math.min(existing.endsAt / 1000, now), existing.startsAt / 1000 + 1);
    await env.DB.prepare("UPDATE flash_sales SET status = 'ended', ends_at = ?, updated_at = ? WHERE id = ?")
      .bind(Math.floor(endsAt), now, id).run();
  } else {
    return bad('Thao tác không hợp lệ');
  }
  await invalidate(env);
  return json({ ok: true, sale: await getSale(env, id) });
}

async function deleteSale(env, id) {
  const existing = await getSale(env, id);
  if (!existing) return bad('Chương trình không tồn tại', 404);
  if (existing.sold > 0) {
    return bad('Chương trình đã bán ' + existing.sold + ' suất — không xoá được để giữ lịch sử đơn hàng. Hãy bấm "Kết thúc".', 409);
  }
  await env.DB.prepare('DELETE FROM flash_sales WHERE id = ?').bind(id).run();
  await invalidate(env);
  return json({ ok: true });
}

export async function handle(request, env, segments, url) {
  if (segments[0] !== 'flash-sales') return null;
  const id = cleanText(segments[1], 80);
  if (!id) {
    if (request.method === 'GET') return listSales(env, url);
    if (request.method === 'POST') return createSale(request, env);
    return bad('Phương thức không hỗ trợ', 405);
  }
  if (segments[2] === 'status' && request.method === 'POST') return changeStatus(request, env, id);
  if (segments[2]) return bad('Không tìm thấy', 404);
  if (request.method === 'GET') {
    const sale = await getSale(env, id);
    return sale ? json({ sale }) : bad('Chương trình không tồn tại', 404);
  }
  if (request.method === 'PUT') return updateSale(request, env, id);
  if (request.method === 'DELETE') return deleteSale(env, id);
  return bad('Phương thức không hỗ trợ', 405);
}

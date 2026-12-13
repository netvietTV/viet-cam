// Admin — Yêu cầu báo giá (GĐ4 mục 3B). Quyền: 'bao-gia'.
//   GET  /api/admin/quotations?status=&q=&page=   danh sách + đếm theo trạng thái
//   GET  /api/admin/quotations/:id                chi tiết + giá gợi ý hiện tại + danh sách sản phẩm
//   POST /api/admin/quotations/:id/claim          tiếp nhận (requested → processing)
//   PUT  /api/admin/quotations/:id                lưu nháp / gửi báo giá (send: true → quoted, revision + 1)
//   POST /api/admin/quotations/:id/cancel         huỷ yêu cầu (ghi lý do — khách thấy)
// Đơn giá, chiết khấu, phí vận chuyển, hạn hiệu lực đều do nhân viên nhập; giá gợi ý chỉ để tham khảo.

import { json, bad, cleanText } from '../../lib/http.js';
import { paging, searchTerm } from '../../lib/admin.js';
import { loadAccess } from '../../lib/rbac.js';
import { PRICE_SOURCES, loadPartnerPricing, partnerRolesOf, priceLine } from '../../lib/pricing.js';
import { TYPE_LABELS } from '../../lib/customers.js';
import {
  MAX_ITEMS, MAX_QTY, MAX_VALID_DAYS, OPEN_STATUSES, QUOTE_STATUS_LABELS, formatQuote, itemsForQuotes, nowSec,
} from '../../lib/quotations.js';

const MAX_MONEY = 10_000_000_000;
const FILTERS = ['requested', 'processing', 'quoted', 'expired', 'ordered', 'declined', 'cancelled'];

function whoOf(guard) {
  return guard && guard.user ? guard.user.email : 'owner';
}

/** "YYYY-MM-DD" → cuối ngày đó theo giờ Việt Nam; hoặc số giây / mili-giây. */
function validUntilOf(value) {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number' && Number.isFinite(value)) return value > 1e12 ? Math.floor(value / 1000) : Math.floor(value);
  const s = String(value);
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const t = Date.parse(s + 'T23:59:59+07:00');
    return Number.isFinite(t) ? Math.floor(t / 1000) : null;
  }
  const t = Date.parse(s);
  return Number.isFinite(t) ? Math.floor(t / 1000) : null;
}

function moneyOf(value) {
  if (value === null || value === undefined || value === '') return 0;
  const n = Number(value);
  return Number.isFinite(n) ? n : NaN;
}

async function list(env, url) {
  const { page, pageSize, offset } = paging(url, 20);
  const status = cleanText(url.searchParams.get('status'), 20);
  const q = searchTerm(url);
  const now = nowSec();
  const clauses = [];
  const binds = [];
  if (status === 'expired') { clauses.push("status = 'quoted' AND valid_until <= ?"); binds.push(now); }
  else if (status === 'quoted') { clauses.push("status = 'quoted' AND (valid_until IS NULL OR valid_until > ?)"); binds.push(now); }
  else if (FILTERS.includes(status)) { clauses.push('status = ?'); binds.push(status); }
  if (q) {
    clauses.push('(code LIKE ? OR contact_name LIKE ? OR phone LIKE ? OR company_name LIKE ? OR order_code LIKE ?)');
    for (let i = 0; i < 5; i += 1) binds.push('%' + q + '%');
  }
  const where = clauses.length ? clauses.join(' AND ') : '1 = 1';
  const [rows, totalRow, countRows] = await Promise.all([
    env.DB.prepare(`SELECT * FROM quotations WHERE ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`).bind(...binds, pageSize, offset).all(),
    env.DB.prepare(`SELECT COUNT(*) AS n FROM quotations WHERE ${where}`).bind(...binds).first(),
    env.DB.prepare(
      `SELECT CASE WHEN status = 'quoted' AND valid_until <= ? THEN 'expired' ELSE status END AS s, COUNT(*) AS n
       FROM quotations GROUP BY 1`,
    ).bind(now).all(),
  ]);
  const list = rows.results || [];
  const grouped = await itemsForQuotes(env, list.map((r) => r.id));
  const counts = {};
  for (const r of countRows.results || []) counts[r.s] = Number(r.n);
  const total = Number((totalRow && totalRow.n) || 0);
  return json({
    quotations: list.map((r) => formatQuote(r, grouped[r.id] || [], { internal: true })),
    counts,
    statuses: FILTERS.map((key) => ({ key, label: QUOTE_STATUS_LABELS[key] })),
    total,
    page,
    hasMore: offset + list.length < total,
  });
}

async function catalog(env) {
  const { results } = await env.DB.prepare(
    'SELECT id, name, thumb, price, weight_kg, stock FROM products WHERE active = 1 ORDER BY name LIMIT 500',
  ).all();
  return (results || []).map((p) => ({
    id: p.id, name: p.name, thumb: p.thumb, retailPrice: Number(p.price), weightKg: p.weight_kg ? Number(p.weight_kg) : null, stock: Number(p.stock),
  }));
}

async function detail(env, id) {
  const row = await env.DB.prepare('SELECT * FROM quotations WHERE id = ?').bind(id).first();
  if (!row) return bad('Không tìm thấy yêu cầu báo giá', 404);
  const grouped = await itemsForQuotes(env, [row.id]);
  const items = grouped[row.id] || [];
  const [account, access, products, stats, order] = await Promise.all([
    env.DB.prepare('SELECT id, email, name, status FROM app_users WHERE id = ?').bind(row.user_id).first(),
    loadAccess(env, row.user_id),
    catalog(env),
    env.DB.prepare("SELECT COUNT(*) AS n, COALESCE(SUM(total), 0) AS spend FROM orders WHERE user_id = ? AND status <> 'cancelled'").bind(row.user_id).first(),
    row.order_id ? env.DB.prepare('SELECT code, status, payment_status, total FROM orders WHERE id = ?').bind(row.order_id).first() : null,
  ]);
  // Giá gợi ý tại thời điểm xem (giá khách được hưởng nếu đặt trực tiếp): chỉ để tham khảo.
  const ids = items.map((it) => it.product_id).filter(Boolean);
  const pricing = ids.length ? await loadPartnerPricing(env, row.user_id, access.roleKeys, ids) : null;
  const byId = new Map(products.map((p) => [p.id, p]));
  const current = {};
  for (const it of items) {
    const p = it.product_id ? byId.get(it.product_id) : null;
    if (!p) continue;
    const s = priceLine({ id: p.id, price: p.retailPrice, weight_kg: p.weightKg }, Number(it.qty), pricing);
    current[it.id] = { unitPrice: s.unitPrice, source: s.source, sourceLabel: PRICE_SOURCES[s.source], listName: s.listName, stock: p.stock };
  }
  return json({
    quotation: formatQuote(row, items, { internal: true }),
    account: account ? { id: account.id, email: account.email, name: account.name || '', status: account.status } : null,
    partnerRoles: partnerRolesOf(access.roleKeys).map((key) => ({ key, label: TYPE_LABELS[key] })),
    accountStats: { orders: Number((stats && stats.n) || 0), spend: Number((stats && stats.spend) || 0) },
    order: order ? { code: order.code, status: order.status, paymentStatus: order.payment_status || 'unpaid', total: Number(order.total) } : null,
    current,
    products,
    sourceLabels: PRICE_SOURCES,
  });
}

async function claim(env, id, guard) {
  const now = nowSec();
  const result = await env.DB.prepare(
    "UPDATE quotations SET status = 'processing', assigned_to = ?, updated_at = ? WHERE id = ? AND status = 'requested'",
  ).bind(whoOf(guard), now, id).run();
  if (!result.meta || !result.meta.changes) return bad('Yêu cầu đã được tiếp nhận hoặc không còn chờ xử lý', 409);
  return detail(env, id);
}

async function save(request, env, id, guard) {
  let body;
  try { body = await request.json(); } catch (_) { return bad('Dữ liệu không hợp lệ'); }
  const row = await env.DB.prepare('SELECT * FROM quotations WHERE id = ?').bind(id).first();
  if (!row) return bad('Không tìm thấy yêu cầu báo giá', 404);
  if (!OPEN_STATUSES.includes(row.status)) return bad('Yêu cầu đã đóng (' + QUOTE_STATUS_LABELS[row.status] + '), không sửa được', 409);
  const send = body.send === true;
  if (row.status === 'quoted' && !send) {
    return bad('Báo giá đã gửi cho khách: sửa xong phải bấm "Gửi lại báo giá" để khách thấy bản mới', 409);
  }

  const rawItems = Array.isArray(body.items) ? body.items : [];
  if (!rawItems.length) return bad('Báo giá cần ít nhất một sản phẩm');
  if (rawItems.length > MAX_ITEMS) return bad('Tối đa ' + MAX_ITEMS + ' sản phẩm mỗi báo giá');

  const grouped = await itemsForQuotes(env, [row.id]);
  const previous = new Map((grouped[row.id] || []).filter((it) => it.product_id).map((it) => [it.product_id, it]));
  const productIds = [...new Set(rawItems.map((it) => cleanText(it && it.productId, 80)).filter(Boolean))];
  const { results: productRows } = productIds.length
    ? await env.DB.prepare(`SELECT id, name, thumb, price, weight_kg, active FROM products WHERE id IN (${productIds.map(() => '?').join(',')})`).bind(...productIds).all()
    : { results: [] };
  const products = new Map((productRows || []).map((p) => [p.id, p]));
  const access = await loadAccess(env, row.user_id);
  const pricing = await loadPartnerPricing(env, row.user_id, access.roleKeys, productIds);

  const seen = new Set();
  const lines = [];
  for (let i = 0; i < rawItems.length; i += 1) {
    const raw = rawItems[i] || {};
    const n = i + 1;
    const pid = cleanText(raw.productId, 80);
    const p = products.get(pid);
    if (!p) return bad('Dòng ' + n + ': sản phẩm không tồn tại');
    if (seen.has(pid)) return bad('Dòng ' + n + ': sản phẩm "' + p.name + '" bị lặp');
    seen.add(pid);
    const prev = previous.get(pid);
    if (!prev && Number(p.active) === 0) return bad('Dòng ' + n + ': sản phẩm "' + p.name + '" đang ẩn, không thêm vào báo giá được');
    const qty = Number(raw.qty);
    if (!Number.isInteger(qty) || qty < 1 || qty > MAX_QTY) return bad('Dòng ' + n + ': số lượng phải từ 1 đến ' + MAX_QTY);
    let unitPrice = raw.unitPrice === '' || raw.unitPrice === null || raw.unitPrice === undefined ? null : Number(raw.unitPrice);
    if (unitPrice !== null && (!Number.isInteger(unitPrice) || unitPrice <= 0 || unitPrice > MAX_MONEY)) {
      return bad('Dòng ' + n + ': đơn giá phải là số nguyên dương (đồng)');
    }
    if (send && unitPrice === null) return bad('Dòng ' + n + ': nhập đơn giá cho "' + p.name + '" trước khi gửi báo giá');
    const suggestion = prev ? null : priceLine({ id: p.id, price: p.price, weight_kg: p.weight_kg }, qty, pricing);
    lines.push({
      productId: p.id,
      name: prev ? prev.name : p.name,
      thumb: prev ? prev.thumb : p.thumb || null,
      weightKg: p.weight_kg === null ? null : Number(p.weight_kg),
      requestedQty: prev ? Number(prev.requested_qty) : qty,
      qty,
      retailPrice: Number(p.price),
      suggestedPrice: prev ? prev.suggested_price : suggestion.unitPrice,
      suggestedSource: prev ? prev.suggested_source : suggestion.source,
      unitPrice,
    });
  }

  const subtotal = lines.reduce((sum, l) => sum + (l.unitPrice || 0) * l.qty, 0);
  const discount = moneyOf(body.discount);
  const shippingFee = moneyOf(body.shippingFee);
  if (!Number.isInteger(discount) || discount < 0) return bad('Chiết khấu phải là số tiền nguyên, không âm');
  if (discount > subtotal) return bad('Chiết khấu không được lớn hơn tạm tính');
  if (!Number.isInteger(shippingFee) || shippingFee < 0 || shippingFee > MAX_MONEY) return bad('Phí vận chuyển phải là số tiền nguyên, không âm');
  const total = subtotal - discount + shippingFee;
  const now = nowSec();
  const validUntil = validUntilOf(body.validUntil);
  if (body.validUntil && validUntil === null) return bad('Hạn hiệu lực không hợp lệ');
  if (send) {
    if (!validUntil) return bad('Chọn hạn hiệu lực của báo giá');
    if (validUntil <= now) return bad('Hạn hiệu lực phải sau thời điểm hiện tại');
    if (validUntil > now + MAX_VALID_DAYS * 86400) return bad('Hạn hiệu lực tối đa ' + MAX_VALID_DAYS + ' ngày');
  }
  const terms = cleanText(body.terms, 2000);
  const adminNote = cleanText(body.adminNote, 2000);
  const who = whoOf(guard);
  const nextStatus = send ? 'quoted' : 'processing';

  const statements = [
    send
      ? env.DB.prepare(
        `UPDATE quotations SET status = 'quoted', subtotal = ?, discount = ?, shipping_fee = ?, total = ?, valid_until = ?, terms = ?,
           admin_note = ?, assigned_to = COALESCE(assigned_to, ?), quoted_by = ?, quoted_at = ?, revision = revision + 1, updated_at = ?
         WHERE id = ? AND status IN ('requested', 'processing', 'quoted')`,
      ).bind(subtotal, discount, shippingFee, total, validUntil, terms || null, adminNote || null, who, who, now, now, id)
      : env.DB.prepare(
        `UPDATE quotations SET status = 'processing', subtotal = ?, discount = ?, shipping_fee = ?, total = ?, valid_until = ?, terms = ?,
           admin_note = ?, assigned_to = COALESCE(assigned_to, ?), updated_at = ?
         WHERE id = ? AND status IN ('requested', 'processing')`,
      ).bind(subtotal, discount, shippingFee, total, validUntil, terms || null, adminNote || null, who, now, id),
    // Khách vừa đồng ý / huỷ giữa chừng → câu trên không đổi gì → chia cho 0 → huỷ cả giao dịch.
    env.DB.prepare('SELECT 1 / COUNT(*) AS ok FROM quotations WHERE id = ? AND status = ? AND updated_at = ?').bind(id, nextStatus, now),
    env.DB.prepare('DELETE FROM quotation_items WHERE quotation_id = ?').bind(id),
    ...lines.map((l, index) => env.DB.prepare(
      `INSERT INTO quotation_items (id, quotation_id, product_id, name, thumb, weight_kg, requested_qty, qty, retail_price,
         suggested_price, suggested_source, unit_price, sort) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    ).bind(crypto.randomUUID(), id, l.productId, l.name, l.thumb, l.weightKg, l.requestedQty, l.qty, l.retailPrice,
      l.suggestedPrice, l.suggestedSource, l.unitPrice, index)),
  ];
  try {
    await env.DB.batch(statements);
  } catch (error) {
    const msg = String((error && error.message) || error);
    if (/division by zero/i.test(msg)) return bad('Yêu cầu vừa thay đổi trạng thái (khách đã phản hồi). Vui lòng tải lại.', 409);
    throw error;
  }
  return detail(env, id);
}

async function cancel(request, env, id) {
  let body = {};
  try { body = await request.json(); } catch (_) { body = {}; }
  const reason = cleanText(body.reason, 500);
  if (reason.length < 5) return bad('Ghi lý do huỷ (khách sẽ thấy)');
  const now = nowSec();
  const result = await env.DB.prepare(
    "UPDATE quotations SET status = 'cancelled', response_note = ?, responded_at = ?, updated_at = ? WHERE id = ? AND status IN ('requested', 'processing', 'quoted')",
  ).bind('Việt Cam huỷ: ' + reason, now, now, id).run();
  if (!result.meta || !result.meta.changes) return bad('Yêu cầu đã đóng, không huỷ được', 409);
  return detail(env, id);
}

export async function handle(request, env, segments, url, guard) {
  const [head, rawId, action] = segments;
  if (head !== 'quotations') return null;
  const id = cleanText(rawId, 80);
  if (!id && request.method === 'GET') return list(env, url);
  if (id && !action && request.method === 'GET') return detail(env, id);
  if (id && !action && request.method === 'PUT') return save(request, env, id, guard);
  if (id && action === 'claim' && request.method === 'POST') return claim(env, id, guard);
  if (id && action === 'cancel' && request.method === 'POST') return cancel(request, env, id);
  return null;
}


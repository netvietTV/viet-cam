// Yêu cầu báo giá (RFQ) — phía khách (GĐ4 mục 3B).
//   POST /api/quotations                 gửi yêu cầu (đăng nhập; sản phẩm + số lượng + địa điểm giao + ghi chú)
//   GET  /api/quotations                 yêu cầu / báo giá của tôi
//   GET  /api/quotations/:code           chi tiết (chủ yêu cầu, hoặc nhân viên có quyền 'bao-gia')
//   POST /api/quotations/:code/accept    đồng ý báo giá → tạo đơn hàng (cùng giao dịch)
//   POST /api/quotations/:code/decline   từ chối báo giá
//   POST /api/quotations/:code/cancel    huỷ yêu cầu khi chưa nhận báo giá
// Đơn giá do nhân viên lập ở admin; server không bao giờ nhận giá từ phía khách.

import { json, bad, cleanText, checkRateLimit, isOwner } from '../lib/http.js';
import { notify, vnd } from '../lib/notify.js';
import { requireUser } from '../lib/auth.js';
import { loadAccess } from '../lib/rbac.js';
import { can } from '../lib/roles.js';
import { loadPartnerPricing, priceLine } from '../lib/pricing.js';
import {
  MAX_ITEMS, MAX_OPEN_REQUESTS, effectiveStatus, formatQuote, itemsForQuotes, nowSec, parseContact, parseWanted, quoteCode,
} from '../lib/quotations.js';
import { newOrderCode } from './orders.js';
import { creditAccount, creditGuardStatement, creditLockStatement, creditOrderBlock } from '../lib/credit.js';
import { paymentTarget, snapshotStatement } from '../lib/payments.js';

const NO_STORE = { 'Cache-Control': 'private, no-store' };
// 'credit' chỉ khi tài khoản có chính sách công nợ đang áp dụng (kiểm tra lúc đồng ý báo giá).
const PAYMENTS = ['cod', 'bank', 'credit'];

async function listMine(env, user) {
  const { results } = await env.DB.prepare(
    'SELECT * FROM quotations WHERE user_id = ? ORDER BY created_at DESC LIMIT 50',
  ).bind(user.id).all();
  const rows = results || [];
  const grouped = await itemsForQuotes(env, rows.map((r) => r.id));
  return json({ quotations: rows.map((r) => formatQuote(r, grouped[r.id] || [])) }, 200, NO_STORE);
}

async function loadQuote(env, code) {
  const row = await env.DB.prepare('SELECT * FROM quotations WHERE code = ?').bind(cleanText(code, 20).toUpperCase()).first();
  if (!row) return null;
  const grouped = await itemsForQuotes(env, [row.id]);
  return { row, items: grouped[row.id] || [] };
}

async function create(request, env, user) {
  let body;
  try { body = await request.json(); } catch (_) { return bad('Dữ liệu không hợp lệ'); }
  const wanted = parseWanted(body.items);
  if (!wanted.size) return bad('Vui lòng chọn ít nhất một sản phẩm cần báo giá');
  if (wanted.size > MAX_ITEMS) return bad('Mỗi yêu cầu báo giá tối đa ' + MAX_ITEMS + ' sản phẩm');
  const parsed = parseContact(body || {});
  if (parsed.error) return bad(parsed.error);
  const v = parsed.values;

  const ids = [...wanted.keys()];
  const { results } = await env.DB.prepare(
    `SELECT id, name, thumb, price, weight_kg, active FROM products WHERE id IN (${ids.map(() => '?').join(',')})`,
  ).bind(...ids).all();
  const byId = new Map((results || []).map((p) => [p.id, p]));
  for (const id of ids) {
    const p = byId.get(id);
    if (!p || Number(p.active) === 0) return bad('Có sản phẩm không còn bán. Vui lòng chọn lại sản phẩm.', 409);
  }

  const open = await env.DB.prepare(
    "SELECT COUNT(*) AS n FROM quotations WHERE user_id = ? AND status IN ('requested', 'processing')",
  ).bind(user.id).first();
  if (Number((open && open.n) || 0) >= MAX_OPEN_REQUESTS) {
    return bad('Bạn đang có ' + MAX_OPEN_REQUESTS + ' yêu cầu chờ báo giá. Vui lòng chờ Việt Cam phản hồi hoặc huỷ bớt yêu cầu.', 409);
  }
  // Chỉ tính các lần gửi hợp lệ.
  if (!(await checkRateLimit(request, 'rfq:' + user.id, 10, 86400))) {
    return bad('Bạn đã gửi quá nhiều yêu cầu báo giá trong hôm nay, vui lòng thử lại vào ngày mai', 429);
  }

  // Giá gợi ý (chỉ nhân viên thấy): giá khách sẽ được hưởng nếu đặt trực tiếp lúc này.
  const access = await loadAccess(env, user.id);
  const pricing = await loadPartnerPricing(env, user.id, access.roleKeys, ids);

  const id = crypto.randomUUID();
  const now = nowSec();
  const itemStatements = ids.map((pid, index) => {
    const p = byId.get(pid);
    const qty = wanted.get(pid);
    const suggestion = priceLine({ id: p.id, price: p.price, weight_kg: p.weight_kg }, qty, pricing);
    return env.DB.prepare(
      `INSERT INTO quotation_items (id, quotation_id, product_id, name, thumb, weight_kg, requested_qty, qty, retail_price,
         suggested_price, suggested_source, unit_price, sort) VALUES (?,?,?,?,?,?,?,?,?,?,?,NULL,?)`,
    ).bind(crypto.randomUUID(), id, p.id, p.name, p.thumb || null, p.weight_kg === null ? null : Number(p.weight_kg),
      qty, qty, Number(p.price), suggestion.unitPrice, suggestion.source, index);
  });

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const code = quoteCode();
    try {
      await env.DB.batch([
        env.DB.prepare(
          `INSERT INTO quotations (id, code, user_id, status, contact_name, phone, email, company_name, tax_code, province, district,
             ward, detail_address, desired_date, customer_note, created_at, updated_at)
           VALUES (?,?,?,'requested',?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        ).bind(id, code, user.id, v.contactName, v.phone, v.email || null, v.companyName || null, v.taxCode || null,
          v.province, v.district, v.ward, v.detail, v.desiredDate || null, v.note || null, now, now),
        ...itemStatements,
      ]);
      const loaded = await loadQuote(env, code);
      await notify(env, {
        type: 'quote.new', module: 'bao-gia', ref: code, link: '/admin/bao-gia', title: 'Yêu cầu báo giá mới ' + code,
        body: [v.contactName, v.companyName, v.province].filter(Boolean).join(' · '),
      });
      return json({ quotation: formatQuote(loaded.row, loaded.items) }, 201, NO_STORE);
    } catch (error) {
      if (!/code/i.test(String((error && error.message) || error))) throw error; // trùng mã → thử mã khác
    }
  }
  return bad('Không tạo được mã báo giá, vui lòng thử lại', 500);
}

async function detail(env, user, code) {
  const loaded = await loadQuote(env, code);
  if (!loaded) return bad('Không tìm thấy báo giá', 404);
  if (loaded.row.user_id !== user.id && !isOwner(env)) {
    const access = await loadAccess(env, user.id);
    if (!can(access.permissions, 'bao-gia', 'r')) return bad('Không tìm thấy báo giá', 404);
  }
  return json({ quotation: formatQuote(loaded.row, loaded.items) }, 200, NO_STORE);
}

async function mineOr404(env, user, code) {
  const loaded = await loadQuote(env, code);
  if (!loaded || loaded.row.user_id !== user.id) return null;
  return loaded;
}

async function accept(request, env, user, code) {
  let body;
  try { body = await request.json(); } catch (_) { return bad('Dữ liệu không hợp lệ'); }
  const loaded = await mineOr404(env, user, code);
  if (!loaded) return bad('Không tìm thấy báo giá', 404);
  const { row, items } = loaded;
  const now = nowSec();
  const status = effectiveStatus(row, now);
  if (status === 'expired') return bad('Báo giá đã hết hiệu lực. Vui lòng liên hệ Việt Cam để nhận báo giá mới.', 409);
  if (status !== 'quoted') return bad('Báo giá không ở trạng thái chờ xác nhận', 409);
  if (Number(body.revision) !== Number(row.revision)) {
    return bad('Báo giá vừa được Việt Cam cập nhật. Vui lòng xem lại báo giá mới trước khi đồng ý.', 409);
  }
  const payment = PAYMENTS.includes(body.payment) ? body.payment : '';
  if (!payment) return bad('Vui lòng chọn phương thức thanh toán');
  if (payment === 'bank' && !(await paymentTarget(env))) {
    return bad('Việt Cam đang tạm ngưng nhận chuyển khoản. Vui lòng chọn hình thức thanh toán khác.', 422);
  }
  const note = cleanText(body.note, 300);

  // Sản phẩm phải còn bán và đủ hàng — giá lấy từ báo giá, không từ phía khách.
  const productIds = items.map((it) => it.product_id).filter(Boolean);
  if (productIds.length !== items.length) return bad('Có sản phẩm trong báo giá không còn bán. Vui lòng liên hệ Việt Cam.', 409);
  const { results: products } = await env.DB.prepare(
    `SELECT id, name, price, stock, active FROM products WHERE id IN (${productIds.map(() => '?').join(',')})`,
  ).bind(...productIds).all();
  const byId = new Map((products || []).map((p) => [p.id, p]));
  for (const it of items) {
    const p = byId.get(it.product_id);
    if (!p || Number(p.active) === 0) return bad('Sản phẩm "' + it.name + '" không còn bán. Vui lòng liên hệ Việt Cam.', 409);
    if (!it.unit_price) return bad('Báo giá chưa đầy đủ đơn giá. Vui lòng liên hệ Việt Cam.', 409);
    if (Number(p.stock) < Number(it.qty)) {
      return bad('Sản phẩm "' + it.name + '" hiện chỉ còn ' + p.stock + ' túi. Việt Cam sẽ liên hệ để điều chỉnh báo giá.', 409);
    }
  }

  if (payment === 'credit') {
    const block = creditOrderBlock(await creditAccount(env, user.id), Number(row.total));
    if (block) return bad(block.error, block.status, { code: block.code || 'credit_blocked' });
  }

  const orderId = crypto.randomUUID();
  const orderCode = newOrderCode();
  const address = [row.detail_address, row.ward, row.district, row.province].filter(Boolean).join(', ');
  const orderNote = ['Theo báo giá ' + row.code, note].filter(Boolean).join(' · ');
  const statements = [
    ...(payment === 'credit' ? [creditLockStatement(env, user.id)] : []),
    // Giữ báo giá: chỉ thành công khi vẫn đúng bản khách đã xem và còn hiệu lực.
    env.DB.prepare(
      `UPDATE quotations SET status = 'ordered', order_id = ?, order_code = ?, response_note = ?, responded_at = ?, updated_at = ?
       WHERE id = ? AND user_id = ? AND status = 'quoted' AND revision = ? AND valid_until > ?`,
    ).bind(orderId, orderCode, note || null, now, now, row.id, user.id, row.revision, now),
    // Không giữ được → chia cho 0 → huỷ cả giao dịch (không tạo đơn, không trừ kho).
    env.DB.prepare('SELECT 1 / COUNT(*) AS ok FROM quotations WHERE id = ? AND order_id = ?').bind(row.id, orderId),
    env.DB.prepare(
      `INSERT INTO orders (id, code, idempotency_key, user_id, name, phone, email, address, note, subtotal,
         shipping_fee, discount, total, payment_method, status, created_at, order_type, quotation_id)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,'pending',?,'quote',?)`,
    ).bind(orderId, orderCode, 'quote-' + row.id, user.id, row.contact_name, row.phone, row.email || null, address, orderNote,
      Number(row.subtotal), Number(row.shipping_fee), Number(row.discount), Number(row.total), payment, now, row.id),
    ...items.map((it) => env.DB.prepare(
      `INSERT INTO order_items (id, order_id, product_id, name, thumb, price, qty, flash_item_id, price_source, retail_price)
       VALUES (?,?,?,?,?,?,?,NULL,'quote',?)`,
    ).bind(crypto.randomUUID(), orderId, it.product_id, it.name, it.thumb, Number(it.unit_price), Number(it.qty),
      Number(byId.get(it.product_id).price))),
    ...items.map((it) => env.DB.prepare('UPDATE products SET stock = stock - ?, sold = sold + ? WHERE id = ?')
      .bind(Number(it.qty), Number(it.qty), it.product_id)),
    ...items.map((it) => env.DB.prepare(
      `INSERT INTO inventory_movements (id, product_id, product_name, kind, qty, stock_after, note, created_at)
       SELECT ?, id, name, 'sale', ?, stock, ?, ? FROM products WHERE id = ?`,
    ).bind(crypto.randomUUID(), -Number(it.qty), 'Bán theo đơn ' + orderCode + ' (báo giá ' + row.code + ')', now, it.product_id)),
  ];
  // Kiểm tra lại hạn mức / quá hạn sau khi chèn đơn, trong cùng giao dịch.
  if (payment === 'credit') statements.push(creditGuardStatement(env, user.id, now));
  if (payment === 'bank') {
    const target = await paymentTarget(env);
    if (target) statements.push(snapshotStatement(env, orderId, target));
  }

  try {
    await env.DB.batch(statements);
  } catch (error) {
    const msg = String((error && error.message) || error);
    if (payment === 'credit' && /division by zero/i.test(msg)) {
      const block = creditOrderBlock(await creditAccount(env, user.id), Number(row.total));
      if (block) return bad(block.error, block.status, { code: block.code || 'credit_blocked' });
    }
    if (/division by zero|idempotency|duplicate key/i.test(msg)) {
      return bad('Báo giá đã được xử lý hoặc vừa thay đổi. Vui lòng tải lại trang.', 409);
    }
    if (/products_stock_nonneg|check constraint/i.test(msg)) {
      return bad('Một sản phẩm vừa hết hàng. Việt Cam sẽ liên hệ để điều chỉnh báo giá.', 409);
    }
    console.error('[quotations] accept failed', msg);
    return bad('Không tạo được đơn hàng, vui lòng thử lại', 500);
  }
  const fresh = await loadQuote(env, row.code);
  await notify(env, {
    type: 'quote.accepted', module: 'bao-gia', ref: row.code, link: '/admin/bao-gia',
    title: 'Khách đồng ý báo giá ' + row.code, body: row.contact_name + ' · đã tạo đơn ' + orderCode,
  });
  await notify(env, {
    type: 'order.new', module: 'don-hang', ref: orderCode, link: '/admin/don-hang',
    title: 'Đơn sỉ mới ' + orderCode, body: row.contact_name + ' · ' + vnd(row.total) + ' · từ báo giá ' + row.code,
  });
  return json({ quotation: formatQuote(fresh.row, fresh.items), orderCode }, 201, NO_STORE);
}

async function respond(request, env, user, code, action) {
  let body = {};
  try { body = await request.json(); } catch (_) { body = {}; }
  const loaded = await mineOr404(env, user, code);
  if (!loaded) return bad('Không tìm thấy báo giá', 404);
  const reason = cleanText(body.reason, 500);
  const now = nowSec();
  let result;
  if (action === 'decline') {
    // Từ chối được cả khi đã hết hạn (để đóng yêu cầu).
    result = await env.DB.prepare(
      "UPDATE quotations SET status = 'declined', response_note = ?, responded_at = ?, updated_at = ? WHERE id = ? AND user_id = ? AND status = 'quoted'",
    ).bind(reason || null, now, now, loaded.row.id, user.id).run();
    if (!result.meta || !result.meta.changes) return bad('Chỉ từ chối được báo giá đang chờ bạn xác nhận', 409);
  } else {
    result = await env.DB.prepare(
      "UPDATE quotations SET status = 'cancelled', response_note = ?, responded_at = ?, updated_at = ? WHERE id = ? AND user_id = ? AND status IN ('requested', 'processing')",
    ).bind(reason || null, now, now, loaded.row.id, user.id).run();
    if (!result.meta || !result.meta.changes) return bad('Chỉ huỷ được yêu cầu chưa nhận báo giá', 409);
  }
  const fresh = await loadQuote(env, loaded.row.code);
  await notify(env, {
    type: action === 'decline' ? 'quote.declined' : 'quote.cancelled', module: 'bao-gia', ref: loaded.row.code, link: '/admin/bao-gia',
    title: (action === 'decline' ? 'Khách từ chối báo giá ' : 'Khách huỷ yêu cầu báo giá ') + loaded.row.code,
    body: [loaded.row.contact_name, reason].filter(Boolean).join(' · '),
  });
  return json({ quotation: formatQuote(fresh.row, fresh.items) }, 200, NO_STORE);
}

export async function handle(request, env, segments) {
  if (segments[0] !== 'quotations') return null;
  const { user, response } = await requireUser(request, env);
  if (!user) return response;
  const [, code, action] = segments;
  if (!code && request.method === 'GET') return listMine(env, user);
  if (!code && request.method === 'POST') return create(request, env, user);
  if (code && !action && request.method === 'GET') return detail(env, user, code);
  if (code && request.method === 'POST' && action === 'accept') return accept(request, env, user, code);
  if (code && request.method === 'POST' && (action === 'decline' || action === 'cancel')) return respond(request, env, user, code, action);
  return bad('Không tìm thấy API', 404);
}

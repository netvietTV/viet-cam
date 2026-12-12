import { can } from '../lib/roles.js';
import { json, bad, cleanText, clampInt, isOwner } from '../lib/http.js';
import { requireUser } from '../lib/auth.js';

const FREE_SHIP_THRESHOLD = 500000;
const SHIPPING_OPTIONS = {
  standard: { label: 'Giao tiêu chuẩn (2–4 ngày)', fee: 30000 },
  express: { label: 'Giao nhanh nội thành (24h)', fee: 45000 },
};
const PAYMENT_METHODS = ['cod', 'bank', 'vnpay'];
const STATUSES = ['pending', 'confirmed', 'shipping', 'completed', 'cancelled'];

export function shippingFeeFor(method, subtotal) {
  if (method === 'express') return SHIPPING_OPTIONS.express.fee;
  return subtotal >= FREE_SHIP_THRESHOLD ? 0 : SHIPPING_OPTIONS.standard.fee;
}

export async function validateVoucher(env, code, subtotal) {
  const clean = cleanText(code, 30).toUpperCase();
  if (!clean) return { ok: false, discount: 0, error: '' };
  const row = await env.DB.prepare(
    'SELECT code, kind, value, max_discount, min_order, label, active, expires_at FROM vouchers WHERE code = ?',
  ).bind(clean).first();
  if (!row || !row.active) return { ok: false, discount: 0, error: 'Mã giảm giá không tồn tại' };
  if (row.expires_at && Number(row.expires_at) * 1000 < Date.now()) {
    return { ok: false, discount: 0, error: 'Mã giảm giá đã hết hạn' };
  }
  if (subtotal < Number(row.min_order || 0)) {
    return { ok: false, discount: 0, error: 'Đơn hàng chưa đạt giá trị tối thiểu ' + Number(row.min_order).toLocaleString('vi-VN') + '₫' };
  }
  let discount = row.kind === 'percent' ? Math.round((subtotal * Number(row.value)) / 100) : Number(row.value);
  if (row.max_discount) discount = Math.min(discount, Number(row.max_discount));
  discount = Math.min(discount, subtotal);
  return { ok: true, discount, code: row.code, label: row.label || '' };
}

function formatOrder(row, items) {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    phone: row.phone,
    email: row.email || '',
    address: row.address,
    note: row.note || '',
    subtotal: row.subtotal,
    shippingFee: row.shipping_fee,
    discount: row.discount,
    total: row.total,
    paymentMethod: row.payment_method,
    paymentStatus: row.payment_status || 'unpaid',
    paidAt: row.paid_at || null,
    status: row.status,
    voucherCode: row.voucher_code || '',
    commission: row.commission || 0,
    createdAt: row.created_at,
    items: items || [],
  };
}

async function itemsFor(env, orderIds) {
  if (!orderIds.length) return {};
  const placeholders = orderIds.map(() => '?').join(',');
  const { results } = await env.DB.prepare(
    `SELECT order_id, product_id, name, thumb, price, qty FROM order_items WHERE order_id IN (${placeholders})`,
  ).bind(...orderIds).all();
  const grouped = {};
  for (const r of results || []) {
    if (!grouped[r.order_id]) grouped[r.order_id] = [];
    grouped[r.order_id].push({ productId: r.product_id, name: r.name, thumb: r.thumb, price: r.price, qty: r.qty });
  }
  return grouped;
}

async function createOrder(request, env) {
  const { user, response } = await requireUser(request, env);
  if (!user) return response;

  let body;
  try { body = await request.json(); } catch (_) { return bad('Dữ liệu không hợp lệ'); }

  const rawItems = Array.isArray(body.items) ? body.items.slice(0, 40) : [];
  if (!rawItems.length) return bad('Giỏ hàng đang trống');

  const wanted = new Map();
  for (const item of rawItems) {
    const id = cleanText(item && item.id, 80);
    const qty = clampInt(item && item.qty, 1, 99, 1);
    if (!id) continue;
    wanted.set(id, Math.min(99, (wanted.get(id) || 0) + qty));
  }
  if (!wanted.size) return bad('Giỏ hàng đang trống');

  const name = cleanText(body.name, 60);
  const phone = cleanText(body.phone, 20).replace(/[^0-9+]/g, '');
  const province = cleanText(body.province, 60);
  const district = cleanText(body.district, 60);
  const ward = cleanText(body.ward, 60);
  const detailAddress = cleanText(body.detail, 160);

  if (name.length < 2) return bad('Vui lòng nhập họ tên người nhận');
  if (!/^\+?\d{9,12}$/.test(phone)) return bad('Số điện thoại không hợp lệ');
  if (!province || !district || !ward || detailAddress.length < 4) {
    return bad('Vui lòng nhập đầy đủ địa chỉ nhận hàng');
  }

  const shippingMethod = SHIPPING_OPTIONS[body.shipping] ? body.shipping : 'standard';
  const payment = PAYMENT_METHODS.includes(body.payment) ? body.payment : 'cod';
  const note = cleanText(body.note, 300);
  const email = cleanText(body.email, 120);

  const ids = [...wanted.keys()];
  const placeholders = ids.map(() => '?').join(',');
  const { results: rows } = await env.DB.prepare(
    `SELECT id, name, thumb, price, price_old, flash_price, is_flash, stock, active FROM products WHERE id IN (${placeholders})`,
  ).bind(...ids).all();

  const byId = new Map((rows || []).map((r) => [r.id, r]));
  const lines = [];
  let subtotal = 0;

  for (const [id, qty] of wanted) {
    const product = byId.get(id);
    if (!product || product.active === 0) return bad('Một sản phẩm trong giỏ không còn bán. Vui lòng kiểm tra lại giỏ hàng.', 409);
    if (Number(product.stock) < qty) {
      return bad('Sản phẩm "' + product.name + '" chỉ còn ' + product.stock + ' sản phẩm', 409);
    }
    const price = product.is_flash && product.flash_price ? Number(product.flash_price) : Number(product.price);
    subtotal += price * qty;
    lines.push({ id: product.id, name: product.name, thumb: product.thumb, price, qty });
  }

  const shippingFee = shippingFeeFor(shippingMethod, subtotal);
  const voucher = await validateVoucher(env, body.voucher, subtotal);
  const discount = voucher.ok ? voucher.discount : 0;
  const total = Math.max(0, subtotal + shippingFee - discount);

  // Affiliate attribution — only when the ref code belongs to an active affiliate
  // and is not the buyer's own code.
  let affiliateUserId = null;
  let commission = 0;
  const ref = cleanText(body.refCode, 20).toUpperCase();
  if (ref) {
    const affiliate = await env.DB.prepare(
      'SELECT id, commission_rate FROM app_users WHERE ref_code = ? AND is_affiliate = 1',
    ).bind(ref).first();
    if (affiliate && affiliate.id !== user.id) {
      affiliateUserId = affiliate.id;
      commission = Math.round((total * Number(affiliate.commission_rate || 8)) / 100);
    }
  }

  const id = crypto.randomUUID();
  const code = 'VC' + Date.now().toString(36).toUpperCase().slice(-6) + Math.floor(Math.random() * 90 + 10);
  const idempotencyKey = cleanText(body.idempotencyKey, 80) || 'auto-' + id;
  const address = [detailAddress, ward, district, province].filter(Boolean).join(', ');
  const createdAt = Math.floor(Date.now() / 1000);

  const statements = [
    env.DB.prepare(
      `INSERT INTO orders (id, code, idempotency_key, user_id, name, phone, email, address, note, subtotal,
        shipping_fee, discount, total, payment_method, status, voucher_code, ref_code, affiliate_user_id, commission, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    ).bind(
      id, code, idempotencyKey, user.id, name, phone, email || null, address, note || null, subtotal,
      shippingFee, discount, total, payment, 'pending', voucher.ok ? voucher.code : null,
      affiliateUserId ? ref : null, affiliateUserId, commission, createdAt,
    ),
    ...lines.map((line) =>
      env.DB.prepare(
        'INSERT INTO order_items (id, order_id, product_id, name, thumb, price, qty) VALUES (?,?,?,?,?,?,?)',
      ).bind(crypto.randomUUID(), id, line.id, line.name, line.thumb, line.price, line.qty),
    ),
    // Trừ kho KHÔNG kèm điều kiện "stock >= qty": ràng buộc CHECK (stock >= 0) trong DB làm cả giao
    // dịch thất bại khi hai khách cùng mua túi cuối — trước đây lệnh UPDATE chỉ "không trừ được"
    // nhưng đơn vẫn được tạo (bán vượt tồn kho).
    ...lines.map((line) =>
      env.DB.prepare('UPDATE products SET stock = stock - ?, sold = sold + ? WHERE id = ?')
        .bind(line.qty, line.qty, line.id),
    ),
    // Ghi sổ kho cho mỗi dòng hàng bán ra → sổ nhập/xuất luôn khớp với tồn kho.
    ...lines.map((line) =>
      env.DB.prepare(
        `INSERT INTO inventory_movements (id, product_id, product_name, kind, qty, stock_after, note, created_at)
         SELECT ?, id, name, 'sale', ?, stock, ?, ? FROM products WHERE id = ?`,
      ).bind(crypto.randomUUID(), -line.qty, 'Bán theo đơn ' + code, createdAt, line.id),
    ),
  ];

  try {
    await env.DB.batch(statements);
  } catch (e) {
    const msg = String((e && e.message) || '');
    if (/UNIQUE/i.test(msg)) {
      const existing = await env.DB.prepare('SELECT * FROM orders WHERE idempotency_key = ?').bind(idempotencyKey).first();
      if (existing) {
        const grouped = await itemsFor(env, [existing.id]);
        return json({ order: formatOrder(existing, grouped[existing.id] || []), duplicate: true });
      }
    }
    if (/products_stock_nonneg|check constraint/i.test(msg)) {
      return bad('Một sản phẩm trong giỏ vừa hết hàng. Vui lòng kiểm tra lại giỏ hàng.', 409);
    }
    console.error('[orders] create failed', msg);
    return bad('Không tạo được đơn hàng, vui lòng thử lại', 500);
  }

  const order = {
    id, code, name, phone, email, address, note,
    subtotal, shippingFee, discount, total,
    paymentMethod: payment, paymentStatus: 'unpaid', status: 'pending',
    voucherCode: voucher.ok ? voucher.code : '',
    commission, createdAt,
    items: lines.map((l) => ({ productId: l.id, name: l.name, thumb: l.thumb, price: l.price, qty: l.qty })),
  };
  return json({ order }, 201);
}

async function myOrders(request, env, url) {
  const { user, response } = await requireUser(request, env);
  if (!user) return response;

  const page = clampInt(url.searchParams.get('page'), 1, 200, 1);
  const pageSize = 10;
  const offset = (page - 1) * pageSize;

  const [rows, totalRow] = await Promise.all([
    env.DB.prepare('SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC LIMIT ? OFFSET ?')
      .bind(user.id, pageSize, offset).all(),
    env.DB.prepare('SELECT COUNT(*) AS n FROM orders WHERE user_id = ?').bind(user.id).first(),
  ]);

  const list = rows.results || [];
  const grouped = await itemsFor(env, list.map((o) => o.id));
  const total = Number((totalRow && totalRow.n) || 0);

  return json({
    orders: list.map((o) => formatOrder(o, grouped[o.id] || [])),
    page,
    total,
    hasMore: offset + list.length < total,
  });
}

async function orderDetail(request, env, code) {
  const { user, response } = await requireUser(request, env);
  if (!user) return response;

  const row = await env.DB.prepare('SELECT * FROM orders WHERE code = ?').bind(code).first();
  if (!row) return bad('Không tìm thấy đơn hàng', 404);
  if (row.user_id !== user.id && !can(user.role, 'don-hang', 'r') && !isOwner(env)) {
    return bad('Bạn không có quyền xem đơn hàng này', 403);
  }
  const grouped = await itemsFor(env, [row.id]);
  return json({ order: formatOrder(row, grouped[row.id] || []) });
}

export async function handle(request, env, segments, url) {
  if (segments[0] === 'orders') {
    if (!segments[1] && request.method === 'POST') return createOrder(request, env);
    if (!segments[1] && request.method === 'GET') return myOrders(request, env, url);
    if (segments[1] && request.method === 'GET') return orderDetail(request, env, segments[1]);
  }
  if (segments[0] === 'vouchers' && segments[1] === 'check' && request.method === 'POST') {
    let body;
    try { body = await request.json(); } catch (_) { return bad('Dữ liệu không hợp lệ'); }
    const subtotal = Number(body.subtotal) || 0;
    const result = await validateVoucher(env, body.code, subtotal);
    if (!result.ok) return bad(result.error || 'Mã giảm giá không hợp lệ', 422);
    return json({ code: result.code, discount: result.discount, label: result.label });
  }
  if (segments[0] === 'shipping' && request.method === 'GET') {
    return json({
      options: Object.entries(SHIPPING_OPTIONS).map(([key, v]) => ({ key, ...v, freeFrom: key === 'standard' ? FREE_SHIP_THRESHOLD : null })),
    });
  }
  return null;
}

export { STATUSES, PAYMENT_METHODS, formatOrder, itemsFor };

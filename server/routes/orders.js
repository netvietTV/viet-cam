import { LIVE_FLASH } from '../lib/flash.js';
import { orderInsuranceOffer, orderPolicies, validateInsured, issueForOrder, CHECKOUT_INSURED_MAX } from '../lib/insurance.js';
import { can } from '../lib/roles.js';
import { loadAccess } from '../lib/rbac.js';
import { json, bad, cleanText, clampInt, isOwner, clientIp, checkRateLimit } from '../lib/http.js';
import { notify, vnd } from '../lib/notify.js';
import { requireUser, currentUser } from '../lib/auth.js';
import { PARTNER_MAX_QTY, RETAIL_MAX_QTY, loadPartnerPricing, partnerRolesOf, priceLine } from '../lib/pricing.js';
import { creditAccount, creditGuardStatement, creditLockStatement, creditOrderBlock } from '../lib/credit.js';
import { paymentTarget, snapshotStatement, transferInfo } from '../lib/payments.js';
import { invoiceOf, invoiceStatement, loadInvoiceConfig, readInvoiceBuyer } from '../lib/invoice.js';
import { CANCELLED_BY_CUSTOMER, cancelOrder } from '../lib/order-cancel.js';
import { createRefund, customerRefund, handedOver, latestRefund, openRefund, refundsFor } from '../lib/refunds.js';
import { BANKS, bankByCode } from '../lib/banks.js';
import { refundableOrder, validateRefund } from '../../src/lib/refund.js';
import { loadShipping, publicShipping, shippingFeeOf, shippingMethodOf } from '../lib/shipping.js';
// 'credit' = mua hàng công nợ: chỉ tài khoản có chính sách công nợ đang áp dụng (GĐ5/GĐ6).
const PAYMENT_METHODS = ['cod', 'bank', 'vnpay', 'credit'];
const STATUSES = ['pending', 'confirmed', 'shipping', 'completed', 'cancelled'];

/** Điều kiện SQL "mã đang dùng được": bật, trong khung thời gian, còn lượt. Dùng chung cho danh sách công khai. */
export const VOUCHER_AVAILABLE_SQL =
  'active = 1 AND (starts_at IS NULL OR starts_at <= ?) AND (expires_at IS NULL OR expires_at > ?) AND (usage_limit IS NULL OR used_count < usage_limit)';

/**
 * Kiểm tra mã giảm giá. userId (nếu có) để áp giới hạn lượt dùng mỗi khách — đếm các đơn
 * chưa huỷ của khách đó đã dùng mã.
 */
export async function validateVoucher(env, code, subtotal, userId) {
  const clean = cleanText(code, 30).toUpperCase();
  if (!clean) return { ok: false, discount: 0, error: '' };
  const row = await env.DB.prepare(
    `SELECT code, kind, value, max_discount, min_order, label, active, expires_at, starts_at,
            usage_limit, per_customer_limit, used_count FROM vouchers WHERE code = ?`,
  ).bind(clean).first();
  if (!row || !row.active) return { ok: false, discount: 0, error: 'Mã giảm giá không tồn tại' };
  const now = Math.floor(Date.now() / 1000);
  if (row.starts_at && Number(row.starts_at) > now) {
    return {
      ok: false, discount: 0,
      error: 'Mã giảm giá áp dụng từ ' + new Date(Number(row.starts_at) * 1000).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' }),
    };
  }
  if (row.expires_at && Number(row.expires_at) <= now) {
    return { ok: false, discount: 0, error: 'Mã giảm giá đã hết hạn' };
  }
  if (row.usage_limit !== null && row.usage_limit !== undefined && Number(row.used_count || 0) >= Number(row.usage_limit)) {
    return { ok: false, discount: 0, error: 'Mã giảm giá đã hết lượt sử dụng' };
  }
  if (userId && row.per_customer_limit) {
    const used = await env.DB.prepare(
      "SELECT COUNT(*) AS n FROM orders WHERE user_id = ? AND voucher_code = ? AND status <> 'cancelled'",
    ).bind(userId, row.code).first();
    if (Number((used && used.n) || 0) >= Number(row.per_customer_limit)) {
      return { ok: false, discount: 0, error: 'Bạn đã dùng hết lượt cho mã này' };
    }
  }
  if (subtotal < Number(row.min_order || 0)) {
    return { ok: false, discount: 0, error: 'Đơn hàng chưa đạt giá trị tối thiểu ' + Number(row.min_order).toLocaleString('vi-VN') + '₫' };
  }
  let discount = row.kind === 'percent' ? Math.round((subtotal * Number(row.value)) / 100) : Number(row.value);
  if (row.max_discount) discount = Math.min(discount, Number(row.max_discount));
  discount = Math.min(discount, subtotal);
  return { ok: true, discount, code: row.code, label: row.label || '' };
}

/** Loại đơn: retail (giá lẻ) / b2b (có dòng giá sỉ, giá riêng) / quote (chuyển từ báo giá). */
export const ORDER_TYPES = ['retail', 'b2b', 'quote'];
export const ORDER_TYPE_LABELS = { retail: 'Đơn lẻ', b2b: 'Đơn sỉ', quote: 'Theo báo giá' };

export function newOrderCode() {
  return 'VC' + Date.now().toString(36).toUpperCase().slice(-6) + Math.floor(Math.random() * 90 + 10);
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
    orderType: row.order_type || 'retail',
    commission: row.commission || 0,
    createdAt: row.created_at,
    items: items || [],
  };
}

async function itemsFor(env, orderIds) {
  if (!orderIds.length) return {};
  const placeholders = orderIds.map(() => '?').join(',');
  const { results } = await env.DB.prepare(
    `SELECT order_id, product_id, name, thumb, price, qty, price_source FROM order_items WHERE order_id IN (${placeholders})`,
  ).bind(...orderIds).all();
  const grouped = {};
  for (const r of results || []) {
    if (!grouped[r.order_id]) grouped[r.order_id] = [];
    grouped[r.order_id].push({ productId: r.product_id, name: r.name, thumb: r.thumb, price: r.price, qty: r.qty, ...(r.price_source === 'wholesale' ? { unit: 'kg' } : {}) });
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

  // Khách đối tác (sỉ / đại lý / NPP đã duyệt) được đặt số lượng lớn; khách lẻ giữ giới hạn cũ.
  const access = await loadAccess(env, user.id);
  const isPartner = partnerRolesOf(access.roleKeys).length > 0;
  const maxQty = isPartner ? PARTNER_MAX_QTY : RETAIL_MAX_QTY;
  const wanted = new Map();
  for (const item of rawItems) {
    const id = cleanText(item && item.id, 80);
    const qty = clampInt(item && item.qty, 1, maxQty, 1);
    if (!id) continue;
    wanted.set(id, Math.min(maxQty, (wanted.get(id) || 0) + qty));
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

  // Phí giao hàng theo cấu hình Admin → Vận chuyển → Phí giao hàng (không tin phí do trình duyệt gửi lên).
  const shippingConfig = await loadShipping(env);
  const shippingMethod = shippingMethodOf(shippingConfig, body.shipping);
  const payment = PAYMENT_METHODS.includes(body.payment) ? body.payment : 'cod';
  // Chưa có tài khoản nhận tiền nào đang bật → không nhận đơn chuyển khoản (khách sẽ không có chỗ để trả).
  if (payment === 'bank' && !(await paymentTarget(env))) {
    return bad('Việt Cam đang tạm ngưng nhận chuyển khoản. Vui lòng chọn hình thức thanh toán khác.', 422);
  }
  const note = cleanText(body.note, 300);
  const email = cleanText(body.email, 120);

  // Đăng ký bảo hiểm ngay ở trang thanh toán: mỗi phần tử = người được bảo hiểm của một suất (theo thứ tự túi).
  // Phần tử null = khách điền sau ở trang đơn hàng. Có điền thì phải đúng và đủ (theo mẫu giấy chứng nhận Bảo Minh).
  const insured = [];
  const rawInsured = Array.isArray(body.insured) ? body.insured.slice(0, CHECKOUT_INSURED_MAX) : [];
  for (let k = 0; k < rawInsured.length; k++) {
    if (!rawInsured[k]) { insured.push(null); continue; }
    const checked = validateInsured(rawInsured[k], { name, phone, email });
    if (checked.error) return json({ error: 'Người được bảo hiểm ' + (k + 1) + ': ' + checked.error, field: 'insured', index: k, insuredField: checked.field }, 400);
    insured.push(checked.data);
  }
  if (insured.some(Boolean) && body.insuranceConsent !== true) {
    return json({ error: 'Vui lòng đồng ý chia sẻ thông tin người được bảo hiểm cho Bảo Minh', field: 'insuranceConsent' }, 400);
  }

  // Khách cần hoá đơn: thông tin người mua phải đủ. Giá đã gồm thuế → không cộng thêm tiền.
  let invoiceBuyer = null;
  if (body.invoice) {
    const checked = readInvoiceBuyer(body.invoice);
    if (checked.error) return json({ error: checked.error, field: 'invoice.' + checked.field }, 400);
    invoiceBuyer = checked.data;
  }

  const ids = [...wanted.keys()];
  const placeholders = ids.map(() => '?').join(',');
  const { results: rows } = await env.DB.prepare(
    `SELECT p.id, p.name, p.thumb, p.price, p.stock, p.active, p.weight_kg, lf.fl_item_id, lf.fl_price, lf.fl_quota, lf.fl_sold, lf.fl_limit
     FROM products p LEFT JOIN ${LIVE_FLASH} lf ON lf.fl_product_id = p.id WHERE p.id IN (${placeholders})`,
  ).bind(...ids).all();

  const byId = new Map((rows || []).map((r) => [r.id, r]));
  const pricing = await loadPartnerPricing(env, user.id, access.roleKeys, ids);
  const lines = [];
  let subtotal = 0;

  for (const [id, qty] of wanted) {
    const product = byId.get(id);
    if (!product || product.active === 0) return bad('Một sản phẩm trong giỏ không còn bán. Vui lòng kiểm tra lại giỏ hàng.', 409);
    // Giá liên hệ (giá bán 0): không bán online — chỉ đặt được khi đối tác có giá sỉ / giá riêng > 0 cho sản phẩm này.
    const contactOnly = !(Number(product.price) > 0);
    if (Number(product.stock) < qty) {
      return bad('Sản phẩm "' + product.name + '" chỉ còn ' + product.stock + ' sản phẩm', 409);
    }
    // Giá do server tính (server/lib/pricing.js): giá riêng > giá sỉ theo số lượng > giá lẻ / Flash Sale.
    const quote = priceLine(product, qty, pricing);
    let price = quote.unitPrice;
    let flashItemId = null;
    // Giá Flash Sale chỉ áp cho dòng tính giá lẻ, khi chương trình đang chạy và còn suất; giới hạn mỗi đơn +
    // số suất còn lại kiểm tra ở đây, ràng buộc flash_item_cap trong DB chặn nhiều khách mua cùng lúc.
    if (quote.flash) {
      const remaining = Number(product.fl_quota) - Number(product.fl_sold);
      const limit = Number(product.fl_limit) || 0;
      if (limit > 0 && qty > limit) {
        return bad('Flash Sale: "' + product.name + '" giới hạn ' + limit + ' sản phẩm mỗi đơn. Vui lòng giảm số lượng.', 422);
      }
      if (qty > remaining) {
        return bad('Flash Sale: "' + product.name + '" chỉ còn ' + remaining + ' suất giá ưu đãi. Vui lòng giảm số lượng.', 409);
      }
      price = Number(product.fl_price);
      flashItemId = product.fl_item_id;
    }
    if (!(Number(price) > 0)) {
      return bad('Sản phẩm "' + product.name + '" có giá liên hệ — vui lòng gọi hoặc nhắn Zalo cho Việt Cam để được báo giá.', 409);
    }
    if (contactOnly && quote.flash) return bad('Sản phẩm "' + product.name + '" có giá liên hệ.', 409);
    subtotal += price * qty;
    lines.push({ id: product.id, name: product.name, thumb: product.thumb, price, qty, flashItemId, source: quote.source, retailPrice: quote.retailPrice });
  }

  // Mã giảm giá chỉ dành cho đơn giá lẻ — không cộng dồn với giá sỉ / giá riêng.
  const hasPartnerPrice = lines.some((l) => l.source === 'price_list' || l.source === 'customer');
  if (hasPartnerPrice && cleanText(body.voucher, 30)) {
    return bad('Mã giảm giá chỉ áp dụng cho đơn hàng giá lẻ, không dùng chung với giá sỉ / giá riêng.', 422);
  }
  // Không cộng dồn khuyến mãi: giỏ có dòng giá Flash Sale thì không dùng mã giảm giá.
  if (lines.some((l) => l.source === 'flash') && cleanText(body.voucher, 30)) {
    return bad('Mã giảm giá không dùng chung với sản phẩm đang Flash Sale.', 422);
  }

  const shippingFee = shippingFeeOf(shippingConfig, shippingMethod, subtotal);
  const voucher = await validateVoucher(env, body.voucher, subtotal, user.id);
  if (cleanText(body.voucher, 30) && !voucher.ok) {
    // Khách đã nhập mã nhưng mã không còn hợp lệ (hết hạn/hết lượt giữa lúc thanh toán) → báo lại,
    // không tự bỏ giảm giá rồi tính tiền cao hơn số khách đã thấy.
    return bad(voucher.error || 'Mã giảm giá không hợp lệ', 422);
  }
  const discount = voucher.ok ? voucher.discount : 0;
  const total = Math.max(0, subtotal + shippingFee - discount);

  // Mua công nợ: chặn khi chưa được duyệt / tạm ngưng / có khoản quá hạn / vượt hạn mức còn lại.
  if (payment === 'credit') {
    const block = creditOrderBlock(await creditAccount(env, user.id), total);
    if (block) return json({ error: block.error, code: block.code || 'credit_blocked' }, block.status);
  }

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
  const code = newOrderCode();
  const orderType = hasPartnerPrice ? 'b2b' : 'retail';
  const idempotencyKey = cleanText(body.idempotencyKey, 80) || 'auto-' + id;
  const address = [detailAddress, ward, district, province].filter(Boolean).join(', ');
  const createdAt = Math.floor(Date.now() / 1000);

  const statements = [
    // Đơn công nợ: khoá chính sách của khách để hai đơn đặt cùng lúc không cùng lọt hạn mức.
    ...(payment === 'credit' ? [creditLockStatement(env, user.id)] : []),
    env.DB.prepare(
      `INSERT INTO orders (id, code, idempotency_key, user_id, name, phone, email, address, note, subtotal,
        shipping_fee, discount, total, payment_method, status, voucher_code, ref_code, affiliate_user_id, commission, created_at, order_type)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    ).bind(
      id, code, idempotencyKey, user.id, name, phone, email || null, address, note || null, subtotal,
      shippingFee, discount, total, payment, 'pending', voucher.ok ? voucher.code : null,
      affiliateUserId ? ref : null, affiliateUserId, commission, createdAt, orderType,
    ),
    ...(invoiceBuyer
      ? [invoiceStatement(env, { id, code, subtotal, shippingFee, discount }, invoiceBuyer, await loadInvoiceConfig(env), createdAt)]
      : []),
    ...lines.map((line) =>
      env.DB.prepare(
        'INSERT INTO order_items (id, order_id, product_id, name, thumb, price, qty, flash_item_id, price_source, retail_price) VALUES (?,?,?,?,?,?,?,?,?,?)',
      ).bind(crypto.randomUUID(), id, line.id, line.name, line.thumb, line.price, line.qty, line.flashItemId, line.source, line.retailPrice),
    ),
    // Đếm suất Flash Sale đã bán trong CÙNG giao dịch (ràng buộc flash_item_cap: sold <= quota).
    ...lines.filter((line) => line.flashItemId).map((line) =>
      env.DB.prepare('UPDATE flash_sale_items SET sold = sold + ? WHERE id = ?').bind(line.qty, line.flashItemId),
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
  // Tính lượt dùng mã trong CÙNG giao dịch; ràng buộc vouchers_usage_cap làm cả đơn thất bại nếu vượt giới hạn.
  if (voucher.ok) {
    statements.push(env.DB.prepare('UPDATE vouchers SET used_count = used_count + 1 WHERE code = ?').bind(voucher.code));
  }
  // Kiểm tra lại hạn mức / quá hạn SAU khi chèn đơn, trong cùng giao dịch (không đạt → huỷ cả đơn).
  if (payment === 'credit') statements.push(creditGuardStatement(env, user.id, createdAt));
  // Chuyển khoản: chụp lại tài khoản nhận tiền đang dùng (Admin sửa tài khoản sau này không đổi lịch sử đơn).
  if (payment === 'bank') {
    const target = await paymentTarget(env);
    if (target) statements.push(snapshotStatement(env, id, target));
  }

  try {
    await env.DB.batch(statements);
  } catch (e) {
    const msg = String((e && e.message) || '');
    if (payment === 'credit' && /division by zero/i.test(msg)) {
      const block = creditOrderBlock(await creditAccount(env, user.id), total)
        || { error: 'Hạn mức công nợ vừa thay đổi. Vui lòng tải lại trang và thử lại.', status: 409 };
      return json({ error: block.error, code: block.code || 'credit_blocked' }, block.status);
    }
    if (/UNIQUE/i.test(msg)) {
      const existing = await env.DB.prepare('SELECT * FROM orders WHERE idempotency_key = ?').bind(idempotencyKey).first();
      if (existing) {
        const grouped = await itemsFor(env, [existing.id]);
        return json({ order: formatOrder(existing, grouped[existing.id] || []), duplicate: true });
      }
    }
    if (/vouchers_usage_cap/i.test(msg)) {
      return bad('Mã giảm giá vừa hết lượt sử dụng. Vui lòng bỏ mã hoặc chọn mã khác.', 409);
    }
    if (/flash_item_cap/i.test(msg)) {
      return bad('Suất Flash Sale vừa hết. Vui lòng tải lại giỏ hàng để xem giá mới.', 409);
    }
    if (/products_stock_nonneg|check constraint/i.test(msg)) {
      return bad('Một sản phẩm trong giỏ vừa hết hàng. Vui lòng kiểm tra lại giỏ hàng.', 409);
    }
    console.error('[orders] create failed', msg);
    return bad('Không tạo được đơn hàng, vui lòng thử lại', 500);
  }

  // Tạo suất bảo hiểm (chờ xác nhận đơn) kèm thông tin khách vừa điền. Lỗi không làm hỏng đơn: khách vẫn khai được
  // ở trang đơn hàng, và khi xác nhận đơn hệ thống tự bù suất còn thiếu.
  try {
    await issueForOrder(env, { id, code, name, phone, email, userId: user.id }, insured, {
      ip: clientIp(request), ua: cleanText(request.headers.get('user-agent'), 300),
    });
  } catch (error) {
    console.error('[orders] issue insurance failed', String((error && error.message) || error));
  }

  await notify(env, {
    type: 'order.new', module: 'don-hang', ref: code, link: '/admin/don-hang',
    title: (orderType === 'b2b' ? 'Đơn sỉ mới ' : 'Đơn hàng mới ') + code,
    body: name + ' · ' + vnd(total) + ' · ' + ({ cod: 'Thanh toán khi nhận hàng', bank: 'Chuyển khoản', credit: 'Mua công nợ' }[payment] || payment) + (invoiceBuyer ? ' · Cần xuất hoá đơn' : ''),
  });

  const order = {
    id, code, name, phone, email, address, note,
    subtotal, shippingFee, discount, total,
    paymentMethod: payment, paymentStatus: 'unpaid', status: 'pending',
    voucherCode: voucher.ok ? voucher.code : '',
    orderType, commission, createdAt,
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
  const ids = list.map((o) => o.id);
  const [grouped, refunds] = await Promise.all([itemsFor(env, ids), refundsFor(env, ids)]);
  const total = Number((totalRow && totalRow.n) || 0);

  return json({
    orders: list.map((o) => ({ ...formatOrder(o, grouped[o.id] || []), refund: customerRefund(refunds[o.id]) })),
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
  if (row.user_id !== user.id && !isOwner(env)) {
    // Đơn của người khác: chỉ nhân viên có quyền xem đơn hàng (theo vai trò trong database).
    const access = await loadAccess(env, user.id);
    if (!can(access.permissions, 'don-hang', 'r')) return bad('Bạn không có quyền xem đơn hàng này', 403);
  }
  const [grouped, transfer, insurance, insuranceOffer, invoice, refund] = await Promise.all([
    itemsFor(env, [row.id]), transferInfo(env, row), orderPolicies(env, row.code).catch(() => []),
    orderInsuranceOffer(env, row).catch(() => null), invoiceOf(env, row.id), latestRefund(env, row.id),
  ]);
  // Đơn chuyển khoản chưa thanh toán: thông tin tài khoản + QR VietQR theo số tiền (dữ liệu từ bank_accounts).
  // insurance: suất bảo hiểm của đơn (có hiệu lực từ khi Việt Cam xác nhận đơn) — khách bổ sung CCCD tại đây.
  return json({ order: { ...formatOrder(row, grouped[row.id] || []), bankTransfer: transfer, insurance, insuranceOffer, invoice: row.user_id === user.id ? invoice : null, refund: row.user_id === user.id ? customerRefund(refund) : null } }, 200, { 'Cache-Control': 'private, no-store' });
}

/** Khách thêm / sửa yêu cầu hoá đơn sau khi đặt — trước khi giao xong, vì hoá đơn phải lập lúc giao hàng. */
async function saveInvoice(request, env, code) {
  const { user, response } = await requireUser(request, env);
  if (!user) return response;
  let body;
  try { body = await request.json(); } catch (_) { return bad('Dữ liệu không hợp lệ'); }
  const checked = readInvoiceBuyer(body);
  if (checked.error) return json({ error: checked.error, field: checked.field }, 400);

  const row = await env.DB.prepare('SELECT * FROM orders WHERE code = ? AND user_id = ?').bind(code, user.id).first();
  if (!row) return bad('Không tìm thấy đơn hàng', 404);
  if (row.status === 'cancelled') return bad('Đơn hàng đã huỷ — không xuất hoá đơn.', 409);
  if (row.status === 'completed') return bad('Đơn đã giao xong, hoá đơn được lập lúc giao hàng. Vui lòng gọi hotline để được hỗ trợ.', 409);

  const existing = await invoiceOf(env, row.id);
  const order = { id: row.id, code: row.code, subtotal: Number(row.subtotal), shippingFee: Number(row.shipping_fee), discount: Number(row.discount) };
  const result = await invoiceStatement(env, order, checked.data, await loadInvoiceConfig(env), Math.floor(Date.now() / 1000)).run();
  if (!result.meta || !result.meta.changes) return bad('Hoá đơn của đơn này đã xuất. Vui lòng gọi hotline nếu cần điều chỉnh.', 409);
  if (!existing) {
    await notify(env, {
      type: 'order.invoice', module: 'don-hang', ref: code, link: '/admin/don-hang',
      title: 'Đơn ' + code + ' cần xuất hoá đơn', body: row.name + ' · ' + vnd(row.total),
    });
  }
  return json({ invoice: await invoiceOf(env, row.id) });
}

/** Khách tự huỷ đơn của mình: chỉ khi Việt Cam chưa xác nhận và chưa nhận tiền. */
async function cancelMine(request, env, code) {
  const { user, response } = await requireUser(request, env);
  if (!user) return response;
  const order = await env.DB.prepare(
    'SELECT id, code, name, total, status, voucher_code, payment_method, payment_status FROM orders WHERE code = ? AND user_id = ?',
  ).bind(code, user.id).first();
  if (!order) return bad('Không tìm thấy đơn hàng', 404);
  if (order.status === 'cancelled') return json({ ok: true, status: 'cancelled' });
  if (order.status !== 'pending') return bad('Việt Cam đã xác nhận đơn này. Vui lòng gọi hotline để được hỗ trợ huỷ.', 409);
  if (order.payment_status !== 'unpaid') return bad('Đơn đã thanh toán. Hãy tải lại trang và bấm "Yêu cầu huỷ và hoàn tiền".', 409);
  // Có khoản chuyển mang mã đơn này đang chờ đối soát (vd. chuyển thiếu) → không để khách huỷ làm khoản tiền mất đơn.
  const money = await env.DB.prepare(
    "SELECT 1 AS ok FROM bank_transactions WHERE order_code = ? AND status = 'review' AND transfer_type = 'in' LIMIT 1",
  ).bind(order.code).first();
  if (money) return bad('Việt Cam đã nhận một khoản chuyển cho đơn này và đang kiểm tra. Vui lòng gọi hotline để được hỗ trợ huỷ.', 409);
  const done = await cancelOrder(env, order, { by: CANCELLED_BY_CUSTOMER, onlyUnpaid: true });
  if (done.error) return bad(done.error, done.status);
  await notify(env, {
    type: 'order.cancelled', module: 'don-hang', ref: order.code, link: '/admin/don-hang',
    title: 'Khách huỷ đơn ' + order.code, body: order.name + ' · ' + vnd(order.total),
  });
  return json({ ok: true, status: 'cancelled' });
}

/** Khách yêu cầu huỷ đơn ĐÃ thanh toán (chưa giao) và nhận lại tiền. Đơn giữ nguyên tới khi Việt Cam duyệt. */
async function requestRefund(request, env, code) {
  const { user, response } = await requireUser(request, env);
  if (!user) return response;
  let body;
  try { body = await request.json(); } catch (_) { return bad('Dữ liệu không hợp lệ'); }
  const { errors, data } = validateRefund(body);
  const bank = bankByCode(data.bankCode);
  if (!bank && !errors.bankCode) errors.bankCode = 'Ngân hàng không có trong danh sách';
  const field = Object.keys(errors)[0];
  if (field) return json({ error: errors[field], field }, 400);

  const order = await env.DB.prepare(
    'SELECT id, code, name, total, status, payment_method, payment_status FROM orders WHERE code = ? AND user_id = ?',
  ).bind(code, user.id).first();
  if (!order) return bad('Không tìm thấy đơn hàng', 404);
  if (await openRefund(env, order.id)) return bad('Bạn đã gửi yêu cầu hoàn tiền cho đơn này.', 409);
  if (order.status === 'completed') return bad('Đơn đã hoàn thành nên không huỷ được. Nếu gạo bị lỗi hoặc giao sai, vui lòng gọi hotline.', 409);
  if (order.status === 'shipping' || (await handedOver(env, order.code))) return bad('Đơn đã bàn giao cho đơn vị vận chuyển nên không huỷ được. Vui lòng gọi hotline để được hỗ trợ.', 409);
  if (!refundableOrder({ paymentStatus: order.payment_status, status: order.status, paymentMethod: order.payment_method })) {
    return bad('Chỉ gửi được yêu cầu hoàn tiền cho đơn đã thanh toán và chưa giao.', 409);
  }
  if (!(await checkRateLimit(request, 'refund:' + user.id, 10, 86400))) return bad('Bạn đã gửi nhiều yêu cầu trong hôm nay. Vui lòng gọi hotline để được hỗ trợ.', 429);
  if (!(await createRefund(env, order, data, bank))) return bad('Đơn hàng vừa được cập nhật. Vui lòng tải lại trang.', 409);
  // Không đưa số tài khoản của khách vào thông báo.
  await notify(env, {
    type: 'refund.new', module: 'don-hang', ref: order.code, link: '/admin/don-hang',
    title: 'Khách xin huỷ và hoàn tiền đơn ' + order.code, body: order.name + ' · ' + vnd(order.total),
  });
  return json({ refund: customerRefund(await latestRefund(env, order.id)) }, 201);
}

/** Khách rút lại yêu cầu khi Việt Cam chưa duyệt → đơn tiếp tục như cũ. */
async function withdrawRefund(request, env, code) {
  const { user, response } = await requireUser(request, env);
  if (!user) return response;
  const order = await env.DB.prepare('SELECT id, code, name FROM orders WHERE code = ? AND user_id = ?').bind(code, user.id).first();
  if (!order) return bad('Không tìm thấy đơn hàng', 404);
  const result = await env.DB.prepare(
    "UPDATE refund_requests SET status = 'withdrawn', updated_at = ? WHERE order_id = ? AND status = 'pending'",
  ).bind(Math.floor(Date.now() / 1000), order.id).run();
  if (!result.meta || !result.meta.changes) return bad('Yêu cầu đã được xử lý nên không rút lại được. Vui lòng tải lại trang.', 409);
  await notify(env, {
    type: 'refund.withdrawn', module: 'don-hang', ref: order.code, link: '/admin/don-hang',
    title: 'Khách rút yêu cầu hoàn tiền đơn ' + order.code, body: order.name + ' · đơn tiếp tục như cũ',
  });
  return json({ refund: customerRefund(await latestRefund(env, order.id)) });
}

export async function handle(request, env, segments, url) {
  if (segments[0] === 'orders') {
    if (!segments[1] && request.method === 'POST') return createOrder(request, env);
    if (!segments[1] && request.method === 'GET') return myOrders(request, env, url);
    if (segments[1] && segments[2] === 'invoice' && request.method === 'PUT') return saveInvoice(request, env, segments[1]);
    if (segments[1] && segments[2] === 'cancel' && request.method === 'POST') return cancelMine(request, env, segments[1]);
    if (segments[1] && segments[2] === 'refund' && !segments[3] && request.method === 'POST') return requestRefund(request, env, segments[1]);
    if (segments[1] && segments[2] === 'refund' && segments[3] === 'withdraw' && request.method === 'POST') return withdrawRefund(request, env, segments[1]);
    if (segments[1] && request.method === 'GET') return orderDetail(request, env, segments[1]);
  }
  if (segments[0] === 'banks' && request.method === 'GET') {
    return json({ banks: BANKS.map((b) => ({ code: b.code, name: b.shortName, fullName: b.name })) }, 200, { 'Cache-Control': 'public, max-age=86400' });
  }
  if (segments[0] === 'vouchers' && segments[1] === 'check' && request.method === 'POST') {
    let body;
    try { body = await request.json(); } catch (_) { return bad('Dữ liệu không hợp lệ'); }
    const subtotal = Number(body.subtotal) || 0;
    // Có gửi giỏ hàng thì chặn sớm khi giỏ có sản phẩm đang Flash Sale (đặt hàng vẫn kiểm tra lại).
    const ids = Array.isArray(body.items) ? body.items.slice(0, 50).map((it) => cleanText(it && it.id, 80)).filter(Boolean) : [];
    if (ids.length) {
      const hit = await env.DB.prepare(
        `SELECT 1 FROM ${LIVE_FLASH} lf WHERE lf.fl_product_id IN (${ids.map(() => '?').join(',')}) LIMIT 1`,
      ).bind(...ids).first();
      if (hit) return bad('Mã giảm giá không dùng chung với sản phẩm đang Flash Sale.', 422);
    }
    // Đăng nhập không bắt buộc ở bước kiểm tra mã; nếu có thì áp luôn giới hạn mỗi khách.
    let userId = null;
    try { const u = await currentUser(request, env); userId = u ? u.id : null; } catch (_) { userId = null; }
    const result = await validateVoucher(env, body.code, subtotal, userId);
    if (!result.ok) return bad(result.error || 'Mã giảm giá không hợp lệ', 422);
    return json({ code: result.code, discount: result.discount, label: result.label });
  }
  if (segments[0] === 'invoice-config' && request.method === 'GET') {
    return json(await loadInvoiceConfig(env), 200, { 'Cache-Control': 'public, max-age=60' });
  }
  if (segments[0] === 'payment-methods' && request.method === 'GET') {
    return json({ bank: Boolean(await paymentTarget(env)) }, 200, { 'Cache-Control': 'no-store' });
  }
  if (segments[0] === 'shipping' && request.method === 'GET') {
    return json(publicShipping(await loadShipping(env)), 200, { 'Cache-Control': 'public, max-age=60' });
  }
  return null;
}

export { STATUSES, PAYMENT_METHODS, formatOrder, itemsFor };

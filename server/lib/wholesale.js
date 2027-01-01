// Giá sỉ công khai + đặt mua sỉ theo tấn.
//  - Bảng giá: app_settings, khoá 'wholesale'. Lỗi DB hoặc chưa lưu → bảng mặc định trong code.
//  - Đơn sỉ nằm chung bảng orders (order_type 'b2b'); dòng hàng price_source = 'wholesale', product_id trống,
//    qty = số KG, price = đồng/kg. Nhờ vậy thanh toán, công nợ, hoá đơn, trạng thái dùng lại nguyên luồng đơn hàng.
//  - Tồn sỉ = số tấn admin nhập − số đã bán từ lúc nhập. Chỉ tính đơn Việt Cam ĐÃ XÁC NHẬN: đơn đặt ảo không làm
//    hết hàng trên web; huỷ đơn đã xác nhận thì số tấn tự cộng lại.
//  - Đơn sỉ không tự cấp suất bảo hiểm (insurance.js chỉ đếm túi có product_id).
import { bad, checkRateLimit, cleanText, json } from './http.js';
import { requireUser } from './auth.js';
import { notify, vnd } from './notify.js';
import { nowSec, parseContact } from './quotations.js';
import { creditAccount, creditGuardStatement, creditLockStatement, creditOrderBlock } from './credit.js';
import { paymentTarget, snapshotStatement } from './payments.js';
import {
  KG_PER_TON, WHOLESALE_BANK_LIMIT, WHOLESALE_MAX_LINES, normalizeWholesale, tonsProblem, tonsText, wholesaleLineName,
} from '../../src/lib/wholesale.js';

const NO_STORE = { 'Cache-Control': 'private, no-store' };
const MAX_PENDING = 5;

export async function loadWholesale(env) {
  try {
    const row = await env.DB.prepare("SELECT value FROM app_settings WHERE key = 'wholesale'").first();
    return normalizeWholesale(row && row.value ? JSON.parse(row.value) : null);
  } catch (_) {
    return normalizeWholesale(null);
  }
}

/** Tổng kg đã bán theo tên dòng hàng (đơn đã xác nhận trở đi, không tính đơn huỷ). */
export async function soldByLine(env) {
  const { results } = await env.DB.prepare(
    `SELECT i.name, SUM(i.qty) AS kg FROM order_items i JOIN orders o ON o.id = i.order_id
     WHERE i.price_source = 'wholesale' AND o.status IN ('confirmed', 'shipping', 'completed') GROUP BY i.name`,
  ).all();
  return new Map((results || []).map((r) => [r.name, Number(r.kg)]));
}

/** Bảng giá với tons = số tấn CÒN LẠI; soldKg = tổng đã bán tới lúc này. */
export async function loadStock(env) {
  const table = await loadWholesale(env);
  const sold = await soldByLine(env);
  return {
    ...table,
    items: table.items.map((item) => {
      const line = wholesaleLineName(item);
      const now = sold.get(line) || 0;
      const left = item.tons === null ? null : Math.max(0, Math.round(item.tons * KG_PER_TON - (now - item.soldKg)) / KG_PER_TON);
      return { ...item, tons: left, soldKg: now, line };
    }),
  };
}

/** Phần khách được xem (bỏ số đã bán). */
export function publicTable(table) {
  if (!table.enabled) return { enabled: false, date: table.date, minTons: table.minTons, items: [] };
  return {
    enabled: true, date: table.date, minTons: table.minTons,
    items: table.items.map(({ group, name, price, tons, productId, line }) => ({ group, name, price, tons, productId, line })),
  };
}

const newCode = () => 'VC' + Date.now().toString(36).toUpperCase().slice(-6) + Math.floor(Math.random() * 90 + 10);

/** body: { lines: [{ line, tons, price }], contactName, phone, email, province, district, ward, detail, desiredDate, note, payment, idempotencyKey } */
export async function createWholesaleOrder(request, env) {
  const { user, response } = await requireUser(request, env);
  if (!user) return response;
  let body;
  try { body = await request.json(); } catch (_) { return bad('Dữ liệu không hợp lệ'); }
  if (!body || typeof body !== 'object') return bad('Dữ liệu không hợp lệ');

  const table = await loadStock(env);
  if (!table.enabled) return bad('Việt Cam đang tạm ngưng nhận đơn sỉ online. Vui lòng gọi hotline.', 409);
  const wanted = Array.isArray(body.lines) ? body.lines : [];
  if (!wanted.length) return bad('Vui lòng chọn ít nhất một loại hàng');
  if (wanted.length > WHOLESALE_MAX_LINES) return bad('Mỗi đơn tối đa ' + WHOLESALE_MAX_LINES + ' loại hàng');

  const lines = [];
  for (const raw of wanted) {
    const name = cleanText(raw && raw.line, 160);
    const item = table.items.find((it) => it.line === name);
    if (!item) return bad('Có loại hàng không còn bán. Vui lòng tải lại trang để xem bảng giá mới.', 409);
    if (lines.some((l) => l.name === name)) return bad('Loại hàng "' + name + '" bị chọn hai lần');
    const tons = Math.round(Number(raw.tons) * KG_PER_TON) / KG_PER_TON;
    const problem = tonsProblem(item, tons, table.minTons);
    if (problem) return bad(name + ': ' + problem, 409);
    // Khách phải đặt đúng giá đang thấy; giá vừa đổi thì báo lại, không tự tính giá khác.
    if (Number(raw.price) !== item.price) return bad('Giá "' + name + '" vừa thay đổi. Vui lòng tải lại trang để xem giá mới.', 409);
    lines.push({ name, price: item.price, kg: Math.round(tons * KG_PER_TON), tons });
  }
  const total = lines.reduce((sum, l) => sum + l.price * l.kg, 0);

  const contact = parseContact(body);
  if (contact.error) return bad(contact.error);
  const v = contact.values;
  const payment = ['cod', 'bank', 'credit'].includes(body.payment) ? body.payment : '';
  if (!payment) return bad('Vui lòng chọn phương thức thanh toán');
  const target = payment === 'bank' ? await paymentTarget(env) : null;
  if (payment === 'bank' && !target) return bad('Việt Cam đang tạm ngưng nhận chuyển khoản. Vui lòng chọn hình thức thanh toán khác.', 422);
  if (payment === 'bank' && total >= WHOLESALE_BANK_LIMIT) return bad('Đơn từ 500 triệu không quét VietQR được. Vui lòng chọn hình thức thanh toán khác.', 422);
  if (payment === 'credit') {
    const block = creditOrderBlock(await creditAccount(env, user.id), total);
    if (block) return bad(block.error, block.status, { code: block.code || 'credit_blocked' });
  }

  const id = crypto.randomUUID();
  // Khoá chống bấm hai lần gắn với tài khoản: không đọc được đơn của người khác qua khoá trùng.
  const key = 'si-' + user.id + '-' + (cleanText(body.idempotencyKey, 80) || id);
  const existing = async () => env.DB.prepare('SELECT code FROM orders WHERE idempotency_key = ?').bind(key).first();
  const before = await existing();
  if (before) return json({ code: before.code, duplicate: true }, 200, NO_STORE);

  const pending = await env.DB.prepare(
    `SELECT COUNT(*) AS n FROM orders o WHERE o.user_id = ? AND o.status = 'pending'
     AND EXISTS (SELECT 1 FROM order_items i WHERE i.order_id = o.id AND i.price_source = 'wholesale')`,
  ).bind(user.id).first();
  if (Number(pending.n) >= MAX_PENDING) return bad('Bạn đang có ' + MAX_PENDING + ' đơn sỉ chờ xác nhận. Vui lòng chờ Việt Cam gọi xác nhận.', 409);
  if (!(await checkRateLimit(request, 'wholesale:' + user.id, 20, 86400))) {
    return bad('Bạn đã đặt quá nhiều đơn sỉ trong hôm nay, vui lòng gọi hotline để được hỗ trợ', 429);
  }

  const now = nowSec();
  const code = newCode();
  const address = [v.detail, v.ward, v.district, v.province].join(', ');
  const note = [
    v.desiredDate ? 'Ngày cần hàng: ' + v.desiredDate.split('-').reverse().join('/') : '',
    v.companyName ? 'Đơn vị: ' + v.companyName : '', v.note,
  ].filter(Boolean).join(' · ');
  const statements = [
    ...(payment === 'credit' ? [creditLockStatement(env, user.id)] : []),
    env.DB.prepare(
      `INSERT INTO orders (id, code, idempotency_key, user_id, name, phone, email, address, note, subtotal,
         shipping_fee, discount, total, payment_method, status, created_at, order_type)
       VALUES (?,?,?,?,?,?,?,?,?,?,0,0,?,?,'pending',?,'b2b')`,
    ).bind(id, code, key, user.id, v.contactName, v.phone, v.email || null, address, note || null, total, total, payment, now),
    ...lines.map((l) => env.DB.prepare(
      `INSERT INTO order_items (id, order_id, product_id, name, thumb, price, qty, flash_item_id, price_source, retail_price)
       VALUES (?,?,NULL,?,NULL,?,?,NULL,'wholesale',NULL)`,
    ).bind(crypto.randomUUID(), id, l.name, l.price, l.kg)),
    ...(payment === 'credit' ? [creditGuardStatement(env, user.id, now)] : []),
    ...(target ? [snapshotStatement(env, id, target)] : []),
  ];
  try {
    await env.DB.batch(statements);
  } catch (error) {
    const msg = String((error && error.message) || error);
    if (/division by zero/i.test(msg)) return bad('Hạn mức công nợ vừa thay đổi. Vui lòng tải lại trang và thử lại.', 409, { code: 'credit_blocked' });
    const same = /duplicate key|unique/i.test(msg) ? await existing() : null;
    if (same) return json({ code: same.code, duplicate: true }, 200, NO_STORE);
    console.error('[wholesale] create failed', msg);
    return bad('Không tạo được đơn hàng, vui lòng thử lại', 500);
  }
  await notify(env, {
    type: 'order.new', module: 'don-hang', ref: code, link: '/admin/don-hang', title: 'Đơn sỉ mới ' + code,
    body: v.contactName + ' · ' + vnd(total) + ' · ' + lines.map((l) => l.name + ' ' + tonsText(l.tons) + ' tấn').join(', '),
  });
  return json({ code }, 201, NO_STORE);
}

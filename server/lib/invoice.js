// Hoá đơn GTGT theo đơn hàng (bảng order_invoices): khách yêu cầu → kế toán lập trên phần mềm hoá đơn điện tử →
// ghi số hoá đơn / link tra cứu. Số thuế được CHỤP LẠI lúc yêu cầu: đổi mức thuế sau này không đổi đơn cũ.
import { cleanText } from './http.js';
import { invoiceBreakdown, normalizeInvoiceConfig, validateInvoiceBuyer } from '../../src/lib/invoice-tax.js';

export async function loadInvoiceConfig(env) {
  const row = await env.DB.prepare("SELECT value FROM app_settings WHERE key = 'invoice'").first();
  let raw = null;
  try { raw = row && row.value ? JSON.parse(row.value) : null; } catch (_) { raw = null; }
  return normalizeInvoiceConfig(raw);
}

/** Đọc yêu cầu hoá đơn từ body. Trả { data } hoặc { error, field }. */
export function readInvoiceBuyer(raw) {
  const { data, errors } = validateInvoiceBuyer(raw);
  const field = Object.keys(errors)[0];
  return field ? { error: 'Thông tin hoá đơn: ' + errors[field], field } : { data };
}

/** Câu lệnh tạo / sửa yêu cầu. Đã xuất hoá đơn thì không ghi đè (0 dòng thay đổi). */
export function invoiceStatement(env, order, buyer, config, now) {
  const b = invoiceBreakdown(config, buyer.type, order);
  return env.DB.prepare(
    `INSERT INTO order_invoices (order_id, order_code, buyer_type, buyer_name, tax_code, address, email,
       goods_gross, goods_rate, goods_net, ship_gross, ship_rate, ship_net, vat, total, status, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'requested',?,?)
     ON CONFLICT (order_id) DO UPDATE SET buyer_type = excluded.buyer_type, buyer_name = excluded.buyer_name,
       tax_code = excluded.tax_code, address = excluded.address, email = excluded.email,
       goods_gross = excluded.goods_gross, goods_rate = excluded.goods_rate, goods_net = excluded.goods_net,
       ship_gross = excluded.ship_gross, ship_rate = excluded.ship_rate, ship_net = excluded.ship_net,
       vat = excluded.vat, total = excluded.total, updated_at = excluded.updated_at
     WHERE order_invoices.status = 'requested'`,
  ).bind(
    order.id, order.code, buyer.type, buyer.name, buyer.taxCode || null, buyer.address, buyer.email,
    b.goods.gross, b.goods.rate, b.goods.net, b.shipping.gross, b.shipping.rate, b.shipping.net, b.vat, b.total, now, now,
  );
}

export function formatInvoice(row) {
  if (!row) return null;
  const part = (gross, rate, net) => ({ gross: Number(gross), rate: rate === null ? null : Number(rate), net: Number(net), vat: Number(gross) - Number(net) });
  const goods = part(row.goods_gross, row.goods_rate, row.goods_net);
  const shipping = part(row.ship_gross, row.ship_rate, row.ship_net);
  return {
    type: row.buyer_type, name: row.buyer_name, taxCode: row.tax_code || '', address: row.address, email: row.email,
    tax: { goods, shipping, net: goods.net + shipping.net, vat: Number(row.vat), total: Number(row.total) },
    status: row.status, invoiceNo: row.invoice_no || '', lookupUrl: row.lookup_url || '',
    issuedAt: row.issued_at || null, createdAt: row.created_at,
  };
}

export async function invoiceOf(env, orderId) {
  return formatInvoice(await env.DB.prepare('SELECT * FROM order_invoices WHERE order_id = ?').bind(orderId).first());
}

/** Yêu cầu của nhiều đơn: { [orderId]: hoá đơn }. */
export async function invoicesFor(env, orderIds) {
  if (!orderIds.length) return {};
  const { results } = await env.DB.prepare(
    `SELECT * FROM order_invoices WHERE order_id IN (${orderIds.map(() => '?').join(',')})`,
  ).bind(...orderIds).all();
  return Object.fromEntries((results || []).map((r) => [r.order_id, formatInvoice(r)]));
}

/** Link tra cứu hoá đơn hiện cho khách bấm → chỉ nhận http(s). */
export function cleanLookupUrl(value) {
  const text = cleanText(value, 500);
  if (!text) return '';
  try {
    const url = new URL(text);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
  } catch (_) { return null; }
}

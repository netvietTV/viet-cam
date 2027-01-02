// Gửi email (mã OTP đăng ký bảo hiểm, báo đã nhận thanh toán, kết quả yêu cầu hoàn tiền) qua Gmail SMTP bằng "mật khẩu ứng dụng".
//
// Cấu hình trong admin → Tích hợp API → "Email (Gmail)", lưu ở app_settings key 'mail':
//   user         địa chỉ Gmail gửi đi (vd. vietcam.cskh@gmail.com)
//   appPassword  mật khẩu ứng dụng 16 ký tự của Google (mã hoá bằng secret-box)
//   fromName     tên hiển thị người gửi (mặc định "Việt Cam")
// Kênh gửi mã OTP (SMS hay Email) lưu ở app_settings key 'otp': { channel: 'sms' | 'email' }.
// Biến môi trường dự phòng: GMAIL_USER, GMAIL_APP_PASSWORD. SMTP_HOST / SMTP_PORT: dùng máy chủ SMTP khác Gmail.

import nodemailer from 'nodemailer';
import { openSecret } from './secret-box.js';
import { REFUND_DAYS } from '../../src/lib/refund.js';

export const DEFAULT_FROM_NAME = 'Việt Cam';
export const OTP_CHANNELS = ['sms', 'email'];

let cache = { at: 0, value: null };
let channelCache = { at: 0, value: null };

export function clearMailCache() {
  cache = { at: 0, value: null };
  channelCache = { at: 0, value: null };
}

async function loadSetting(env, key) {
  try {
    const row = await env.DB.prepare('SELECT value, updated_at, updated_by FROM app_settings WHERE key = ?').bind(key).first();
    if (!row) return null;
    const value = JSON.parse(row.value);
    return value && typeof value === 'object' ? { ...value, updatedAt: Number(row.updated_at || 0), updatedBy: row.updated_by || '' } : null;
  } catch (_) {
    return null;
  }
}

export const loadMailSettings = (env) => loadSetting(env, 'mail');

/** Cấu hình đang áp dụng: { user, appPassword, fromName, source }. `override`: bản chưa lưu (nút Gửi thử). */
export async function resolveMail(env, override) {
  if (!override && cache.value && Date.now() - cache.at < 30_000) return cache.value;
  const saved = override || (await loadMailSettings(env));
  let out;
  if (saved && saved.user) {
    out = {
      user: String(saved.user),
      appPassword: saved.plainAppPassword || openSecret(env, saved.appPassword),
      fromName: String(saved.fromName || '') || DEFAULT_FROM_NAME,
      host: env.SMTP_HOST || '',
      port: Number(env.SMTP_PORT) || 0,
      source: 'admin',
    };
  } else {
    out = {
      user: env.GMAIL_USER || '',
      appPassword: env.GMAIL_APP_PASSWORD || '',
      fromName: DEFAULT_FROM_NAME,
      host: env.SMTP_HOST || '',
      port: Number(env.SMTP_PORT) || 0,
      source: env.GMAIL_USER ? 'env' : 'none',
    };
  }
  if (!override) cache = { at: Date.now(), value: out };
  return out;
}

export function mailReady(cfg) {
  return Boolean(cfg && cfg.user && cfg.appPassword);
}

/** Kênh gửi mã OTP đang chọn: 'sms' | 'email' (mặc định sms). */
export async function otpChannel(env) {
  if (channelCache.value && Date.now() - channelCache.at < 30_000) return channelCache.value;
  const saved = await loadSetting(env, 'otp');
  const value = saved && OTP_CHANNELS.includes(saved.channel) ? saved.channel : 'sms';
  channelCache = { at: Date.now(), value };
  return value;
}

export function isEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || '').trim());
}

export function maskEmail(value) {
  const [name, domain] = String(value || '').split('@');
  if (!domain) return '';
  const head = name.length <= 2 ? name.slice(0, 1) : name.slice(0, 2);
  return head + '•'.repeat(Math.max(2, Math.min(6, name.length - head.length))) + '@' + domain;
}

const MAIL_ERRORS = [
  [/Invalid login|Username and Password not accepted|535/i, 'mail_auth', 'Gmail từ chối đăng nhập — kiểm tra địa chỉ Gmail và mật khẩu ứng dụng (cần bật Xác minh 2 bước)'],
  [/Daily user sending limit|limit exceeded|550 5\.4\.5/i, 'mail_limit', 'Gmail đã chạm giới hạn gửi trong ngày'],
  [/ETIMEDOUT|ECONNREFUSED|ENOTFOUND|ECONNRESET|timeout/i, 'mail_network', 'Không kết nối được máy chủ Gmail'],
];

function mailError(error) {
  const msg = String((error && (error.response || error.message)) || error || '');
  for (const [re, code, text] of MAIL_ERRORS) if (re.test(msg)) return { ok: false, error: code, message: text };
  return { ok: false, error: 'mail_failed', message: 'Gửi email thất bại' + (msg ? ' — ' + msg.slice(0, 160) : '') };
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

/** Nội dung email mã OTP: { subject, text, html }. */
export function otpEmail(code, minutes = 5) {
  const subject = code + ' là mã xác nhận đăng ký bảo hiểm Bảo Minh tại Việt Cam';
  const text = [
    'Xin chào,',
    '',
    'Mã xác nhận đăng ký bảo hiểm sức khoẻ Bảo Minh (quà tặng khi mua gạo Việt Cam) của bạn là: ' + code,
    'Mã có hiệu lực ' + minutes + ' phút. Không chia sẻ mã này cho bất kỳ ai.',
    '',
    'Nếu bạn không thực hiện đăng ký, hãy bỏ qua email này.',
    '',
    'Việt Cam',
  ].join('\n');
  const html = `<!doctype html><html><body style="margin:0;padding:24px;background:#f5f5f4;font-family:Arial,Helvetica,sans-serif;color:#1c1917">
<div style="max-width:480px;margin:0 auto;background:#fff;border-radius:12px;padding:28px">
<p style="margin:0 0 12px">Xin chào,</p>
<p style="margin:0 0 16px">Mã xác nhận đăng ký <b>bảo hiểm sức khoẻ Bảo Minh</b> (quà tặng khi mua gạo Việt Cam) của bạn là:</p>
<p style="margin:0 0 16px;font-size:32px;font-weight:700;letter-spacing:8px;text-align:center">${escapeHtml(code)}</p>
<p style="margin:0 0 8px">Mã có hiệu lực ${minutes} phút. <b>Không chia sẻ mã này</b> cho bất kỳ ai.</p>
<p style="margin:0;color:#78716c;font-size:13px">Nếu bạn không thực hiện đăng ký, hãy bỏ qua email này.</p>
</div></body></html>`;
  return { subject, text, html };
}

/** Gửi một email. Trả { ok: true, messageId } hoặc { ok: false, error, message }. */
export async function sendMail(cfg, to, { subject, text, html }) {
  if (!mailReady(cfg)) return { ok: false, error: 'mail_not_configured', message: 'Chưa cấu hình Gmail gửi mã' };
  const transport = nodemailer.createTransport({
    host: cfg.host || 'smtp.gmail.com',
    port: cfg.port || 465,
    secure: (cfg.port || 465) === 465,
    auth: { user: cfg.user, pass: String(cfg.appPassword).replace(/\s+/g, '') },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  });
  try {
    const info = await transport.sendMail({ from: { name: cfg.fromName || DEFAULT_FROM_NAME, address: cfg.user }, to, subject, text, html });
    return { ok: true, messageId: String(info.messageId || '') };
  } catch (error) {
    console.error('[mail] gửi thất bại', error && error.message);
    return mailError(error);
  } finally {
    transport.close();
  }
}

const money = (n) => Math.round(Number(n) || 0).toLocaleString('vi-VN') + ' ₫';
const vnTime = (sec) => new Date(Number(sec) * 1000).toLocaleString('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric',
});

/** Nội dung email báo đã nhận chuyển khoản: p = { code, name, amount, paidAt, url }. */
export function paidEmail(p) {
  const subject = 'Việt Cam đã nhận thanh toán đơn hàng ' + p.code;
  const rows = [['Mã đơn hàng', p.code], ['Số tiền đã nhận', money(p.amount)], ['Thời gian', vnTime(p.paidAt)]];
  const hello = 'Xin chào' + (p.name ? ' ' + p.name : '') + ',';
  const next = 'Việt Cam sẽ liên hệ xác nhận và giao hàng. Bạn xem tình trạng đơn tại:';
  const text = [hello, '', 'Việt Cam đã nhận được tiền chuyển khoản của bạn. Cảm ơn bạn đã đặt hàng!', '',
    ...rows.map(([k, v]) => k + ': ' + v), '', next, p.url, '', 'Việt Cam'].join('\n');
  const html = `<!doctype html><html><body style="margin:0;padding:24px;background:#f5f5f4;font-family:Arial,Helvetica,sans-serif;color:#1c1917">
<div style="max-width:480px;margin:0 auto;background:#fff;border-radius:12px;padding:28px">
<p style="margin:0 0 12px">${escapeHtml(hello)}</p>
<p style="margin:0 0 16px"><b style="color:#15803d">Việt Cam đã nhận được tiền chuyển khoản của bạn.</b> Cảm ơn bạn đã đặt hàng!</p>
<table style="width:100%;border-collapse:collapse;margin:0 0 20px">${rows.map(([k, v]) => `<tr><td style="padding:8px 0;border-bottom:1px solid #e7e5e4;color:#78716c">${k}</td><td style="padding:8px 0;border-bottom:1px solid #e7e5e4;text-align:right;font-weight:700">${escapeHtml(v)}</td></tr>`).join('')}</table>
<p style="margin:0 0 16px">Việt Cam sẽ liên hệ xác nhận và giao hàng.</p>
<p style="margin:0"><a href="${escapeHtml(p.url)}" style="display:inline-block;background:#dc2626;color:#fff;text-decoration:none;font-weight:700;padding:12px 20px;border-radius:8px">Xem đơn hàng</a></p>
</div></body></html>`;
  return { subject, text, html };
}

const REFUND_MAILS = {
  approved: { subject: 'Việt Cam đã duyệt hoàn tiền đơn hàng ', color: '#15803d', lead: 'Việt Cam đã duyệt yêu cầu của bạn. Đơn hàng đã huỷ.', next: 'Tiền sẽ được chuyển về tài khoản của bạn trong ' + REFUND_DAYS + '.' },
  rejected: { subject: 'Việt Cam chưa duyệt yêu cầu hoàn tiền đơn hàng ', color: '#b45309', lead: 'Việt Cam chưa duyệt yêu cầu huỷ và hoàn tiền. Đơn hàng vẫn được giữ.', next: 'Nếu cần trao đổi thêm, bạn vui lòng gọi hotline Việt Cam.' },
  refunded: { subject: 'Việt Cam đã hoàn tiền đơn hàng ', color: '#15803d', lead: 'Việt Cam đã chuyển tiền hoàn cho bạn.', next: 'Tuỳ ngân hàng, tiền có thể vào tài khoản sau ít phút đến một ngày làm việc.' },
};

/** Email kết quả yêu cầu hoàn tiền: kind = approved | rejected | refunded; r = { code, name, amount, bankName, accountMasked, note, ref, url }. */
export function refundEmail(kind, r) {
  const t = REFUND_MAILS[kind];
  const rows = [['Mã đơn hàng', r.code], ['Số tiền', money(r.amount)]];
  if (kind === 'rejected') rows.push(['Lý do', r.note]);
  else rows.push(['Tài khoản nhận', r.bankName + ' ' + r.accountMasked]);
  if (kind === 'refunded') rows.push(['Mã giao dịch', r.ref]);
  const hello = 'Xin chào' + (r.name ? ' ' + r.name : '') + ',';
  const text = [hello, '', t.lead, '', ...rows.map(([k, v]) => k + ': ' + v), '', t.next, r.url, '', 'Việt Cam'].join('\n');
  const html = `<!doctype html><html><body style="margin:0;padding:24px;background:#f5f5f4;font-family:Arial,Helvetica,sans-serif;color:#1c1917">
<div style="max-width:480px;margin:0 auto;background:#fff;border-radius:12px;padding:28px">
<p style="margin:0 0 12px">${escapeHtml(hello)}</p>
<p style="margin:0 0 16px"><b style="color:${t.color}">${escapeHtml(t.lead)}</b></p>
<table style="width:100%;border-collapse:collapse;margin:0 0 20px">${rows.map(([k, v]) => `<tr><td style="padding:8px 12px 8px 0;border-bottom:1px solid #e7e5e4;color:#78716c;white-space:nowrap">${k}</td><td style="padding:8px 0;border-bottom:1px solid #e7e5e4;text-align:right;font-weight:700">${escapeHtml(v)}</td></tr>`).join('')}</table>
<p style="margin:0 0 16px">${escapeHtml(t.next)}</p>
<p style="margin:0"><a href="${escapeHtml(r.url)}" style="display:inline-block;background:#dc2626;color:#fff;text-decoration:none;font-weight:700;padding:12px 20px;border-radius:8px">Xem đơn hàng</a></p>
</div></body></html>`;
  return { subject: t.subject + r.code, text, html };
}

/** Báo khách kết quả yêu cầu hoàn tiền. row = dòng refund_requests sau khi cập nhật. */
export function sendRefundEmail(env, kind, row, origin) {
  return sendOrderEmail(env, row.order_id, origin, (o) => refundEmail(kind, {
    ...o, amount: row.amount, bankName: row.bank_name, accountMasked: '•••• ' + String(row.account_number).slice(-4),
    note: row.decision_note || '', ref: row.refund_ref || '',
  }));
}

/** Báo khách qua email là đã nhận chuyển khoản. Gọi SAU khi đơn đã ghi nhận thanh toán. */
export function sendPaidEmail(env, orderId, { amount, paidAt, origin, waitMs }) {
  return sendOrderEmail(env, orderId, origin, (o) => paidEmail({ ...o, amount, paidAt }), waitMs);
}

/**
 * Gửi email về một đơn cho khách. build({ code, name, url }) trả { subject, text, html }. Không bao giờ làm hỏng nghiệp vụ:
 * chưa cấu hình Gmail / khách không có email / gửi lỗi → chỉ bỏ qua. Chờ tối đa `waitMs` để bên gọi (vd. SePay) không phải đợi lâu.
 */
async function sendOrderEmail(env, orderId, origin, build, waitMs = 5000) {
  let timer;
  try {
    const cfg = await resolveMail(env);
    if (!mailReady(cfg)) return false;
    const order = await env.DB.prepare(
      'SELECT o.code, o.name, o.email, u.email AS account_email FROM orders o LEFT JOIN app_users u ON u.id = o.user_id WHERE o.id = ?',
    ).bind(orderId).first();
    const to = order && [order.email, order.account_email].map((e) => String(e || '').trim()).find(isEmail);
    if (!to) return false;
    const mail = build({ code: order.code, name: order.name, url: origin + '/don-hang/' + order.code });
    const timeout = new Promise((done) => { timer = setTimeout(() => done({ ok: false }), waitMs); });
    return (await Promise.race([sendMail(cfg, to, mail), timeout])).ok;
  } catch (error) {
    console.error('[mail] báo tình trạng đơn', error && error.message);
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/** Gửi mã OTP qua email. */
export async function sendOtpEmail(env, to, code, opts = {}) {
  const cfg = opts.config || (await resolveMail(env));
  return sendMail(cfg, to, otpEmail(code, opts.minutes || 5));
}

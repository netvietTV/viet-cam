// Gửi email (mã OTP đăng ký bảo hiểm) qua Gmail SMTP bằng "mật khẩu ứng dụng".
//
// Cấu hình trong admin → Tích hợp API → "Email (Gmail)", lưu ở app_settings key 'mail':
//   user         địa chỉ Gmail gửi đi (vd. vietcam.cskh@gmail.com)
//   appPassword  mật khẩu ứng dụng 16 ký tự của Google (mã hoá bằng secret-box)
//   fromName     tên hiển thị người gửi (mặc định "Việt Cam")
// Kênh gửi mã OTP (SMS hay Email) lưu ở app_settings key 'otp': { channel: 'sms' | 'email' }.
// Biến môi trường dự phòng: GMAIL_USER, GMAIL_APP_PASSWORD. SMTP_HOST / SMTP_PORT: dùng máy chủ SMTP khác Gmail.

import nodemailer from 'nodemailer';
import { openSecret } from './secret-box.js';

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

/** Gửi mã OTP qua email. */
export async function sendOtpEmail(env, to, code, opts = {}) {
  const cfg = opts.config || (await resolveMail(env));
  return sendMail(cfg, to, otpEmail(code, opts.minutes || 5));
}

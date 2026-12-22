// Mã hoá các khoá API admin nhập trên trang Tích hợp API trước khi lưu vào app_settings (AES-256-GCM).
// Khoá mã hoá suy ra từ APP_SESSION_SECRET — bản sao lưu database (Admin → Sao lưu) không lộ khoá API.
// Lưu ý: đổi APP_SESSION_SECRET thì các khoá đã lưu không giải mã được nữa → nhập lại trong admin.

import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

const PREFIX = 'v1:';

function boxKey(env) {
  return createHash('sha256').update('app-settings-secret:' + String(env.APP_SESSION_SECRET || '')).digest();
}

/** Chuỗi bí mật → 'v1:<base64(iv|tag|ciphertext)>'. Chuỗi rỗng → ''. */
export function sealSecret(env, plain) {
  const text = String(plain || '');
  if (!text) return '';
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', boxKey(env), iv);
  const data = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  return PREFIX + Buffer.concat([iv, cipher.getAuthTag(), data]).toString('base64');
}

/** Ngược lại sealSecret. Sai khoá / hỏng dữ liệu → ''. */
export function openSecret(env, sealed) {
  const value = String(sealed || '');
  if (!value.startsWith(PREFIX)) return '';
  try {
    const raw = Buffer.from(value.slice(PREFIX.length), 'base64');
    const decipher = createDecipheriv('aes-256-gcm', boxKey(env), raw.subarray(0, 12));
    decipher.setAuthTag(raw.subarray(12, 28));
    return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8');
  } catch (_) {
    return '';
  }
}

/** Hiển thị khoá dạng che: 'nx_live_…a1b2'. */
export function maskSecret(plain) {
  const text = String(plain || '');
  if (!text) return '';
  const head = text.startsWith('nx_live_') ? 'nx_live_' : text.startsWith('sk-ant-') ? 'sk-ant-' : '';
  return head + '…' + text.slice(-4);
}

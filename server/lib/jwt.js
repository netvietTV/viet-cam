// JWT HS256 tối giản (không thêm thư viện): ký / kiểm tra bằng Web Crypto, khoá = APP_SESSION_SECRET.
//
// Chỉ chấp nhận đúng alg HS256 do chính server phát hành (chặn "alg: none" / đổi thuật toán),
// so khớp chữ ký thời gian hằng, kiểm tra iss / aud / exp.

const enc = new TextEncoder();
const ISSUER = 'vietcam';
const HEADER = { alg: 'HS256', typ: 'JWT' };

export function b64url(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function b64urlDecode(str) {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  const raw = atob(padded);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

function secretOf(env) {
  const secret = env.APP_SESSION_SECRET || env.APP_ID;
  if (!secret || String(secret).length < 16) throw new Error('APP_SESSION_SECRET chưa được cấu hình đủ mạnh');
  return String(secret);
}

const keyCache = new Map();
async function hmacKey(env) {
  const secret = secretOf(env);
  let key = keyCache.get(secret);
  if (!key) {
    key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    keyCache.set(secret, key);
  }
  return key;
}

async function sign(env, data) {
  const sig = await crypto.subtle.sign('HMAC', await hmacKey(env), enc.encode(data));
  return b64url(new Uint8Array(sig));
}

export function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

const json64 = (obj) => b64url(enc.encode(JSON.stringify(obj)));

/** Ký JWT; `ttlSeconds` tính từ bây giờ. */
export async function signJwt(env, claims, ttlSeconds) {
  const now = Math.floor(Date.now() / 1000);
  const payload = { iss: ISSUER, iat: now, exp: now + ttlSeconds, ...claims };
  const body = json64(HEADER) + '.' + json64(payload);
  return body + '.' + (await sign(env, body));
}

/** Trả payload nếu token hợp lệ, đúng audience và chưa hết hạn; ngược lại null. */
export async function verifyJwt(env, token, audiences) {
  if (typeof token !== 'string' || token.length > 4096) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [h, p, s] = parts;
  let header;
  let payload;
  try {
    header = JSON.parse(new TextDecoder().decode(b64urlDecode(h)));
    payload = JSON.parse(new TextDecoder().decode(b64urlDecode(p)));
  } catch (_) {
    return null;
  }
  if (!header || header.alg !== 'HS256' || header.typ !== 'JWT') return null;
  if (!safeEqual(await sign(env, h + '.' + p), s)) return null;
  const now = Math.floor(Date.now() / 1000);
  if (!payload || payload.iss !== ISSUER || typeof payload.exp !== 'number' || payload.exp <= now) return null;
  if (audiences && !audiences.includes(payload.aud)) return null;
  return payload;
}

/** SHA-256 (base64url) — dùng để lưu refresh token dưới dạng băm, không bao giờ lưu bản gốc. */
export async function sha256(text) {
  const digest = await crypto.subtle.digest('SHA-256', enc.encode(text));
  return b64url(new Uint8Array(digest));
}

export function randomToken(bytes = 32) {
  return b64url(crypto.getRandomValues(new Uint8Array(bytes)));
}

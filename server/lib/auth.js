// Tài khoản của Việt Cam (email + mật khẩu) — mật khẩu băm bcrypt, đăng nhập bằng JWT.
//
// Mô hình phiên:
//  - Access Token: JWT HS256 sống ngắn (mặc định 15 phút), gửi qua header Authorization. Trình duyệt
//    chỉ giữ trong BỘ NHỚ (biến JS) — không lưu localStorage.
//  - Refresh Token: chuỗi ngẫu nhiên sống dài (khách 30 ngày, quản trị 7 ngày), chỉ nằm trong cookie
//    HttpOnly + SameSite=Strict + Secure, đường dẫn /api/auth. Server chỉ lưu bản BĂM (SHA-256).
//  - Mỗi lần làm mới: cấp cặp token mới, đánh dấu refresh token cũ đã dùng (rotation). Refresh token
//    đã dùng mà bị dùng lại (quá vài giây ân hạn cho nhiều tab) → coi là bị đánh cắp → thu hồi cả phiên.
//  - Mỗi lần đăng nhập = một dòng user_sessions (một thiết bị). Đăng xuất / admin thu hồi / khoá tài
//    khoản → phiên bị thu hồi, access token của phiên đó hết hiệu lực ngay ở request kế tiếp.
//  - Hai "audience" tách biệt: 'shop' (cửa hàng) và 'admin' (/admin) — hai cookie, hai phiên riêng.

import bcrypt from 'bcryptjs';
import { signJwt, verifyJwt, sha256, randomToken, b64urlDecode, b64url, safeEqual } from './jwt.js';

const enc = new TextEncoder();

/** Thời hạn & ngưỡng — đổi được bằng biến môi trường, không cần sửa code. */
function numEnv(env, name, fallback) {
  const n = Number(env && env[name]);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}
export function authConfig(env) {
  return {
    accessTtl: numEnv(env, 'AUTH_ACCESS_TTL_SECONDS', 15 * 60),
    refreshTtl: {
      shop: numEnv(env, 'AUTH_REFRESH_TTL_DAYS', 30) * 86400,
      admin: numEnv(env, 'AUTH_ADMIN_REFRESH_TTL_DAYS', 7) * 86400,
    },
    maxFailed: numEnv(env, 'AUTH_MAX_FAILED_LOGINS', 5),
    lockSeconds: numEnv(env, 'AUTH_LOCK_MINUTES', 15) * 60,
    /** Hai tab cùng làm mới gần như cùng lúc: request đến sau được thử lại thay vì bị coi là đánh cắp. */
    reuseGraceSeconds: 20,
  };
}

export const AUDIENCES = ['shop', 'admin'];
export const COOKIE_NAMES = { shop: 'vc_rt', admin: 'vc_art' };
const COOKIE_PATH = '/api/auth';
const BCRYPT_COST = 10;
const LEGACY_PBKDF2_ITERATIONS = 100000;

const nowSec = () => Math.floor(Date.now() / 1000);

// ---------------------------------------------------------------- mật khẩu

/** '' nếu hợp lệ, ngược lại là thông báo lỗi. bcrypt chỉ dùng 72 byte đầu → chặn dài hơn. */
export function passwordProblem(password) {
  const value = String(password || '');
  if (value.length < 8) return 'Mật khẩu cần tối thiểu 8 ký tự';
  if (enc.encode(value).length > 72) return 'Mật khẩu quá dài (tối đa 72 ký tự)';
  return '';
}

/** Băm bcrypt. Cột salt giữ lại cho tương thích (bcrypt tự chứa salt trong chuỗi băm). */
export async function hashPassword(password) {
  const hash = await bcrypt.hash(String(password), BCRYPT_COST);
  return { hash, salt: '' };
}

async function legacyPbkdf2(password, saltB64) {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: b64urlDecode(saltB64), iterations: LEGACY_PBKDF2_ITERATIONS, hash: 'SHA-256' }, key, 256,
  );
  return b64url(new Uint8Array(bits));
}

/** Kiểm tra mật khẩu: bcrypt, hoặc PBKDF2 cũ (tài khoản tạo trước khi nâng cấp). */
export async function verifyPassword(password, saltB64, storedHash) {
  const hash = String(storedHash || '');
  if (!hash) return false;
  if (hash.startsWith('$2')) return bcrypt.compare(String(password), hash);
  if (!saltB64) return false;
  return safeEqual(await legacyPbkdf2(String(password), saltB64), hash);
}

/** Băm cũ (PBKDF2) → nên băm lại bằng bcrypt ngay khi người dùng đăng nhập đúng. */
export function needsRehash(storedHash) {
  return !String(storedHash || '').startsWith('$2');
}

// ---------------------------------------------------------------- cookie

function isHttps(request) {
  try {
    return new URL(request.url).protocol === 'https:';
  } catch (_) {
    return true;
  }
}

export function refreshCookie(request, audience, value, maxAge) {
  const parts = [
    COOKIE_NAMES[audience] + '=' + (value || ''),
    'Path=' + COOKIE_PATH,
    'HttpOnly',
    'SameSite=Strict',
    'Max-Age=' + Math.max(0, Math.floor(maxAge)),
  ];
  // Chạy thử bằng http://localhost thì trình duyệt không nhận cookie Secure → chỉ bỏ Secure khi không phải https.
  if (isHttps(request)) parts.push('Secure');
  return parts.join('; ');
}

export function clearRefreshCookie(request, audience) {
  return refreshCookie(request, audience, '', 0);
}

export function readCookie(request, name) {
  const header = request.headers.get('cookie') || '';
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index < 0) continue;
    if (part.slice(0, index).trim() === name) return decodeURIComponent(part.slice(index + 1).trim());
  }
  return '';
}

/**
 * Chống CSRF cho các API dùng cookie (/auth/refresh, /auth/logout): ngoài SameSite=Strict, bắt buộc
 * header tự đặt (trình duyệt không cho trang khác gửi header này mà không qua CORS — server không bật
 * CORS) và Origin (nếu có) phải trùng tên miền của chính site.
 */
export function csrfOk(request) {
  if (request.headers.get('x-vc-csrf') !== '1') return false;
  const origin = request.headers.get('origin');
  if (!origin) return true;
  try {
    return new URL(origin).host === new URL(request.url).host;
  } catch (_) {
    return false;
  }
}

// ---------------------------------------------------------------- phiên

function clientInfo(request) {
  const forwarded = request.headers.get('x-forwarded-for');
  const ip = request.headers.get('x-real-ip') || (forwarded && forwarded.split(',')[0].trim()) || '';
  const ua = String(request.headers.get('user-agent') || '').slice(0, 300);
  return { ip: ip.slice(0, 64), ua };
}

async function issueAccess(env, userId, sessionId, audience) {
  const { accessTtl } = authConfig(env);
  const accessToken = await signJwt(env, { sub: userId, sid: sessionId, aud: audience, typ: 'access' }, accessTtl);
  return { accessToken, expiresIn: accessTtl };
}

async function storeRefresh(env, sessionId, expiresAt) {
  const raw = randomToken(32);
  await env.DB.prepare(
    'INSERT INTO refresh_tokens (id, session_id, token_hash, created_at, expires_at) VALUES (?,?,?,?,?)',
  ).bind(crypto.randomUUID(), sessionId, await sha256(raw), nowSec(), expiresAt).run();
  return raw;
}

/** Đăng nhập thành công → tạo phiên mới + cặp token. */
export async function createSession(env, request, userId, audience) {
  const config = authConfig(env);
  const ttl = config.refreshTtl[audience];
  const now = nowSec();
  const sessionId = crypto.randomUUID();
  const { ip, ua } = clientInfo(request);
  await env.DB.prepare(
    `INSERT INTO user_sessions (id, user_id, audience, created_at, last_used_at, expires_at, ip, user_agent)
     VALUES (?,?,?,?,?,?,?,?)`,
  ).bind(sessionId, userId, audience, now, now, now + ttl, ip, ua).run();
  const refreshToken = await storeRefresh(env, sessionId, now + ttl);
  const access = await issueAccess(env, userId, sessionId, audience);
  return { ...access, refreshToken, refreshTtl: ttl, sessionId };
}

/**
 * Làm mới bằng refresh token (rotation).
 * Trả { ok: true, ... } | { ok: false, reason: 'invalid' | 'retry' | 'reuse', userId?, sessionId? }.
 */
export async function rotateRefresh(env, request, rawToken, audience) {
  if (!rawToken || rawToken.length > 200) return { ok: false, reason: 'invalid' };
  const config = authConfig(env);
  const now = nowSec();
  const row = await env.DB.prepare(
    `SELECT rt.id, rt.session_id, rt.expires_at, rt.used_at,
            s.user_id, s.audience, s.revoked_at, s.expires_at AS session_expires, u.status
     FROM refresh_tokens rt
     JOIN user_sessions s ON s.id = rt.session_id
     JOIN app_users u ON u.id = s.user_id
     WHERE rt.token_hash = ?`,
  ).bind(await sha256(rawToken)).first();

  if (!row || row.audience !== audience || row.revoked_at) return { ok: false, reason: 'invalid' };
  if (Number(row.expires_at) <= now || Number(row.session_expires) <= now) return { ok: false, reason: 'invalid' };
  if (row.status === 'locked') {
    await revokeSession(env, row.session_id, 'locked');
    return { ok: false, reason: 'invalid' };
  }
  if (row.used_at) {
    if (now - Number(row.used_at) <= config.reuseGraceSeconds) return { ok: false, reason: 'retry' };
    await revokeSession(env, row.session_id, 'reuse');
    return { ok: false, reason: 'reuse', userId: row.user_id, sessionId: row.session_id };
  }

  // Đánh dấu đã dùng một cách nguyên tử: hai request cùng lúc chỉ một cái thắng.
  const marked = await env.DB.prepare('UPDATE refresh_tokens SET used_at = ? WHERE id = ? AND used_at IS NULL')
    .bind(now, row.id).run();
  if (!marked || !marked.meta || !marked.meta.changes) return { ok: false, reason: 'retry' };

  const ttl = config.refreshTtl[audience];
  const { ip } = clientInfo(request);
  await env.DB.batch([
    env.DB.prepare('UPDATE user_sessions SET last_used_at = ?, expires_at = ?, ip = ? WHERE id = ?')
      .bind(now, now + ttl, ip, row.session_id),
    // Dọn token cũ đã dùng quá 1 ngày của phiên này cho bảng gọn.
    env.DB.prepare('DELETE FROM refresh_tokens WHERE session_id = ? AND used_at IS NOT NULL AND used_at < ?')
      .bind(row.session_id, now - 86400),
  ]);
  const refreshToken = await storeRefresh(env, row.session_id, now + ttl);
  const access = await issueAccess(env, row.user_id, row.session_id, audience);
  return { ok: true, ...access, refreshToken, refreshTtl: ttl, userId: row.user_id, sessionId: row.session_id };
}

export async function revokeSession(env, sessionId, reason) {
  await env.DB.prepare('UPDATE user_sessions SET revoked_at = ?, revoked_reason = ? WHERE id = ? AND revoked_at IS NULL')
    .bind(nowSec(), String(reason || 'logout').slice(0, 30), sessionId).run();
}

/** Thu hồi mọi phiên của một tài khoản (trừ phiên `exceptId` nếu có). Trả số phiên bị thu hồi. */
export async function revokeUserSessions(env, userId, reason, exceptId) {
  const result = await env.DB.prepare(
    `UPDATE user_sessions SET revoked_at = ?, revoked_reason = ?
     WHERE user_id = ? AND revoked_at IS NULL AND id <> ?`,
  ).bind(nowSec(), String(reason || 'revoked').slice(0, 30), userId, exceptId || '').run();
  return Number((result && result.meta && result.meta.changes) || 0);
}

/** Phiên mà refresh cookie đang trỏ tới (dùng khi đăng xuất). */
export async function sessionFromRefresh(env, rawToken) {
  if (!rawToken || rawToken.length > 200) return null;
  return env.DB.prepare(
    'SELECT s.id, s.user_id FROM refresh_tokens rt JOIN user_sessions s ON s.id = rt.session_id WHERE rt.token_hash = ?',
  ).bind(await sha256(rawToken)).first();
}

// ---------------------------------------------------------------- request → người dùng

export function bearer(request) {
  const header = request.headers.get('authorization') || '';
  return header.toLowerCase().startsWith('bearer ') ? header.slice(7).trim() : '';
}

const USER_COLUMNS =
  'u.id, u.email, u.name, u.phone, u.role, u.status, u.ref_code, u.is_affiliate, u.tier, u.commission_rate, u.social, u.avatar_url, u.created_at';

/**
 * Người dùng của request (dòng app_users + session_id, audience), hoặc null.
 * Access token phải hợp lệ VÀ phiên còn sống (chưa thu hồi / hết hạn) VÀ tài khoản không bị khoá.
 */
export async function currentUser(request, env, audiences = AUDIENCES) {
  const payload = await verifyJwt(env, bearer(request), audiences);
  if (!payload || payload.typ !== 'access' || !payload.sub || !payload.sid) return null;
  try {
    const row = await env.DB.prepare(
      `SELECT ${USER_COLUMNS}, s.id AS session_id, s.audience
       FROM user_sessions s JOIN app_users u ON u.id = s.user_id
       WHERE s.id = ? AND u.id = ? AND s.revoked_at IS NULL AND s.expires_at > ?`,
    ).bind(payload.sid, payload.sub, nowSec()).first();
    if (!row || row.status === 'locked') return null;
    return row;
  } catch (_) {
    return null;
  }
}

export async function requireUser(request, env) {
  const user = await currentUser(request, env);
  if (!user) return { user: null, response: json401() };
  return { user, response: null };
}

function json401() {
  return new Response(JSON.stringify({ error: 'Vui lòng đăng nhập để tiếp tục' }), {
    status: 401,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

export function makeRefCode(name, email) {
  const base = String(name || email || 'vc')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase()
    .slice(0, 6) || 'KOC';
  const tail = Math.random().toString(36).slice(2, 6).toUpperCase();
  return base + tail;
}

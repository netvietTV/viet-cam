// Small HTTP + rate-limit helpers shared by every route module.

export function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...extraHeaders },
  });
}

export function bad(message, status = 400, extra = {}) {
  return json({ error: message, ...extra }, status);
}

export function number(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

export function clampInt(value, min, max, fallback) {
  const n = parseInt(value, 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

export function cleanText(value, max = 300) {
  if (value === null || value === undefined) return '';
  return String(value).slice(0, max).trim();
}

export function isOwner(env) {
  return Boolean(env.OWNER_ID) && env.USER_ID === env.OWNER_ID;
}

// Bộ giới hạn tần suất do nền tảng cài vào (server/platform/env.js → bảng _rate_limits trong Postgres).
let rateLimiter = null;

export function setRateLimiter(fn) {
  rateLimiter = fn;
}

// Fails OPEN: an infra hiccup must never block real shoppers.
export async function checkRateLimit(request, key, limit, windowSeconds) {
  if (!rateLimiter) return true;
  try {
    return await rateLimiter(key, limit, windowSeconds);
  } catch (error) {
    console.error('[ratelimit] ' + String((error && error.message) || error));
    return true;
  }
}

export function clientIp(request) {
  const forwarded = request.headers.get('x-forwarded-for');
  return (
    request.headers.get('x-real-ip') ||
    (forwarded && forwarded.split(',')[0].trim()) ||
    request.headers.get('CF-Connecting-IP') ||
    '0.0.0.0'
  );
}

export function cacheSet(env, key, value, ttl) {
  return env.KV.put(key, JSON.stringify(value), { expirationTtl: ttl }).catch(() => {});
}

export async function cacheGet(env, key) {
  try {
    return await env.KV.get(key, 'json');
  } catch (_) {
    return null;
  }
}

export function cacheDel(env, keys) {
  return Promise.all(keys.map((k) => env.KV.delete(k).catch(() => {})));
}

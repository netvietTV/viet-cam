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

// Platform rate limiter. Fails OPEN: an infra hiccup must never block real shoppers.
export async function checkRateLimit(request, key, limit, windowSeconds) {
  try {
    const host = request.headers.get('host');
    const res = await fetch('https://' + host + '/__nexrall/ratelimit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key, limit, windowSeconds }),
      signal: AbortSignal.timeout(1500), // self-call: never let a slow limiter hang login/signup
    });
    if (!res.ok) return true;
    const data = await res.json();
    return data.allowed !== false;
  } catch (_) {
    return true;
  }
}

export function clientIp(request) {
  return request.headers.get('CF-Connecting-IP') || '0.0.0.0';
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

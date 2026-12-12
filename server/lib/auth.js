// App-owned accounts (email + password) with PBKDF2 hashing and HMAC session tokens.
// This is separate from env.USER_ID (the Nexrall identity) — Việt Cam runs its own
// customer accounts so any visitor can shop, place orders and join the affiliate program.

const enc = new TextEncoder();
const ITERATIONS = 100000;
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

function b64url(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function b64urlDecode(str) {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  const raw = atob(padded);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

function signingSecret(env) {
  const secret = env.APP_SESSION_SECRET || env.APP_ID;
  if (!secret) throw new Error('session secret unavailable');
  return String(secret);
}

async function hmacSign(env, data) {
  const key = await crypto.subtle.importKey(
    'raw', enc.encode(signingSecret(env)), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(data));
  return b64url(new Uint8Array(sig));
}

export async function hashPassword(password, saltB64) {
  const salt = saltB64
    ? b64urlDecode(saltB64)
    : crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: ITERATIONS, hash: 'SHA-256' }, key, 256,
  );
  return { hash: b64url(new Uint8Array(bits)), salt: b64url(salt) };
}

export async function verifyPassword(password, saltB64, expectedHash) {
  const { hash } = await hashPassword(password, saltB64);
  if (hash.length !== expectedHash.length) return false;
  let diff = 0;
  for (let i = 0; i < hash.length; i++) diff |= hash.charCodeAt(i) ^ expectedHash.charCodeAt(i);
  return diff === 0;
}

export async function issueSession(env, userId) {
  const payload = JSON.stringify({ u: userId, e: Date.now() + SESSION_TTL_MS });
  const body = b64url(enc.encode(payload));
  const sig = await hmacSign(env, body);
  return body + '.' + sig;
}

export async function readToken(env, token) {
  if (!token || token.indexOf('.') < 0) return null;
  const [body, sig] = token.split('.');
  if (!body || !sig) return null;
  const expected = await hmacSign(env, body);
  if (expected.length !== sig.length) return null;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ sig.charCodeAt(i);
  if (diff !== 0) return null;
  try {
    const payload = JSON.parse(new TextDecoder().decode(b64urlDecode(body)));
    if (!payload || !payload.u || typeof payload.e !== 'number' || payload.e < Date.now()) return null;
    return payload.u;
  } catch (_) {
    return null;
  }
}

export function bearer(request) {
  const header = request.headers.get('authorization') || '';
  if (header.toLowerCase().startsWith('bearer ')) return header.slice(7).trim();
  return request.headers.get('x-session-token') || '';
}

/** Returns the full app_users row for the caller, or null. */
export async function currentUser(request, env) {
  const userId = await readToken(env, bearer(request));
  if (!userId) return null;
  try {
    const row = await env.DB.prepare(
      'SELECT id, email, name, phone, role, status, ref_code, is_affiliate, tier, commission_rate, social, created_at FROM app_users WHERE id = ?',
    ).bind(userId).first();
    // Tài khoản bị khoá: token cũ hết hiệu lực ngay, không phải chờ hết hạn.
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
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase()
    .slice(0, 6) || 'KOC';
  const tail = Math.random().toString(36).slice(2, 6).toUpperCase();
  return base + tail;
}

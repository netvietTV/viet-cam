import { json, bad, cleanText, checkRateLimit, clientIp, isOwner } from '../lib/http.js';
import { hashPassword, verifyPassword, issueSession, currentUser } from '../lib/auth.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/;

export function publicUser(user) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    phone: user.phone || '',
    role: user.role,
    isAffiliate: !!user.is_affiliate,
    refCode: user.ref_code || '',
    tier: user.tier,
    commissionRate: user.commission_rate,
  };
}

export async function handle(request, env, segments) {
  const is = (n) => segments[0] === n;

  if (is('auth') && segments[1] === 'signup' && request.method === 'POST') {
    const ip = clientIp(request);
    if (!(await checkRateLimit(request, 'signup:' + ip, 8, 300))) {
      return bad('Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút', 429);
    }
    let body;
    try { body = await request.json(); } catch (_) { return bad('Dữ liệu không hợp lệ'); }

    const email = cleanText(body.email, 160).toLowerCase();
    const password = String(body.password || '');
    const name = cleanText(body.name, 60);

    if (!EMAIL_RE.test(email)) return bad('Email không hợp lệ');
    if (password.length < 6) return bad('Mật khẩu cần tối thiểu 6 ký tự');
    if (!name) return bad('Vui lòng nhập họ tên');

    const existing = await env.DB.prepare('SELECT id FROM app_users WHERE email = ?').bind(email).first();
    if (existing) return bad('Email này đã được đăng ký. Vui lòng đăng nhập.', 409);

    const { hash, salt } = await hashPassword(password);
    const id = crypto.randomUUID();
    await env.DB.prepare(
      `INSERT INTO app_users (id, email, password_hash, salt, name, phone, role, ref_code, is_affiliate, tier, commission_rate, social, created_at)
       VALUES (?,?,?,?,?,?,?,?,0,?,8,NULL,?)`,
    ).bind(id, email, hash, salt, name, cleanText(body.phone, 20) || null, 'customer', null, 'ctv', Math.floor(Date.now() / 1000)).run();

    const user = await env.DB.prepare('SELECT * FROM app_users WHERE id = ?').bind(id).first();
    const token = await issueSession(env, id);
    return json({ token, user: publicUser(user) });
  }

  if (is('auth') && segments[1] === 'login' && request.method === 'POST') {
    let body;
    try { body = await request.json(); } catch (_) { return bad('Dữ liệu không hợp lệ'); }
    const email = cleanText(body.email, 160).toLowerCase();
    const password = String(body.password || '');
    if (!email || !password) return bad('Vui lòng nhập email và mật khẩu');
    if (!(await checkRateLimit(request, 'login:' + email, 10, 300))) {
      return bad('Sai mật khẩu quá nhiều lần, vui lòng thử lại sau 5 phút', 429);
    }

    const user = await env.DB.prepare('SELECT * FROM app_users WHERE email = ?').bind(email).first();
    if (!user) return bad('Email hoặc mật khẩu không đúng', 401);
    const ok = await verifyPassword(password, user.salt, user.password_hash);
    if (!ok) return bad('Email hoặc mật khẩu không đúng', 401);

    const token = await issueSession(env, user.id);
    return json({ token, user: publicUser(user) });
  }

  if (is('auth') && segments[1] === 'me' && request.method === 'GET') {
    const user = await currentUser(request, env);
    if (!user) return json({ user: null, isAdmin: isOwner(env) });
    return json({ user: publicUser(user), isAdmin: isOwner(env) || user.role === 'admin' });
  }

  return null;
}

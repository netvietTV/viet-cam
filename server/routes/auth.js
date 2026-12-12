import { json, bad, cleanText, checkRateLimit, clientIp, isOwner } from '../lib/http.js';
import { hashPassword, verifyPassword, issueSession, currentUser } from '../lib/auth.js';
import { isStaffRole, permissionsFor, ROLE_LABELS } from '../lib/roles.js';
import { writeAudit } from '../lib/audit.js';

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
    const staff = isStaffRole(user.role);
    if (!ok) {
      // Đăng nhập sai vào tài khoản nhân viên → ghi nhật ký (dấu hiệu dò mật khẩu).
      if (staff) {
        await writeAudit(env, request, {
          actor: { id: user.id, email: user.email, role: user.role },
          module: 'auth', action: 'Đăng nhập sai', summary: 'Đăng nhập sai mật khẩu', status: 401,
        });
      }
      return bad('Email hoặc mật khẩu không đúng', 401);
    }
    if (user.status === 'locked') return bad('Tài khoản đã bị khoá. Vui lòng liên hệ quản trị viên.', 403);
    if (staff) {
      await writeAudit(env, request, {
        actor: { id: user.id, email: user.email, role: user.role },
        module: 'auth', action: 'Đăng nhập', summary: 'Đăng nhập khu quản trị',
      });
    }

    const token = await issueSession(env, user.id);
    return json({ token, user: publicUser(user) });
  }

  if (is('auth') && segments[1] === 'me' && request.method === 'GET') {
    const user = await currentUser(request, env);
    if (!user) {
      return isOwner(env)
        ? json({ user: null, isAdmin: true, role: 'admin', roleLabel: ROLE_LABELS.admin, permissions: permissionsFor('admin') })
        : json({ user: null, isAdmin: false });
    }
    const role = isOwner(env) ? 'admin' : user.role;
    const staff = isStaffRole(role);
    return json({
      user: publicUser(user),
      isAdmin: staff,
      role,
      roleLabel: ROLE_LABELS[role] || role,
      permissions: staff ? permissionsFor(role) : {},
    });
  }

  return null;
}

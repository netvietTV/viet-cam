// /api/auth/* — đăng ký, đăng nhập, làm mới token, đăng xuất, quản lý phiên đăng nhập.
// Cơ chế token: xem server/lib/auth.js.

import { json, bad, cleanText, checkRateLimit, clientIp, isOwner } from '../lib/http.js';
import { notify } from '../lib/notify.js';
import {
  hashPassword, verifyPassword, needsRehash, passwordProblem, currentUser, createSession, rotateRefresh,
  revokeSession, revokeUserSessions, sessionFromRefresh, refreshCookie, clearRefreshCookie, readCookie, csrfOk,
  authConfig, AUDIENCES, COOKIE_NAMES,
} from '../lib/auth.js';
import { loadAccess, setUserRoles } from '../lib/rbac.js';
import { ROLE_LABELS, permissionsFor } from '../lib/roles.js';
import { writeAudit } from '../lib/audit.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/;
const nowSec = () => Math.floor(Date.now() / 1000);

export function publicUser(user, access) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    phone: user.phone || '',
    role: access ? access.primaryRole : user.role,
    roles: access ? access.roleKeys : [user.role],
    isAffiliate: !!user.is_affiliate,
    refCode: user.ref_code || '',
    tier: user.tier,
    commissionRate: user.commission_rate,
    avatarUrl: user.avatar_url || '',
  };
}

function audienceOf(body) {
  return body && body.audience === 'admin' ? 'admin' : 'shop';
}

/** Trả token cho trình duyệt: access token trong JSON, refresh token trong cookie HttpOnly. */
function tokenResponse(request, audience, session, payload, status = 200) {
  return new Response(JSON.stringify({ ...payload, accessToken: session.accessToken, expiresIn: session.expiresIn }), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'Set-Cookie': refreshCookie(request, audience, session.refreshToken, session.refreshTtl),
    },
  });
}

function withClearedCookie(request, audience, body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'Set-Cookie': clearRefreshCookie(request, audience),
    },
  });
}

async function readJson(request) {
  try {
    return await request.json();
  } catch (_) {
    return null;
  }
}

function describeAgent(ua) {
  const s = String(ua || '');
  const browser = /Edg\//.test(s) ? 'Edge' : /OPR\//.test(s) ? 'Opera' : /Chrome\//.test(s) ? 'Chrome'
    : /Firefox\//.test(s) ? 'Firefox' : /Safari\//.test(s) ? 'Safari' : 'Trình duyệt';
  const os = /Windows/.test(s) ? 'Windows' : /Android/.test(s) ? 'Android' : /iPhone|iPad|iOS/.test(s) ? 'iOS'
    : /Mac OS X/.test(s) ? 'macOS' : /Linux/.test(s) ? 'Linux' : '';
  return os ? browser + ' · ' + os : browser;
}

// ---------------------------------------------------------------- đăng ký

async function signup(request, env) {
  const ip = clientIp(request);
  if (!(await checkRateLimit(request, 'signup:' + ip, 8, 300))) {
    return bad('Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút', 429);
  }
  const body = await readJson(request);
  if (!body) return bad('Dữ liệu không hợp lệ');

  const email = cleanText(body.email, 160).toLowerCase();
  const password = String(body.password || '');
  const name = cleanText(body.name, 60);
  if (!EMAIL_RE.test(email)) return bad('Email không hợp lệ');
  const problem = passwordProblem(password);
  if (problem) return bad(problem);
  if (!name) return bad('Vui lòng nhập họ tên');

  const existing = await env.DB.prepare('SELECT id FROM app_users WHERE email = ?').bind(email).first();
  if (existing) return bad('Email này đã được đăng ký. Vui lòng đăng nhập.', 409);

  const { hash, salt } = await hashPassword(password);
  const id = crypto.randomUUID();
  const now = nowSec();
  await env.DB.prepare(
    `INSERT INTO app_users (id, email, password_hash, salt, name, phone, role, ref_code, is_affiliate, tier, commission_rate, social, created_at, last_login_at)
     VALUES (?,?,?,?,?,?,'customer',NULL,0,'ctv',8,NULL,?,?)`,
  ).bind(id, email, hash, salt, name, cleanText(body.phone, 20) || null, now, now).run();
  // Đăng ký luôn là KHÁCH LẺ — cấp sỉ / đại lý chỉ có sau khi được duyệt.
  await setUserRoles(env, id, ['customer'], null);
  await notify(env, { type: 'customer.new', module: 'khach-hang', title: 'Khách hàng mới đăng ký', body: name, link: '/admin/khach-hang', ref: id });

  const user = await env.DB.prepare('SELECT * FROM app_users WHERE id = ?').bind(id).first();
  const access = await loadAccess(env, id);
  const session = await createSession(env, request, id, 'shop');
  return tokenResponse(request, 'shop', session, { user: publicUser(user, access) });
}

// ---------------------------------------------------------------- đăng nhập

async function login(request, env) {
  const body = await readJson(request);
  if (!body) return bad('Dữ liệu không hợp lệ');
  const audience = audienceOf(body);
  const email = cleanText(body.email, 160).toLowerCase();
  const password = String(body.password || '');
  if (!email || !password) return bad('Vui lòng nhập email và mật khẩu');

  // Chặn dò hàng loạt từ một địa chỉ IP (kể cả email không tồn tại).
  if (!(await checkRateLimit(request, 'login-ip:' + clientIp(request), 30, 900))) {
    return bad('Bạn thử đăng nhập quá nhiều lần, vui lòng quay lại sau ít phút', 429);
  }

  const config = authConfig(env);
  const now = nowSec();
  const user = await env.DB.prepare('SELECT * FROM app_users WHERE email = ?').bind(email).first();
  if (!user) return bad('Email hoặc mật khẩu không đúng', 401);

  const lockedFor = Number(user.locked_until || 0) - now;
  if (lockedFor > 0) {
    return bad('Tài khoản tạm khoá do đăng nhập sai nhiều lần. Vui lòng thử lại sau ' + Math.ceil(lockedFor / 60) + ' phút.', 429);
  }

  const ok = await verifyPassword(password, user.salt, user.password_hash);
  const access = await loadAccess(env, user.id);
  const actor = { id: user.id, email: user.email, role: access.primaryRole };

  if (!ok) {
    const failed = Number(user.failed_logins || 0) + 1;
    const lock = failed >= config.maxFailed;
    await env.DB.prepare('UPDATE app_users SET failed_logins = ?, locked_until = ? WHERE id = ?')
      .bind(lock ? 0 : failed, lock ? now + config.lockSeconds : 0, user.id).run();
    if (lock) {
      await writeAudit(env, request, {
        actor, module: 'auth', action: 'Tạm khoá đăng nhập',
        summary: 'Sai mật khẩu ' + config.maxFailed + ' lần liên tiếp — tạm khoá ' + Math.round(config.lockSeconds / 60) + ' phút',
        status: 429,
      });
      return bad('Sai mật khẩu quá nhiều lần. Tài khoản tạm khoá ' + Math.round(config.lockSeconds / 60) + ' phút.', 429);
    }
    // Đăng nhập sai vào tài khoản nhân viên → ghi nhật ký (dấu hiệu dò mật khẩu).
    if (access.isStaff) {
      await writeAudit(env, request, { actor, module: 'auth', action: 'Đăng nhập sai', summary: 'Đăng nhập sai mật khẩu', status: 401 });
    }
    return bad('Email hoặc mật khẩu không đúng', 401);
  }

  if (user.status === 'locked') return bad('Tài khoản đã bị khoá. Vui lòng liên hệ quản trị viên.', 403);
  if (audience === 'admin' && !access.isStaff) {
    return bad('Tài khoản này không có quyền quản trị', 403);
  }

  // Mật khẩu băm kiểu cũ (PBKDF2) → băm lại bằng bcrypt ngay lúc này.
  if (needsRehash(user.password_hash)) {
    const { hash, salt } = await hashPassword(password);
    await env.DB.prepare('UPDATE app_users SET password_hash = ?, salt = ? WHERE id = ?').bind(hash, salt, user.id).run();
  }
  await env.DB.prepare('UPDATE app_users SET failed_logins = 0, locked_until = 0, last_login_at = ? WHERE id = ?')
    .bind(now, user.id).run();

  if (access.isStaff) {
    await writeAudit(env, request, {
      actor, module: 'auth', action: 'Đăng nhập',
      summary: audience === 'admin' ? 'Đăng nhập khu quản trị' : 'Đăng nhập cửa hàng',
    });
  }

  const session = await createSession(env, request, user.id, audience);
  return tokenResponse(request, audience, session, { user: publicUser(user, access) });
}

// ---------------------------------------------------------------- làm mới / đăng xuất

async function refresh(request, env) {
  if (!csrfOk(request)) return bad('Yêu cầu không hợp lệ', 403);
  const body = (await readJson(request)) || {};
  const audience = audienceOf(body);
  const raw = readCookie(request, COOKIE_NAMES[audience]);
  // Chưa từng đăng nhập (không có cookie) là trạng thái bình thường, không phải lỗi → 200 không token.
  if (!raw) return json({ ok: false, accessToken: null }, 200, { 'Cache-Control': 'no-store' });

  const result = await rotateRefresh(env, request, raw, audience);
  if (result.ok) return tokenResponse(request, audience, result, { ok: true });
  // Tab khác vừa làm mới cùng lúc: cookie mới đã về trình duyệt → client thử lại một lần.
  if (result.reason === 'retry') return json({ error: 'Đang làm mới phiên, vui lòng thử lại', retry: true }, 409);
  if (result.reason === 'reuse') {
    const user = await env.DB.prepare('SELECT id, email, role FROM app_users WHERE id = ?').bind(result.userId).first();
    if (user) {
      await writeAudit(env, request, {
        actor: { id: user.id, email: user.email, role: user.role }, module: 'auth', action: 'Thu hồi phiên',
        summary: 'Refresh token đã dùng bị dùng lại — nghi bị đánh cắp, đã thu hồi phiên', status: 401,
      });
    }
  }
  return withClearedCookie(request, audience, { error: 'Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại' }, 401);
}

async function logout(request, env) {
  if (!csrfOk(request)) return bad('Yêu cầu không hợp lệ', 403);
  const body = (await readJson(request)) || {};
  const audience = audienceOf(body);
  const fromCookie = await sessionFromRefresh(env, readCookie(request, COOKIE_NAMES[audience]));
  if (fromCookie) await revokeSession(env, fromCookie.id, 'logout');
  // Access token còn trong bộ nhớ của tab → thu hồi luôn phiên của nó (nếu khác).
  const user = await currentUser(request, env, [audience]);
  if (user && (!fromCookie || user.session_id !== fromCookie.id)) await revokeSession(env, user.session_id, 'logout');
  return withClearedCookie(request, audience, { ok: true });
}

// ---------------------------------------------------------------- thông tin & phiên của tôi

async function me(request, env) {
  const user = await currentUser(request, env);
  if (!user) {
    return isOwner(env)
      ? json({ user: null, isAdmin: true, role: 'admin', roleLabel: ROLE_LABELS.admin, permissions: permissionsFor('admin') })
      : json({ user: null, isAdmin: false });
  }
  const access = await loadAccess(env, user.id);
  // Phiên cửa hàng không mở được quản trị: phải đăng nhập riêng ở /admin/login.
  const adminSession = user.audience === 'admin';
  const isAdmin = access.isStaff && adminSession;
  return json({
    user: publicUser(user, access),
    isAdmin,
    isStaff: access.isStaff,
    role: access.primaryRole,
    roleLabel: access.primaryLabel,
    roles: access.roles,
    permissions: isAdmin ? access.permissions : {},
  });
}

async function listMySessions(request, env, user) {
  const { results } = await env.DB.prepare(
    `SELECT id, audience, created_at, last_used_at, expires_at, ip, user_agent FROM user_sessions
     WHERE user_id = ? AND revoked_at IS NULL AND expires_at > ? ORDER BY last_used_at DESC LIMIT 50`,
  ).bind(user.id, nowSec()).all();
  return json({
    sessions: (results || []).map((s) => ({
      id: s.id,
      audience: s.audience,
      device: describeAgent(s.user_agent),
      ip: s.ip || '',
      createdAt: Number(s.created_at),
      lastUsedAt: Number(s.last_used_at),
      expiresAt: Number(s.expires_at),
      current: s.id === user.session_id,
    })),
  });
}

export async function handle(request, env, segments) {
  if (segments[0] !== 'auth') return null;
  const action = segments[1];
  const method = request.method;

  if (action === 'signup' && method === 'POST') return signup(request, env);
  if (action === 'login' && method === 'POST') return login(request, env);
  if (action === 'refresh' && method === 'POST') return refresh(request, env);
  if (action === 'logout' && method === 'POST') return logout(request, env);
  if (action === 'me' && method === 'GET') return me(request, env);

  if (action === 'sessions') {
    const user = await currentUser(request, env);
    if (!user) return bad('Vui lòng đăng nhập để tiếp tục', 401);
    if (!segments[2] && method === 'GET') return listMySessions(request, env, user);
    // Đăng xuất mọi thiết bị khác (giữ phiên hiện tại).
    if (segments[2] === 'revoke-others' && method === 'POST') {
      const count = await revokeUserSessions(env, user.id, 'user_revoke', user.session_id);
      return json({ ok: true, revoked: count });
    }
    if (segments[2] && !segments[3] && method === 'DELETE') {
      const row = await env.DB.prepare('SELECT id FROM user_sessions WHERE id = ? AND user_id = ?').bind(segments[2], user.id).first();
      if (!row) return bad('Không tìm thấy phiên đăng nhập', 404);
      await revokeSession(env, row.id, 'user_revoke');
      return json({ ok: true, current: row.id === user.session_id });
    }
  }
  return null;
}

export { AUDIENCES };

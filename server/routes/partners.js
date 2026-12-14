// Đăng ký trở thành khách mua sỉ / đại lý / nhà phân phối (GĐ2 mục 3) — phía khách.
//   POST /api/partner-applications              gửi hồ sơ (phải đăng nhập; hồ sơ gắn với tài khoản này)
//   GET  /api/partner-applications/mine         hồ sơ của tôi + vai trò đối tác hiện có
//   POST /api/partner-applications/:id/cancel   rút hồ sơ đang chờ duyệt
// Gửi hồ sơ KHÔNG cấp quyền gì: quyền chỉ có khi Việt Cam duyệt (server/routes/admin/partners.js).

import { json, bad, checkRateLimit } from '../lib/http.js';
import { notify } from '../lib/notify.js';
import { requireUser } from '../lib/auth.js';
import { loadAccess } from '../lib/rbac.js';
import { PARTNER_TYPES, applicationCode, formatApplication, parseApplication } from '../lib/partners.js';
import { TYPE_LABELS } from '../lib/customers.js';

const nowSec = () => Math.floor(Date.now() / 1000);

async function mine(env, user) {
  const [res, access] = await Promise.all([
    env.DB.prepare('SELECT * FROM partner_applications WHERE user_id = ? ORDER BY created_at DESC, updated_at DESC LIMIT 20').bind(user.id).all(),
    loadAccess(env, user.id),
  ]);
  const partnerRoles = access.roleKeys.filter((key) => PARTNER_TYPES.includes(key));
  return json(
    {
      applications: (res.results || []).map((row) => formatApplication(row)),
      partnerRoles: partnerRoles.map((key) => ({ key, label: TYPE_LABELS[key] })),
    },
    200,
    { 'Cache-Control': 'no-store' },
  );
}

async function submit(request, env, user) {
  let body;
  try { body = await request.json(); } catch (_) { return bad('Dữ liệu không hợp lệ'); }
  const parsed = parseApplication(body || {});
  if (parsed.error) return bad(parsed.error);
  const v = parsed.values;

  const pending = await env.DB.prepare("SELECT code FROM partner_applications WHERE user_id = ? AND status = 'pending'").bind(user.id).first();
  if (pending) return bad('Bạn đang có hồ sơ ' + pending.code + ' chờ duyệt. Vui lòng chờ kết quả hoặc rút hồ sơ đó trước.', 409);
  const access = await loadAccess(env, user.id);
  if (access.roleKeys.includes(v.requestedType)) {
    return bad('Tài khoản đã là ' + TYPE_LABELS[v.requestedType] + ' — không cần đăng ký lại', 409);
  }

  // Chỉ tính các lần nộp hợp lệ: gõ sai biểu mẫu không làm mất lượt.
  if (!(await checkRateLimit(request, 'partner-apply:' + user.id, 5, 86400))) {
    return bad('Bạn đã gửi quá nhiều hồ sơ trong hôm nay, vui lòng thử lại vào ngày mai', 429);
  }

  const id = crypto.randomUUID();
  const now = nowSec();
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const code = applicationCode();
    try {
      await env.DB.prepare(
        `INSERT INTO partner_applications (id, code, user_id, requested_type, legal_name, store_name, representative, phone, email,
           business_address, province, tax_code, business_area, demand, monthly_kg, note, status, created_at, updated_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'pending',?,?)`,
      ).bind(id, code, user.id, v.requestedType, v.legalName, v.storeName, v.representative, v.phone, v.email,
        v.businessAddress, v.province, v.taxCode, v.businessArea, v.demand, v.monthlyKg, v.note, now, now).run();
      const row = await env.DB.prepare('SELECT * FROM partner_applications WHERE id = ?').bind(id).first();
      await notify(env, {
        type: 'partner.new', module: 'doi-tac', ref: code, link: '/admin/doi-tac',
        title: 'Hồ sơ đăng ký ' + (TYPE_LABELS[v.requestedType] || 'đối tác').toLowerCase() + ' mới ' + code,
        body: [v.storeName || v.legalName, v.province].filter(Boolean).join(' · '),
      });
      return json({ application: formatApplication(row) }, 201);
    } catch (error) {
      const message = String((error && error.message) || error);
      // Gửi trùng cùng lúc (2 tab): ràng buộc "1 hồ sơ chờ duyệt" của DB chặn bản thứ hai.
      if (/idx_partner_apps_one_pending|duplicate key.*user_id/i.test(message)) {
        return bad('Bạn đang có hồ sơ chờ duyệt', 409);
      }
      if (!/code/i.test(message)) throw error; // trùng mã hồ sơ → thử mã khác
    }
  }
  return bad('Không tạo được mã hồ sơ, vui lòng thử lại', 500);
}

async function cancel(env, user, id) {
  const result = await env.DB.prepare(
    "UPDATE partner_applications SET status = 'cancelled', updated_at = ? WHERE id = ? AND user_id = ? AND status = 'pending'",
  ).bind(nowSec(), id, user.id).run();
  if (!result.meta || !result.meta.changes) return bad('Không tìm thấy hồ sơ đang chờ duyệt', 404);
  return mine(env, user);
}

export async function handle(request, env, segments) {
  if (segments[0] !== 'partner-applications') return null;
  const { user, response } = await requireUser(request, env);
  if (response) return response;
  if (!segments[1] && request.method === 'POST') return submit(request, env, user);
  if (segments[1] === 'mine' && !segments[2] && request.method === 'GET') return mine(env, user);
  if (segments[1] && segments[2] === 'cancel' && request.method === 'POST') return cancel(env, user, segments[1]);
  return null;
}

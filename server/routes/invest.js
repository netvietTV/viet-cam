// API công khai của website Việt Cam Đầu Tư.
//   GET  /api/invest             dự án & đối tác đã đăng
//   POST /api/invest/inquiries   nhà đầu tư để lại thông tin (không nhận tiền, không ký kết trên website)

import { json, bad, checkRateLimit, cleanText, clientIp } from '../lib/http.js';
import { notify } from '../lib/notify.js';
import { INVESTOR_TYPES, listPublic } from '../lib/invest.js';

async function createInquiry(request, env) {
  if (!(await checkRateLimit(request, 'invest-lead:' + clientIp(request), 5, 3600))) {
    return bad('Bạn đã gửi nhiều lần. Vui lòng thử lại sau hoặc gọi hotline.', 429);
  }
  let body;
  try { body = await request.json(); } catch (_) { body = null; }
  if (!body || typeof body !== 'object') return bad('Dữ liệu không hợp lệ');
  if (cleanText(body.website, 100)) return json({ ok: true }, 201); // ô bẫy: người thật không thấy ô này

  const name = cleanText(body.name, 100);
  const phone = cleanText(body.phone, 20).replace(/[\s.()-]/g, '');
  const email = cleanText(body.email, 160).toLowerCase();
  const type = cleanText(body.investorType, 20);
  if (name.length < 2) return bad('Vui lòng nhập họ tên', 400, { field: 'name' });
  if (!/^\+?\d{9,15}$/.test(phone)) return bad('Số điện thoại chưa đúng', 400, { field: 'phone' });
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return bad('Email chưa đúng', 400, { field: 'email' });
  if (!INVESTOR_TYPES.includes(type)) return bad('Vui lòng chọn bạn là ai', 400, { field: 'investorType' });
  if (body.consent !== true) return bad('Vui lòng đồng ý để Việt Cam liên hệ', 400, { field: 'consent' });

  const projectId = cleanText(body.projectId, 80);
  const project = projectId ? await env.DB.prepare('SELECT id, title FROM invest_projects WHERE id = ? AND published = 1').bind(projectId).first() : null;
  if (projectId && !project) return bad('Dự án này không còn hiển thị, vui lòng chọn lại', 400, { field: 'projectId' });

  const id = crypto.randomUUID();
  const now = Math.floor(Date.now() / 1000);
  await env.DB.prepare(
    `INSERT INTO invest_leads (id, name, phone, email, company, investor_type, project_id, project_title, message, status, consent_at, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,'new',?,?,?)`,
  ).bind(id, name, phone, email || null, cleanText(body.company, 160) || null, type, project ? project.id : null, project ? project.title : null,
    cleanText(body.message, 2000) || null, now, now, now).run();
  await notify(env, {
    type: 'invest_lead', module: 'dau-tu', title: 'Nhà đầu tư mới để lại thông tin', body: name + (project ? ' · ' + project.title : ''),
    link: '/admin/dau-tu?tab=leads', ref: id,
  });
  return json({ ok: true }, 201);
}

export async function handle(request, env, segments) {
  if (segments[0] !== 'invest') return null;
  if (!segments[1] && request.method === 'GET') return json(await listPublic(env), 200, { 'Cache-Control': 'no-cache' });
  if (segments[1] === 'inquiries' && !segments[2] && request.method === 'POST') return createInquiry(request, env);
  return null;
}

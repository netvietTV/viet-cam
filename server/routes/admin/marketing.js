// Admin — marketing (chiến dịch, mã giảm giá) và nội dung.

import { json, bad, cleanText, clampInt } from '../../lib/http.js';
import { paging, nowSeconds } from '../../lib/admin.js';

const CHANNELS = ['facebook', 'tiktok', 'google', 'zalo', 'email', 'kol', 'offline'];
const CAMPAIGN_STATUSES = ['planned', 'running', 'paused', 'ended'];
const CONTENT_TYPES = ['page', 'banner', 'faq', 'policy'];

async function listCampaigns(request, env, url) {
  const { page, pageSize, offset } = paging(url, 20);
  const status = cleanText(url.searchParams.get('status'), 20);
  const where = CAMPAIGN_STATUSES.includes(status) ? 'status = ?' : '1 = 1';
  const binds = CAMPAIGN_STATUSES.includes(status) ? [status] : [];

  const [rows, totalRow, sumRow] = await Promise.all([
    env.DB.prepare(`SELECT * FROM marketing_campaigns WHERE ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`)
      .bind(...binds, pageSize, offset).all(),
    env.DB.prepare(`SELECT COUNT(*) AS n FROM marketing_campaigns WHERE ${where}`).bind(...binds).first(),
    env.DB.prepare(
      `SELECT COUNT(*) AS campaigns,
              COALESCE(SUM(budget),0) AS budget,
              COALESCE(SUM(spent),0) AS spent,
              COALESCE(SUM(revenue),0) AS revenue,
              COALESCE(SUM(orders),0) AS orders
       FROM marketing_campaigns`,
    ).first(),
  ]);

  const total = Number((totalRow && totalRow.n) || 0);
  const budget = Number((sumRow && sumRow.budget) || 0);
  const spent = Number((sumRow && sumRow.spent) || 0);
  const revenue = Number((sumRow && sumRow.revenue) || 0);

  return json({
    campaigns: (rows.results || []).map((c) => ({
      id: c.id, name: c.name, channel: c.channel, status: c.status,
      budget: Number(c.budget || 0), spent: Number(c.spent || 0),
      orders: Number(c.orders || 0), revenue: Number(c.revenue || 0),
      roas: Number(c.spent || 0) > 0 ? Math.round((Number(c.revenue || 0) / Number(c.spent)) * 100) / 100 : 0,
      startsAt: Number(c.starts_at || 0), endsAt: Number(c.ends_at || 0), note: c.note || '',
      createdAt: c.created_at,
    })),
    summary: {
      campaigns: Number((sumRow && sumRow.campaigns) || 0),
      budget, spent, revenue,
      budgetLeft: Math.max(0, budget - spent),
      roas: spent > 0 ? Math.round((revenue / spent) * 100) / 100 : 0,
      cpo: Number((sumRow && sumRow.orders) || 0) > 0
        ? Math.round(spent / Number(sumRow.orders))
        : 0,
    },
    total,
    page,
    hasMore: offset + (rows.results || []).length < total,
  });
}

async function createCampaign(request, env) {
  let body;
  try { body = await request.json(); } catch (_) { return bad('Dữ liệu không hợp lệ'); }

  const name = cleanText(body.name, 160);
  if (!name) return bad('Vui lòng nhập tên chiến dịch');

  const id = crypto.randomUUID();
  await env.DB.prepare(
    `INSERT INTO marketing_campaigns (id, name, channel, status, budget, spent, orders, revenue,
       starts_at, ends_at, note, created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
  ).bind(
    id, name,
    CHANNELS.includes(cleanText(body.channel, 20)) ? cleanText(body.channel, 20) : 'facebook',
    CAMPAIGN_STATUSES.includes(cleanText(body.status, 20)) ? cleanText(body.status, 20) : 'planned',
    clampInt(body.budget, 0, 100000000000, 0), clampInt(body.spent, 0, 100000000000, 0),
    clampInt(body.orders, 0, 10000000, 0), clampInt(body.revenue, 0, 1000000000000, 0),
    cleanText(body.startsAt, 20) ? clampInt(body.startsAt, 0, 4102444800, 0) : nowSeconds(),
    cleanText(body.endsAt, 20) ? clampInt(body.endsAt, 0, 4102444800, 0) : null,
    cleanText(body.note, 300), nowSeconds(),
  ).run();

  return json({ ok: true, id }, 201);
}

async function updateCampaign(request, env, id) {
  let body;
  try { body = await request.json(); } catch (_) { return bad('Dữ liệu không hợp lệ'); }

  const existing = await env.DB.prepare('SELECT * FROM marketing_campaigns WHERE id = ?').bind(id).first();
  if (!existing) return bad('Chiến dịch không tồn tại', 404);

  await env.DB.prepare(
    `UPDATE marketing_campaigns SET name = ?, channel = ?, status = ?, budget = ?, spent = ?,
       orders = ?, revenue = ?, note = ? WHERE id = ?`,
  ).bind(
    body.name !== undefined ? cleanText(body.name, 160) || existing.name : existing.name,
    body.channel !== undefined && CHANNELS.includes(cleanText(body.channel, 20)) ? cleanText(body.channel, 20) : existing.channel,
    body.status !== undefined && CAMPAIGN_STATUSES.includes(cleanText(body.status, 20)) ? cleanText(body.status, 20) : existing.status,
    body.budget !== undefined ? clampInt(body.budget, 0, 100000000000, existing.budget) : existing.budget,
    body.spent !== undefined ? clampInt(body.spent, 0, 100000000000, existing.spent) : existing.spent,
    body.orders !== undefined ? clampInt(body.orders, 0, 10000000, existing.orders) : existing.orders,
    body.revenue !== undefined ? clampInt(body.revenue, 0, 1000000000000, existing.revenue) : existing.revenue,
    body.note !== undefined ? cleanText(body.note, 300) : existing.note,
    id,
  ).run();

  return json({ ok: true });
}

async function listVouchers(request, env) {
  const { results } = await env.DB.prepare('SELECT * FROM vouchers ORDER BY active DESC, code ASC LIMIT 100').all();
  return json({
    vouchers: (results || []).map((v) => ({
      code: v.code, kind: v.kind, value: Number(v.value || 0), maxDiscount: Number(v.max_discount || 0),
      minOrder: Number(v.min_order || 0), label: v.label || '', active: v.active === 1,
      expiresAt: Number(v.expires_at || 0),
    })),
  });
}

async function updateVoucher(request, env, code) {
  let body;
  try { body = await request.json(); } catch (_) { return bad('Dữ liệu không hợp lệ'); }
  if (body.active === undefined) return bad('Thiếu trạng thái');
  const active = body.active ? 1 : 0;
  const result = await env.DB.prepare('UPDATE vouchers SET active = ? WHERE code = ?').bind(active, code).run();
  if (!result.meta || result.meta.changes === 0) return bad('Mã giảm giá không tồn tại', 404);
  return json({ ok: true, active: !!active });
}

async function listContent(request, env, url) {
  const type = cleanText(url.searchParams.get('type'), 20);
  const where = CONTENT_TYPES.includes(type) ? 'type = ?' : '1 = 1';
  const binds = CONTENT_TYPES.includes(type) ? [type] : [];

  const [rows, sumRow] = await Promise.all([
    env.DB.prepare(`SELECT * FROM content_entries WHERE ${where} ORDER BY updated_at DESC LIMIT 100`).bind(...binds).all(),
    env.DB.prepare(
      `SELECT COUNT(*) AS total,
              COALESCE(SUM(CASE WHEN status = 'published' THEN 1 ELSE 0 END),0) AS published
       FROM content_entries`,
    ).first(),
  ]);

  return json({
    entries: (rows.results || []).map((c) => ({
      id: c.id, slug: c.slug, title: c.title, type: c.type, status: c.status,
      summary: c.summary || '', body: c.body || '', createdAt: c.created_at, updatedAt: c.updated_at,
    })),
    summary: {
      total: Number((sumRow && sumRow.total) || 0),
      published: Number((sumRow && sumRow.published) || 0),
    },
  });
}

async function updateContent(request, env, id) {
  let body;
  try { body = await request.json(); } catch (_) { return bad('Dữ liệu không hợp lệ'); }

  const existing = await env.DB.prepare('SELECT * FROM content_entries WHERE id = ?').bind(id).first();
  if (!existing) return bad('Nội dung không tồn tại', 404);

  await env.DB.prepare(
    'UPDATE content_entries SET title = ?, status = ?, summary = ?, body = ?, updated_at = ? WHERE id = ?',
  ).bind(
    body.title !== undefined ? cleanText(body.title, 200) || existing.title : existing.title,
    body.status !== undefined ? (cleanText(body.status, 20) === 'draft' ? 'draft' : 'published') : existing.status,
    body.summary !== undefined ? cleanText(body.summary, 400) : existing.summary,
    body.body !== undefined ? cleanText(body.body, 20000) : existing.body,
    nowSeconds(), id,
  ).run();

  return json({ ok: true });
}

export async function handle(request, env, segments, url) {
  if (segments[0] === 'campaigns') {
    if (!segments[1] && request.method === 'GET') return listCampaigns(request, env, url);
    if (!segments[1] && request.method === 'POST') return createCampaign(request, env);
    if (segments[1] && request.method === 'PATCH') return updateCampaign(request, env, segments[1]);
  }

  if (segments[0] === 'vouchers') {
    if (!segments[1] && request.method === 'GET') return listVouchers(request, env);
    if (segments[1] && request.method === 'PATCH') return updateVoucher(request, env, segments[1]);
  }

  if (segments[0] === 'content') {
    if (!segments[1] && request.method === 'GET') return listContent(request, env, url);
    if (segments[1] && request.method === 'PATCH') return updateContent(request, env, segments[1]);
  }

  return null;
}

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

// ---------------------------------------------------------------- mã giảm giá (chương trình khuyến mãi)

function voucherStatus(v, now) {
  if (!v.active) return 'paused';
  if (v.starts_at && Number(v.starts_at) > now) return 'scheduled';
  if (v.expires_at && Number(v.expires_at) <= now) return 'expired';
  if (v.usage_limit !== null && v.usage_limit !== undefined && Number(v.used_count || 0) >= Number(v.usage_limit)) return 'exhausted';
  return 'running';
}

function mapVoucher(v, now) {
  return {
    code: v.code, kind: v.kind, value: Number(v.value || 0), maxDiscount: Number(v.max_discount || 0),
    minOrder: Number(v.min_order || 0), label: v.label || '', active: v.active === 1,
    startsAt: Number(v.starts_at || 0), expiresAt: Number(v.expires_at || 0),
    usageLimit: v.usage_limit === null || v.usage_limit === undefined ? null : Number(v.usage_limit),
    perCustomerLimit: v.per_customer_limit ? Number(v.per_customer_limit) : null,
    usedCount: Number(v.used_count || 0),
    status: voucherStatus(v, now),
  };
}

async function listVouchers(request, env) {
  const { results } = await env.DB.prepare('SELECT * FROM vouchers ORDER BY active DESC, code ASC LIMIT 500').all();
  const now = nowSeconds();
  return json({ vouchers: (results || []).map((v) => mapVoucher(v, now)) });
}

const optionalInt = (value, min, max) => {
  if (value === null || value === undefined || value === '' || value === 0) return null;
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) return NaN;
  return n;
};

/** Đọc & kiểm tra dữ liệu mã giảm giá. Trả { data } hoặc { error }. */
function readVoucher(body, existing) {
  const kind = body.kind === 'percent' ? 'percent' : body.kind === 'fixed' ? 'fixed' : null;
  if (!kind) return { error: 'Chọn loại giảm giá: theo % hoặc số tiền' };
  const value = Number(body.value);
  if (!Number.isInteger(value) || value <= 0) return { error: 'Giá trị giảm phải là số nguyên lớn hơn 0' };
  if (kind === 'percent' && value > 100) return { error: 'Giảm theo % tối đa 100%' };
  if (kind === 'fixed' && value > 100000000) return { error: 'Số tiền giảm quá lớn' };
  const maxDiscount = optionalInt(body.maxDiscount, 1000, 100000000);
  if (Number.isNaN(maxDiscount)) return { error: 'Mức giảm tối đa phải từ 1.000₫ (để trống nếu không giới hạn)' };
  const minOrder = body.minOrder ? Number(body.minOrder) : 0;
  if (!Number.isInteger(minOrder) || minOrder < 0 || minOrder > 1000000000) return { error: 'Giá trị đơn tối thiểu không hợp lệ' };
  if (kind === 'fixed' && minOrder && value > minOrder) return { error: 'Số tiền giảm không nên lớn hơn giá trị đơn tối thiểu' };
  const startsAt = optionalInt(body.startsAt, 1, 4102444800);
  const expiresAt = optionalInt(body.expiresAt, 1, 4102444800);
  if (Number.isNaN(startsAt) || Number.isNaN(expiresAt)) return { error: 'Thời gian áp dụng không hợp lệ' };
  if (startsAt && expiresAt && expiresAt <= startsAt) return { error: 'Thời gian kết thúc phải sau thời gian bắt đầu' };
  if (!existing && expiresAt && expiresAt <= nowSeconds()) return { error: 'Thời gian kết thúc đã qua' };
  const usageLimit = optionalInt(body.usageLimit, 1, 10000000);
  if (Number.isNaN(usageLimit)) return { error: 'Tổng số lượt phải là số nguyên dương (để trống nếu không giới hạn)' };
  if (existing && usageLimit !== null && usageLimit < Number(existing.used_count || 0)) {
    return { error: 'Tổng số lượt không được nhỏ hơn số lượt đã dùng (' + existing.used_count + ')' };
  }
  const perCustomerLimit = optionalInt(body.perCustomerLimit, 1, 1000);
  if (Number.isNaN(perCustomerLimit)) return { error: 'Số lượt mỗi khách phải là số nguyên dương (để trống nếu không giới hạn)' };
  const label = cleanText(body.label, 120);
  return {
    data: {
      kind, value, maxDiscount: kind === 'percent' ? maxDiscount : null, minOrder, label,
      active: body.active === undefined ? 1 : body.active ? 1 : 0,
      startsAt, expiresAt, usageLimit, perCustomerLimit,
    },
  };
}

async function readJson(request) {
  try { return await request.json(); } catch (_) { return null; }
}

async function createVoucher(request, env) {
  const body = await readJson(request);
  if (!body) return bad('Dữ liệu không hợp lệ');
  const code = cleanText(body.code, 30).toUpperCase();
  if (!/^[A-Z0-9_-]{3,30}$/.test(code)) return bad('Mã gồm 3–30 ký tự: chữ không dấu, số, gạch ngang hoặc gạch dưới', 400, { field: 'code' });
  const { data, error } = readVoucher(body, null);
  if (error) return bad(error);
  const exists = await env.DB.prepare('SELECT code FROM vouchers WHERE code = ?').bind(code).first();
  if (exists) return bad('Mã ' + code + ' đã tồn tại', 409, { field: 'code' });
  await env.DB.prepare(
    `INSERT INTO vouchers (code, kind, value, max_discount, min_order, label, active, expires_at, starts_at, usage_limit, per_customer_limit, used_count)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,0)`,
  ).bind(code, data.kind, data.value, data.maxDiscount, data.minOrder, data.label || null, data.active,
    data.expiresAt, data.startsAt, data.usageLimit, data.perCustomerLimit).run();
  return json({ ok: true, code });
}

async function updateVoucher(request, env, code) {
  const body = await readJson(request);
  if (!body) return bad('Dữ liệu không hợp lệ');
  const existing = await env.DB.prepare('SELECT * FROM vouchers WHERE code = ?').bind(code).first();
  if (!existing) return bad('Mã giảm giá không tồn tại', 404);
  // Chỉ bật/tắt (nút nhanh trên danh sách).
  if (Object.keys(body).length === 1 && body.active !== undefined) {
    const active = body.active ? 1 : 0;
    await env.DB.prepare('UPDATE vouchers SET active = ? WHERE code = ?').bind(active, code).run();
    return json({ ok: true, active: !!active });
  }
  const { data, error } = readVoucher(body, existing);
  if (error) return bad(error);
  await env.DB.prepare(
    `UPDATE vouchers SET kind = ?, value = ?, max_discount = ?, min_order = ?, label = ?, active = ?,
       expires_at = ?, starts_at = ?, usage_limit = ?, per_customer_limit = ? WHERE code = ?`,
  ).bind(data.kind, data.value, data.maxDiscount, data.minOrder, data.label || null, data.active,
    data.expiresAt, data.startsAt, data.usageLimit, data.perCustomerLimit, code).run();
  return json({ ok: true, active: !!data.active });
}

async function deleteVoucher(request, env, code) {
  const existing = await env.DB.prepare('SELECT code, used_count FROM vouchers WHERE code = ?').bind(code).first();
  if (!existing) return bad('Mã giảm giá không tồn tại', 404);
  const used = await env.DB.prepare('SELECT COUNT(*) AS n FROM orders WHERE voucher_code = ?').bind(code).first();
  if (Number((used && used.n) || 0) > 0) {
    return bad('Mã đã được dùng trong ' + used.n + ' đơn hàng — không xoá được để giữ lịch sử. Hãy tạm dừng mã.', 409);
  }
  await env.DB.prepare('DELETE FROM vouchers WHERE code = ?').bind(code).run();
  return json({ ok: true });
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
    if (!segments[1] && request.method === 'POST') return createVoucher(request, env);
    if (segments[1] && (request.method === 'PATCH' || request.method === 'PUT')) return updateVoucher(request, env, decodeURIComponent(segments[1]));
    if (segments[1] && request.method === 'DELETE') return deleteVoucher(request, env, decodeURIComponent(segments[1]));
  }

  if (segments[0] === 'content') {
    if (!segments[1] && request.method === 'GET') return listContent(request, env, url);
    if (segments[1] && request.method === 'PATCH') return updateContent(request, env, segments[1]);
  }

  return null;
}

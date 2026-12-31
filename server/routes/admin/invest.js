// Admin — Website đầu tư (/api/admin/invest), phân hệ 'dau-tu'.
//   GET    /admin/invest                       dự án, đối tác, giấy tờ, tin tức (cả bản nháp), nội dung trang, nhà đầu tư quan tâm
//   PUT    /admin/invest/settings              nội dung trang chủ, thông tin liên hệ
//   POST   /admin/invest/{projects,partners,docs,news}   thêm · PUT …/:id sửa · DELETE …/:id xoá
//   POST   /admin/invest/{projects,partners,docs,news}/reorder  { ids }
//   PATCH  /admin/invest/leads/:id             trạng thái, ghi chú · DELETE xoá

import { json, bad, cleanText } from '../../lib/http.js';
import { slugify } from '../../lib/html.js';
import { LEAD_STATUSES, formatDoc, formatLead, formatNews, formatPartner, formatProject, loadSettings, parseDoc, parseNews, parsePartner, parseProject, parseSettings } from '../../lib/invest.js';

const NO_STORE = { 'Cache-Control': 'private, no-store' };
const nowSec = () => Math.floor(Date.now() / 1000);
const readBody = async (request) => { try { return (await request.json()) || {}; } catch (_) { return null; } };

const KINDS = {
  projects: {
    table: 'invest_projects', slug: 'du-an', parse: parseProject, missing: 'Không tìm thấy dự án',
    columns: (v) => ({ ...v, gallery: JSON.stringify(v.gallery), facts: JSON.stringify(v.facts), milestones: JSON.stringify(v.milestones) }),
  },
  partners: { table: 'invest_partners', parse: parsePartner, missing: 'Không tìm thấy đối tác', columns: (v) => v },
  docs: { table: 'invest_docs', parse: parseDoc, missing: 'Không tìm thấy giấy tờ', columns: (v) => ({ ...v, pages: JSON.stringify(v.pages) }) },
  news: { table: 'invest_news', slug: 'tin-tuc', parse: parseNews, missing: 'Không tìm thấy bài viết', columns: (v) => v },
};

async function overview(env) {
  const [projects, partners, docs, news, settings, leads] = await Promise.all([
    env.DB.prepare('SELECT * FROM invest_projects ORDER BY sort_order, created_at').all(),
    env.DB.prepare('SELECT * FROM invest_partners ORDER BY sort_order, created_at').all(),
    env.DB.prepare('SELECT * FROM invest_docs ORDER BY sort_order, created_at').all(),
    env.DB.prepare('SELECT * FROM invest_news ORDER BY posted_on DESC, created_at DESC').all(),
    loadSettings(env),
    env.DB.prepare('SELECT * FROM invest_leads ORDER BY created_at DESC LIMIT 1000').all(),
  ]);
  const flag = (format) => (r) => ({ ...format(r), published: Number(r.published) === 1 });
  return json({
    projects: (projects.results || []).map(flag(formatProject)),
    partners: (partners.results || []).map(flag(formatPartner)),
    docs: (docs.results || []).map(flag(formatDoc)),
    news: (news.results || []).map(flag(formatNews)),
    settings,
    leads: (leads.results || []).map(formatLead),
  }, 200, NO_STORE);
}

/** Đường dẫn dự án, bài viết: sinh từ tên lúc tạo rồi giữ nguyên (link đã gửi cho nhà đầu tư không bị hỏng). */
async function freeSlug(env, kind, title) {
  const base = slugify(title).slice(0, 70).replace(/-+$/, '') || kind.slug;
  const { results } = await env.DB.prepare(`SELECT slug FROM ${kind.table}`).all();
  const used = new Set((results || []).map((r) => r.slug));
  let slug = base;
  for (let i = 2; used.has(slug); i += 1) slug = base + '-' + i;
  return slug;
}

async function create(request, env, kind) {
  const body = await readBody(request);
  if (!body) return bad('Dữ liệu không hợp lệ');
  const { values, error } = kind.parse(body);
  if (error) return bad(error);
  const max = await env.DB.prepare(`SELECT COALESCE(MAX(sort_order),0) AS m FROM ${kind.table}`).first();
  const now = nowSec();
  const row = { id: crypto.randomUUID(), ...kind.columns(values), sort_order: Number(max.m) + 1, created_at: now, updated_at: now };
  if (kind.slug) row.slug = await freeSlug(env, kind, values.title);
  const cols = Object.keys(row);
  await env.DB.prepare(`INSERT INTO ${kind.table} (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`).bind(...Object.values(row)).run();
  return json({ id: row.id }, 201, NO_STORE);
}

async function update(request, env, kind, id) {
  const body = await readBody(request);
  if (!body) return bad('Dữ liệu không hợp lệ');
  const { values, error } = kind.parse(body);
  if (error) return bad(error);
  const row = { ...kind.columns(values), updated_at: nowSec() };
  const done = await env.DB.prepare(`UPDATE ${kind.table} SET ${Object.keys(row).map((c) => c + ' = ?').join(', ')} WHERE id = ? RETURNING id`)
    .bind(...Object.values(row), id).first();
  return done ? json({ ok: true }, 200, NO_STORE) : bad(kind.missing, 404);
}

async function reorder(request, env, kind) {
  const body = await readBody(request);
  const ids = body && Array.isArray(body.ids) ? body.ids.map((x) => cleanText(x, 80)).filter(Boolean).slice(0, 200) : [];
  if (!ids.length) return bad('Thiếu danh sách');
  await env.DB.batch(ids.map((id, i) => env.DB.prepare(`UPDATE ${kind.table} SET sort_order = ? WHERE id = ?`).bind(i + 1, id)));
  return json({ ok: true }, 200, NO_STORE);
}

const removeRow = async (env, table, id, missing) =>
  ((await env.DB.prepare(`DELETE FROM ${table} WHERE id = ? RETURNING id`).bind(id).first()) ? json({ ok: true }, 200, NO_STORE) : bad(missing, 404));

async function saveSettings(request, env, guard) {
  const body = await readBody(request);
  if (!body) return bad('Dữ liệu không hợp lệ');
  const { values, error } = parseSettings(body);
  if (error) return bad(error);
  await env.DB.prepare("INSERT INTO invest_settings (key, value, updated_by, updated_at) VALUES ('site',?,?,?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by, updated_at = excluded.updated_at")
    .bind(JSON.stringify(values), guard.user ? guard.user.email : 'owner', nowSec()).run();
  return json({ ok: true }, 200, NO_STORE);
}

async function updateLead(request, env, id, guard) {
  const body = await readBody(request);
  if (!body) return bad('Dữ liệu không hợp lệ');
  const status = cleanText(body.status, 20);
  if (!LEAD_STATUSES.includes(status)) return bad('Trạng thái không hợp lệ');
  const done = await env.DB.prepare('UPDATE invest_leads SET status = ?, note = ?, updated_by = ?, updated_at = ? WHERE id = ? RETURNING id')
    .bind(status, cleanText(body.note, 2000) || null, guard.user ? guard.user.email : 'owner', nowSec(), id).first();
  return done ? json({ ok: true }, 200, NO_STORE) : bad('Không tìm thấy nhà đầu tư', 404);
}

export async function handle(request, env, segments, url, guard) {
  if (segments[0] !== 'invest') return null;
  const [, group, rawId] = segments;
  const id = cleanText(rawId, 80);
  const m = request.method;
  if (!group && m === 'GET') return overview(env);
  if (group === 'settings' && !id && m === 'PUT') return saveSettings(request, env, guard);
  if (group === 'leads' && id) {
    if (m === 'PATCH') return updateLead(request, env, id, guard);
    if (m === 'DELETE') return removeRow(env, 'invest_leads', id, 'Không tìm thấy nhà đầu tư');
  }
  const kind = Object.hasOwn(KINDS, group || '') ? KINDS[group] : null;
  if (!kind) return null;
  if (!id && m === 'POST') return create(request, env, kind);
  if (id === 'reorder' && m === 'POST') return reorder(request, env, kind);
  if (id && m === 'PUT') return update(request, env, kind, id);
  if (id && m === 'DELETE') return removeRow(env, kind.table, id, kind.missing);
  return null;
}

// Admin — banner trang chủ: slide lớn (hero) và 2 thẻ nhỏ bên phải (side).
//   GET    /admin/banners            danh sách (mọi trạng thái)
//   POST   /admin/banners            tạo
//   PATCH  /admin/banners/:id        sửa / bật-tắt
//   DELETE /admin/banners/:id        xoá
//   POST   /admin/banners/reorder    { placement, ids: [...] } → sắp lại thứ tự

import { json, bad, cleanText, cacheDel } from '../../lib/http.js';
import { nowSeconds, CACHE_KEYS } from '../../lib/admin.js';
import { mapBanner } from '../catalog.js';

const PLACEMENTS = ['hero', 'side'];
const TONES = ['red', 'green', 'blue', 'dark'];
const MAX_HERO = 8;

/** Link nội bộ (/…) hoặc https://… — chặn javascript: và link lạ. */
function cleanHref(value) {
  const href = cleanText(value, 300);
  if (!href) return '';
  if (href.startsWith('/') && !href.startsWith('//')) return href;
  if (/^https:\/\/[^\s]+$/i.test(href)) return href;
  return null;
}

function cleanImage(value) {
  const src = cleanText(value, 500);
  if (!src) return '';
  if (src.startsWith('/api/media/')) return src;
  if (/^\/images\/[\w-]+\.(jpe?g|png|webp)$/i.test(src)) return src; // ảnh có sẵn của site (public/images)
  if (/^https:\/\/[^\s]+$/i.test(src)) return src;
  return null;
}

function epochOrNull(value) {
  if (value === undefined || value === null || value === '' || value === 0) return null;
  const n = Math.floor(Number(value));
  return Number.isFinite(n) && n > 0 && n < 4102444800 ? n : null;
}

function adminRow(row) {
  return {
    ...mapBanner(row),
    cta1Label: row.cta1_label || '', cta1Href: row.cta1_href || '',
    cta2Label: row.cta2_label || '', cta2Href: row.cta2_href || '',
    sortOrder: Number(row.sort_order || 0), active: Number(row.active) === 1,
    startsAt: row.starts_at ? Number(row.starts_at) : null, endsAt: row.ends_at ? Number(row.ends_at) : null,
    updatedAt: Number(row.updated_at || 0),
  };
}

/** Gộp dữ liệu gửi lên với bản ghi cũ (nếu có) và kiểm tra hợp lệ. */
function payload(body, existing) {
  const pick = (key, column) => (body[key] !== undefined ? body[key] : existing ? existing[column] : undefined);
  const placement = cleanText(pick('placement', 'placement'), 10) || 'hero';
  if (!PLACEMENTS.includes(placement)) return { error: 'Vị trí banner không hợp lệ' };
  const title = cleanText(pick('title', 'title'), 120);
  if (!title) return { error: 'Vui lòng nhập tiêu đề banner' };
  const image = cleanImage(pick('image', 'image'));
  if (image === null) return { error: 'Ảnh phải là link https:// hoặc ảnh tải lên' };
  if (placement === 'hero' && !image) return { error: 'Slide lớn cần có ảnh nền' };

  const links = {};
  for (const n of [1, 2]) {
    const label = cleanText(pick('cta' + n + 'Label', 'cta' + n + '_label'), 40);
    const href = cleanHref(pick('cta' + n + 'Href', 'cta' + n + '_href'));
    if (href === null) return { error: 'Link nút ' + n + ' phải bắt đầu bằng / (trang trong web) hoặc https://' };
    if ((label && !href) || (!label && href)) return { error: 'Nút ' + n + ' cần có cả chữ và link (hoặc để trống cả hai)' };
    links['cta' + n + '_label'] = label || null;
    links['cta' + n + '_href'] = href || null;
  }

  const startsAt = epochOrNull(pick('startsAt', 'starts_at'));
  const endsAt = epochOrNull(pick('endsAt', 'ends_at'));
  if (startsAt && endsAt && endsAt <= startsAt) return { error: 'Thời gian kết thúc phải sau thời gian bắt đầu' };

  const tone = cleanText(pick('tone', 'tone'), 10);
  const activeRaw = pick('active', 'active');
  return {
    data: {
      placement, title, image: image || null,
      eyebrow: cleanText(pick('eyebrow', 'eyebrow'), 60) || null,
      sub: cleanText(pick('sub', 'sub'), 240) || null,
      tone: TONES.includes(tone) ? tone : 'red',
      icon: cleanText(pick('icon', 'icon'), 40).replace(/[^a-z0-9-]/g, '') || null,
      active: activeRaw === undefined || activeRaw === null ? 1 : activeRaw === false || Number(activeRaw) === 0 ? 0 : 1,
      starts_at: startsAt, ends_at: endsAt,
      ...links,
    },
  };
}

async function listBanners(env) {
  const { results } = await env.DB.prepare('SELECT * FROM banners ORDER BY placement, sort_order ASC, created_at ASC').all();
  return json({ banners: (results || []).map(adminRow) });
}

async function createBanner(request, env) {
  let body;
  try { body = await request.json(); } catch (_) { return bad('Dữ liệu không hợp lệ'); }
  const { data, error } = payload(body, null);
  if (error) return bad(error);

  if (data.placement === 'hero') {
    const count = await env.DB.prepare("SELECT COUNT(*) AS n FROM banners WHERE placement = 'hero'").first();
    if (Number((count && count.n) || 0) >= MAX_HERO) return bad('Tối đa ' + MAX_HERO + ' slide — hãy xoá bớt slide cũ', 409);
  }
  const maxRow = await env.DB.prepare('SELECT COALESCE(MAX(sort_order),0) AS m FROM banners WHERE placement = ?').bind(data.placement).first();
  const id = crypto.randomUUID();
  const now = nowSeconds();
  await env.DB.prepare(
    `INSERT INTO banners (id, placement, eyebrow, title, sub, image, cta1_label, cta1_href, cta2_label, cta2_href,
       tone, icon, sort_order, active, starts_at, ends_at, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
  ).bind(
    id, data.placement, data.eyebrow, data.title, data.sub, data.image, data.cta1_label, data.cta1_href,
    data.cta2_label, data.cta2_href, data.tone, data.icon, Number((maxRow && maxRow.m) || 0) + 1, data.active,
    data.starts_at, data.ends_at, now, now,
  ).run();
  await cacheDel(env, CACHE_KEYS);
  const row = await env.DB.prepare('SELECT * FROM banners WHERE id = ?').bind(id).first();
  return json({ banner: adminRow(row) }, 201);
}

async function updateBanner(request, env, id) {
  let body;
  try { body = await request.json(); } catch (_) { return bad('Dữ liệu không hợp lệ'); }
  const existing = await env.DB.prepare('SELECT * FROM banners WHERE id = ?').bind(id).first();
  if (!existing) return bad('Banner không tồn tại', 404);
  const { data, error } = payload(body, existing);
  if (error) return bad(error);

  await env.DB.prepare(
    `UPDATE banners SET placement = ?, eyebrow = ?, title = ?, sub = ?, image = ?, cta1_label = ?, cta1_href = ?,
       cta2_label = ?, cta2_href = ?, tone = ?, icon = ?, active = ?, starts_at = ?, ends_at = ?, updated_at = ?
     WHERE id = ?`,
  ).bind(
    data.placement, data.eyebrow, data.title, data.sub, data.image, data.cta1_label, data.cta1_href,
    data.cta2_label, data.cta2_href, data.tone, data.icon, data.active, data.starts_at, data.ends_at, nowSeconds(), id,
  ).run();
  await cacheDel(env, CACHE_KEYS);
  const row = await env.DB.prepare('SELECT * FROM banners WHERE id = ?').bind(id).first();
  return json({ banner: adminRow(row) });
}

async function deleteBanner(env, id) {
  const result = await env.DB.prepare('DELETE FROM banners WHERE id = ?').bind(id).run();
  if (!result.meta || result.meta.changes === 0) return bad('Banner không tồn tại', 404);
  await cacheDel(env, CACHE_KEYS);
  return json({ ok: true });
}

async function reorderBanners(request, env) {
  let body;
  try { body = await request.json(); } catch (_) { return bad('Dữ liệu không hợp lệ'); }
  const ids = Array.isArray(body.ids) ? body.ids.map((value) => cleanText(value, 80)).filter(Boolean).slice(0, 50) : [];
  if (!ids.length) return bad('Thiếu danh sách banner');
  await env.DB.batch(
    ids.map((bannerId, index) =>
      env.DB.prepare('UPDATE banners SET sort_order = ?, updated_at = ? WHERE id = ?').bind(index + 1, nowSeconds(), bannerId),
    ),
  );
  await cacheDel(env, CACHE_KEYS);
  return json({ ok: true });
}

export async function handle(request, env, segments) {
  if (segments[0] !== 'banners') return null;
  if (!segments[1] && request.method === 'GET') return listBanners(env);
  if (!segments[1] && request.method === 'POST') return createBanner(request, env);
  if (segments[1] === 'reorder' && request.method === 'POST') return reorderBanners(request, env);
  if (segments[1] && request.method === 'PATCH') return updateBanner(request, env, segments[1]);
  if (segments[1] && request.method === 'DELETE') return deleteBanner(env, segments[1]);
  return null;
}

// Admin — Bài viết (Tin tức / Blog) & chuyên mục.
//   GET    /admin/posts?page=&status=&q=&category=   danh sách (status: draft | published | scheduled)
//   GET    /admin/posts/:id                          chi tiết để sửa
//   POST   /admin/posts                              tạo
//   PUT    /admin/posts/:id                          sửa
//   DELETE /admin/posts/:id                          xoá
//   GET    /admin/post-categories                    chuyên mục + số bài
//   POST   /admin/post-categories                    tạo  { name, slug?, description? }
//   PUT    /admin/post-categories/:slug              sửa tên / mô tả / thứ tự
//   DELETE /admin/post-categories/:slug              xoá (chỉ khi không còn bài nào)
//
// Trạng thái lưu: draft | published. Gửi { publish: 'now' | 'schedule' | 'draft', publishAt } —
// 'schedule' bắt buộc publishAt ở tương lai. Nội dung HTML luôn được làm sạch trước khi lưu.

import { json, bad, cleanText, clampInt } from '../../lib/http.js';
import { nowSeconds, paging, searchTerm } from '../../lib/admin.js';
import { sanitizeHtml, slugify, textOf } from '../../lib/html.js';
import { parseTags } from '../posts.js';

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function cleanUrl(value) {
  const url = cleanText(value, 500);
  if (!url) return '';
  if (/^https:\/\//i.test(url) || (url.startsWith('/') && !url.startsWith('//') && !url.startsWith('/\\'))) return url;
  return null; // không hợp lệ
}

function statusOf(row, now = nowSeconds()) {
  if (row.status !== 'published') return 'draft';
  return Number(row.publish_at) > now ? 'scheduled' : 'published';
}

function mapAdminPost(row, full = false) {
  const base = {
    id: row.id,
    slug: row.slug,
    title: row.title,
    excerpt: row.excerpt || '',
    cover: row.cover || '',
    category: row.category || '',
    tags: parseTags(row.tags),
    status: statusOf(row),
    publishAt: Number(row.publish_at) || null,
    authorName: row.author_name || '',
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
    seoScore: seoChecks(row).filter((c) => c.ok).length,
  };
  if (!full) return base;
  return {
    ...base,
    body: row.body || '',
    coverAlt: row.cover_alt || '',
    metaTitle: row.meta_title || '',
    metaDescription: row.meta_description || '',
    ogImage: row.og_image || '',
  };
}

/** Kiểm tra SEO cơ bản — trả về để hiển thị điểm trên danh sách. */
function seoChecks(row) {
  const title = row.meta_title || row.title || '';
  const desc = row.meta_description || row.excerpt || '';
  const body = row.body || '';
  const words = textOf(body).split(' ').filter(Boolean).length;
  return [
    { key: 'title', ok: title.length >= 20 && title.length <= 65 },
    { key: 'desc', ok: desc.length >= 70 && desc.length <= 165 },
    { key: 'cover', ok: !!row.cover && !!row.cover_alt },
    { key: 'h2', ok: /<h2[\s>]/.test(body) },
    { key: 'length', ok: words >= 300 },
    { key: 'links', ok: /<a\s[^>]*href="\//.test(body) },
  ];
}

async function uniqueSlug(env, wanted, exceptId) {
  let base = slugify(wanted) || 'bai-viet';
  let slug = base;
  for (let n = 2; n < 200; n += 1) {
    const row = await env.DB.prepare('SELECT id FROM posts WHERE slug = ?').bind(slug).first();
    if (!row || row.id === exceptId) return slug;
    slug = base.slice(0, 84) + '-' + n;
  }
  return base + '-' + Date.now().toString(36);
}

/** Đọc + kiểm tra dữ liệu bài viết gửi lên. Trả { error } hoặc { values }. */
async function readPost(request, env, existing) {
  let body;
  try { body = await request.json(); } catch (_) { return { error: 'Dữ liệu không hợp lệ' }; }

  const title = cleanText(body.title, 200).replace(/\s+/g, ' ');
  if (title.length < 5) return { error: 'Tiêu đề cần ít nhất 5 ký tự' };

  let slug = cleanText(body.slug, 100).toLowerCase();
  if (slug && !SLUG_RE.test(slug)) return { error: 'Đường dẫn chỉ gồm chữ thường không dấu, số và dấu gạch ngang (vd: cach-nau-com-ngon)' };
  if (!slug) slug = slugify(title);
  if (slug.length < 3) return { error: 'Đường dẫn quá ngắn' };
  const taken = await env.DB.prepare('SELECT id FROM posts WHERE slug = ?').bind(slug).first();
  if (taken && (!existing || taken.id !== existing.id)) {
    return { error: 'Đường dẫn "' + slug + '" đã được dùng cho bài khác — hãy đổi đường dẫn', field: 'slug', suggestion: await uniqueSlug(env, slug, existing && existing.id) };
  }

  const html = sanitizeHtml(body.body);
  const cover = cleanUrl(body.cover);
  if (cover === null) return { error: 'Ảnh đại diện phải là ảnh đã tải lên hoặc link https://' };
  const ogImage = cleanUrl(body.ogImage);
  if (ogImage === null) return { error: 'Ảnh chia sẻ phải là ảnh đã tải lên hoặc link https://' };

  const category = cleanText(body.category, 60);
  if (category) {
    const exists = await env.DB.prepare('SELECT slug FROM post_categories WHERE slug = ?').bind(category).first();
    if (!exists) return { error: 'Chuyên mục không tồn tại' };
  }

  const rawTags = Array.isArray(body.tags) ? body.tags : String(body.tags || '').split(',');
  const seen = new Set();
  const tags = [];
  for (const raw of rawTags) {
    const tag = cleanText(raw, 40).replace(/\s+/g, ' ').toLowerCase();
    if (tag && !seen.has(tag)) { seen.add(tag); tags.push(tag); }
  }
  if (tags.length > 12) return { error: 'Tối đa 12 thẻ cho một bài viết' };

  const publish = ['now', 'schedule', 'draft'].includes(body.publish) ? body.publish : 'draft';
  const now = nowSeconds();
  let status = 'draft';
  let publishAt = existing ? Number(existing.publish_at) || null : null;
  if (publish === 'now') {
    status = 'published';
    // Bài đã xuất bản trước đó giữ nguyên ngày đăng (sửa bài không làm "mới" lại bài).
    if (!existing || existing.status !== 'published' || !publishAt || publishAt > now) publishAt = now;
  } else if (publish === 'schedule') {
    const at = Math.floor(Number(body.publishAt) || 0);
    if (!at || at <= now + 30) return { error: 'Thời điểm lên lịch phải ở tương lai' };
    if (at > now + 366 * 86400) return { error: 'Chỉ lên lịch tối đa 1 năm' };
    status = 'published';
    publishAt = at;
  }
  if (status === 'published') {
    if (textOf(html).length < 50) return { error: 'Nội dung quá ngắn để xuất bản (tối thiểu 50 ký tự)' };
  }

  const excerpt = cleanText(body.excerpt, 400).replace(/\s+/g, ' ');
  return {
    values: {
      slug,
      title,
      // Để trống = trống: phần tóm tắt tự sinh chỉ tạo lúc hiển thị (không ghi đè ô của người viết)
      excerpt,
      body: html,
      cover: cover || '',
      cover_alt: cleanText(body.coverAlt, 200),
      category: category || null,
      tags: JSON.stringify(tags),
      meta_title: cleanText(body.metaTitle, 120),
      meta_description: cleanText(body.metaDescription, 300),
      og_image: ogImage || '',
      status,
      publish_at: publishAt,
    },
  };
}

async function listPosts(env, url) {
  const { page, pageSize, offset } = paging(url, 20);
  const q = searchTerm(url);
  const status = cleanText(url.searchParams.get('status'), 20);
  const category = cleanText(url.searchParams.get('category'), 60);
  const now = nowSeconds();
  const where = ['1 = 1'];
  const binds = [];
  if (status === 'draft') where.push("status <> 'published'");
  if (status === 'published') { where.push("status = 'published' AND publish_at <= ?"); binds.push(now); }
  if (status === 'scheduled') { where.push("status = 'published' AND publish_at > ?"); binds.push(now); }
  if (category) { where.push('category = ?'); binds.push(category); }
  if (q) { where.push('(title ILIKE ? OR slug ILIKE ?)'); binds.push('%' + q + '%', '%' + q + '%'); }
  const whereSql = where.join(' AND ');
  const [rows, total, counts] = await Promise.all([
    env.DB.prepare(`SELECT * FROM posts WHERE ${whereSql} ORDER BY updated_at DESC LIMIT ? OFFSET ?`).bind(...binds, pageSize, offset).all(),
    env.DB.prepare(`SELECT COUNT(*) AS n FROM posts WHERE ${whereSql}`).bind(...binds).first(),
    env.DB.prepare(
      `SELECT SUM(CASE WHEN status <> 'published' THEN 1 ELSE 0 END) AS draft,
              SUM(CASE WHEN status = 'published' AND publish_at <= ? THEN 1 ELSE 0 END) AS published,
              SUM(CASE WHEN status = 'published' AND publish_at > ? THEN 1 ELSE 0 END) AS scheduled,
              COUNT(*) AS total
       FROM posts`,
    ).bind(now, now).first(),
  ]);
  const list = (rows.results || []).map((row) => mapAdminPost(row));
  const n = Number((total && total.n) || 0);
  return json({
    posts: list,
    total: n,
    page,
    hasMore: offset + list.length < n,
    counts: {
      all: Number((counts && counts.total) || 0),
      draft: Number((counts && counts.draft) || 0),
      published: Number((counts && counts.published) || 0),
      scheduled: Number((counts && counts.scheduled) || 0),
    },
  });
}

async function createPost(request, env, guard) {
  const { error, values, field, suggestion } = await readPost(request, env, null);
  if (error) return bad(error, 400, field ? { field, suggestion } : {});
  const now = nowSeconds();
  const id = 'post_' + now.toString(36) + Math.random().toString(36).slice(2, 7);
  const author = guard && guard.user ? guard.user : null;
  await env.DB.prepare(
    `INSERT INTO posts (id, slug, title, excerpt, body, cover, cover_alt, category, tags, meta_title, meta_description,
       og_image, status, publish_at, author_id, author_name, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
  ).bind(
    id, values.slug, values.title, values.excerpt, values.body, values.cover, values.cover_alt, values.category,
    values.tags, values.meta_title, values.meta_description, values.og_image, values.status, values.publish_at,
    author ? author.id : null, author ? author.name || author.email : 'Việt Cam', now, now,
  ).run();
  const row = await env.DB.prepare('SELECT * FROM posts WHERE id = ?').bind(id).first();
  return json({ ok: true, post: mapAdminPost(row, true) }, 201);
}

async function updatePost(request, env, id) {
  const existing = await env.DB.prepare('SELECT * FROM posts WHERE id = ?').bind(id).first();
  if (!existing) return bad('Bài viết không tồn tại', 404);
  const { error, values, field, suggestion } = await readPost(request, env, existing);
  if (error) return bad(error, 400, field ? { field, suggestion } : {});
  const result = await env.DB.prepare(
    `UPDATE posts SET slug = ?, title = ?, excerpt = ?, body = ?, cover = ?, cover_alt = ?, category = ?, tags = ?,
       meta_title = ?, meta_description = ?, og_image = ?, status = ?, publish_at = ?, updated_at = ?
     WHERE id = ?`,
  ).bind(
    values.slug, values.title, values.excerpt, values.body, values.cover, values.cover_alt, values.category, values.tags,
    values.meta_title, values.meta_description, values.og_image, values.status, values.publish_at, nowSeconds(), id,
  ).run();
  if (!result.meta || !result.meta.changes) return bad('Không lưu được bài viết, vui lòng thử lại', 409);
  const row = await env.DB.prepare('SELECT * FROM posts WHERE id = ?').bind(id).first();
  return json({ ok: true, post: mapAdminPost(row, true) });
}

async function listCategories(env) {
  const { results } = await env.DB.prepare(
    `SELECT c.slug, c.name, c.description, c.sort_order, (SELECT COUNT(*) FROM posts p WHERE p.category = c.slug) AS count
     FROM post_categories c ORDER BY c.sort_order ASC, c.name ASC`,
  ).all();
  return json({
    categories: (results || []).map((c) => ({
      slug: c.slug, name: c.name, description: c.description || '', sortOrder: Number(c.sort_order || 0), count: Number(c.count || 0),
    })),
  });
}

async function saveCategory(request, env, slugParam) {
  let body;
  try { body = await request.json(); } catch (_) { return bad('Dữ liệu không hợp lệ'); }
  const name = cleanText(body.name, 60).replace(/\s+/g, ' ');
  if (name.length < 2) return bad('Tên chuyên mục cần ít nhất 2 ký tự');
  const description = cleanText(body.description, 300);
  const sortOrder = clampInt(body.sortOrder, 0, 999, 0);
  if (slugParam) {
    const result = await env.DB.prepare('UPDATE post_categories SET name = ?, description = ?, sort_order = ? WHERE slug = ?')
      .bind(name, description, sortOrder, slugParam).run();
    if (!result.meta || !result.meta.changes) return bad('Chuyên mục không tồn tại', 404);
    return json({ ok: true });
  }
  const slug = cleanText(body.slug, 60).toLowerCase() || slugify(name);
  if (!SLUG_RE.test(slug)) return bad('Đường dẫn chuyên mục chỉ gồm chữ thường không dấu, số và dấu gạch ngang');
  const exists = await env.DB.prepare('SELECT slug FROM post_categories WHERE slug = ?').bind(slug).first();
  if (exists) return bad('Chuyên mục "' + slug + '" đã tồn tại');
  await env.DB.prepare('INSERT INTO post_categories (slug, name, description, sort_order) VALUES (?,?,?,?)')
    .bind(slug, name, description, sortOrder).run();
  return json({ ok: true, slug }, 201);
}

async function deleteCategory(env, slug) {
  const used = await env.DB.prepare('SELECT COUNT(*) AS n FROM posts WHERE category = ?').bind(slug).first();
  if (Number((used && used.n) || 0) > 0) {
    return bad('Chuyên mục còn ' + used.n + ' bài viết — hãy chuyển các bài sang chuyên mục khác trước khi xoá', 409);
  }
  const result = await env.DB.prepare('DELETE FROM post_categories WHERE slug = ?').bind(slug).run();
  if (!result.meta || !result.meta.changes) return bad('Chuyên mục không tồn tại', 404);
  return json({ ok: true });
}

export async function handle(request, env, segments, url, guard) {
  const method = request.method;
  if (segments[0] === 'posts') {
    const id = segments[1] ? cleanText(segments[1], 80) : '';
    if (!id && method === 'GET') return listPosts(env, url);
    if (!id && method === 'POST') return createPost(request, env, guard);
    if (id && !segments[2] && method === 'GET') {
      const row = await env.DB.prepare('SELECT * FROM posts WHERE id = ?').bind(id).first();
      return row ? json({ post: mapAdminPost(row, true) }) : bad('Bài viết không tồn tại', 404);
    }
    if (id && !segments[2] && method === 'PUT') return updatePost(request, env, id);
    if (id && !segments[2] && method === 'DELETE') {
      const result = await env.DB.prepare('DELETE FROM posts WHERE id = ?').bind(id).run();
      if (!result.meta || !result.meta.changes) return bad('Bài viết không tồn tại', 404);
      return json({ ok: true });
    }
  }
  if (segments[0] === 'post-categories') {
    const slug = segments[1] ? cleanText(segments[1], 60) : '';
    if (!slug && method === 'GET') return listCategories(env);
    if (!slug && method === 'POST') return saveCategory(request, env, '');
    if (slug && method === 'PUT') return saveCategory(request, env, slug);
    if (slug && method === 'DELETE') return deleteCategory(env, slug);
  }
  return null;
}

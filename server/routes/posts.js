// API bài viết công khai (Tin tức / Blog):
//   GET /api/posts?page=&category=&tag=&q=   danh sách bài đã xuất bản (mới nhất trước)
//   GET /api/posts/categories                chuyên mục + số bài
//   GET /api/posts/<slug>                    chi tiết + mục lục + bài liên quan
//
// Chỉ bài status = 'published' VÀ publish_at <= hiện tại mới hiện ra (bài "lên lịch" tự xuất hiện
// đúng giờ, không cần tác vụ định kỳ). Nháp không bao giờ lộ qua API này.

import { json, bad, cleanText, clampInt } from '../lib/http.js';
import { readingMinutes, sanitizeHtml, summaryOf, withHeadingIds } from '../lib/html.js';

export const PUBLIC_POST = "status = 'published' AND publish_at IS NOT NULL AND publish_at <= ?";

const nowSeconds = () => Math.floor(Date.now() / 1000);

export function parseTags(raw) {
  try {
    const list = JSON.parse(raw || '[]');
    return Array.isArray(list) ? list.map((t) => String(t)).filter(Boolean) : [];
  } catch (_) {
    return [];
  }
}

/** Bản tóm tắt dùng cho danh sách / thẻ bài viết. */
export function mapPostCard(row, categories) {
  const category = categories ? categories.get(row.category) : null;
  return {
    slug: row.slug,
    title: row.title,
    excerpt: row.excerpt || summaryOf(row.body, 180),
    cover: row.cover || '',
    coverAlt: row.cover_alt || row.title,
    category: row.category || '',
    categoryName: category ? category.name : '',
    tags: parseTags(row.tags),
    publishedAt: Number(row.publish_at) || null,
    updatedAt: Number(row.updated_at) || null,
    readingMinutes: readingMinutes(row.body),
    authorName: row.author_name || 'Việt Cam',
  };
}

export async function loadPostCategories(env) {
  const { results } = await env.DB.prepare('SELECT slug, name, description, sort_order FROM post_categories ORDER BY sort_order ASC, name ASC').all();
  return results || [];
}

export async function categoryMap(env) {
  return new Map((await loadPostCategories(env)).map((c) => [c.slug, c]));
}

/** Danh sách bài công khai — dùng chung cho API và trang SEO dựng sẵn phía server. */
export async function listPublicPosts(env, { page = 1, pageSize = 9, category = '', tag = '', q = '' } = {}) {
  const where = [PUBLIC_POST];
  const binds = [nowSeconds()];
  if (category) { where.push('category = ?'); binds.push(category); }
  // tags lưu dạng JSON ["gạo st25", …] → so khớp chuỗi có ngoặc kép để không dính tag dài hơn
  if (tag) { where.push('LOWER(tags) LIKE ?'); binds.push('%' + JSON.stringify(tag.toLowerCase()).replace(/[%_]/g, '') + '%'); }
  if (q) { where.push('(title ILIKE ? OR excerpt ILIKE ?)'); binds.push('%' + q + '%', '%' + q + '%'); }
  const whereSql = where.join(' AND ');
  const offset = (page - 1) * pageSize;
  const [rows, total, categories] = await Promise.all([
    env.DB.prepare(`SELECT * FROM posts WHERE ${whereSql} ORDER BY publish_at DESC, created_at DESC LIMIT ? OFFSET ?`)
      .bind(...binds, pageSize, offset).all(),
    env.DB.prepare(`SELECT COUNT(*) AS n FROM posts WHERE ${whereSql}`).bind(...binds).first(),
    categoryMap(env),
  ]);
  const items = (rows.results || []).map((row) => mapPostCard(row, categories));
  const count = Number((total && total.n) || 0);
  return { posts: items, total: count, page, pageSize, hasMore: offset + items.length < count };
}

/** Chi tiết bài công khai (null nếu không có / chưa xuất bản). */
export async function getPublicPost(env, slug) {
  const row = await env.DB.prepare(`SELECT * FROM posts WHERE slug = ? AND ${PUBLIC_POST}`).bind(slug, nowSeconds()).first();
  if (!row) return null;
  const categories = await categoryMap(env);
  // Làm sạch lại khi xuất (phòng thủ 2 lớp) rồi gắn id cho H2/H3 để làm mục lục.
  const { html, headings } = withHeadingIds(sanitizeHtml(row.body));
  const tags = parseTags(row.tags);

  // Bài liên quan: cùng chuyên mục hoặc chung thẻ, mới nhất trước; thiếu thì bù bằng bài mới nhất.
  const { results: candidates } = await env.DB.prepare(
    `SELECT * FROM posts WHERE ${PUBLIC_POST} AND slug <> ? ORDER BY publish_at DESC LIMIT 40`,
  ).bind(nowSeconds(), slug).all();
  const scored = (candidates || []).map((other) => {
    const otherTags = parseTags(other.tags).map((t) => t.toLowerCase());
    const shared = tags.filter((t) => otherTags.includes(t.toLowerCase())).length;
    return { other, score: (other.category && other.category === row.category ? 2 : 0) + shared };
  });
  scored.sort((a, b) => b.score - a.score || Number(b.other.publish_at) - Number(a.other.publish_at));
  const related = scored.slice(0, 3).map((entry) => mapPostCard(entry.other, categories));

  return {
    post: {
      ...mapPostCard(row, categories),
      body: html,
      headings,
      metaTitle: row.meta_title || '',
      metaDescription: row.meta_description || '',
      ogImage: row.og_image || row.cover || '',
    },
    related,
  };
}

export async function handle(request, env, segments, url) {
  if (segments[0] !== 'posts' || request.method !== 'GET') return null;

  if (segments[1] === 'categories' && !segments[2]) {
    const { results } = await env.DB.prepare(
      `SELECT c.slug, c.name, c.description, c.sort_order,
              (SELECT COUNT(*) FROM posts p WHERE p.category = c.slug AND ${PUBLIC_POST.replace(/\b(status|publish_at)\b/g, 'p.$1')}) AS count
       FROM post_categories c ORDER BY c.sort_order ASC, c.name ASC`,
    ).bind(nowSeconds()).all();
    return json({ categories: (results || []).map((c) => ({ slug: c.slug, name: c.name, description: c.description || '', count: Number(c.count || 0) })) });
  }

  if (!segments[1]) {
    const params = url.searchParams;
    return json(
      await listPublicPosts(env, {
        page: clampInt(params.get('page'), 1, 500, 1),
        pageSize: clampInt(params.get('pageSize'), 1, 24, 9),
        category: cleanText(params.get('category'), 60),
        tag: cleanText(params.get('tag'), 40),
        q: cleanText(params.get('q'), 80),
      }),
    );
  }

  if (segments[1] && !segments[2]) {
    const result = await getPublicPost(env, cleanText(decodeURIComponent(segments[1]), 120));
    if (!result) return bad('Bài viết không tồn tại hoặc chưa được xuất bản', 404);
    return json(result);
  }
  return null;
}

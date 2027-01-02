// SEO phía server — để Google đọc được nội dung mà không cần chạy JavaScript.
//
//   /                      trang chủ: khung app.html với canonical / og / JSON-LD đúng tên miền đang truy cập
//   /robots.txt            quy tắc thu thập + đường dẫn sitemap
//   /sitemap.xml           trang chủ, danh mục, sản phẩm, bài viết, chuyên mục, trang thông tin
//   /tin-tuc…, /san-pham/:id, /danh-muc/:slug
//                          trả index.html đã GẮN SẴN: <title>, meta description, canonical,
//                          Open Graph, dữ liệu có cấu trúc (JSON-LD) và nội dung chính trong #root.
//                          React vẫn khởi động như thường và thay phần dựng sẵn bằng giao diện đầy đủ.
//
// Nguyên tắc an toàn: mọi lỗi (database, thiếu dữ liệu) → trả index.html gốc, trang vẫn chạy bình
// thường; không bao giờ để SEO làm hỏng trang bán hàng.

import { loadStock, loadWholesale } from './lib/wholesale.js';
import { KG_PER_TON, tonsText, totalTons, wholesaleDate, wholesaleGroups, wholesalePriceOf } from '../src/lib/wholesale.js';
import { ruleText } from '../src/lib/insurance-rule.js';
import { escapeHtml, textOf, truncate } from './lib/html.js';
import { mapProduct } from './routes/catalog.js';
import { PRODUCTS_WITH_FLASH } from './lib/flash.js';
import { listPublicDealers } from './routes/dealers.js';
import { loadPublicProgram } from './routes/insurance.js';
import { getPublicPost, listPublicPosts, loadPostCategories, PUBLIC_POST } from './routes/posts.js';
import { BRAND_SEO } from './lib/brand-seo.js';
import { loadShipping, shippingRates } from './lib/shipping.js';
import { BRAND_DATA } from '../src/lib/brand-data.js';
import { policyInline } from '../src/constants/policy-content.js';
import { INFO_PAGES, INFO_PAGE_ORDER, INFO_PATHS, LEGACY_INFO_SLUGS, ABOUT_PRODUCTS, faqItems, certImage, viDate, infoPath, infoSlugOf } from '../src/constants/info-content.js';

// Tên miền của web bán gạo (vietcam360.vn là website đầu tư — xem server/invest-page.js).
// Thêm tên miền: biến môi trường SITE_HOSTS (cách nhau dấu phẩy) hoặc sửa danh sách này. Tên miền khác
// (bản preview *.vercel.app…) → dùng SITE_URL như trước để Google không lập chỉ mục bản preview.
const DEFAULT_SITE_HOSTS = ['www.vtvvietcam.vn', 'vtvvietcam.vn'];
// Tên miền ghi cứng trong index.html (canonical, og, JSON-LD) — thay bằng tên miền đang truy cập khi dựng trang.
const TEMPLATE_ORIGIN = 'https://www.vtvvietcam.vn';

export function siteOrigin(env, url) {
  const hosts = String(env.SITE_HOSTS || '').split(',').map((h) => h.trim().toLowerCase()).filter(Boolean);
  const host = url.hostname.toLowerCase();
  if ((hosts.length ? hosts : DEFAULT_SITE_HOSTS).includes(host)) return 'https://' + host;
  return env.SITE_URL || url.origin;
}

const HTML_ROUTES = [/^\/$/, /^\/bao-hiem\/?$/, /^\/dai-ly\/?$/, /^\/dang-ky-dai-ly\/?$/, /^\/yeu-cau-bao-gia\/?$/, /^\/dang-ky-cong-no\/?$/, /^\/tin-tuc\/?$/, /^\/tin-tuc\/.+/, /^\/san-pham\/[^/]+$/, /^\/danh-muc\/[^/]+$/, /^\/trang\/[^/]+\/?$/,
  // Trang thông tin ở URL gọn (/gioi-thieu, /lien-he…); /trang/<tên> cũ được chuyển hướng 301.
  ...Object.values(INFO_PATHS).map((p) => new RegExp('^' + p + '/?$'))];

export function isSeoPath(pathname) {
  return pathname === '/robots.txt' || pathname === '/sitemap.xml' || HTML_ROUTES.some((re) => re.test(pathname));
}

const nowSeconds = () => Math.floor(Date.now() / 1000);

// ------------------------------------------------------------------ template app.html
// Khung trang bán hàng = index.html sau khi build, lưu tên dist/app.html (KHÔNG để dist/index.html: Vercel
// ưu tiên file tĩnh nên "/" sẽ không qua function và không đổi được canonical theo tên miền).
let templateCache = null;
let templateMtime = 0;

async function loadTemplate(url) {
  // 1) Local / gói function có kèm dist/app.html (vercel.json → includeFiles).
  //    Đọc lại khi file đổi (chạy local, build lại frontend không cần khởi động lại server).
  try {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const candidate = path.join(process.cwd(), 'dist', 'app.html');
    if (fs.existsSync(candidate)) {
      const mtime = fs.statSync(candidate).mtimeMs;
      if (!templateCache || mtime !== templateMtime) {
        templateCache = fs.readFileSync(candidate, 'utf8');
        templateMtime = mtime;
      }
      return templateCache;
    }
  } catch (_) { /* không có fs (môi trường khác) → thử cách 2 */ }
  if (templateCache) return templateCache;
  // 2) Lấy file tĩnh từ chính site (CDN phục vụ, không đi qua function này)
  const response = await fetch(new URL('/app.html', url), { headers: { 'x-vietcam-ssr': '1' } });
  if (!response.ok) throw new Error('Không tải được app.html (' + response.status + ')');
  templateCache = await response.text();
  return templateCache;
}

function jsonLd(data) {
  return '<script type="application/ld+json">' + JSON.stringify(data).replace(/</g, '\\u003c') + '</script>';
}

function absolute(origin, src) {
  if (!src) return '';
  if (/^https?:\/\//i.test(src)) return src;
  return origin + (src.startsWith('/') ? '' : '/') + src;
}

/** Thay khối <!--seo-->…<!--/seo--> và <!--ssr-->…<!--/ssr--> trong template. */
function render(template, { title, description, canonical, image, type = 'website', robots, extraHead = '', body = '' }) {
  const head = [
    '<title>' + escapeHtml(title) + '</title>',
    '<meta name="description" content="' + escapeHtml(description) + '" />',
    canonical ? '<link rel="canonical" href="' + escapeHtml(canonical) + '" />' : '',
    robots ? '<meta name="robots" content="' + robots + '" />' : '',
    '<meta property="og:type" content="' + type + '" />',
    '<meta property="og:title" content="' + escapeHtml(title) + '" />',
    '<meta property="og:description" content="' + escapeHtml(description) + '" />',
    canonical ? '<meta property="og:url" content="' + escapeHtml(canonical) + '" />' : '',
    image ? '<meta property="og:image" content="' + escapeHtml(image) + '" />' : '',
    '<meta name="twitter:card" content="' + (image ? 'summary_large_image' : 'summary') + '" />',
    extraHead,
  ].filter(Boolean).join('\n  ');
  return template
    .replace(/<!--seo-->[\s\S]*?<!--\/seo-->/, '<!--seo-->\n  ' + head + '\n  <!--/seo-->')
    .replace(/<!--ssr-->[\s\S]*?<!--\/ssr-->/, '<!--ssr--><div class="container page ssr-page">' + body + '</div><!--/ssr-->');
}

function htmlResponse(html, status = 200, maxAge = 300) {
  return new Response(html, {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      // CDN của Vercel giữ 5 phút, sau đó vẫn phục vụ bản cũ trong lúc làm mới (khách không phải chờ).
      'Cache-Control': status === 200 ? 'public, max-age=0, s-maxage=' + maxAge + ', stale-while-revalidate=86400' : 'no-store',
    },
  });
}

function breadcrumb(origin, items) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem', position: index + 1, name: item.name, item: origin + item.path,
    })),
  };
}

function crumbsHtml(items) {
  return '<nav class="breadcrumb" aria-label="Breadcrumb">' + items
    .map((item, index) => (index < items.length - 1 ? '<a href="' + escapeHtml(item.path) + '">' + escapeHtml(item.name) + '</a> / ' : '<span>' + escapeHtml(item.name) + '</span>'))
    .join('') + '</nav>';
}

const dateVi = (seconds) => {
  const d = new Date(Number(seconds) * 1000 + 7 * 3600 * 1000);
  return String(d.getUTCDate()).padStart(2, '0') + '/' + String(d.getUTCMonth() + 1).padStart(2, '0') + '/' + d.getUTCFullYear();
};
const iso = (seconds) => new Date(Number(seconds) * 1000).toISOString();

// ------------------------------------------------------------------ robots & sitemap
function robots(origin) {
  return new Response(
    [
      'User-agent: *',
      'Allow: /',
      'Allow: /api/media/',
      'Disallow: /api/',
      'Disallow: /admin',
      'Disallow: /gio-hang',
      'Disallow: /thanh-toan',
      'Disallow: /tai-khoan',
      'Disallow: /dang-nhap',
      // '$' = đúng đường dẫn: không chặn nhầm /dang-ky-dai-ly (Google so khớp theo tiền tố).
      'Disallow: /dang-ky$',
      'Disallow: /bao-gia',
      'Disallow: /don-hang',
      'Disallow: /kich-hoat',
      'Disallow: /bao-hiem/giay-chung-nhan/',
      'Disallow: /tim-kiem',
      '',
      'Sitemap: ' + origin + '/sitemap.xml',
      '',
    ].join('\n'),
    { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600' } },
  );
}

async function sitemap(env, origin) {
  const now = nowSeconds();
  // Database lỗi tạm thời (hết kết nối, khởi động nguội) không được làm sitemap trả 503: Google sẽ báo
  // "Không thể đọc sơ đồ trang web". Mỗi truy vấn thử lại 1 lần; vẫn lỗi thì bỏ phần đó, các trang cố định
  // (trang chủ, trang thông tin…) vẫn có, và CDN chỉ giữ bản thiếu này 60 giây.
  let partial = false;
  const query = async (sql, ...binds) => {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const stmt = env.DB.prepare(sql);
        return await (binds.length ? stmt.bind(...binds) : stmt).all();
      } catch (error) {
        if (attempt === 1) {
          partial = true;
          console.error('[seo] sitemap: ' + String((error && error.message) || error));
          return { results: [] };
        }
        await new Promise((r) => setTimeout(r, 300));
      }
    }
  };
  const [products, categories, posts, postCats, dealerCount] = await Promise.all([
    query('SELECT id, name, thumb, created_at FROM products WHERE active = 1 ORDER BY sort_index ASC'),
    // Chỉ danh mục đang có sản phẩm bán: danh mục trống bị gắn noindex, không đưa vào sitemap.
    query('SELECT c.slug FROM categories c WHERE EXISTS (SELECT 1 FROM products p WHERE p.active = 1 AND p.category_slug = c.slug) ORDER BY c.sort_order ASC'),
    query(`SELECT slug, title, cover, updated_at, publish_at FROM posts WHERE ${PUBLIC_POST} ORDER BY publish_at DESC`, now),
    query(`SELECT DISTINCT category FROM posts WHERE ${PUBLIC_POST} AND category IS NOT NULL`, now),
    query("SELECT COUNT(*) AS n FROM agents WHERE type = 'dealer' AND status = 'active' AND is_public = 1"),
  ]);
  const entries = [];
  const add = (path, { lastmod, priority, changefreq, image, imageTitle } = {}) => {
    entries.push(
      '  <url>\n    <loc>' + escapeHtml(origin + path) + '</loc>' +
        (lastmod ? '\n    <lastmod>' + iso(lastmod) + '</lastmod>' : '') +
        (changefreq ? '\n    <changefreq>' + changefreq + '</changefreq>' : '') +
        (priority ? '\n    <priority>' + priority + '</priority>' : '') +
        (image ? '\n    <image:image><image:loc>' + escapeHtml(absolute(origin, image)) + '</image:loc>' + (imageTitle ? '<image:title>' + escapeHtml(imageTitle) + '</image:title>' : '') + '</image:image>' : '') +
        '\n  </url>',
    );
  };
  const postRows = posts.results || [];
  add('/', { priority: '1.0', changefreq: 'daily' });
  add('/bao-hiem', { priority: '0.8', changefreq: 'weekly' });
  // Trang Đại lý chỉ vào sitemap khi đã có đại lý công khai (tránh trang trống bị coi là nội dung mỏng).
  if (Number(((dealerCount.results || [])[0] || {}).n || 0) > 0) add('/dai-ly', { priority: '0.7', changefreq: 'weekly' });
  add('/dang-ky-dai-ly', { priority: '0.6', changefreq: 'monthly' });
  add('/yeu-cau-bao-gia', { priority: '0.6', changefreq: 'monthly' });
  add('/dang-ky-cong-no', { priority: '0.5', changefreq: 'monthly' });
  add('/tin-tuc', { priority: '0.8', changefreq: 'daily', lastmod: postRows[0] ? postRows[0].updated_at : undefined });
  for (const c of categories.results || []) add('/danh-muc/' + c.slug, { priority: '0.7', changefreq: 'weekly' });
  for (const p of products.results || []) add('/san-pham/' + encodeURIComponent(p.id), { priority: '0.9', changefreq: 'weekly', image: p.thumb, imageTitle: p.name });
  for (const p of postRows) add('/tin-tuc/' + p.slug, { priority: '0.7', changefreq: 'monthly', lastmod: p.updated_at, image: p.cover, imageTitle: p.title });
  for (const c of postCats.results || []) add('/tin-tuc/chuyen-muc/' + c.category, { priority: '0.5', changefreq: 'weekly' });
  // Các trang thông tin (nội dung trong src/constants/info-content.js). Trước đây sitemap lấy slug từ bảng
  // content_entries — các slug đó không có trang riêng nên Google thấy trùng nội dung trang Giới thiệu.
  for (const slug of INFO_PAGE_ORDER) add(infoPath(slug), { priority: slug === 've-chung-toi' || slug === 'lien-he' ? '0.6' : '0.4', changefreq: 'monthly', image: INFO_PAGES[slug].image, imageTitle: INFO_PAGES[slug].title });

  const xml =
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n' +
    entries.join('\n') +
    '\n</urlset>\n';
  return new Response(xml, {
    headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=0, s-maxage=' + (partial ? 60 : 600) + ', stale-while-revalidate=86400' },
  });
}

// ------------------------------------------------------------------ trang HTML
function postCardHtml(post) {
  return '<article class="ssr-card"><h2><a href="/tin-tuc/' + escapeHtml(post.slug) + '">' + escapeHtml(post.title) + '</a></h2>' +
    (post.publishedAt ? '<p class="muted tiny"><time datetime="' + iso(post.publishedAt) + '">' + dateVi(post.publishedAt) + '</time>' + (post.categoryName ? ' · ' + escapeHtml(post.categoryName) : '') + '</p>' : '') +
    '<p>' + escapeHtml(post.excerpt) + '</p></article>';
}

// Link thẳng tới MỌI trang danh sách: Google tới được bài cũ sau 2 lần bấm thay vì đi lần lượt "Trang sau".
function pagerHtml(path, page, pages) {
  if (pages < 2) return '';
  const links = [];
  for (let i = 1; i <= pages; i++) {
    links.push(i === page ? '<strong>' + i + '</strong>' : '<a href="' + escapeHtml(path + (i > 1 ? '?page=' + i : '')) + '">' + i + '</a>');
  }
  return '<nav aria-label="Các trang"><p>Trang: ' + links.join(' ') + '</p></nav>';
}

/**
 * Trang chủ: tiêu đề, mô tả, JSON-LD lấy nguyên từ index.html; thêm nội dung chính và link tới danh mục, sản phẩm,
 * bài mới, trang thông tin ngay trong HTML. Thiếu phần này Google thấy trang chủ trống, không có đường đi tới các trang khác.
 */
async function homePage(env, template) {
  const [products, categories, list] = await Promise.all([
    env.DB.prepare('SELECT id, name FROM products WHERE active = 1 ORDER BY sort_index ASC').all(),
    env.DB.prepare('SELECT c.slug, c.name FROM categories c WHERE EXISTS (SELECT 1 FROM products p WHERE p.active = 1 AND p.category_slug = c.slug) ORDER BY c.sort_order ASC').all(),
    listPublicPosts(env, { page: 1, pageSize: 12 }),
  ]);
  const links = (title, rows) => (rows.length ? '<h2>' + title + '</h2><ul>' + rows.map(([href, text]) => '<li><a href="' + escapeHtml(href) + '">' + escapeHtml(text) + '</a></li>').join('') + '</ul>' : '');
  const body = '<h1>Gạo Việt Cam — gửi trọn an tâm trong từng túi gạo</h1>' +
    '<p>Cửa hàng gạo trực tuyến chính hãng của Việt Cam: gạo đặc sản, gạo thơm hàng ngày, gạo lứt và gạo nếp, giao toàn quốc.</p>' +
    links('Danh mục gạo', (categories.results || []).map((c) => ['/danh-muc/' + c.slug, c.name])) +
    links('Sản phẩm', (products.results || []).map((p) => ['/san-pham/' + encodeURIComponent(p.id), p.name])) +
    links('Bài viết mới', list.posts.map((p) => ['/tin-tuc/' + p.slug, p.title])) +
    links('Thông tin', [['/bao-hiem', 'Mua gạo tặng bảo hiểm'], ['/tin-tuc', 'Tất cả bài viết'], ['/yeu-cau-bao-gia', 'Mua sỉ, yêu cầu báo giá'], ['/dang-ky-dai-ly', 'Đăng ký đại lý'], ['/dang-ky-cong-no', 'Đăng ký mua công nợ'],
      ...INFO_PAGE_ORDER.map((slug) => [infoPath(slug), INFO_PAGES[slug].title])]);
  // Thay bằng hàm: nội dung có "$&" không bị hiểu là mẫu thay thế.
  return htmlResponse(template.replace(/<!--\/ssr-->/, () => '<div class="container page ssr-page">' + body + '</div><!--/ssr-->'), 200, 600);
}

async function blogListPage(env, url, origin, template, { category, tag }) {
  const page = Math.max(1, Math.min(500, Number(url.searchParams.get('page')) || 1));
  const categories = await loadPostCategories(env);
  let heading = 'Tin tức & kiến thức về gạo';
  let intro = 'Kiến thức chọn gạo, cách nấu cơm ngon, bảo quản gạo và tin tức mới nhất từ Việt Cam.';
  let path = '/tin-tuc';
  const crumbs = [{ name: 'Trang chủ', path: '/' }, { name: 'Tin tức', path: '/tin-tuc' }];
  if (category) {
    const found = categories.find((c) => c.slug === category);
    if (!found) return null;
    heading = found.name;
    intro = found.description || 'Bài viết chuyên mục ' + found.name + ' — Việt Cam.';
    path = '/tin-tuc/chuyen-muc/' + category;
    crumbs.push({ name: found.name, path });
  } else if (tag) {
    heading = 'Chủ đề: ' + tag;
    intro = 'Các bài viết về "' + tag + '" từ Việt Cam.';
    path = '/tin-tuc/the/' + encodeURIComponent(tag);
    crumbs.push({ name: '#' + tag, path });
  }
  const list = await listPublicPosts(env, { page, pageSize: 9, category, tag });
  const canonical = origin + path + (page > 1 ? '?page=' + page : '');
  const title = heading + (page > 1 ? ' — Trang ' + page : '') + ' | Việt Cam';
  const body =
    crumbsHtml(crumbs) +
    '<h1>' + escapeHtml(heading) + '</h1><p>' + escapeHtml(intro) + '</p>' +
    (list.posts.length ? list.posts.map(postCardHtml).join('') : '<p>Chưa có bài viết.</p>') +
    (list.hasMore ? '<p><a href="' + escapeHtml(path + '?page=' + (page + 1)) + '">Trang sau</a></p>' : '') +
    pagerHtml(path, page, Math.ceil(list.total / list.pageSize));
  const extraHead = [
    page > 1 ? '<link rel="prev" href="' + escapeHtml(origin + path + (page > 2 ? '?page=' + (page - 1) : '')) + '" />' : '',
    list.hasMore ? '<link rel="next" href="' + escapeHtml(origin + path + '?page=' + (page + 1)) + '" />' : '',
    jsonLd(breadcrumb(origin, crumbs)),
    jsonLd({
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      name: heading,
      description: intro,
      url: canonical,
      mainEntity: {
        '@type': 'ItemList',
        itemListElement: list.posts.map((post, index) => ({ '@type': 'ListItem', position: index + 1, url: origin + '/tin-tuc/' + post.slug, name: post.title })),
      },
    }),
  ].filter(Boolean).join('\n  ');
  // Trang thẻ (tag) nội dung mỏng/trùng → không lập chỉ mục, vẫn cho Google đi theo link.
  return htmlResponse(render(template, {
    title, description: intro, canonical, image: absolute(origin, '/images/hero-1.jpg'),
    robots: tag || !list.posts.length ? 'noindex, follow' : '', extraHead, body,
  }));
}

async function blogPostPage(env, origin, template, slug) {
  const result = await getPublicPost(env, slug);
  if (!result) return null;
  const { post, related } = result;
  const canonical = origin + '/tin-tuc/' + post.slug;
  const title = (post.metaTitle || post.title) + (post.metaTitle ? '' : ' | Việt Cam');
  const description = post.metaDescription || truncate(post.excerpt, 160);
  const image = absolute(origin, post.ogImage || post.cover) || absolute(origin, '/images/hero-1.jpg');
  const crumbs = [{ name: 'Trang chủ', path: '/' }, { name: 'Tin tức', path: '/tin-tuc' }];
  if (post.category) crumbs.push({ name: post.categoryName || post.category, path: '/tin-tuc/chuyen-muc/' + post.category });
  crumbs.push({ name: post.title, path: '/tin-tuc/' + post.slug });

  const article = {
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    headline: post.title.slice(0, 110),
    description,
    image: [image],
    datePublished: post.publishedAt ? iso(post.publishedAt) : undefined,
    dateModified: post.updatedAt ? iso(post.updatedAt) : undefined,
    author: { '@type': 'Organization', name: post.authorName || BRAND_SEO.name, url: origin },
    publisher: { '@type': 'Organization', name: BRAND_SEO.name, logo: { '@type': 'ImageObject', url: origin + '/icon-512.png' } },
    mainEntityOfPage: { '@type': 'WebPage', '@id': canonical },
    articleSection: post.categoryName || undefined,
    keywords: post.tags.length ? post.tags.join(', ') : undefined,
    wordCount: textOf(post.body).split(' ').filter(Boolean).length,
    inLanguage: 'vi-VN',
  };
  const extraHead = [
    post.publishedAt ? '<meta property="article:published_time" content="' + iso(post.publishedAt) + '" />' : '',
    post.updatedAt ? '<meta property="article:modified_time" content="' + iso(post.updatedAt) + '" />' : '',
    post.categoryName ? '<meta property="article:section" content="' + escapeHtml(post.categoryName) + '" />' : '',
    ...post.tags.map((t) => '<meta property="article:tag" content="' + escapeHtml(t) + '" />'),
    jsonLd(article),
    jsonLd(breadcrumb(origin, crumbs)),
  ].filter(Boolean).join('\n  ');
  const body =
    crumbsHtml(crumbs) +
    '<article><h1>' + escapeHtml(post.title) + '</h1>' +
    '<p class="muted tiny">' + (post.publishedAt ? '<time datetime="' + iso(post.publishedAt) + '">' + dateVi(post.publishedAt) + '</time> · ' : '') + post.readingMinutes + ' phút đọc</p>' +
    (post.cover ? '<img src="' + escapeHtml(post.cover) + '" alt="' + escapeHtml(post.coverAlt) + '" />' : '') +
    '<div class="article-body">' + post.body + '</div></article>' +
    (related.length ? '<aside><h2>Bài viết liên quan</h2>' + related.map(postCardHtml).join('') + '</aside>' : '');
  return htmlResponse(render(template, { title, description, canonical, image, type: 'article', extraHead, body }));
}

async function productPage(env, origin, template, id) {
  const row = await env.DB.prepare(PRODUCTS_WITH_FLASH + ' WHERE p.id = ? AND p.active = 1').bind(id).first();
  if (!row) return null;
  const product = mapProduct(row);
  const category = await env.DB.prepare('SELECT slug, name FROM categories WHERE slug = ?').bind(product.categorySlug).first();
  const canonical = origin + '/san-pham/' + encodeURIComponent(product.id);
  const price = product.finalPrice;
  const contact = product.contactPrice;
  const wholesale = contact ? wholesalePriceOf(await loadWholesale(env), product.id) : 0;
  const perKg = !contact && product.pricePerKg ? ' (' + product.pricePerKg.toLocaleString('vi-VN') + '₫/kg)' : '';
  const priceText = wholesale ? 'Giá sỉ ' + wholesale.toLocaleString('vi-VN') + '₫/kg' : contact ? 'Giá liên hệ' : price.toLocaleString('vi-VN') + '₫';
  const description = truncate(
    (product.short || textOf(product.description) || product.name) + (wholesale ? ' ' + priceText + ', đặt mua sỉ online theo tấn.' : contact ? ' Giá liên hệ — gọi hoặc nhắn Zalo Việt Cam để được báo giá.' : ' Giá ' + priceText + perKg + '. Giao toàn quốc.'),
    160,
  );
  const images = (product.images.length ? product.images : [product.thumb]).filter(Boolean).map((src) => absolute(origin, src));
  const crumbs = [{ name: 'Trang chủ', path: '/' }];
  if (category) crumbs.push({ name: category.name, path: '/danh-muc/' + category.slug });
  crumbs.push({ name: product.name, path: '/san-pham/' + encodeURIComponent(product.id) });
  const data = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.name,
    image: images,
    description: truncate(textOf(product.description) || product.short || product.name, 5000),
    sku: product.id,
    brand: { '@type': 'Brand', name: product.brand || BRAND_SEO.name },
    category: category ? category.name : undefined,
    weight: product.weightKg ? { '@type': 'QuantitativeValue', value: product.weightKg, unitCode: 'KGM' } : undefined,
    // Giá liên hệ: không khai báo Offer (Google sẽ hiểu nhầm là 0₫).
    offers: contact ? undefined : {
      '@type': 'Offer',
      url: canonical,
      priceCurrency: 'VND',
      price: String(price),
      // Giá Flash Sale chỉ đúng tới hết chương trình → báo Google hạn của giá này.
      priceValidUntil: product.flash ? new Date(product.flash.endsAt).toISOString().slice(0, 10) : undefined,
      availability: product.stock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
      itemCondition: 'https://schema.org/NewCondition',
      seller: { '@type': 'Organization', name: BRAND_SEO.name },
    },
    aggregateRating: product.reviewCount > 0 && product.rating > 0
      ? { '@type': 'AggregateRating', ratingValue: product.rating, reviewCount: product.reviewCount }
      : undefined,
  };
  const body =
    crumbsHtml(crumbs) +
    '<h1>' + escapeHtml(product.name) + '</h1>' +
    '<p><strong>' + priceText + '</strong>' + escapeHtml(perKg) + '</p>' +
    (product.thumb ? '<img src="' + escapeHtml(product.thumb) + '" alt="' + escapeHtml(product.name) + '" />' : '') +
    '<p>' + escapeHtml(product.short) + '</p>' +
    '<div>' + escapeHtml(textOf(product.description)) + '</div>';
  return htmlResponse(render(template, {
    title: product.name + ' — ' + priceText + (/việt cam/i.test(product.name) ? '' : ' | Việt Cam'),
    description, canonical, image: images[0], type: 'product',
    extraHead: [
      ...(contact ? [] : ['<meta property="product:price:amount" content="' + price + '" />', '<meta property="product:price:currency" content="VND" />']),
      jsonLd(data),
      jsonLd(breadcrumb(origin, crumbs)),
    ].join('\n  '),
    body,
  }));
}

async function categoryPage(env, origin, template, slug) {
  // /danh-muc/all = trang "Tất cả sản phẩm" (không phải một danh mục trong bảng categories).
  const isAll = slug === 'all';
  const category = isAll
    ? { slug: 'all', name: 'Tất cả sản phẩm' }
    : await env.DB.prepare('SELECT slug, name FROM categories WHERE slug = ?').bind(slug).first();
  if (!category) return null;
  const { results } = isAll
    ? await env.DB.prepare(PRODUCTS_WITH_FLASH + ' WHERE p.active = 1 ORDER BY p.sold DESC, p.sort_index ASC LIMIT 40').all()
    : await env.DB.prepare(
        PRODUCTS_WITH_FLASH + ' WHERE p.active = 1 AND p.category_slug = ? ORDER BY p.sold DESC, p.sort_index ASC LIMIT 24',
      ).bind(slug).all();
  const products = (results || []).map(mapProduct);
  const canonical = origin + '/danh-muc/' + slug;
  const wholesale = products.some((p) => p.contactPrice) ? await loadWholesale(env) : null;
  const contactText = (id) => { const si = wholesalePriceOf(wholesale, id); return si ? 'Giá sỉ ' + si.toLocaleString('vi-VN') + '₫/kg' : 'Giá liên hệ'; };
  const description = truncate(
    category.name + ' chính hãng Việt Cam' + (products.length ? ': ' + products.slice(0, 4).map((p) => p.name.replace(/\s+—.*$/, '')).join(', ') : '') + '. Giao toàn quốc, mua gạo nhận quyền lợi bảo hiểm.',
    160,
  );
  const crumbs = [{ name: 'Trang chủ', path: '/' }, { name: category.name, path: '/danh-muc/' + slug }];
  const body =
    crumbsHtml(crumbs) + '<h1>' + escapeHtml(category.name) + '</h1>' +
    (products.length
      ? '<ul>' + products.map((p) => '<li><a href="/san-pham/' + encodeURIComponent(p.id) + '">' + escapeHtml(p.name) + '</a> — ' + (p.contactPrice ? contactText(p.id) : p.finalPrice.toLocaleString('vi-VN') + '₫') + '</li>').join('') + '</ul>'
      : '<p>Danh mục đang cập nhật sản phẩm.</p>');
  return htmlResponse(render(template, {
    title: category.name + ' | Việt Cam',
    description, canonical, image: products[0] ? absolute(origin, products[0].thumb) : absolute(origin, '/images/hero-1.jpg'),
    robots: products.length ? '' : 'noindex, follow',
    extraHead: [
      jsonLd(breadcrumb(origin, crumbs)),
      jsonLd({
        '@context': 'https://schema.org', '@type': 'CollectionPage', name: category.name, url: canonical,
        mainEntity: { '@type': 'ItemList', itemListElement: products.map((p, i) => ({ '@type': 'ListItem', position: i + 1, url: origin + '/san-pham/' + encodeURIComponent(p.id), name: p.name })) },
      }),
    ].join('\n  '),
    body,
  }));
}

// ------------------------------------------------------------------ trang thông tin /trang/:slug
function organizationLd(origin) {
  const B = BRAND_DATA;
  const postal = (street, city = 'Thành phố Hồ Chí Minh') => ({ '@type': 'PostalAddress', streetAddress: street, addressLocality: city, addressCountry: 'VN' });
  return {
    '@context': 'https://schema.org',
    '@type': ['Organization', 'Store'],
    '@id': origin + '/#organization',
    name: B.name,
    alternateName: ['Gạo Việt Cam', 'VietCam', 'Gao Viet Cam'],
    url: origin + '/',
    logo: origin + '/images/logo.png',
    image: origin + '/images/hero-1.jpg',
    description: INFO_PAGES['ve-chung-toi'].description,
    telephone: '+84' + B.hotline.replace(/\s/g, '').replace(/^0/, ''),
    email: B.email,
    taxID: B.taxId,
    address: postal(B.address.replace(/, Thành phố Hồ Chí Minh$/, '')),
    location: [
      { '@type': 'Place', name: B.officeLabel, address: postal(B.address.replace(/, Thành phố Hồ Chí Minh$/, '')) },
      { '@type': 'Place', name: B.companyLabel, address: postal(B.companyAddress.replace(/, Thành phố Hồ Chí Minh$/, '')) },
      { '@type': 'Place', name: B.canThoLabel, address: postal(B.canThoAddress.replace(/, Thành phố Cần Thơ$/, ''), 'Thành phố Cần Thơ') },
    ],
    openingHoursSpecification: [{ '@type': 'OpeningHoursSpecification', dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'], opens: '08:30', closes: '17:30' }],
    contactPoint: [{ '@type': 'ContactPoint', telephone: '+84' + B.hotline.replace(/\s/g, '').replace(/^0/, ''), contactType: 'customer service', areaServed: 'VN', availableLanguage: 'Vietnamese' }],
    currenciesAccepted: 'VND',
  };
}

/** Các mục chính sách dạng văn bản (src/constants/policy-content.js) → HTML. */
function policyHtml(sections) {
  const inline = (t) => policyInline(t).map((x) => {
    const body = x.href ? '<a href="' + escapeHtml(x.href) + '">' + escapeHtml(x.text) + '</a>' : escapeHtml(x.text);
    return x.bold ? '<strong>' + body + '</strong>' : body;
  }).join('');
  const cells = (tag, row) => '<tr>' + row.map((t) => '<' + tag + '>' + escapeHtml(t) + '</' + tag + '>').join('') + '</tr>';
  const block = (b) => {
    if (typeof b === 'string') return '<p>' + inline(b) + '</p>';
    if (b.h3) return '<h3>' + escapeHtml(b.h3) + '</h3>';
    if (b.ul) return '<ul>' + b.ul.map((t) => '<li>' + inline(t) + '</li>').join('') + '</ul>';
    return '<table><thead>' + cells('th', b.table.head) + '</thead><tbody>' + b.table.rows.map((r) => cells('td', r)).join('') + '</tbody></table>';
  };
  return sections.map((s) => '<h2>' + escapeHtml(s.h) + '</h2>' + s.blocks.map(block).join('')).join('');
}

function infoBodyHtml(slug, page) {
  const p = (t) => '<p>' + escapeHtml(t) + '</p>';
  const h2 = (t) => '<h2>' + escapeHtml(t) + '</h2>';
  const list = (items) => '<ul>' + items.map((t) => '<li>' + escapeHtml(t) + '</li>').join('') + '</ul>';
  const B = BRAND_DATA;
  let html = '';
  if (slug === 've-chung-toi') {
    html += h2(page.storyTitle) + page.story.map(p).join('');
    html += h2(page.ecosystem.title) + p(page.ecosystem.intro) + '<ol>' + page.ecosystem.steps.map((x) => '<li>' + escapeHtml(x.text) + '</li>').join('') + '</ol>' + p(page.ecosystem.goal);
    html += h2('5 lớp bảo vệ của Việt Cam') + '<ol>' + page.layers.items.map((x) => '<li>' + escapeHtml(x.title + ': ' + x.text) + '</li>').join('') + '</ol>' + p(page.layers.note);
    html += h2(page.partner.title) + p(page.partner.intro) + list(page.partner.facts.map((x) => x.label + ': ' + x.value)) + page.partner.sides.map((x) => '<h3>' + escapeHtml(x.name) + '</h3>' + list(x.items)).join('') + p(page.partner.closing);
    html += h2('Sản phẩm gạo Việt Cam') + p(page.productLines.intro) + '<ul>' + ABOUT_PRODUCTS.map((x) => '<li><a href="' + x.href + '">' + escapeHtml(x.name + ' — ' + x.spec) + '</a>: ' + escapeHtml(x.text) + '</li>').join('') + '</ul>';
    html += list(page.productLines.lines) + p(page.productLines.packs + ' ' + page.productLines.note);
    html += '<h3>' + escapeHtml(page.productLines.factory.title) + '</h3>' + p(page.productLines.factory.intro) + list(page.productLines.factory.rows.map((r) => r[0] + ' — tỉ lệ tấm ' + r[1] + ', độ ẩm ' + r[2] + (r[3] !== '—' ? ', chiều dài hạt ' + r[3] : '')));
    html += h2(page.trace.title + ' (' + page.trace.status.toLowerCase() + ')') + p(page.trace.intro) + list(page.trace.fields);
    html += h2(page.program.title) + p(page.program.intro) + list(page.program.points) + '<p><a href="/bao-hiem">Xem chương trình đang áp dụng</a></p>';
    html += h2('Tầm nhìn') + p(page.vision) + h2('Sứ mệnh') + p(page.mission) + h2('Giá trị cốt lõi') + list(page.coreValues);
    html += h2('Vì sao chọn Việt Cam?') + list(page.values.map((v) => v.title + ': ' + v.text));
    html += h2(page.message.title) + page.message.lines.map(p).join('');
    html += h2('Thông tin doanh nghiệp') + list(['Tên doanh nghiệp: ' + page.legalName, B.companyLabel + ': ' + B.companyAddress, 'Mã số thuế: ' + B.taxId, B.officeLabel + ': ' + B.address, B.canThoLabel + ': ' + B.canThoAddress, 'Hotline: ' + B.hotline, 'Email: ' + B.email]);
  } else if (slug === 'chuong-trinh-bao-hiem') {
    html += p(page.planNote) + list(page.plans.map((x) => x.name + ': ' + x.amount));
    html += h2('Cách nhận quyền lợi') + '<ol>' + page.steps.map((x) => '<li>' + escapeHtml(x.title + ' — ' + x.text) + '</li>').join('') + '</ol>';
    html += page.sections.map((x) => h2(x.h) + p(x.p)).join('') + h2('Lưu ý') + list(page.notes);
    html += '<p><a href="/bao-hiem">Xem poster chương trình</a></p>';
  } else if (slug === 'tro-giup') {
    html += page.groups.map((g) => h2(g.name) + g.items.map((it) => '<h3>' + escapeHtml(it[0]) + '</h3>' + p(it[1])).join('')).join('');
  } else if (slug === 'van-chuyen') {
    html += h2('Phí vận chuyển') + list((page.rates || []).map((r) => r.name + ': ' + r.price + ' (' + r.time + ')' + (r.note ? ' — ' + r.note : '')));
    html += h2('Hành trình đơn hàng') + '<ol>' + page.timeline.map((t) => '<li>' + escapeHtml(t) + '</li>').join('') + '</ol>';
    html += page.sections.map((x) => h2(x.h) + p(x.p)).join('');
  } else if (slug === 'doi-tra') {
    html += list(page.stats.map((x) => x.value + ': ' + x.label));
    html += h2('Trường hợp được đổi trả') + list(page.conditions) + p(page.conditionsNote);
    html += h2('Quy trình đổi trả') + '<ol>' + page.steps.map((x) => '<li>' + escapeHtml(x.title + ' — ' + x.text) + '</li>').join('') + '</ol>';
  } else if (slug === 'dieu-khoan') {
    html += page.sections.map((x, i) => h2('Điều ' + (i + 1) + '. ' + x.h) + p(x.p)).join('');
  } else if (slug === 'chung-nhan') {
    html += h2('Thông tin pháp lý') + p(page.company + ' — mã số thuế ' + B.taxId + '. ' + B.companyLabel + ': ' + B.companyAddress + '.');
    for (const g of page.groups) {
      html += '<section id="' + g.id + '">' + h2(g.title) + p(g.intro);
      for (const d of g.docs) {
        html += '<article id="' + d.id + '"><h3>' + escapeHtml(d.kind + ': ' + d.title) + '</h3>' +
          p(d.issuer + ' — ngày ' + viDate(d.date)) + p(d.summary) +
          d.pages.map((pg, i) => '<a href="' + certImage(pg) + '"><img src="' + certImage(pg, true) + '" alt="' + escapeHtml(d.kind + ' — ' + d.title + (d.pages.length > 1 ? ', trang ' + (i + 1) : '')) + '" width="360" height="509" loading="lazy"></a>').join('') +
          (d.link ? '<p><a href="' + d.link.href + '">' + escapeHtml(d.link.label) + '</a></p>' : '') + '</article>';
      }
      html += '</section>';
    }
  } else if (slug === 'lien-he') {
    html += list(page.channels.map((c) => c.label + ': ' + c.value + ' — ' + c.note));
    html += page.places.map((x) => h2(x.label) + p(x.address + (x.extra ? '. ' + x.extra : ''))).join('');
  } else if (slug === 'bao-mat') {
    html += page.sections.map((x) => h2(x.h) + p(x.p)).join('') + policyHtml(page.details);
  } else {
    html += policyHtml(page.sections);
  }
  return html;
}

async function infoPage(env, origin, template, slug) {
  const base = INFO_PAGES[slug];
  if (!base) return null;
  // Chính sách vận chuyển: bảng phí theo cấu hình Admin (không ghi cứng trong nội dung).
  const page = slug === 'van-chuyen' ? { ...base, rates: shippingRates(await loadShipping(env)) } : base;
  const canonical = origin + infoPath(slug);
  const crumbs = [{ name: 'Trang chủ', path: '/' }, { name: page.title, path: infoPath(slug) }];
  const ld = [jsonLd(breadcrumb(origin, crumbs))];
  if (slug === 'tro-giup') {
    ld.push(jsonLd({
      '@context': 'https://schema.org', '@type': 'FAQPage',
      mainEntity: faqItems().map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })),
    }));
  } else if (slug === 've-chung-toi') {
    ld.push(jsonLd({ '@context': 'https://schema.org', '@type': 'AboutPage', name: page.title, url: canonical, about: { '@id': origin + '/#organization' } }));
    ld.push(jsonLd(organizationLd(origin)));
  } else if (slug === 'lien-he') {
    ld.push(jsonLd({ '@context': 'https://schema.org', '@type': 'ContactPage', name: page.title, url: canonical, about: { '@id': origin + '/#organization' } }));
    ld.push(jsonLd(organizationLd(origin)));
  } else if (slug === 'chung-nhan') {
    const docs = page.groups.flatMap((g) => g.docs);
    ld.push(jsonLd({
      '@context': 'https://schema.org', '@type': 'CollectionPage', name: page.title, url: canonical, description: page.description,
      about: { '@id': origin + '/#organization' },
      mainEntity: {
        '@type': 'ItemList',
        itemListElement: docs.map((d, i) => ({
          '@type': 'ListItem', position: i + 1,
          item: {
            '@type': 'DigitalDocument', name: d.kind + ': ' + d.title, description: d.summary, dateCreated: d.date,
            url: canonical + '#' + d.id, image: absolute(origin, certImage(d.pages[0])),
            author: { '@type': 'Organization', name: d.issuer.split(' · ')[0] },
          },
        })),
      },
    }));
    ld.push(jsonLd(organizationLd(origin)));
  } else {
    ld.push(jsonLd({ '@context': 'https://schema.org', '@type': 'WebPage', name: page.title, url: canonical, description: page.description }));
  }
  const body = crumbsHtml(crumbs) + '<h1>' + escapeHtml(page.title) + '</h1><p>' + escapeHtml(page.lead) + '</p>' + infoBodyHtml(slug, page) +
    '<nav><h2>Thông tin khác</h2><ul>' + INFO_PAGE_ORDER.filter((k) => k !== slug).map((k) => '<li><a href="' + infoPath(k) + '">' + escapeHtml(INFO_PAGES[k].title) + '</a></li>').join('') + '</ul></nav>';
  return htmlResponse(render(template, {
    title: page.seoTitle, description: page.description, canonical, image: absolute(origin, page.image),
    extraHead: ld.join('\n  '), body,
  }), 200, 3600);
}

export async function handleSeo(request, env, url) {
  const origin = siteOrigin(env, url);
  const path = url.pathname.replace(/\/+$/, '') || '/';
  if (path === '/robots.txt') return robots(origin);
  if (path === '/sitemap.xml') return sitemap(env, origin);

  // URL cũ /trang/<tên> → 301 sang URL gọn (giữ nguyên ?query, vd. tham số QR / utm).
  const legacy = path.match(/^\/trang\/([^/]+)$/);
  if (legacy) {
    let key = '';
    try { key = LEGACY_INFO_SLUGS[decodeURIComponent(legacy[1]).toLowerCase()] || ''; } catch (_) { key = ''; }
    if (key) {
      // Vercel rewrite "/trang/:path*" → /api tự gắn ?path=<tên>: bỏ đi, chỉ giữ query thật của người dùng.
      const params = new URLSearchParams(url.search);
      if (params.get('path') === legacy[1] || params.get('path') === decodeURIComponent(legacy[1])) params.delete('path');
      const qs = params.toString();
      return new Response(null, { status: 301, headers: { Location: infoPath(key) + (qs ? '?' + qs : ''), 'Cache-Control': 'public, max-age=86400' } });
    }
  }

  const raw = await loadTemplate(url);
  const template = origin === TEMPLATE_ORIGIN ? raw : raw.split(TEMPLATE_ORIGIN).join(origin);
  try {
    if (path === '/') return await homePage(env, template);
    let response = null;
    let m;
    const infoKey = infoSlugOf(path);
    if (path === '/bao-hiem') response = await insurancePosterPage(env, origin, template);
    else if (path === '/dai-ly') response = await dealersPage(env, origin, template);
    else if (path === '/dang-ky-dai-ly') response = partnerPage(origin, template);
    else if (path === '/yeu-cau-bao-gia') response = await quoteRequestPage(env, origin, template);
    else if (path === '/dang-ky-cong-no') response = creditPage(origin, template);
    else if (path === '/tin-tuc') response = await blogListPage(env, url, origin, template, {});
    else if ((m = path.match(/^\/tin-tuc\/chuyen-muc\/([^/]+)$/))) response = await blogListPage(env, url, origin, template, { category: decodeURIComponent(m[1]) });
    else if ((m = path.match(/^\/tin-tuc\/the\/([^/]+)$/))) response = await blogListPage(env, url, origin, template, { tag: decodeURIComponent(m[1]).toLowerCase().slice(0, 40) });
    else if ((m = path.match(/^\/tin-tuc\/([^/]+)$/))) response = await blogPostPage(env, origin, template, decodeURIComponent(m[1]));
    else if ((m = path.match(/^\/san-pham\/([^/]+)$/))) response = await productPage(env, origin, template, decodeURIComponent(m[1]));
    else if ((m = path.match(/^\/danh-muc\/([^/]+)$/))) response = await categoryPage(env, origin, template, decodeURIComponent(m[1]));
    else if (infoKey) response = await infoPage(env, origin, template, infoKey);
    if (response) return response;
    // Không tìm thấy: trả mã 404 thật cho Google, giao diện React vẫn hiện trang "không tìm thấy".
    return htmlResponse(render(template, {
      title: 'Không tìm thấy trang | Việt Cam', description: 'Trang bạn tìm không tồn tại hoặc đã được gỡ.', robots: 'noindex', canonical: '',
    }), 404);
  } catch (error) {
    console.error('[seo] ' + path + ': ' + String((error && error.message) || error));
    return htmlResponse(template, 200, 30);
  }
}

// ------------------------------------------------------------------ trang Đại lý /dai-ly
const DEALERS_TITLE = 'Hệ thống đại lý gạo Việt Cam — tìm đại lý gần bạn';

function dealerLd(origin, d) {
  const phone = d.phone ? '+84' + d.phone.replace(/[^0-9]/g, '').replace(/^0/, '') : undefined;
  return {
    '@type': 'Store',
    '@id': origin + '/dai-ly#' + d.slug,
    name: d.name,
    url: origin + '/dai-ly#' + d.slug,
    image: d.photo || d.logo ? absolute(origin, d.photo || d.logo) : undefined,
    logo: d.logo ? absolute(origin, d.logo) : undefined,
    telephone: phone,
    description: d.intro || undefined,
    address: {
      '@type': 'PostalAddress',
      streetAddress: [d.address, d.district].filter(Boolean).join(', '),
      addressRegion: d.province || undefined,
      addressCountry: 'VN',
    },
    areaServed: d.area || d.province || undefined,
    hasMap: d.mapUrl || undefined,
    parentOrganization: { '@id': origin + '/#organization' },
  };
}

async function dealersPage(env, origin, template) {
  const dealers = await listPublicDealers(env);
  const canonical = origin + '/dai-ly';
  const provinces = [...new Set(dealers.map((d) => d.province).filter(Boolean))];
  const description = truncate(
    dealers.length
      ? 'Danh sách ' + dealers.length + ' đại lý gạo Việt Cam' + (provinces.length ? ' tại ' + provinces.slice(0, 4).join(', ') + (provinces.length > 4 ? '…' : '') : '') + ': địa chỉ, số điện thoại, giờ mở cửa và chỉ đường. Mua gạo ST25, Nàng Hoa 9, Tím Than chính hãng gần bạn.'
      : 'Hệ thống đại lý gạo Việt Cam đang mở rộng. Liên hệ hotline để mua gạo chính hãng hoặc đăng ký trở thành đại lý Việt Cam.',
    160,
  );
  const crumbs = [{ name: 'Trang chủ', path: '/' }, { name: 'Đại lý', path: '/dai-ly' }];
  const esc = escapeHtml;
  const body =
    crumbsHtml(crumbs) +
    '<h1>Hệ thống đại lý Việt Cam</h1>' +
    '<p>Mua gạo Việt Cam chính hãng tại đại lý gần bạn hoặc đặt hàng trực tuyến, giao 2–4 ngày toàn quốc.</p>' +
    (dealers.length
      ? provinces.map((prov) => '<section><h2>Đại lý tại ' + esc(prov) + '</h2>' +
          dealers.filter((d) => d.province === prov).map((d) =>
            '<article id="' + esc(d.slug) + '"><h3>' + esc(d.name) + '</h3>' +
            '<p>' + esc([d.address, d.district, d.province].filter(Boolean).join(', ')) + '</p>' +
            (d.phone ? '<p>Điện thoại: <a href="tel:' + esc(d.phone.replace(/[^0-9+]/g, '')) + '">' + esc(d.phone) + '</a></p>' : '') +
            (d.hours ? '<p>Giờ mở cửa: ' + esc(d.hours) + '</p>' : '') +
            (d.intro ? '<p>' + esc(d.intro) + '</p>' : '') + '</article>').join('') + '</section>').join('') +
        dealers.filter((d) => !d.province).map((d) => '<article id="' + esc(d.slug) + '"><h3>' + esc(d.name) + '</h3><p>' + esc(d.address) + '</p></article>').join('')
      : '<p>Việt Cam đang mở rộng hệ thống đại lý. Gọi hotline ' + esc(BRAND_DATA.hotline) + ' để được hỗ trợ.</p>') +
    '<h2>Trở thành đại lý Việt Cam</h2><p><a href="/dang-ky-dai-ly">Gửi hồ sơ đăng ký đại lý, nhà phân phối trực tuyến</a> hoặc gọi hotline ' + esc(BRAND_DATA.hotline) + '.</p>';
  return htmlResponse(render(template, {
    title: DEALERS_TITLE + ' | Việt Cam',
    description,
    canonical,
    image: absolute(origin, '/images/dai-ly-he-thong.jpg'),
    extraHead: [
      jsonLd(breadcrumb(origin, crumbs)),
      jsonLd({
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: DEALERS_TITLE,
        url: canonical,
        description,
        mainEntity: {
          '@type': 'ItemList',
          numberOfItems: dealers.length,
          itemListElement: dealers.map((d, i) => ({ '@type': 'ListItem', position: i + 1, item: dealerLd(origin, d) })),
        },
      }),
    ].join('\n  '),
    body,
  }), 200, 120);
}

// ------------------------------------------------------------------ trang Đăng ký đối tác /dang-ky-dai-ly
const PARTNER_TITLE = 'Đăng ký đại lý, nhà phân phối gạo Việt Cam';
const PARTNER_TYPES_SEO = [
  ['Khách mua sỉ', 'Bếp ăn, nhà hàng, cửa hàng mua số lượng lớn để sử dụng hoặc bán lẻ.'],
  ['Đại lý', 'Điểm bán gạo Việt Cam tại địa phương, có thể được giới thiệu trên trang Đại lý.'],
  ['Nhà phân phối', 'Phân phối gạo Việt Cam tới nhiều điểm bán trong khu vực.'],
];
const PARTNER_STEPS_SEO = [
  ['Đăng nhập tài khoản', 'Hồ sơ được gắn với tài khoản Việt Cam của bạn để theo dõi kết quả.'],
  ['Gửi hồ sơ', 'Điền thông tin cửa hàng, khu vực kinh doanh và nhu cầu nhập hàng.'],
  ['Việt Cam liên hệ', 'Bộ phận kinh doanh xem xét hồ sơ và liên hệ để trao đổi chính sách hợp tác.'],
  ['Nhận kết quả', 'Kết quả duyệt hiển thị ngay trong tài khoản.'],
];

function partnerPage(origin, template) {
  const canonical = origin + '/dang-ky-dai-ly';
  const description = 'Đăng ký trở thành khách mua sỉ, đại lý hoặc nhà phân phối gạo Việt Cam (ST25, Nàng Hoa 9, Tím Than). Gửi hồ sơ trực tuyến, Việt Cam liên hệ trao đổi chính sách hợp tác.';
  const crumbs = [{ name: 'Trang chủ', path: '/' }, { name: 'Đại lý', path: '/dai-ly' }, { name: 'Đăng ký hợp tác', path: '/dang-ky-dai-ly' }];
  const esc = escapeHtml;
  const body =
    crumbsHtml(crumbs) +
    '<h1>' + esc(PARTNER_TITLE) + '</h1>' +
    '<p>Dành cho cửa hàng, bếp ăn, đại lý và nhà phân phối muốn kinh doanh gạo Việt Cam. Gửi hồ sơ trực tuyến — Việt Cam xem xét và liên hệ trao đổi chính sách hợp tác.</p>' +
    '<section><h2>Ba hình thức hợp tác</h2>' + PARTNER_TYPES_SEO.map(([t, d]) => '<h3>' + esc(t) + '</h3><p>' + esc(d) + '</p>').join('') + '</section>' +
    '<section><h2>Quy trình đăng ký</h2><ol>' + PARTNER_STEPS_SEO.map(([t, d]) => '<li><strong>' + esc(t) + '</strong>: ' + esc(d) + '</li>').join('') + '</ol></section>' +
    '<p>Cần tư vấn? Gọi hotline ' + esc(BRAND_DATA.hotline) + ' hoặc xem <a href="/dai-ly">hệ thống đại lý hiện có</a>.</p>';
  return htmlResponse(render(template, {
    title: PARTNER_TITLE + ' | Việt Cam',
    description: truncate(description, 160),
    canonical,
    image: absolute(origin, '/images/dai-ly-dang-ky.jpg'),
    extraHead: [
      jsonLd(breadcrumb(origin, crumbs)),
      jsonLd({
        '@context': 'https://schema.org',
        '@type': 'HowTo',
        name: 'Cách đăng ký đại lý, nhà phân phối gạo Việt Cam',
        description,
        step: PARTNER_STEPS_SEO.map(([t, d], i) => ({ '@type': 'HowToStep', position: i + 1, name: t, text: d, url: canonical })),
      }),
    ].join('\n  '),
    body,
  }), 200, 600);
}

// ------------------------------------------------------------------ trang Yêu cầu báo giá /yeu-cau-bao-gia
const QUOTE_TITLE = 'Giá sỉ lúa gạo, yêu cầu báo giá số lượng lớn';
const QUOTE_STEPS_SEO = [
  ['Chọn sản phẩm và số lượng', 'Chọn các loại gạo Việt Cam cần mua và số túi dự kiến.'],
  ['Nhập địa điểm giao hàng', 'Cho biết nơi nhận hàng, ngày cần hàng và yêu cầu riêng.'],
  ['Việt Cam lập báo giá', 'Bộ phận kinh doanh gửi báo giá gồm đơn giá, chiết khấu, phí vận chuyển và thời hạn hiệu lực.'],
  ['Xác nhận và đặt hàng', 'Đồng ý báo giá ngay trong tài khoản, đơn hàng được tạo theo đúng báo giá.'],
];

async function quoteRequestPage(env, origin, template) {
  const table = await loadStock(env);
  const priceGroups = wholesaleGroups(table);
  const canonical = origin + '/yeu-cau-bao-gia';
  const description = 'Bảng giá sỉ lúa, gạo Việt Cam theo kg: Đài Thơm 8, Hương Lài, 5451, nếp, tấm. Gửi yêu cầu báo giá số lượng lớn và đặt hàng ngay trong tài khoản.';
  const crumbs = [{ name: 'Trang chủ', path: '/' }, { name: 'Yêu cầu báo giá', path: '/yeu-cau-bao-gia' }];
  const esc = escapeHtml;
  const body =
    crumbsHtml(crumbs) +
    '<h1>' + esc(QUOTE_TITLE) + '</h1>' +
    '<p>Dành cho bếp ăn, nhà hàng, khách sạn, cửa hàng và doanh nghiệp cần mua gạo Việt Cam số lượng lớn. Gửi yêu cầu trực tuyến, bộ phận kinh doanh lập báo giá và gửi lại trong tài khoản của bạn.</p>' +
    (priceGroups.length
      ? '<section><h2>Bảng giá sỉ lúa, gạo</h2><p>Áp dụng từ ' + esc(wholesaleDate(table.date)) + '. ' + (totalTons(table.items) ? 'Tổng tồn kho ' + tonsText(totalTons(table.items)) + ' tấn. ' : '') + 'Đặt mua sỉ online theo tấn, tối thiểu ' + esc(tonsText(table.minTons)) + ' tấn mỗi loại. Giá chưa gồm phí vận chuyển.</p>' +
        priceGroups.map((g) => '<h3>' + esc(g.label) + '</h3><table><thead><tr><th>Loại hàng</th><th>Số lượng (tấn)</th><th>Giá sỉ 1 kg</th><th>Giá sỉ 1 tấn</th></tr></thead><tbody>' + g.items.map((item) =>
          '<tr><td>' + (item.productId ? '<a href="/san-pham/' + encodeURIComponent(item.productId) + '">' + esc(item.name) + '</a>' : esc(item.name)) + '</td><td>' + tonsText(item.tons) + '</td><td>' + item.price.toLocaleString('vi-VN') + '₫</td><td>' + (item.price * KG_PER_TON).toLocaleString('vi-VN') + '₫</td></tr>').join('') + '</tbody></table>').join('') + '</section>'
      : '') +
    '<section><h2>Quy trình nhận báo giá</h2><ol>' + QUOTE_STEPS_SEO.map(([t, d]) => '<li><strong>' + esc(t) + '</strong>: ' + esc(d) + '</li>').join('') + '</ol></section>' +
    '<section><h2>Báo giá gồm những gì?</h2><p>Danh sách sản phẩm, số lượng, đơn giá, chiết khấu, phí vận chuyển, tổng tiền và thời hạn hiệu lực của báo giá.</p></section>' +
    '<p>Muốn nhận giá sỉ thường xuyên? <a href="/dang-ky-dai-ly">Đăng ký khách mua sỉ, đại lý, nhà phân phối</a> hoặc gọi hotline ' + esc(BRAND_DATA.hotline) + '.</p>';
  return htmlResponse(render(template, {
    title: QUOTE_TITLE + ' | Việt Cam',
    description: truncate(description, 160),
    canonical,
    image: absolute(origin, '/images/banner-bao-gia.jpg'),
    extraHead: [
      jsonLd(breadcrumb(origin, crumbs)),
      jsonLd({
        '@context': 'https://schema.org',
        '@type': 'HowTo',
        name: 'Cách nhận báo giá gạo Việt Cam số lượng lớn',
        description,
        step: QUOTE_STEPS_SEO.map(([t, d], i) => ({ '@type': 'HowToStep', position: i + 1, name: t, text: d, url: canonical })),
      }),
    ].join('\n  '),
    body,
  }), 200, 600);
}

// ------------------------------------------------------------------ trang Đăng ký mua hàng công nợ /dang-ky-cong-no
const CREDIT_TITLE = 'Đăng ký mua hàng công nợ';
const CREDIT_STEPS_SEO = [
  ['Gửi hồ sơ trực tuyến', 'Điền thông tin doanh nghiệp, nhu cầu mua hàng và đính kèm tài liệu liên quan.'],
  ['Việt Cam tiếp nhận', 'Hệ thống tạo mã hồ sơ; bộ phận phụ trách tiếp nhận và xem xét.'],
  ['Xem xét, bổ sung nếu cần', 'Việt Cam có thể đề nghị bổ sung thông tin hoặc tài liệu ngay trong tài khoản.'],
  ['Nhận kết quả', 'Kết quả, hạn mức và thời hạn thanh toán được duyệt hiển thị trong tài khoản của bạn.'],
];

function creditPage(origin, template) {
  const canonical = origin + '/dang-ky-cong-no';
  const description = 'Đăng ký mua gạo Việt Cam theo hình thức công nợ dành cho khách sỉ, đại lý, nhà phân phối và doanh nghiệp. Gửi hồ sơ trực tuyến, theo dõi kết quả xét duyệt trong tài khoản.';
  const crumbs = [{ name: 'Trang chủ', path: '/' }, { name: 'Đại lý', path: '/dai-ly' }, { name: CREDIT_TITLE, path: '/dang-ky-cong-no' }];
  const esc = escapeHtml;
  const body =
    crumbsHtml(crumbs) +
    '<h1>' + esc(CREDIT_TITLE) + '</h1>' +
    '<p>Gửi hồ sơ đăng ký mua gạo Việt Cam theo hình thức công nợ. Việt Cam xét duyệt theo quy trình nội bộ và thông báo kết quả, hạn mức, thời hạn thanh toán ngay trong tài khoản của bạn.</p>' +
    '<section><h2>Đối tượng đăng ký</h2><ul><li>Khách hàng sỉ: bếp ăn, nhà hàng, cửa hàng nhập gạo thường xuyên</li><li>Đại lý</li><li>Nhà phân phối</li><li>Doanh nghiệp, hộ kinh doanh có nhu cầu mua định kỳ</li></ul></section>' +
    '<section><h2>Quy trình xét duyệt</h2><ol>' + CREDIT_STEPS_SEO.map(([t, d]) => '<li><strong>' + esc(t) + '</strong>: ' + esc(d) + '</li>').join('') + '</ol></section>' +
    '<section><h2>Tài liệu đính kèm</h2><p>Nhận tệp PDF, JPG, PNG, tối đa 10MB mỗi tệp và 5 tệp mỗi hồ sơ. Tài liệu được lưu riêng tư, chỉ người có thẩm quyền của Việt Cam được xem.</p></section>' +
    '<p>Muốn trở thành đại lý? <a href="/dang-ky-dai-ly">Đăng ký đại lý, nhà phân phối</a> hoặc gọi hotline ' + esc(BRAND_DATA.hotline) + '.</p>';
  return htmlResponse(render(template, {
    title: CREDIT_TITLE + ' | Việt Cam',
    description: truncate(description, 160),
    canonical,
    image: absolute(origin, '/images/banner-cong-no.jpg'),
    extraHead: [
      jsonLd(breadcrumb(origin, crumbs)),
      jsonLd({
        '@context': 'https://schema.org',
        '@type': 'HowTo',
        name: 'Cách đăng ký mua gạo Việt Cam theo hình thức công nợ',
        description,
        step: CREDIT_STEPS_SEO.map(([t, d], i) => ({ '@type': 'HowToStep', position: i + 1, name: t, text: d, url: canonical })),
      }),
    ].join('\n  '),
    body,
  }), 200, 600);
}

// ------------------------------------------------------------------ poster chương trình /bao-hiem
// Nội dung đọc từ chương trình đang chạy (cùng nguồn với poster React), không ghi cứng quyền lợi.
function insuranceDuration(days) {
  if (days >= 28 && days <= 31) return '01 tháng';
  if (days > 0 && days % 30 === 0) return String(days / 30).padStart(2, '0') + ' tháng';
  return days + ' ngày';
}

async function insurancePosterPage(env, origin, template) {
  const program = await loadPublicProgram(env);
  const canonical = origin + '/bao-hiem';
  const esc = escapeHtml;
  const title = 'Mua gạo Việt Cam tặng bảo hiểm';
  if (!program) {
    return htmlResponse(render(template, {
      title: title + ' | Việt Cam',
      description: 'Chương trình mua gạo Việt Cam tặng bảo hiểm hiện đang tạm dừng. Vui lòng quay lại sau.',
      canonical,
      body: '<h1>' + esc(title) + '</h1><p>Chương trình hiện đang tạm dừng. Xem <a href="/the-le-bao-hiem">thể lệ chương trình</a>.</p>',
    }), 200, 300);
  }
  const vnd = (n) => Math.round(Number(n) || 0).toLocaleString('vi-VN');
  const duration = program.durationDays ? insuranceDuration(program.durationDays) : '';
  const description = truncate((program.minOrderKg ? 'Mua từ ' + program.minOrderKg + 'kg gạo Việt Cam (tím than: 1 túi 2kg)' : 'Mua gạo Việt Cam') + ' nhận quyền lợi bảo hiểm' + (duration ? ' trong ' + duration : '') + '. '
    + program.benefits.map((b) => (b.note || b.title) + ' lên đến ' + vnd(b.amount) + ' đồng').join('; ') + '. Kích hoạt trực tuyến bằng CCCD.', 160);
  const crumbs = [{ name: 'Trang chủ', path: '/' }, { name: title, path: '/bao-hiem' }];
  const body =
    crumbsHtml(crumbs) +
    '<h1>' + esc(title) + '</h1>' +
    '<p>' + esc(program.name) + '. ' + esc(ruleText(program.minOrderKg, program.minBagKg)) + '</p>' +
    '<section><h2>Quyền lợi bảo hiểm</h2><ul>' + program.benefits.map((b) =>
      '<li><strong>' + esc(b.title) + '</strong>' + (b.note ? ' – ' + esc(b.note) : '') + ': lên đến ' + vnd(b.amount) + ' đồng</li>').join('') + '</ul></section>' +
    (program.qualityItems.length ? '<section><h2>' + esc(program.qualityTitle || 'Bảo hiểm chất lượng gạo') + '</h2><ul>'
      + program.qualityItems.map((i) => '<li>' + esc(i) + '</li>').join('') + '</ul></section>' : '') +
    ((program.bags || []).length ? '<section><h2>Sản phẩm áp dụng</h2><ul>' + program.bags.map((b) =>
      '<li><a href="' + esc(b.href) + '">' + esc(b.name) + ' – túi ' + esc(String(b.kg)) + 'kg</a></li>').join('') + '</ul></section>' : '') +
    (program.terms ? '<section><h2>Điều kiện chương trình</h2><p>' + esc(program.terms) + '</p></section>' : '') +
    '<p><a href="/kich-hoat">Kích hoạt bảo hiểm</a> · <a href="/the-le-bao-hiem">Xem thể lệ đầy đủ</a> · Hotline ' + esc(BRAND_DATA.hotline) + '</p>';
  const firstImage = (program.bags || [])[0];
  return htmlResponse(render(template, {
    title: title + ' | Việt Cam',
    description,
    canonical,
    image: absolute(origin, firstImage ? firstImage.image : '/images/logo.png'),
    extraHead: jsonLd(breadcrumb(origin, crumbs)),
    body,
  }), 200, 300);
}

/** Xuất cho test: dựng trang từ template tuỳ ý. */
export const _internal = { render };

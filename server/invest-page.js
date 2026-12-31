// Website Việt Cam Đầu Tư — chọn trang theo tên miền và dựng sẵn thẻ SEO + nội dung chính cho Google / Zalo / Facebook.
//
//   www.vietcam360.vn/…   website đầu tư, gốc là "/". Đường dẫn của web gạo cũ (QR bảo hiểm, sản phẩm, bài viết,
//                         ?ref=, /admin) được chuyển sang www.vtvvietcam.vn. /api/* giữ nguyên (webhook SePay gọi vào đây).
//   www.vtvvietcam.vn     web bán gạo; /dau-tu chuyển sang www.vietcam360.vn
//   localhost, bản preview: website đầu tư mở tại /dau-tu
//
// Giao diện: invest.html + src/invest/. Lỗi database → vẫn trả khung trang, React tự tải và báo lỗi.

import { escapeHtml, truncate } from './lib/html.js';
import { listPublic } from './lib/invest.js';

const PREFIX = '/dau-tu';
const INVEST_ORIGIN = 'https://www.vietcam360.vn';
const SHOP_ORIGIN = 'https://www.vtvvietcam.vn';
const TITLE = 'Việt Cam Đầu Tư — Dự án và cơ hội hợp tác';
const DESCRIPTION = 'Các dự án Việt Cam đang triển khai và đã thực hiện, đối tác đồng hành và cách trao đổi hợp tác đầu tư cùng Việt Cam.';

/** Các trang của website (khớp PAGES trong src/invest/app.tsx): đường dẫn → [tên trang, mô tả]. */
const PAGES = {
  '/': ['', DESCRIPTION],
  '/du-an': ['Dự án', 'Các dự án Việt Cam đang làm, đã hoàn thành và đang mời hợp tác.'],
  '/linh-vuc': ['Lĩnh vực hoạt động', 'Nông nghiệp; bất động sản, công nghiệp; thương mại, xuất nhập khẩu: ba lĩnh vực của Việt Cam.'],
  '/linh-vuc/nong-nghiep': ['Nông nghiệp', 'Chuỗi lúa gạo Việt Cam: vùng nguyên liệu, nhà máy Công Thành Út Hạnh, kiểm nghiệm và các dòng gạo.'],
  '/linh-vuc/cong-nghiep': ['Bất động sản, công nghiệp', 'Phát triển khu công nghiệp và nhà máy, cách Việt Cam công bố thông tin từng dự án.'],
  '/linh-vuc/thuong-mai': ['Thương mại, xuất nhập khẩu', 'Phân phối gạo trong nước, xuất khẩu và hợp tác thương mại cùng Việt Cam.'],
  '/tin-tuc': ['Tin tức', 'Tin hoạt động, hợp tác và dự án của Việt Cam.'],
  '/doi-tac': ['Đối tác', 'Các đơn vị đồng hành cùng Việt Cam và giấy xác nhận của từng đối tác.'],
  '/gioi-thieu': ['Giới thiệu', 'Lĩnh vực hoạt động, chuỗi lúa gạo và thông tin pháp nhân của Việt Cam.'],
  '/giay-to': ['Giấy tờ', 'Giấy phép, xác nhận của đối tác và kết quả kiểm nghiệm của Việt Cam, đăng nguyên bản scan.'],
  '/hop-tac': ['Hợp tác đầu tư', 'Bốn bước hợp tác đầu tư với Việt Cam, từ để lại thông tin đến ký hợp đồng.'],
  '/tim-kiem': ['Tìm kiếm', 'Tìm dự án, đối tác, giấy tờ và tin tức trên website Việt Cam Đầu Tư.'],
  '/lien-he': ['Liên hệ đầu tư', 'Để lại thông tin hoặc gọi trực tiếp để trao đổi đầu tư với Việt Cam.'],
};

export const isInvestHost = (hostname) => /^(www\.)?vietcam360\.vn$/i.test(hostname);
const isShopHost = (hostname) => /^(www\.)?vtvvietcam\.vn$/i.test(hostname);

/** Chuyển sang tên miền kia, giữ ?query của khách. "path" và "host" là tham số Vercel tự gắn khi rewrite → bỏ. Chỉ nhớ 1 giờ để còn đổi lại được. */
function moveTo(origin, path, url, status = 301) {
  const params = new URLSearchParams(url.search);
  params.delete('path');
  params.delete('host');
  const query = params.toString();
  return new Response(null, { status, headers: { Location: origin + path + (query ? '?' + query : ''), 'Cache-Control': status === 301 ? 'public, max-age=3600' : 'no-store' } });
}

export function isInvestPath(url) {
  if (isInvestHost(url.hostname)) return !url.pathname.startsWith('/api') && !/^\/(assets|styles|vendor|fonts|images|files)\/|\.(ico|png|webmanifest)$/.test(url.pathname);
  return url.pathname === PREFIX || url.pathname.startsWith(PREFIX + '/');
}

let cached = null;
let cachedAt = 0;
async function template(url) {
  try {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const file = path.join(process.cwd(), 'dist', 'invest.html');
    const mtime = fs.statSync(file).mtimeMs;
    if (!cached || mtime !== cachedAt) { cached = fs.readFileSync(file, 'utf8'); cachedAt = mtime; }
    return cached;
  } catch (_) { /* gói function không kèm file → lấy từ CDN */ }
  if (cached) return cached;
  const response = await fetch(new URL('/invest.html', url));
  if (!response.ok) throw new Error('Không tải được invest.html (' + response.status + ')');
  cached = await response.text();
  return cached;
}

/** Nội dung chính của từng trang dạng HTML đơn giản, cho máy tìm kiếm đọc trước khi React chạy. */
function pageBody(path, data, base) {
  const link = (href, text) => '<a href="' + base + href + '">' + escapeHtml(text) + '</a>';
  const item = (title, text) => '<h2>' + title + '</h2><p>' + escapeHtml(text || '') + '</p>';
  let html = '';
  if (data && (path === '/' || path === '/du-an')) html = data.projects.map((p) => item(link('/du-an/' + p.slug, p.title), p.summary)).join('');
  if (data && path === '/tin-tuc') html = data.news.map((n) => item(link('/tin-tuc/' + n.slug, n.title), n.summary)).join('');
  if (data && path === '/doi-tac') html = data.partners.map((p) => item(escapeHtml(p.name), p.role)).join('');
  if (data && path === '/giay-to') html = data.docs.map((d) => item(escapeHtml(d.title), [d.kind, d.issuer].filter(Boolean).join(', '))).join('');
  return html + '<ul>' + Object.entries(PAGES).filter(([href]) => href !== path && href !== '/').map(([href, [name]]) => '<li>' + link(href, name) + '</li>').join('') + '</ul>';
}

export async function handleInvestPage(request, env, url, ready) {
  const onHost = isInvestHost(url.hostname);
  const base = onHost ? '' : PREFIX;
  const origin = onHost ? INVEST_ORIGIN : url.origin;
  const path = (onHost ? url.pathname : url.pathname.slice(PREFIX.length)).replace(/\/+$/, '') || '/';
  if (isShopHost(url.hostname)) return moveTo(INVEST_ORIGIN, path, url);
  if (onHost) {
    if (path === PREFIX || path.startsWith(PREFIX + '/')) return moveTo(INVEST_ORIGIN, path.slice(PREFIX.length) || '/', url);
    if (path === '/admin' || path.startsWith('/admin/')) return moveTo(SHOP_ORIGIN, path, url, 302);
    const own = Object.hasOwn(PAGES, path) || path === '/robots.txt' || path === '/sitemap.xml' || /^\/(du-an|linh-vuc|tin-tuc)\//.test(path);
    // Link giới thiệu cũ của cộng tác viên: vietcam360.vn/?ref=MÃ
    if (!own || (path === '/' && url.searchParams.has('ref'))) return moveTo(SHOP_ORIGIN, path, url);
  }
  const html = await template(url);

  let data = null;
  try { await ready(); data = await listPublic(env); } catch (error) { console.error('[invest] ' + String((error && error.message) || error)); }

  if (onHost && path === '/robots.txt') {
    return new Response('User-agent: *\nAllow: /\nAllow: /api/media/\nDisallow: /api/\n\nSitemap: ' + origin + '/sitemap.xml\n', { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  }
  if (onHost && path === '/sitemap.xml') {
    if (!data) return new Response('Tạm gián đoạn', { status: 503, headers: { 'Retry-After': '60' } });
    const urls = [...Object.keys(PAGES).filter((p) => p !== '/tim-kiem'), ...data.projects.map((p) => '/du-an/' + p.slug), ...data.news.map((n) => '/tin-tuc/' + n.slug)].map((p) => '<url><loc>' + escapeHtml(origin + p) + '</loc></url>').join('');
    return new Response('<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' + urls + '</urlset>', { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
  }

  const slug = (path.match(/^\/du-an\/([a-z0-9-]+)$/) || [])[1];
  const project = slug && data ? data.projects.find((p) => p.slug === slug) : null;
  const newsSlug = (path.match(/^\/tin-tuc\/([a-z0-9-]+)$/) || [])[1];
  const post = newsSlug && data ? data.news.find((n) => n.slug === newsSlug) : null;
  const item = project || post;
  // Bài viết không có bên đầu tư → bài cũ của web gạo.
  if (onHost && data && newsSlug && !post) return moveTo(SHOP_ORIGIN, path, url);
  const page = Object.hasOwn(PAGES, path) ? PAGES[path] : null;
  const missing = !page && data && !item;
  const title = item ? item.title + ' — Việt Cam Đầu Tư' : page && page[0] ? page[0] + ' — Việt Cam Đầu Tư' : TITLE;
  const description = item && item.summary ? truncate(item.summary, 160) : page ? page[1] : DESCRIPTION;
  const image = origin + ((item && item.cover) || '/images/dau-tu/tphcm.jpg');
  const head = [
    '<title>' + escapeHtml(title) + '</title>',
    '<meta name="description" content="' + escapeHtml(description) + '" />',
    missing || path === '/tim-kiem' ? '<meta name="robots" content="noindex" />' : '<link rel="canonical" href="' + escapeHtml(origin + base + (path === '/' && base ? '' : path)) + '" />',
    '<meta property="og:type" content="website" />',
    '<meta property="og:title" content="' + escapeHtml(title) + '" />',
    '<meta property="og:description" content="' + escapeHtml(description) + '" />',
    '<meta property="og:image" content="' + escapeHtml(image) + '" />',
  ].join('\n  ');
  const body = item
    ? '<h1>' + escapeHtml(item.title) + '</h1><p>' + escapeHtml(item.summary) + '</p>' + item.body.split('\n').filter(Boolean).map((l) => (l.startsWith('## ') ? '<h2>' + escapeHtml(l.slice(3)) + '</h2>' : '<p>' + escapeHtml(l) + '</p>')).join('')
    : missing ? '<h1>Không tìm thấy trang</h1>' : '<h1>' + escapeHtml((page && page[0]) || 'Việt Cam Đầu Tư') + '</h1><p>' + escapeHtml(description) + '</p>' + pageBody(path, data, base);
  // Thay bằng hàm: nội dung có "$&" không bị hiểu là mẫu thay thế.
  const output = html.replace(/<!--seo-->[\s\S]*?<!--\/seo-->/, () => head).replace(/<!--ssr-->[\s\S]*?<!--\/ssr-->/, () => '<div class="iv-ssr">' + body + '</div>');
  return new Response(output, {
    status: missing ? 404 : 200,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': data && !missing ? 'public, max-age=0, s-maxage=60, stale-while-revalidate=600' : 'no-store' },
  });
}

// Tiện ích HTML phía server cho hệ thống bài viết:
//  - sanitizeHtml: làm sạch nội dung bài viết theo DANH SÁCH CHO PHÉP (thẻ + thuộc tính), dựng lại
//    HTML từ đầu thay vì "xoá chỗ nguy hiểm" → script, onerror=, javascript:, style… đều không lọt.
//  - slugify: tiêu đề tiếng Việt → đường dẫn (bỏ dấu, đ → d).
//  - textOf / readingMinutes / headingsOf: phục vụ SEO (mô tả tự sinh, thời gian đọc, mục lục).

const ALLOWED = {
  p: [], br: [], hr: [],
  h2: ['id'], h3: ['id'], h4: ['id'],
  strong: [], b: [], em: [], i: [], u: [], s: [], mark: [], sub: [], sup: [], small: [],
  a: ['href', 'title', 'target', 'rel'],
  ul: [], ol: [], li: [],
  blockquote: [], cite: [], q: [], code: [], pre: [],
  figure: [], figcaption: [],
  img: ['src', 'alt', 'width', 'height', 'loading', 'title'],
  table: [], thead: [], tbody: [], tr: [], th: ['colspan', 'rowspan', 'scope'], td: ['colspan', 'rowspan'],
};
const VOID = new Set(['br', 'hr', 'img']);
/** Thẻ đổi tên khi làm sạch: H1 trong thân bài → H2 (trang chỉ có một H1 là tiêu đề). */
const RENAME = { h1: 'h2', h5: 'h4', h6: 'h4', div: 'p' };
/** Bỏ cả thẻ lẫn toàn bộ nội dung bên trong. */
const DROP_WITH_CONTENT = /<(script|style|iframe|object|embed|noscript|template|svg|math|form|textarea|select|button)\b[\s\S]*?<\/\1\s*>/gi;

const SAFE_HREF = /^(https?:\/\/|mailto:|tel:|#|\/(?![\/\\]))/i;
const SAFE_SRC = /^(https:\/\/|http:\/\/|\/(?![\/\\]))/i;

export function escapeHtml(value) {
  return String(value === null || value === undefined ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Giữ thực thể HTML hợp lệ (&amp; &#39; …), escape mọi & lẻ và dấu < > còn sót. */
function cleanText(text) {
  return text.replace(/&(?!(#\d{1,7}|#x[0-9a-f]{1,6}|[a-z][a-z0-9]{1,31});)/gi, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function parseAttrs(raw) {
  const attrs = {};
  const re = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let m;
  while ((m = re.exec(raw))) {
    const name = m[1].toLowerCase();
    if (name in attrs) continue;
    attrs[name] = m[2] !== undefined ? m[2] : m[3] !== undefined ? m[3] : m[4] !== undefined ? m[4] : '';
  }
  return attrs;
}

function decodeEntities(value) {
  return value
    .replace(/&#x([0-9a-f]+);?/gi, (_, h) => String.fromCodePoint(parseInt(h, 16) || 32))
    .replace(/&#(\d+);?/g, (_, d) => String.fromCodePoint(Number(d) || 32))
    .replace(/&quot;/g, '"').replace(/&apos;|&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}

function buildTag(tag, raw) {
  const allowed = ALLOWED[tag];
  const attrs = parseAttrs(raw);
  const out = [];
  for (const name of allowed) {
    if (!(name in attrs)) continue;
    // Giải mã thực thể trước khi kiểm tra giao thức: "jav&#x61;script:" không qua được.
    let value = decodeEntities(attrs[name]).replace(/[\u0000-\u001f\u007f]/g, '').trim();
    if (name === 'href') {
      if (!SAFE_HREF.test(value)) continue;
    } else if (name === 'src') {
      if (!SAFE_SRC.test(value)) continue;
    } else if (name === 'target') {
      if (value !== '_blank') continue;
    } else if (name === 'rel') {
      value = value.split(/\s+/).filter((r) => ['nofollow', 'noopener', 'noreferrer', 'sponsored', 'ugc'].includes(r)).join(' ');
      if (!value) continue;
    } else if (['width', 'height', 'colspan', 'rowspan'].includes(name)) {
      if (!/^\d{1,4}$/.test(value)) continue;
    } else if (name === 'id') {
      value = value.replace(/[^a-z0-9-]/gi, '').slice(0, 80);
      if (!value) continue;
    } else if (name === 'loading') {
      if (value !== 'lazy' && value !== 'eager') continue;
    } else if (name === 'scope') {
      if (!['row', 'col'].includes(value)) continue;
    }
    out.push(name + '="' + escapeHtml(value.slice(0, 2000)) + '"');
  }
  if (tag === 'a' && /target="_blank"/.test(out.join(' ')) && !out.some((a) => a.startsWith('rel='))) {
    out.push('rel="noopener noreferrer"');
  }
  if (tag === 'img' && !out.some((a) => a.startsWith('src='))) return '';
  // Link mất href (vd javascript: bị gỡ) → bỏ thẻ, giữ chữ, để không hiện như link hỏng
  if (tag === 'a' && !out.some((a) => a.startsWith('href='))) return '';
  if (tag === 'img' && !out.some((a) => a.startsWith('loading='))) out.push('loading="lazy"');
  return '<' + tag + (out.length ? ' ' + out.join(' ') : '') + '>';
}

/** Làm sạch HTML bài viết. Giới hạn 400 KB. */
export function sanitizeHtml(input) {
  let html = String(input || '').slice(0, 400000);
  html = html.replace(/<!--[\s\S]*?-->/g, '').replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, '');
  let previous;
  do {
    previous = html;
    html = html.replace(DROP_WITH_CONTENT, '');
  } while (html !== previous);

  const out = [];
  const stack = [];
  // Như trình duyệt: tên thẻ phải dính liền sau "<" (hoặc "</") — "a < b" là chữ, không phải thẻ.
  const re = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)((?:[^>"']|"[^"]*"|'[^']*')*)>|([^<]+)|(<)/g;
  let m;
  while ((m = re.exec(html))) {
    if (m[4] !== undefined) { out.push(cleanText(m[4])); continue; }
    if (m[5] !== undefined) { out.push('&lt;'); continue; }
    const closing = m[1] === '/';
    let tag = m[2].toLowerCase();
    tag = RENAME[tag] || tag;
    if (!ALLOWED[tag]) continue; // thẻ lạ (span, font, section…): bỏ thẻ, giữ chữ bên trong
    if (closing) {
      if (VOID.has(tag)) continue;
      const index = stack.lastIndexOf(tag);
      if (index === -1) continue;
      while (stack.length > index) out.push('</' + stack.pop() + '>');
      continue;
    }
    // <li>/<p> mở mới khi thẻ cùng loại chưa đóng → tự đóng thẻ trước (giống trình duyệt)
    if ((tag === 'li' || tag === 'p') && stack[stack.length - 1] === tag) out.push('</' + stack.pop() + '>');
    const built = buildTag(tag, m[3] || '');
    if (!built) continue;
    out.push(built);
    if (!VOID.has(tag)) stack.push(tag);
  }
  while (stack.length) out.push('</' + stack.pop() + '>');
  // Bỏ đoạn rỗng do trình soạn thảo sinh ra (<p></p>, <p><br></p>)
  return out.join('').replace(/<p>(\s|&nbsp;|<br>)*<\/p>/g, '').trim();
}

/** Thêm id cho H2/H3 (neo mục lục) và trả về danh sách mục. */
export function withHeadingIds(html) {
  const used = new Set();
  const headings = [];
  const body = String(html || '').replace(/<(h2|h3)(\s[^>]*)?>([\s\S]*?)<\/\1>/g, (all, tag, attrs, inner) => {
    const text = textOf(inner);
    if (!text) return all;
    let id = slugify(text).slice(0, 60) || 'muc';
    let n = 2;
    while (used.has(id)) id = slugify(text).slice(0, 56) + '-' + n++;
    used.add(id);
    headings.push({ level: tag === 'h2' ? 2 : 3, id, text });
    return '<' + tag + ' id="' + id + '">' + inner + '</' + tag + '>';
  });
  return { html: body, headings };
}

export function textOf(html) {
  return decodeEntities(String(html || '').replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
}

/** Đoạn tóm tắt tự sinh: lấy đoạn văn <p> đầu tiên (không lẫn tiêu đề mục / danh sách). */
export function summaryOf(html, max = 180) {
  const match = String(html || '').match(/<p[^>]*>([\s\S]*?)<\/p>/i);
  return truncate(textOf(match ? match[1] : html), max);
}

/** Tốc độ đọc tiếng Việt ~220 từ/phút. */
export function readingMinutes(html) {
  const words = textOf(html).split(' ').filter(Boolean).length;
  return Math.max(1, Math.round(words / 220));
}

export function slugify(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/đ/g, 'd')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 90)
    .replace(/-+$/g, '');
}

/** Cắt chuỗi theo ranh giới từ, thêm "…" khi bị cắt. */
export function truncate(text, max) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  return (space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,.;:–-]+$/, '') + '…';
}

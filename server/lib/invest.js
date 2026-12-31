// Website Việt Cam Đầu Tư — hằng số, kiểm tra dữ liệu, định dạng.
// Dữ liệu ở đây là nội dung CÔNG KHAI, nhập riêng cho website. KHÔNG đọc / liên kết với hồ sơ tài sản nội bộ
// (asset_records, server/lib/assets.js): giá trị đất, tồn kho, giấy tờ không bao giờ tự xuất hiện ra ngoài.

import { cleanText } from './http.js';

export const CATEGORIES = ['industrial', 'factory', 'agri', 'realestate', 'trade', 'other'];
export const PHASES = ['planning', 'active', 'operating', 'done'];
export const INVESTOR_TYPES = ['personal', 'company', 'fund', 'bank', 'other'];
export const DOC_GROUPS = ['license', 'partner', 'quality', 'project', 'other'];
export const LEAD_STATUSES = ['new', 'contacted', 'meeting', 'closed'];

const parseList = (text) => {
  try { const v = JSON.parse(text || '[]'); return Array.isArray(v) ? v : []; } catch (_) { return []; }
};

/** Ảnh: chỉ ảnh đã tải lên hoặc ảnh có sẵn của site. null = không hợp lệ. */
function cleanImage(value) {
  const src = cleanText(value, 300);
  if (!src) return '';
  if (/^\/api\/media\/[a-z]+\/[a-z0-9-]+\.[a-z0-9]+$/i.test(src)) return src;
  return /^\/images\/(?:[\w-]+\/)*[\w-]+\.(jpe?g|png|webp|svg)$/i.test(src) ? src : null;
}

/** Danh sách cặp { label, value }: bỏ dòng trống, dòng thiếu một nửa là lỗi. */
function pairs(raw, max, labelMax, valueMax) {
  const out = [];
  for (const item of Array.isArray(raw) ? raw.slice(0, max) : []) {
    const label = cleanText(item && item.label, labelMax);
    const value = cleanText(item && item.value, valueMax);
    if (!label && !value) continue;
    if (!label || !value) return null;
    out.push({ label, value });
  }
  return out;
}

export function parseProject(body) {
  const progressRaw = body.progress;
  const v = {
    title: cleanText(body.title, 140),
    category: cleanText(body.category, 20),
    phase: cleanText(body.phase, 20),
    location: cleanText(body.location, 200),
    summary: cleanText(body.summary, 320),
    body: cleanText(body.body, 12000),
    cover: cleanImage(body.cover),
    gallery: (Array.isArray(body.gallery) ? body.gallery.slice(0, 12) : []).map(cleanImage).filter((x) => x !== ''),
    facts: pairs(body.facts, 12, 60, 160),
    milestones: pairs(body.milestones, 20, 40, 240),
    progress: progressRaw === null || progressRaw === undefined || progressRaw === '' ? null : Number(progressRaw),
    calling: body.calling ? 1 : 0,
    offer: cleanText(body.offer, 4000),
    published: body.published ? 1 : 0,
  };
  if (v.title.length < 3) return { error: 'Vui lòng nhập tên dự án' };
  if (!CATEGORIES.includes(v.category)) return { error: 'Vui lòng chọn lĩnh vực' };
  if (!PHASES.includes(v.phase)) return { error: 'Vui lòng chọn giai đoạn' };
  if (v.cover === null || v.gallery.includes(null)) return { error: 'Ảnh không hợp lệ, vui lòng tải ảnh từ máy' };
  if (!v.facts) return { error: 'Mỗi dòng thông số cần đủ tên và giá trị' };
  if (!v.milestones) return { error: 'Mỗi mốc tiến độ cần đủ thời gian và nội dung' };
  if (v.progress !== null && !(Number.isInteger(v.progress) && v.progress >= 0 && v.progress <= 100)) return { error: 'Tiến độ phải là số nguyên từ 0 đến 100' };
  if (v.published && v.summary.length < 20) return { error: 'Cần có mô tả ngắn (từ 20 ký tự) trước khi đăng dự án' };
  if (v.published && v.calling && v.offer.length < 20) return { error: 'Dự án đang mời hợp tác cần ghi nội dung mời hợp tác' };
  return { values: v };
}

export function parsePartner(body) {
  const v = {
    name: cleanText(body.name, 120),
    field: cleanText(body.field, 80),
    role: cleanText(body.role, 300),
    logo: cleanImage(body.logo),
    link: cleanText(body.link, 300),
    published: body.published ? 1 : 0,
  };
  if (v.name.length < 2) return { error: 'Vui lòng nhập tên đối tác' };
  if (v.logo === null) return { error: 'Logo không hợp lệ, vui lòng tải ảnh từ máy' };
  if (v.link && !/^(https:\/\/[^\s"'<>]+|\/(?![\/\\])[^\s"'<>]*)$/i.test(v.link)) return { error: 'Link phải bắt đầu bằng https:// hoặc /' };
  return { values: v };
}

export function parseDoc(body) {
  const v = {
    title: cleanText(body.title, 160),
    kind: cleanText(body.kind, 120),
    category: cleanText(body.category, 20),
    issuer: cleanText(body.issuer, 240),
    issued_on: cleanText(body.issuedOn, 10),
    summary: cleanText(body.summary, 600),
    pages: (Array.isArray(body.pages) ? body.pages.slice(0, 20) : []).map(cleanImage).filter((x) => x !== ''),
    partner_id: cleanText(body.partnerId, 80) || null,
    project_id: cleanText(body.projectId, 80) || null,
    published: body.published ? 1 : 0,
  };
  if (v.title.length < 3) return { error: 'Vui lòng nhập tên giấy tờ' };
  if (!DOC_GROUPS.includes(v.category)) return { error: 'Vui lòng chọn nhóm giấy tờ' };
  if (v.issued_on && (!/^\d{4}-\d{2}-\d{2}$/.test(v.issued_on) || Number.isNaN(Date.parse(v.issued_on)))) return { error: 'Ngày cấp không hợp lệ' };
  if (v.pages.includes(null)) return { error: 'Ảnh giấy tờ không hợp lệ, vui lòng tải ảnh từ máy' };
  if (v.published && !v.pages.length) return { error: 'Cần có ít nhất một trang ảnh trước khi đăng' };
  return { values: v };
}

export function parseNews(body) {
  const v = {
    title: cleanText(body.title, 160),
    summary: cleanText(body.summary, 320),
    body: cleanText(body.body, 20000),
    cover: cleanImage(body.cover),
    posted_on: cleanText(body.postedOn, 10),
    published: body.published ? 1 : 0,
  };
  if (v.title.length < 5) return { error: 'Vui lòng nhập tiêu đề bài viết' };
  if (v.cover === null) return { error: 'Ảnh không hợp lệ, vui lòng tải ảnh từ máy' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v.posted_on) || Number.isNaN(Date.parse(v.posted_on))) return { error: 'Vui lòng chọn ngày đăng' };
  if (v.published && (v.summary.length < 20 || v.body.length < 40)) return { error: 'Cần có mô tả ngắn và nội dung trước khi đăng bài' };
  return { values: v };
}

/** Nội dung trang chủ sửa được ở admin. Để trống ô nào thì website dùng nội dung mặc định của ô đó. */
export const SETTING_FIELDS = { headline: 90, intro: 320, about: 1200, phone: 20, email: 160, workHours: 80 };
export function parseSettings(body) {
  const v = {};
  for (const [key, max] of Object.entries(SETTING_FIELDS)) {
    const text = cleanText(body[key], max);
    if (text) v[key] = text;
  }
  if (v.phone && !/^\+?[\d\s.]{9,20}$/.test(v.phone)) return { error: 'Số điện thoại chưa đúng' };
  if (v.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email)) return { error: 'Email chưa đúng' };
  const heroImage = cleanImage(body.heroImage);
  if (heroImage === null) return { error: 'Ảnh đầu trang không hợp lệ' };
  if (heroImage) v.heroImage = heroImage;
  return { values: v };
}
export async function loadSettings(env) {
  const row = await env.DB.prepare("SELECT value FROM invest_settings WHERE key = 'site'").first();
  try { return (row && JSON.parse(row.value)) || {}; } catch (_) { return {}; }
}

export const formatDoc = (r) => ({
  id: r.id, title: r.title, kind: r.kind || '', category: r.category, issuer: r.issuer || '', issuedOn: r.issued_on || '',
  summary: r.summary || '', pages: parseList(r.pages), partnerId: r.partner_id || '', projectId: r.project_id || '',
});

export function formatProject(r) {
  return {
    id: r.id, slug: r.slug, title: r.title, category: r.category, phase: r.phase, location: r.location || '', summary: r.summary || '',
    body: r.body || '', cover: r.cover || '', gallery: parseList(r.gallery), facts: parseList(r.facts), milestones: parseList(r.milestones),
    progress: r.progress === null || r.progress === undefined ? null : Number(r.progress),
    calling: Number(r.calling) === 1, offer: r.offer || '', updatedAt: Number(r.updated_at),
  };
}

export const formatNews = (r) => ({ id: r.id, slug: r.slug, title: r.title, summary: r.summary || '', body: r.body || '', cover: r.cover || '', postedOn: r.posted_on });

export const formatPartner = (r) => ({ id: r.id, name: r.name, field: r.field || '', role: r.role || '', logo: r.logo || '', link: r.link || '' });

export const formatLead = (r) => ({
  id: r.id, name: r.name, phone: r.phone, email: r.email || '', company: r.company || '', investorType: r.investor_type,
  projectId: r.project_id || '', projectTitle: r.project_title || '', message: r.message || '', status: r.status, note: r.note || '',
  createdAt: Number(r.created_at), updatedBy: r.updated_by || '',
});

export async function listPublic(env) {
  const [projects, partners, docs, news, settings] = await Promise.all([
    env.DB.prepare('SELECT * FROM invest_projects WHERE published = 1 ORDER BY sort_order, created_at').all(),
    env.DB.prepare('SELECT * FROM invest_partners WHERE published = 1 ORDER BY sort_order, created_at').all(),
    env.DB.prepare('SELECT * FROM invest_docs WHERE published = 1 ORDER BY sort_order, created_at').all(),
    env.DB.prepare('SELECT * FROM invest_news WHERE published = 1 ORDER BY posted_on DESC, created_at DESC LIMIT 100').all(),
    loadSettings(env),
  ]);
  return { projects: (projects.results || []).map(formatProject), partners: (partners.results || []).map(formatPartner), docs: (docs.results || []).map(formatDoc), news: (news.results || []).map(formatNews), settings };
}

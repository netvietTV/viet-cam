// Danh sách đại lý công khai (/api/dealers) cho trang /dai-ly.
//
// Chỉ đại lý (type = 'dealer') đang hoạt động VÀ được admin bật "Hiện trên trang Đại lý" mới xuất hiện,
// và chỉ trả các trường công khai — không bao giờ trả hoa hồng, hạn mức công nợ, email, ghi chú nội bộ.

import { json, bad, cleanText, cacheGet, cacheSet } from '../lib/http.js';
import { PROVINCES_34 } from '../../src/constants/provinces-34.js';

export const PUBLIC_DEALER_WHERE = "a.type = 'dealer' AND a.status = 'active' AND a.is_public = 1";

export function publicDealer(row) {
  return {
    slug: row.slug || row.code.toLowerCase(),
    code: row.code,
    name: row.name,
    phone: row.phone || '',
    zalo: row.zalo || '',
    address: row.address || '',
    district: row.district || '',
    province: row.province || '',
    area: row.region || '',
    hours: row.hours || '',
    intro: row.intro || '',
    logo: row.logo || '',
    photo: row.photo || '',
    mapUrl: row.map_url || '',
  };
}

export async function listPublicDealers(env) {
  const cached = await cacheGet(env, 'cache:dealers');
  if (Array.isArray(cached)) return cached;
  const { results } = await env.DB.prepare(
    `SELECT a.code, a.name, a.phone, a.region, a.slug, a.address, a.province, a.district, a.hours, a.intro,
            a.logo, a.photo, a.zalo, a.map_url
     FROM agents a WHERE ${PUBLIC_DEALER_WHERE}
     ORDER BY a.public_order ASC, a.province ASC, a.name ASC LIMIT 500`,
  ).all();
  const list = (results || []).map(publicDealer);
  await cacheSet(env, 'cache:dealers', list, 120);
  return list;
}

export async function handle(request, env, segments, url) {
  if (segments[0] !== 'dealers') return null;
  if (request.method !== 'GET') return bad('Phương thức không hỗ trợ', 405);
  const all = await listPublicDealers(env);
  if (segments[1]) {
    const slug = cleanText(segments[1], 120).toLowerCase();
    const dealer = all.find((d) => d.slug === slug);
    return dealer ? json({ dealer }) : bad('Không tìm thấy đại lý', 404);
  }
  // Lọc trên server để danh sách tỉnh luôn đúng với dữ liệu (chỉ tỉnh có đại lý).
  const province = cleanText(url.searchParams.get('province'), 60);
  const q = cleanText(url.searchParams.get('q'), 80).toLowerCase();
  const fold = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').toLowerCase();
  const term = fold(q);
  const dealers = all.filter((d) =>
    (!province || d.province === province) &&
    (!term || fold([d.name, d.address, d.district, d.province, d.area, d.phone].join(' ')).includes(term)));
  const provinces = PROVINCES_34
    .map((name) => ({ name, count: all.filter((d) => d.province === name).length }))
    .filter((p) => p.count > 0);
  return json({ dealers, provinces, total: all.length });
}

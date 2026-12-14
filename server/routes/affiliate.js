import { PRODUCTS_WITH_FLASH } from '../lib/flash.js';
import { json, bad, cleanText, checkRateLimit, clientIp } from '../lib/http.js';
import { notify } from '../lib/notify.js';
import { requireUser, makeRefCode } from '../lib/auth.js';

const CLICK_TTL = 180 * 24 * 60 * 60;

async function bumpClick(env, ref) {
  const key = 'affclick:' + ref;
  const current = Number(await env.KV.get(key)) || 0;
  await env.KV.put(key, String(current + 1), { expirationTtl: CLICK_TTL });
}

async function uniqueRefCode(env, name, email) {
  for (let i = 0; i < 6; i++) {
    const code = makeRefCode(name, email);
    const clash = await env.DB.prepare('SELECT id FROM app_users WHERE ref_code = ?').bind(code).first();
    if (!clash) return code;
  }
  return 'KOC' + Date.now().toString(36).toUpperCase().slice(-6);
}

async function join(request, env) {
  const { user, response } = await requireUser(request, env);
  if (!user) return response;

  let body = {};
  try { body = await request.json(); } catch (_) { body = {}; }

  const tier = body.tier === 'koc' ? 'koc' : 'ctv';
  const social = cleanText(body.social, 160);
  const rate = tier === 'koc' ? 12 : 8;

  if (user.is_affiliate && user.ref_code) {
    return json({ ok: true, refCode: user.ref_code, tier: user.tier, commissionRate: user.commission_rate, already: true });
  }

  const refCode = await uniqueRefCode(env, user.name, user.email);
  await env.DB.prepare(
    'UPDATE app_users SET is_affiliate = 1, ref_code = ?, tier = ?, commission_rate = ?, social = ? WHERE id = ?',
  ).bind(refCode, tier, rate, social || null, user.id).run();
  await notify(env, {
    type: 'affiliate.new', module: 'dai-ly', ref: refCode, link: '/admin/dai-ly',
    title: (tier === 'koc' ? 'KOC' : 'Cộng tác viên') + ' mới đăng ký · mã ' + refCode,
    body: [user.name, social].filter(Boolean).join(' · '),
  });

  return json({ ok: true, refCode, tier, commissionRate: rate });
}

async function me(request, env) {
  const { user, response } = await requireUser(request, env);
  if (!user) return response;

  if (!user.is_affiliate) {
    return json({
      isAffiliate: false,
      tier: user.tier || 'ctv',
      commissionRate: user.commission_rate || 8,
      tiers: {
        ctv: { label: 'Cộng tác viên', rate: 8, requirement: 'Miễn phí, ai cũng tham gia được' },
        koc: { label: 'KOC / Nhà sáng tạo nội dung', rate: 12, requirement: 'Có kênh TikTok/Facebook/YouTube từ 1.000 follow' },
      },
    });
  }

  const clicks = Number(await env.KV.get('affclick:' + user.ref_code)) || 0;

  const [agg, recentRes, topRes] = await Promise.all([
    env.DB.prepare(
      `SELECT COUNT(*) AS n, COALESCE(SUM(total),0) AS revenue, COALESCE(SUM(commission),0) AS commission
       FROM orders WHERE affiliate_user_id = ?`,
    ).bind(user.id).first(),
    env.DB.prepare(
      'SELECT code, total, commission, status, created_at FROM orders WHERE affiliate_user_id = ? ORDER BY created_at DESC LIMIT 6',
    ).bind(user.id).all(),
    env.DB.prepare(PRODUCTS_WITH_FLASH + ' WHERE p.active = 1 ORDER BY (lf.fl_price IS NOT NULL) DESC, p.sold DESC LIMIT 4').all(),
  ]);

  return json({
    isAffiliate: true,
    refCode: user.ref_code,
    tier: user.tier,
    commissionRate: user.commission_rate,
    social: user.social || '',
    clicks,
    orderCount: Number((agg && agg.n) || 0),
    revenue: Number((agg && agg.revenue) || 0),
    commission: Number((agg && agg.commission) || 0),
    recentOrders: (recentRes.results || []).map((o) => ({
      code: o.code,
      total: o.total,
      commission: o.commission,
      status: o.status,
      createdAt: o.created_at,
    })),
    featured: (topRes.results || []).map((p) => ({
      id: p.id,
      name: p.name,
      thumb: p.thumb,
      price: p.fl_price || p.price,
    })),
  });
}

export async function handle(request, env, segments) {
  if (segments[0] !== 'affiliate') return null;

  if (segments[1] === 'click' && request.method === 'POST') {
    let body;
    try { body = await request.json(); } catch (_) { return bad('Dữ liệu không hợp lệ'); }
    const ref = cleanText(body.ref, 20).toUpperCase();
    if (!/^[A-Z0-9]{4,20}$/.test(ref)) return bad('Mã giới thiệu không hợp lệ');
    if (!(await checkRateLimit(request, 'affclick:' + clientIp(request), 120, 60))) {
      return json({ ok: true }); // silently ignore bursts, never break the page
    }
    const owner = await env.DB.prepare('SELECT id FROM app_users WHERE ref_code = ? AND is_affiliate = 1').bind(ref).first();
    if (owner) await bumpClick(env, ref);
    return json({ ok: true });
  }

  if (segments[1] === 'join' && request.method === 'POST') return join(request, env);
  if (segments[1] === 'me' && request.method === 'GET') return me(request, env);

  return null;
}

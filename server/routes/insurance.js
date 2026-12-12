// Công khai — tra cứu & kích hoạt suất bảo hiểm bằng mã QR in trên túi gạo.
// Không cần đăng nhập: khách quét QR là mở được trang kích hoạt.

import { json, bad, cleanText, checkRateLimit, clientIp } from '../lib/http.js';
import { maskName, activeProgram, parseBenefits } from '../lib/insurance.js';

const SELECT_POLICY = `SELECT i.*, p.name AS program_name, p.duration_days, p.benefit_amount AS program_benefit
  FROM insurance_policies i LEFT JOIN insurance_programs p ON p.id = i.program_id`;

// Khách có thể nhập token trong QR hoặc mã suất in trên túi — tra cùng một câu SQL
// (qr_token khớp token, code khớp mã suất) nên không phụ thuộc phía client gửi tham số nào.
const FIND_POLICY = SELECT_POLICY + ' WHERE i.qr_token = ? OR i.code = ?';

function identifier(url) {
  const token = cleanText(url.searchParams.get('token'), 80);
  const code = cleanText(url.searchParams.get('code'), 40).toUpperCase();
  return token || code;
}

function publicView(row) {
  return {
    code: row.code,
    programName: row.program_name || '',
    status: row.status,
    benefitAmount: Number(row.benefit_amount || row.program_benefit || 0),
    durationDays: Number(row.duration_days || 0),
    productName: row.product_name || '',
    customerName: maskName(row.customer_name),
    beneficiaryName: row.beneficiary_name || '',
    issuedAt: row.issued_at,
    activatedAt: Number(row.activated_at || 0),
    expiresAt: Number(row.expires_at || 0),
  };
}

async function lookup(request, env, url) {
  const key = identifier(url);
  if (!key) return bad('Thiếu mã suất bảo hiểm');

  const row = await env.DB.prepare(FIND_POLICY).bind(key, key.toUpperCase()).first();
  if (!row) return bad('Không tìm thấy suất bảo hiểm này', 404);
  return json({ policy: publicView(row) });
}

async function activate(request, env) {
  if (!(await checkRateLimit(request, 'ins-activate:' + clientIp(request), 20, 60))) {
    return bad('Bạn thử quá nhiều lần, vui lòng đợi một phút', 429);
  }

  let body;
  try { body = await request.json(); } catch (_) { return bad('Dữ liệu không hợp lệ'); }

  const key = cleanText(body.token, 80) || cleanText(body.code, 40).toUpperCase();
  if (!key) return bad('Thiếu mã suất bảo hiểm');

  const name = cleanText(body.name, 120);
  if (name.length < 2) return bad('Vui lòng nhập họ tên người được bảo hiểm');

  const row = await env.DB.prepare(FIND_POLICY).bind(key, key.toUpperCase()).first();
  if (!row) return bad('Không tìm thấy suất bảo hiểm này', 404);

  if (row.status === 'cancelled') return bad('Suất bảo hiểm này đã bị huỷ', 409);
  if (row.status === 'activated') return json({ ok: true, alreadyActivated: true, policy: publicView(row) });

  const now = Math.floor(Date.now() / 1000);
  if (row.expires_at && Number(row.expires_at) > 0 && Number(row.expires_at) < now) {
    await env.DB.prepare("UPDATE insurance_policies SET status = 'expired' WHERE code = ?").bind(row.code).run();
    return bad('Suất bảo hiểm đã hết hạn kích hoạt', 409);
  }

  const durationDays = Number(row.duration_days || 30);
  const expiresAt = now + durationDays * 86400;

  await env.DB.prepare(
    `UPDATE insurance_policies SET status = 'activated', beneficiary_name = ?, beneficiary_id = ?,
       customer_phone = ?, activated_at = ?, expires_at = ?
     WHERE code = ? AND status = 'issued'`,
  ).bind(
    name,
    cleanText(body.idNumber, 40),
    cleanText(body.phone, 30) || row.customer_phone || '',
    now, expiresAt, row.code,
  ).run();

  const updated = await env.DB.prepare(FIND_POLICY).bind(row.qr_token, row.code).first();
  return json({ ok: true, alreadyActivated: false, policy: publicView(updated) });
}

/** Thông tin công khai của chương trình đang chạy — cho poster giới thiệu /bao-hiem. */
async function publicProgram(env) {
  const program = await activeProgram(env);
  if (!program) return json({ program: null });
  const benefits = parseBenefits(program.benefits);
  return json({
    program: {
      code: program.code,
      name: program.name,
      partner: program.partner || '',
      durationDays: Number(program.duration_days || 0),
      minBagKg: Number(program.min_bag_kg || 0),
      premiumFee: Number(program.premium_fee || 0),
      benefitAmount: Number(program.benefit_amount || 0),
      benefits: benefits.length
        ? benefits
        : [{ icon: 'shield-plus', title: 'Quyền lợi bảo hiểm', amount: Number(program.benefit_amount || 0), note: '' }],
      terms: program.terms || '',
      endsAt: program.ends_at ? Number(program.ends_at) : null,
    },
  });
}

export async function handle(request, env, segments, url) {
  if (segments[0] !== 'insurance') return null;

  if (segments[1] === 'program' && request.method === 'GET') return publicProgram(env);
  if (segments[1] === 'lookup' && request.method === 'GET') return lookup(request, env, url);
  if (segments[1] === 'activate' && request.method === 'POST') return activate(request, env);

  return null;
}

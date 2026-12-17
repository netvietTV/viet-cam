// Công khai — tra cứu & kích hoạt suất bảo hiểm bằng mã QR in trên túi gạo.
// Không cần đăng nhập: khách quét QR là mở được trang kích hoạt.

import { json, bad, cleanText, checkRateLimit, clientIp } from '../lib/http.js';
import { notify } from '../lib/notify.js';
import {
  maskName, activeProgram, parseBenefits, parseQualityItems, normalizeCccd, cccdHash,
  maskCccd, normalizeDob, newPolicyCode, newToken, CONSENT_VERSION, cartInsuranceOffer, hasCertificate, cccdInfo,
} from '../lib/insurance.js';
import { requireUser } from '../lib/auth.js';

const SELECT_POLICY = `SELECT i.*, p.name AS program_name, p.duration_days, p.benefit_amount AS program_benefit,
  p.benefits AS program_benefits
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

  // Mua ngoài (quét QR trên bao bì): không có mã suất → khai người được bảo hiểm cho chương trình đang chạy.
  if (body.mode === 'packaging') {
    const program = await activeProgram(env);
    if (!program) return bad('Chương trình tặng bảo hiểm đang tạm dừng', 409);
    return activatePackaging(request, env, program, body);
  }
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

  const orderCccd = normalizeCccd(body.idNumber);
  await env.DB.prepare(
    `UPDATE insurance_policies SET status = 'activated', beneficiary_name = ?, beneficiary_id = ?,
       customer_phone = ?, activated_at = ?, expires_at = ?, id_hash = ?
     WHERE code = ? AND status = 'issued'`,
  ).bind(
    name,
    orderCccd || cleanText(body.idNumber, 40),
    cleanText(body.phone, 30) || row.customer_phone || '',
    now, expiresAt, orderCccd ? await cccdHash(orderCccd) : null, row.code,
  ).run();

  const updated = await env.DB.prepare(FIND_POLICY).bind(row.qr_token, row.code).first();
  return json({ ok: true, alreadyActivated: false, policy: publicView(updated) });
}

/** Thông tin công khai của chương trình (không có hạn mức, ngân sách, phí). */
function programView(program) {
  const benefits = parseBenefits(program.benefits);
  return {
    code: program.code,
    name: program.name,
    partner: program.partner || '',
    durationDays: Number(program.duration_days || 0),
    minBagKg: Number(program.min_bag_kg || 0),
    benefitAmount: Number(program.benefit_amount || 0),
    benefitMode: program.benefit_mode === 'choose' ? 'choose' : 'all',
    benefits: benefits.length
      ? benefits
      : [{ icon: 'shield-plus', title: 'Quyền lợi bảo hiểm', amount: Number(program.benefit_amount || 0), note: '' }],
    qualityTitle: program.quality_title || '',
    qualityItems: parseQualityItems(program.quality_items),
    terms: program.terms || '',
    registerUrl: program.register_url || '',
    endsAt: program.ends_at ? Number(program.ends_at) : null,
  };
}

/**
 * Ảnh bao bì thật cho trang /bao-hiem: mỗi cỡ túi đạt điều kiện kg lấy 1 sản phẩm đang bán có ảnh
 * (bán chạy nhất). Đổi ảnh sản phẩm trong Admin → poster đổi theo, không ghi cứng ảnh trong code.
 */
async function programBags(env, minBagKg) {
  const { results } = await env.DB.prepare(
    `SELECT id, name, weight_kg, thumb FROM products
     WHERE active = 1 AND weight_kg > 0 AND weight_kg >= ? AND thumb IS NOT NULL AND thumb <> ''
     ORDER BY weight_kg DESC, sold DESC, id ASC LIMIT 60`,
  ).bind(Number(minBagKg) || 0).all();
  // Tối đa 3 túi cùng cỡ lớn nhất đang bán (chủ dự án yêu cầu 17/12/2026: cả 3 đều là túi 5kg),
  // mỗi GIỐNG gạo một túi (ST25 Đăk Lắk / Lúa Tôm / Việt Cam tính là một giống), ưu tiên bán chạy.
  // Thứ tự ưu tiên giống do chủ dự án chọn: ST25, Tấm thơm, Jasmine; thiếu thì lấy giống khác.
  const rows = results || [];
  const GIONG = ['st25', 'st24', 'tấm', 'jasmine', 'japonica', 'kdm', 'đài thơm', 'nàng hoa', 'tím than', '5451', 'nếp'];
  const UU_TIEN = ['st25', 'tấm', 'jasmine'];
  const varietyOf = (row) => {
    const name = String(row.name || '').toLowerCase();
    return GIONG.find((g) => name.includes(g)) || name.replace(/\s*[—–-]\s*túi.*$/i, '').trim();
  };
  const picked = [];
  const used = new Set();
  const take = (row) => { picked.push(row); used.add(varietyOf(row)); };
  for (const g of UU_TIEN) {
    const best = rows.find((r) => varietyOf(r) === g);
    if (best && picked.length < 3) take(best);
  }
  for (const row of rows) {
    if (picked.length >= 3) break;
    if (!used.has(varietyOf(row))) take(row);
  }
  return picked
    .map((row) => ({ kg: Number(row.weight_kg), name: row.name, image: row.thumb, href: '/san-pham/' + row.id }));
}

/** POST /insurance/offer { items: [{ id, qty }] } — số suất bảo hiểm giỏ hàng sẽ được tặng (trang thanh toán). */
async function cartOffer(request, env) {
  let body = {};
  try { body = await request.json(); } catch (_) { body = {}; }
  const offer = await cartInsuranceOffer(env, body && body.items).catch(() => null);
  return json({ offer });
}

/** Chương trình đang chạy (kèm ảnh túi) cho trang /bao-hiem — dùng chung cho API và bản dựng sẵn SEO. */
export async function loadPublicProgram(env) {
  const program = await activeProgram(env);
  if (!program) return null;
  const bags = await programBags(env, program.min_bag_kg).catch(() => []);
  return { ...programView(program), bags };
}

async function publicProgram(env) {
  return json({ program: await loadPublicProgram(env) });
}

function vnDate(seconds) {
  return new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', year: 'numeric' })
    .format(new Date(Number(seconds) * 1000));
}

function mineView(row) {
  const now = Math.floor(Date.now() / 1000);
  const status = row.status === 'activated' && row.expires_at && Number(row.expires_at) <= now ? 'expired' : row.status;
  return {
    hasCertificate: hasCertificate(row, status),
    code: row.code,
    programName: row.program_name || '',
    source: row.source || 'order',
    status: row.status,
    relation: row.beneficiary_relation || '',
    beneficiaryName: row.beneficiary_name || '',
    beneficiaryId: maskCccd(row.beneficiary_id),
    activatedAt: Number(row.activated_at || 0),
    expiresAt: Number(row.expires_at || 0),
  };
}

/**
 * Tự kích hoạt khi mua ngoài (cửa hàng / đại lý): quét QR trên bao bì → /kich-hoat.
 * Bắt buộc đăng nhập; người được bảo hiểm là chủ tài khoản hoặc người thân (khai CCCD 12 số).
 * Giới hạn: mỗi CCCD tối đa 1 suất đang hiệu lực — kiểm tra trước, và chỉ mục duy nhất một phần
 * (idx_policies_pkg_active) chặn hai lần kích hoạt đồng thời. Hạn mức / ngân sách chương trình được
 * kiểm tra lại trong cùng giao dịch (chia cho 0 → rollback).
 */
async function activatePackaging(request, env, program, body) {
  const { user, response } = await requireUser(request, env);
  if (response) return response;
  if (!(await checkRateLimit(request, 'ins-pkg:' + user.id, 10, 60))) {
    return bad('Bạn thử quá nhiều lần, vui lòng đợi một phút', 429);
  }
  const now = Math.floor(Date.now() / 1000);
  if (program.ends_at && Number(program.ends_at) < now) return bad('Chương trình đã kết thúc', 409);

  const relation = body.relation === 'relative' ? 'relative' : 'self';
  const name = cleanText(body.name, 120) || (relation === 'self' ? cleanText(user.name, 120) : '');
  if (name.length < 2) return json({ error: 'Vui lòng nhập họ tên người được bảo hiểm', field: 'name' }, 400);
  const cccd = normalizeCccd(body.idNumber);
  if (!cccd) return json({ error: 'Số CCCD phải gồm đúng 12 chữ số', field: 'idNumber' }, 400);
  const dobRaw = cleanText(body.dob, 20);
  const dob = normalizeDob(dobRaw);
  if (relation === 'relative' && !dob) return json({ error: 'Vui lòng nhập ngày sinh hợp lệ của người thân', field: 'dob' }, 400);
  if (relation === 'self' && dobRaw && !dob) return json({ error: 'Ngày sinh không hợp lệ', field: 'dob' }, 400);
  const phone = cleanText(body.phone, 20).replace(/[\s.]/g, '') || String(user.phone || '').replace(/[\s.]/g, '');
  if (!/^\+?[0-9]{9,12}$/.test(phone)) return json({ error: 'Vui lòng nhập số điện thoại liên hệ hợp lệ', field: 'phone' }, 400);
  if (body.consent !== true) {
    return json({ error: 'Vui lòng đồng ý chia sẻ thông tin cho đơn vị bảo hiểm', field: 'consent' }, 400);
  }

  const idHash = await cccdHash(cccd);
  const busyMessage = (expiresAt) => 'CCCD này đang có suất bảo hiểm còn hiệu lực' +
    (expiresAt ? ' đến ' + vnDate(expiresAt) : '') + '. Bạn có thể kích hoạt suất mới sau khi suất hiện tại hết hạn.';
  const active = await env.DB.prepare(
    `SELECT expires_at FROM insurance_policies
     WHERE id_hash = ? AND status = 'activated' AND (expires_at IS NULL OR expires_at > ?)
     ORDER BY expires_at DESC LIMIT 1`,
  ).bind(idHash, now).first();
  if (active) return json({ error: busyMessage(active.expires_at), code: 'cccd_active' }, 409);

  const quotaTotal = Number(program.quota_total || 0);
  const budgetTotal = Number(program.budget_total || 0);
  const premiumFee = Number(program.premium_fee || 0);
  const outOfQuota = 'Chương trình đã hết suất bảo hiểm. Cảm ơn bạn đã quan tâm!';
  const used = await env.DB.prepare(
    'SELECT COUNT(*) AS n, COALESCE(SUM(premium_fee),0) AS s FROM insurance_policies WHERE program_id = ?',
  ).bind(program.id).first();
  if (Number(used.n || 0) >= quotaTotal || (premiumFee > 0 && Number(used.s || 0) + premiumFee > budgetTotal)) {
    return json({ error: outOfQuota, code: 'quota' }, 409);
  }

  const durationDays = Number(program.duration_days || 30);
  const expiresAt = now + durationDays * 86400;
  const code = newPolicyCode(now) + '-P';
  try {
    await env.DB.batch([
      // Suất cũ của CCCD này đã quá hạn nhưng chưa chuyển trạng thái → 'expired' để kích hoạt lại được.
      env.DB.prepare(
        "UPDATE insurance_policies SET status = 'expired' WHERE id_hash = ? AND status = 'activated' AND expires_at IS NOT NULL AND expires_at <= ?",
      ).bind(idHash, now),
      env.DB.prepare(
        `INSERT INTO insurance_policies (id, code, program_id, order_code, order_id, seq, product_name,
           customer_name, customer_phone, customer_email, beneficiary_name, beneficiary_id, beneficiary_dob,
           status, premium_fee, premium_status, benefit_amount, qr_token, agent_code, issued_at, activated_at, expires_at,
           source, user_id, beneficiary_relation, id_hash, consent_at, consent_version, consent_ip, consent_ua)
         VALUES (?,?,?,NULL,NULL,1,?,?,?,?,?,?,?,'activated',?,'pending',?,?,NULL,?,?,?,'packaging',?,?,?,?,?,?,?)`,
      ).bind(
        crypto.randomUUID(), code, program.id, 'Mã trên bao bì',
        cleanText(user.name, 120) || name, phone, user.email || '',
        name, cccd, dob || null,
        premiumFee, Number(program.benefit_amount || 0), newToken(), now, now, expiresAt,
        user.id, relation, idHash, now, CONSENT_VERSION, clientIp(request),
        cleanText(request.headers.get('user-agent'), 300),
      ),
      env.DB.prepare(
        `SELECT 1 / (CASE WHEN (SELECT COUNT(*) FROM insurance_policies WHERE program_id = ?) <= ?
             AND (? <= 0 OR (SELECT COALESCE(SUM(premium_fee),0) FROM insurance_policies WHERE program_id = ?) <= ?)
           THEN 1 ELSE 0 END) AS ok`,
      ).bind(program.id, quotaTotal, premiumFee, program.id, budgetTotal),
    ]);
  } catch (error) {
    const msg = String((error && error.message) || error);
    if (/duplicate key|unique/i.test(msg)) return json({ error: busyMessage(0), code: 'cccd_active' }, 409);
    if (/division by zero/i.test(msg)) return json({ error: outOfQuota, code: 'quota' }, 409);
    throw error;
  }
  const row = await env.DB.prepare(SELECT_POLICY + ' WHERE i.code = ?').bind(code).first();
  await notify(env, {
    type: 'insurance.activated', module: 'qr', ref: code, link: '/admin/qr',
    title: 'Kích hoạt bảo hiểm từ bao bì ' + code,
    body: (cleanText(user.name, 120) || 'Khách hàng') + ' · ' + (relation === 'relative' ? 'cho người thân' : 'cho bản thân'),
  });
  return json({ ok: true, policy: mineView(row) }, 201);
}

/**
 * Chủ đơn khai người được bảo hiểm cho một suất của đơn web (suất đã có hiệu lực từ khi xác nhận đơn).
 * Chỉ khai MỘT lần (khi suất chưa có CCCD) — sửa sau đó qua CSKH để dữ liệu gửi đơn vị bảo hiểm không bị đổi tuỳ ý.
 */
async function declare(request, env, code) {
  const { user, response } = await requireUser(request, env);
  if (response) return response;
  if (!(await checkRateLimit(request, 'ins-declare:' + user.id, 20, 60))) {
    return bad('Bạn thử quá nhiều lần, vui lòng đợi một phút', 429);
  }
  let body;
  try { body = await request.json(); } catch (_) { return bad('Dữ liệu không hợp lệ'); }
  const row = await env.DB.prepare(
    `SELECT i.*, o.user_id AS order_user FROM insurance_policies i
     LEFT JOIN orders o ON o.id = i.order_id WHERE i.code = ?`,
  ).bind(cleanText(code, 40).toUpperCase()).first();
  // Không phải chủ đơn → trả 404 như không tồn tại (không lộ mã suất của người khác).
  if (!row || row.source === 'packaging' || (row.order_user !== user.id && row.user_id !== user.id)) {
    return bad('Không tìm thấy suất bảo hiểm này', 404);
  }
  const now = Math.floor(Date.now() / 1000);
  if (row.status !== 'activated' || (row.expires_at && Number(row.expires_at) <= now)) {
    return bad('Suất bảo hiểm này không còn hiệu lực', 409);
  }
  if (row.beneficiary_id) {
    return bad('Suất này đã khai báo người được bảo hiểm. Cần sửa thông tin, vui lòng liên hệ Việt Cam.', 409);
  }
  const relation = body.relation === 'relative' ? 'relative' : 'self';
  const name = cleanText(body.name, 120) || (relation === 'self' ? cleanText(row.beneficiary_name || user.name, 120) : '');
  if (name.length < 2) return json({ error: 'Vui lòng nhập họ tên người được bảo hiểm', field: 'name' }, 400);
  const cccd = normalizeCccd(body.idNumber);
  if (!cccd) return json({ error: 'Số CCCD phải gồm đúng 12 chữ số', field: 'idNumber' }, 400);
  const dobRaw = cleanText(body.dob, 20);
  const dob = normalizeDob(dobRaw);
  if (relation === 'relative' && !dob) return json({ error: 'Vui lòng nhập ngày sinh hợp lệ của người thân', field: 'dob' }, 400);
  if (dobRaw && !dob) return json({ error: 'Ngày sinh không hợp lệ', field: 'dob' }, 400);
  if (body.consent !== true) {
    return json({ error: 'Vui lòng đồng ý chia sẻ thông tin cho đơn vị bảo hiểm', field: 'consent' }, 400);
  }
  const result = await env.DB.prepare(
    `UPDATE insurance_policies SET beneficiary_name = ?, beneficiary_id = ?, beneficiary_dob = ?, beneficiary_relation = ?,
       id_hash = ?, user_id = COALESCE(user_id, ?), consent_at = ?, consent_version = ?, consent_ip = ?, consent_ua = ?
     WHERE code = ? AND (beneficiary_id IS NULL OR beneficiary_id = '')`,
  ).bind(
    name, cccd, dob || null, relation, await cccdHash(cccd), user.id, now, CONSENT_VERSION, clientIp(request),
    cleanText(request.headers.get('user-agent'), 300), row.code,
  ).run();
  if (!result.meta || !result.meta.changes) {
    return bad('Suất này đã khai báo người được bảo hiểm. Cần sửa thông tin, vui lòng liên hệ Việt Cam.', 409);
  }
  const updated = await env.DB.prepare(SELECT_POLICY + ' WHERE i.code = ?').bind(row.code).first();
  return json({ ok: true, policy: mineView(updated) });
}

/**
 * Giấy chứng nhận bảo hiểm (mẫu Bảo Minh Bến Nghé, Việt Cam là Bên mua bảo hiểm) của một suất.
 * Có số CCCD đầy đủ nên chỉ trả cho chủ suất (người kích hoạt hoặc chủ đơn hàng); người khác → 404.
 */
async function certificate(request, env, code) {
  const { user, response } = await requireUser(request, env);
  if (response) return response;
  if (!(await checkRateLimit(request, 'ins-cert:' + user.id, 30, 60))) {
    return bad('Bạn thử quá nhiều lần, vui lòng đợi một phút', 429);
  }
  const row = await env.DB.prepare(
    `SELECT i.*, p.name AS program_name, p.benefits AS program_benefits, o.user_id AS order_user
     FROM insurance_policies i
     LEFT JOIN insurance_programs p ON p.id = i.program_id
     LEFT JOIN orders o ON o.id = i.order_id
     WHERE i.code = ?`,
  ).bind(cleanText(code, 40).toUpperCase()).first();
  if (!row || (row.order_user !== user.id && row.user_id !== user.id)) return bad('Không tìm thấy suất bảo hiểm này', 404);
  const now = Math.floor(Date.now() / 1000);
  const status = row.status === 'activated' && row.expires_at && Number(row.expires_at) <= now ? 'expired' : row.status;
  if (!hasCertificate(row, status)) {
    if (status === 'activated' && !row.beneficiary_id) {
      return bad('Suất này chưa khai báo người được bảo hiểm. Vui lòng bổ sung CCCD trước khi xem giấy chứng nhận.', 409);
    }
    return bad('Suất bảo hiểm này chưa có giấy chứng nhận', 409);
  }
  const info = cccdInfo(row.beneficiary_id);
  return json({
    certificate: {
      code: row.code,
      status,
      programName: row.program_name || '',
      insured: {
        name: row.beneficiary_name || '',
        dob: row.beneficiary_dob || '',
        birthYear: info.birthYear,
        idNumber: row.beneficiary_id,
        gender: info.gender,
        relation: row.beneficiary_relation === 'relative' ? 'relative' : 'self',
        phone: row.customer_phone || '',
        email: row.customer_email || '',
      },
      startAt: Number(row.activated_at || 0),
      endAt: Number(row.expires_at || 0),
      issuedAt: Number(row.consent_at || row.activated_at || 0),
    },
  }, 200, { 'Cache-Control': 'private, no-store' });
}

/** Suất bảo hiểm khách đã kích hoạt bằng tài khoản của mình. */
async function mine(request, env) {
  const { user, response } = await requireUser(request, env);
  if (response) return response;
  const { results } = await env.DB.prepare(
    SELECT_POLICY + ' WHERE i.user_id = ? ORDER BY i.activated_at DESC LIMIT 20',
  ).bind(user.id).all();
  const now = Math.floor(Date.now() / 1000);
  return json({
    policies: (results || []).map((row) => {
      const view = mineView(row);
      if (view.status === 'activated' && view.expiresAt && view.expiresAt <= now) view.status = 'expired';
      return view;
    }),
    account: { name: user.name || '', phone: user.phone || '' },
  }, 200, { 'Cache-Control': 'private, no-store' });
}

export async function handle(request, env, segments, url) {
  if (segments[0] !== 'insurance') return null;

  if (segments[1] === 'program' && request.method === 'GET') return publicProgram(env);
  if (segments[1] === 'offer' && request.method === 'POST') return cartOffer(request, env);
  if (segments[1] === 'lookup' && request.method === 'GET') return lookup(request, env, url);
  if (segments[1] === 'activate' && request.method === 'POST') return activate(request, env);
  if (segments[1] === 'mine' && request.method === 'GET') return mine(request, env);
  if (segments[1] === 'policies' && segments[2] && segments[3] === 'declare' && request.method === 'POST') {
    return declare(request, env, segments[2]);
  }
  if (segments[1] === 'policies' && segments[2] && segments[3] === 'certificate' && request.method === 'GET') {
    return certificate(request, env, segments[2]);
  }

  return null;
}

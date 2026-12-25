// Công khai — tra cứu & kích hoạt suất bảo hiểm bằng mã QR in trên túi gạo.
// Không cần đăng nhập: khách quét QR là mở được trang kích hoạt.

import { json, bad, cleanText, checkRateLimit, clientIp } from '../lib/http.js';
import { notify } from '../lib/notify.js';
import {
  activateOrderPolicies, registration,
  maskName, activeProgram, parseBenefits, parseQualityItems, normalizeCccd, cccdHash,
  maskCccd, newPolicyCode, newToken, CONSENT_VERSION, cartInsuranceOffer, hasCertificate,
  validateInsured, certificateData, validateApplication, parseApplication, programInsurers,
} from '../lib/insurance.js';
import { INSURER_NAMES, REGISTER_DAYS, REGISTER_RULE, serialsNeeded } from '../../src/lib/insurance-rule.js';
import { requireUser } from '../lib/auth.js';
import { loadAccess } from '../lib/rbac.js';
import { createHash, createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { ocrEnabled, parseImageDataUrl, readIdCard, readSerial, normalizeSerial } from '../lib/ai-ocr.js';
import { normalizeVnPhone, resolveSms, sendOtpSms, smsMode } from '../lib/sms.js';
import { isEmail, mailReady, maskEmail, otpChannel, resolveMail, sendOtpEmail } from '../lib/mail.js';

const SELECT_POLICY = `SELECT i.*, p.name AS program_name, p.duration_days, p.benefit_amount AS program_benefit,
  p.benefits AS program_benefits, o.created_at AS order_created
  FROM insurance_policies i LEFT JOIN insurance_programs p ON p.id = i.program_id LEFT JOIN orders o ON o.id = i.order_id`;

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
  if (!row || row.source === 'packaging') return bad('Không tìm thấy suất bảo hiểm này', 404);
  return json({ policy: publicView(row) });
}

async function activate(request, env) {
  if (!(await checkRateLimit(request, 'ins-activate:' + clientIp(request), 20, 60))) {
    return bad('Bạn thử quá nhiều lần, vui lòng đợi một phút', 429);
  }

  let body;
  try { body = await request.json(); } catch (_) { return bad('Dữ liệu không hợp lệ'); }

  // Mua ngoài (quét QR trên bao bì): không có mã suất → khai người được bảo hiểm cho chương trình đang chạy.
  // Luồng cũ (form + ảnh túi gạo, chờ duyệt) đã thay bằng Bản yêu cầu + seri + OTP (/insurance/apply/*).
  if (body.mode === 'packaging') {
    return json({ error: 'Trang đăng ký bảo hiểm đã được cập nhật. Vui lòng tải lại trang để đăng ký.', code: 'reload' }, 410);
  }
  const key = cleanText(body.token, 80) || cleanText(body.code, 40).toUpperCase();
  if (!key) return bad('Thiếu mã suất bảo hiểm');
  const name = cleanText(body.name, 120);
  if (name.length < 2) return bad('Vui lòng nhập họ tên người được bảo hiểm');

  const row = await env.DB.prepare(FIND_POLICY).bind(key, key.toUpperCase()).first();
  // Suất của đơn web có hiệu lực khi Việt Cam xác nhận đơn; suất từ QR bao bì chỉ có hiệu lực khi admin duyệt
  // ảnh mua hàng — cả hai đều không kích hoạt bằng mã ở đây.
  if (!row || row.order_id || row.source === 'packaging') return bad('Không tìm thấy suất bảo hiểm này', 404);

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
    minOrderKg: Number(program.min_order_kg || 0),
    benefitAmount: Number(program.benefit_amount || 0),
    benefitMode: program.benefit_mode === 'choose' ? 'choose' : 'all',
    benefits: benefits.length
      ? benefits
      : [{ icon: 'shield-plus', title: 'Quyền lợi bảo hiểm', amount: Number(program.benefit_amount || 0), note: '' }],
    qualityTitle: program.quality_title || '',
    qualityItems: parseQualityItems(program.quality_items),
    terms: program.terms ? program.terms + ' ' + REGISTER_RULE : '',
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

const LAPSED_MESSAGE = 'Suất này đã quá hạn đăng ký (' + REGISTER_DAYS + ' ngày kể từ khi mua). Cần hỗ trợ, vui lòng liên hệ Việt Cam.';

function mineView(row) {
  const now = Math.floor(Date.now() / 1000);
  const status = row.status === 'activated' && row.expires_at && Number(row.expires_at) <= now ? 'expired' : row.status;
  const reg = registration(row, now);
  return {
    ...reg,
    hasCertificate: hasCertificate(row, status),
    insurer: row.insurer || '',
    code: row.code,
    programName: row.program_name || '',
    source: row.source || 'order',
    status: row.status,
    relation: row.beneficiary_relation || '',
    beneficiaryName: row.beneficiary_name || '',
    beneficiaryId: maskCccd(row.beneficiary_id),
    activatedAt: Number(row.activated_at || 0),
    expiresAt: Number(row.expires_at || 0),
    // Suất bao bì: 'issued' = chờ Việt Cam duyệt ảnh mua hàng; bị từ chối → 'cancelled' kèm lý do.
    purchasePlace: row.purchase_place || '',
    reviewNote: row.review_note || '',
    serial: [row.serial, row.serial2].filter(Boolean).join(' + '),
    // Đăng ký theo Bản yêu cầu (IE_1): khách xem lại / tải file đã ký ở /bao-hiem/ban-yeu-cau/:code.
    // MIC An Tâm chưa có mẫu Bản yêu cầu nên không có file để xem.
    hasApplication: Boolean(row.application) && row.insurer !== 'mic',
    // Suất theo đơn hàng chưa đăng ký người được bảo hiểm → nút "Đăng ký bảo hiểm" (/kich-hoat?suat=…).
    needsInfo: (row.source || 'order') === 'order' && (status === 'issued' || status === 'activated') && !row.beneficiary_id && !reg.lapsed,
  };
}

/** Ảnh bằng chứng mua hàng (túi gạo / hoá đơn): data URL JPG/PNG/WebP do trình duyệt đã nén, tối đa 3MB. */
const PROOF_MAX_BYTES = 3 * 1024 * 1024;
const PROOF_TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

function sniffImage(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'image/png';
  if (bytes.length > 12 && String.fromCharCode(...bytes.subarray(0, 4)) === 'RIFF' && String.fromCharCode(...bytes.subarray(8, 12)) === 'WEBP') return 'image/webp';
  return '';
}

/** Trả { bytes, type, sha256 } hoặc { error }. */
async function parseProof(value) {
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(value || ''));
  if (!m) return { error: 'Vui lòng chụp hoặc chọn ảnh túi gạo / hoá đơn mua hàng' };
  if (m[2].length > Math.ceil(PROOF_MAX_BYTES / 3) * 4 + 4) return { error: 'Ảnh quá lớn, vui lòng chọn ảnh khác' };
  const bytes = new Uint8Array(Buffer.from(m[2], 'base64'));
  if (bytes.byteLength < 1024) return { error: 'Ảnh không hợp lệ, vui lòng chụp lại' };
  const type = sniffImage(bytes);
  if (!type) return { error: 'Ảnh không đúng định dạng JPG / PNG / WebP' };
  const sha256 = Buffer.from(await crypto.subtle.digest('SHA-256', bytes)).toString('hex');
  return { bytes, type, sha256 };
}

/** Số lần nhập sai OTP tối đa; thời hạn mã. */
const OTP_MAX_ATTEMPTS = 5;
const OTP_TTL_SECONDS = 300;

function otpHash(env, otpId, code) {
  return createHmac('sha256', String(env.APP_SESSION_SECRET)).update(otpId + ':' + code).digest('hex');
}

function maskPhone(phone) {
  const v = String(phone || '');
  return v.length >= 7 ? v.slice(0, 3) + '****' + v.slice(-3) : v;
}

async function serialUsed(env, serial) {
  const row = await env.DB.prepare(
    "SELECT 1 AS used FROM insurance_policies WHERE (serial = ? OR serial2 = ?) AND status <> 'cancelled' LIMIT 1",
  ).bind(serial, serial).first();
  return Boolean(row);
}

const serialUsedMessage = (serial) => 'Số seri ' + serial + ' đã được dùng để đăng ký bảo hiểm. Mỗi túi gạo chỉ đăng ký được 01 lần.';

/** Đọc ảnh bằng AI: chung phần đăng nhập, giới hạn lượt, kiểm tra ảnh. */
async function scanGuard(request, env, kind) {
  const { user, response } = await requireUser(request, env);
  if (response) return { response };
  if (!(await checkRateLimit(request, 'ins-scan-' + kind + ':' + user.id, 12, 600))) {
    return { response: bad('Bạn đã thử đọc ảnh quá nhiều lần, vui lòng đợi ít phút hoặc tự nhập thông tin', 429) };
  }
  if (!(await ocrEnabled(env))) {
    return { response: json({ error: 'Chức năng tự đọc ảnh đang tạm tắt, vui lòng tự nhập thông tin', code: 'ocr_disabled' }, 503) };
  }
  let body;
  try { body = await request.json(); } catch (_) { return { response: bad('Dữ liệu không hợp lệ') }; }
  const image = parseImageDataUrl(body && body.image);
  if (image.error) return { response: json({ error: image.error, field: 'image' }, 400) };
  return { user, image };
}

/**
 * Lỗi gọi AI: ghi log; nếu do cấu hình (khoá sai, hết tiền, model sai) thì báo admin — tối đa 1 lần / giờ
 * để khách tự nhập trong lúc chờ sửa, admin không bị ngập thông báo.
 */
async function reportOcrError(request, env, error, what) {
  const code = (error && error.code) || 'ai_upstream';
  console.error('[ocr] đọc ' + what + ' lỗi', code, error && error.message);
  if (!['ai_key', 'ai_funds', 'ai_request'].includes(code)) return;
  if (!(await checkRateLimit(request, 'ocr-alert:' + code, 1, 3600))) return;
  await notify(env, {
    type: 'ai.error', module: 'tich-hop', link: '/admin/tich-hop',
    title: 'AI đọc ảnh đang lỗi — khách phải tự nhập',
    body: String((error && error.message) || code).slice(0, 280),
  }).catch(() => {});
}

/** Gửi SMS lỗi do cấu hình eSMS (sai khoá, hết tiền, brandname / mẫu tin sai) → báo admin, tối đa 1 lần / giờ. */
async function reportSmsError(request, env, sent) {
  if (!/^esms_(101|102|103|104|118|146)$/.test(String(sent.error || ''))) return;
  if (!(await checkRateLimit(request, 'sms-alert:' + sent.error, 1, 3600))) return;
  await notify(env, {
    type: 'sms.error', module: 'tich-hop', link: '/admin/tich-hop',
    title: 'Không gửi được SMS OTP — khách chưa đăng ký bảo hiểm được',
    body: String(sent.message || sent.error).slice(0, 280),
  }).catch(() => {});
}

async function reportMailError(request, env, sent) {
  if (!/^mail_(auth|limit|not_configured)$/.test(String(sent.error || ''))) return;
  if (!(await checkRateLimit(request, 'mail-alert:' + sent.error, 1, 3600))) return;
  await notify(env, {
    type: 'mail.error', module: 'tich-hop', link: '/admin/tich-hop',
    title: 'Không gửi được email mã OTP — khách chưa đăng ký bảo hiểm được',
    body: String(sent.message || sent.error).slice(0, 280),
  }).catch(() => {});
}

/** GET /insurance/apply/channel — mã OTP sẽ gửi qua 'sms' hay 'email' (để trang đăng ký ghi đúng nơi nhận mã). */
async function applyChannel(env) {
  return json({ channel: await otpChannel(env) }, 200, { 'Cache-Control': 'no-store' });
}

/** POST /insurance/scan/id { image } — ảnh CCCD / VNeID → thông tin để điền form (khách kiểm tra lại). Ảnh không được lưu. */
async function scanId(request, env) {
  const guard = await scanGuard(request, env, 'id');
  if (guard.response) return guard.response;
  let fields = null;
  try {
    fields = await readIdCard(env, guard.image);
  } catch (error) {
    await reportOcrError(request, env, error, 'CCCD');
    return bad('Chưa đọc được ảnh lúc này, vui lòng thử lại hoặc tự nhập thông tin', 502);
  }
  if (!fields || (!fields.idNumber && !fields.name)) {
    return json({ error: 'Không đọc được thông tin trên ảnh. Hãy chụp rõ, đủ sáng mặt trước CCCD hoặc màn hình thẻ trên VNeID, hoặc tự nhập.', code: 'unreadable' }, 422);
  }
  return json({ fields, source: 'ai' }, 200, { 'Cache-Control': 'private, no-store' });
}

/** POST /insurance/scan/serial { image } — ảnh số seri trên bao bì → { serial, used }. */
async function scanSerial(request, env) {
  const guard = await scanGuard(request, env, 'serial');
  if (guard.response) return guard.response;
  let serial = '';
  try {
    serial = await readSerial(env, guard.image);
  } catch (error) {
    await reportOcrError(request, env, error, 'seri');
    return bad('Chưa đọc được ảnh lúc này, vui lòng thử lại hoặc tự nhập số seri', 502);
  }
  if (!serial) {
    return json({ error: 'Không đọc được số seri trên ảnh. Hãy chụp gần, rõ nét phần in số seri trên bao bì, hoặc tự nhập.', code: 'unreadable' }, 422);
  }
  return json({ serial, used: await serialUsed(env, serial) });
}

/** POST /insurance/serial/check { serial } — số seri máy khách tự quét được (mã vạch / QR): chuẩn hoá + đã dùng chưa. */
async function checkSerialCode(request, env) {
  const { user, response } = await requireUser(request, env);
  if (response) return response;
  if (!(await checkRateLimit(request, 'ins-serial-check:' + user.id, 30, 600))) {
    return bad('Bạn thử quá nhiều lần, vui lòng đợi ít phút', 429);
  }
  let body;
  try { body = await request.json(); } catch (_) { return bad('Dữ liệu không hợp lệ'); }
  const serial = normalizeSerial(body && body.serial);
  if (!serial) return json({ error: 'Mã quét được không phải số seri hợp lệ (4–32 chữ và số)', code: 'unreadable' }, 422);
  return json({ serial, used: await serialUsed(env, serial) });
}

/** Quyền lợi của bảo hiểm khách chọn (gói trong chương trình); chưa ghi số tiền → mức chung của chương trình. */
function benefitFor(options, insurer, program) {
  const option = options.find((o) => o.key === insurer);
  return Number((option && option.amount) || program.benefit_amount || 0);
}

/**
 * Phần kiểm tra chung của "gửi OTP" và "xác nhận OTP": chương trình còn chạy, bản yêu cầu hợp lệ, seri chưa dùng,
 * ảnh seri hợp lệ, còn suất. payloadHash = băm nội dung khách đã xem trước (kể cả ảnh seri) — mã OTP chỉ xác nhận
 * đúng nội dung đó; đổi bất kỳ ô nào thì phải gửi lại mã.
 */
async function checkApply(env, user, body) {
  const policyCode = cleanText(body && body.policyCode, 40).toUpperCase();
  if (policyCode) return checkOrderApply(env, user, body, policyCode);
  const program = await activeProgram(env);
  if (!program) return { response: bad('Chương trình tặng bảo hiểm đang tạm dừng', 409) };
  const now = Math.floor(Date.now() / 1000);
  if (program.ends_at && Number(program.ends_at) < now) return { response: bad('Chương trình đã kết thúc', 409) };
  const options = programInsurers(program);
  const checked = validateApplication(body && body.application, options.map((o) => o.key));
  if (checked.error) return { response: json({ error: checked.error, field: checked.field }, 400) };
  // Gạo tím than: 1 số seri; loại khác: đủ min_order_kg (10kg = 2 túi 5kg) → 2 số seri khác nhau, mỗi số một ảnh.
  const riceType = body.application.riceType === 'tim-than' ? 'tim-than' : body.application.riceType === 'other' ? 'other' : '';
  if (!riceType) return { response: json({ error: 'Vui lòng chọn loại gạo bạn đã mua', field: 'riceType' }, 400) };
  const needTwo = serialsNeeded(riceType, program.min_order_kg) > 1;
  const serial = normalizeSerial(body.application.serial);
  if (!serial) return { response: json({ error: 'Số seri gồm 4–32 chữ và số, như in trên bao bì', field: 'serial' }, 400) };
  const serialRead = normalizeSerial(body.application.serialRead);
  const proof = await parseProof(body.serialPhoto);
  if (proof.error) return { response: json({ error: 'Vui lòng chụp ảnh số seri trên bao bì', field: 'serialPhoto' }, 400) };
  if (await serialUsed(env, serial)) return { response: json({ error: serialUsedMessage(serial), field: 'serial', code: 'serial_used' }, 409) };
  let serial2 = '';
  let serialRead2 = '';
  let proof2 = null;
  if (needTwo) {
    serial2 = normalizeSerial(body.application.serial2);
    if (!serial2) return { response: json({ error: 'Vui lòng chụp số seri của túi thứ 2 (cần đủ ' + Number(program.min_order_kg) + 'kg)', field: 'serial2' }, 400) };
    if (serial2 === serial) return { response: json({ error: 'Hai số seri đang giống nhau. Vui lòng chụp số seri của 2 túi khác nhau.', field: 'serial2' }, 400) };
    serialRead2 = normalizeSerial(body.application.serialRead2);
    proof2 = await parseProof(body.serialPhoto2);
    if (proof2.error) return { response: json({ error: 'Vui lòng chụp ảnh số seri của túi thứ 2', field: 'serialPhoto2' }, 400) };
    if (await serialUsed(env, serial2)) return { response: json({ error: serialUsedMessage(serial2), field: 'serial2', code: 'serial_used' }, 409) };
  }
  const quotaTotal = Number(program.quota_total || 0);
  const budgetTotal = Number(program.budget_total || 0);
  const premiumFee = Number(program.premium_fee || 0);
  const used = await env.DB.prepare(
    "SELECT COUNT(*) AS n, COALESCE(SUM(premium_fee),0) AS s FROM insurance_policies WHERE program_id = ? AND status <> 'cancelled'",
  ).bind(program.id).first();
  if (Number(used.n || 0) >= quotaTotal || (premiumFee > 0 && Number(used.s || 0) + premiumFee > budgetTotal)) {
    return { response: json({ error: 'Chương trình đã hết suất bảo hiểm. Cảm ơn bạn đã quan tâm!', code: 'quota' }, 409) };
  }
  const application = checked.data;
  const payloadHash = createHash('sha256')
    .update(JSON.stringify({ u: user.id, a: application, s: serial, r: serialRead, p: proof.sha256, t: riceType, s2: serial2, r2: serialRead2, p2: proof2 ? proof2.sha256 : '' }))
    .digest('hex');
  const benefitAmount = benefitFor(options, application.insurer, program);
  return { program, application, riceType, serial, serialRead, proof, serial2, serialRead2, proof2, benefitAmount, payloadHash, now };
}

/**
 * Suất của đơn hàng web mà chủ đơn được khai báo: đúng chủ đơn, suất theo đơn, còn hiệu lực (hoặc chờ xác nhận đơn),
 * chưa khai người được bảo hiểm. Trả { row } hoặc { response } (lỗi). Người khác → 404 như không tồn tại.
 */
async function orderSlot(env, user, code) {
  const row = await env.DB.prepare(
    `SELECT i.*, p.name AS program_name, p.duration_days, p.benefits AS program_benefits, o.user_id AS order_user, o.status AS order_status, o.created_at AS order_created
     FROM insurance_policies i LEFT JOIN insurance_programs p ON p.id = i.program_id
     LEFT JOIN orders o ON o.id = i.order_id WHERE i.code = ?`,
  ).bind(code).first();
  if (!row || row.source !== 'order' || (row.order_user !== user.id && row.user_id !== user.id)) {
    return { response: bad('Không tìm thấy suất bảo hiểm này', 404) };
  }
  const now = Math.floor(Date.now() / 1000);
  if (!(row.status === 'issued' || (row.status === 'activated' && !(row.expires_at && Number(row.expires_at) <= now)))) {
    return { response: json({ error: 'Suất bảo hiểm này không còn hiệu lực', code: 'slot_closed' }, 409) };
  }
  if (row.beneficiary_id) {
    return { response: json({ error: 'Suất này đã đăng ký người được bảo hiểm. Cần sửa thông tin, vui lòng liên hệ Việt Cam.', code: 'slot_done' }, 409) };
  }
  if (registration(row).lapsed) {
    return { response: json({ error: LAPSED_MESSAGE, code: 'slot_lapsed' }, 409) };
  }
  return { row };
}

/** Đăng ký cho suất của đơn hàng web: không cần seri / ảnh (suất đã gắn với đơn, đã giữ chỗ trong hạn mức). */
async function checkOrderApply(env, user, body, policyCode) {
  const slot = await orderSlot(env, user, policyCode);
  if (slot.response) return slot;
  const program = await env.DB.prepare('SELECT * FROM insurance_programs WHERE id = ?').bind(slot.row.program_id).first();
  const options = programInsurers(program);
  const checked = validateApplication(body && body.application, options.map((o) => o.key));
  if (checked.error) return { response: json({ error: checked.error, field: checked.field }, 400) };
  const application = checked.data;
  const payloadHash = createHash('sha256').update(JSON.stringify({ u: user.id, a: application, o: policyCode })).digest('hex');
  return { order: slot.row, application, benefitAmount: benefitFor(options, application.insurer, program || {}), payloadHash, now: Math.floor(Date.now() / 1000) };
}

/**
 * GET /insurance/policies/:code/slot — suất theo đơn hàng chủ đơn sắp đăng ký (trang /kich-hoat?suat=…):
 * mã đơn, số thứ tự suất, chương trình (để điền Bản yêu cầu). Đã đăng ký / hết hiệu lực → 409 kèm lý do.
 */
async function orderSlotView(request, env, code) {
  const { user, response } = await requireUser(request, env);
  if (response) return response;
  const slot = await orderSlot(env, user, cleanText(code, 40).toUpperCase());
  if (slot.response) return slot.response;
  const row = slot.row;
  const program = await env.DB.prepare('SELECT * FROM insurance_programs WHERE id = ?').bind(row.program_id).first();
  return json({
    slot: { code: row.code, seq: Number(row.seq || 1), orderCode: row.order_code || '', status: row.status,
      orderConfirmed: ['confirmed', 'shipping', 'completed'].includes(row.order_status), registerBy: registration(row).registerBy },
    program: program ? programView(program) : null,
    account: { name: user.name || '', phone: user.phone || '' },
  }, 200, { 'Cache-Control': 'private, no-store' });
}

/**
 * POST /insurance/apply/otp { application, serialPhoto } — sau khi khách xem trước Bản yêu cầu và bấm "Đồng ý":
 * gửi mã OTP 6 số về số điện thoại (eSMS) hoặc email (Gmail) của Bên mua bảo hiểm — theo kênh chọn trong admin.
 * Trả { otpId, channel, to (đã che), phone, expiresIn }.
 */
async function requestOtp(request, env) {
  const { user, response } = await requireUser(request, env);
  if (response) return response;
  if (!(await checkRateLimit(request, 'ins-otp-ip:' + clientIp(request), 10, 900))) {
    return bad('Bạn yêu cầu mã quá nhiều lần, vui lòng đợi 15 phút', 429);
  }
  if (!(await checkRateLimit(request, 'ins-otp-u:' + user.id, 5, 900))) {
    return bad('Bạn yêu cầu mã quá nhiều lần, vui lòng đợi 15 phút', 429);
  }
  let body;
  try { body = await request.json(); } catch (_) { return bad('Dữ liệu không hợp lệ'); }
  const channel = await otpChannel(env);
  const smsConfig = channel === 'sms' ? await resolveSms(env) : null;
  const mailConfig = channel === 'email' ? await resolveMail(env) : null;
  const mode = channel === 'email' ? (mailReady(mailConfig) ? 'live' : 'off') : await smsMode(env, smsConfig);
  if (mode === 'off') {
    return json({ error: 'Chức năng gửi mã OTP đang được cài đặt, vui lòng quay lại sau hoặc liên hệ Việt Cam', code: 'sms_off' }, 503);
  }
  const ready = await checkApply(env, user, body);
  if (ready.response) return ready.response;
  const phone = normalizeVnPhone(ready.application.buyer.phone);
  if (!phone) return json({ error: 'Số điện thoại của Bên mua bảo hiểm chưa đúng', field: 'buyer.phone' }, 400);
  // Email nhận mã: email Bên mua khai trong Bản yêu cầu, không có thì email tài khoản đang đăng nhập.
  const email = channel === 'email' ? [ready.application.buyer.email, user.email].map((x) => String(x || '').trim().toLowerCase()).find(isEmail) || '' : '';
  if (channel === 'email' && !email) {
    return json({ error: 'Nhập email của Bên mua bảo hiểm để nhận mã OTP', field: 'buyer.email' }, 400);
  }
  const sentTo = channel === 'email' ? email : phone;
  if (!(await checkRateLimit(request, 'ins-otp-p:' + sentTo, 5, 900))) {
    return bad((channel === 'email' ? 'Email' : 'Số điện thoại') + ' này đã nhận quá nhiều mã, vui lòng đợi 15 phút', 429);
  }
  const otpId = crypto.randomUUID();
  const code = String(randomInt(0, 1000000)).padStart(6, '0');
  await env.DB.prepare(
    'INSERT INTO insurance_otps (id, user_id, phone, code_hash, payload_hash, attempts, created_at, expires_at, channel, sent_to) VALUES (?,?,?,?,?,0,?,?,?,?)',
  ).bind(otpId, user.id, phone, otpHash(env, otpId, code), ready.payloadHash, ready.now, ready.now + OTP_TTL_SECONDS, channel, sentTo).run();
  const sent = channel === 'email'
    ? await sendOtpEmail(env, email, code, { config: mailConfig, minutes: Math.round(OTP_TTL_SECONDS / 60) })
    : await sendOtpSms(env, phone, code, otpId, { config: smsConfig });
  if (!sent.ok) {
    await env.DB.prepare('DELETE FROM insurance_otps WHERE id = ?').bind(otpId).run();
    if (channel === 'email') await reportMailError(request, env, sent); else await reportSmsError(request, env, sent);
    return json({ error: channel === 'email' ? 'Không gửi được email mã OTP lúc này, vui lòng thử lại sau ít phút' : 'Không gửi được tin nhắn mã OTP lúc này, vui lòng thử lại sau ít phút', code: sent.error }, 502);
  }
  const out = { otpId, channel, to: channel === 'email' ? maskEmail(email) : maskPhone(phone), phone: maskPhone(phone), expiresIn: OTP_TTL_SECONDS };
  if (mode === 'dev') out.devCode = code; // chỉ khi chạy thử ở máy (OTP_DEV_MODE=1)
  // Chế độ thử của eSMS (sandbox) không gửi tin thật → hiện mã cho NHÂN VIÊN để chạy thử trọn luồng.
  // Khách thường không thấy mã (lỡ để quên sandbox cũng không ai đăng ký được mà không qua điện thoại).
  if (mode === 'sandbox') {
    const access = await loadAccess(env, user.id).catch(() => null);
    if (access && access.isStaff) out.devCode = code;
  }
  return json(out, 200, { 'Cache-Control': 'private, no-store' });
}

/**
 * POST /insurance/apply/confirm { otpId, code, application, serialPhoto } — kiểm tra mã OTP, kiểm tra lại toàn bộ
 * nội dung (phải trùng nội dung lúc gửi mã), lưu ảnh seri vào kho riêng tư và tạo suất CÓ HIỆU LỰC NGAY.
 * Seri trùng (kể cả hai lần gửi đồng thời) bị chỉ mục duy nhất idx_policies_serial chặn.
 */
async function confirmApply(request, env) {
  const { user, response } = await requireUser(request, env);
  if (response) return response;
  if (!(await checkRateLimit(request, 'ins-confirm:' + user.id, 20, 600))) {
    return bad('Bạn thử quá nhiều lần, vui lòng đợi ít phút', 429);
  }
  let body;
  try { body = await request.json(); } catch (_) { return bad('Dữ liệu không hợp lệ'); }
  const otpId = cleanText(body.otpId, 60);
  const code = String(body.code || '').replace(/\D/g, '');
  if (!otpId) return bad('Vui lòng yêu cầu mã OTP trước');
  if (code.length !== 6) return json({ error: 'Mã OTP gồm 6 chữ số', field: 'code' }, 400);
  const now = Math.floor(Date.now() / 1000);
  const otp = await env.DB.prepare('SELECT * FROM insurance_otps WHERE id = ? AND user_id = ?').bind(otpId, user.id).first();
  if (!otp || otp.used_at) return json({ error: 'Mã OTP không còn hiệu lực, vui lòng gửi lại mã', code: 'otp_expired' }, 409);
  if (Number(otp.expires_at) < now) return json({ error: 'Mã OTP đã hết hạn, vui lòng gửi lại mã', code: 'otp_expired' }, 409);
  // Tăng số lần thử TRƯỚC khi so mã — hai yêu cầu đồng thời không vượt được giới hạn.
  const counted = await env.DB.prepare(
    'UPDATE insurance_otps SET attempts = attempts + 1 WHERE id = ? AND attempts < ? AND used_at IS NULL',
  ).bind(otpId, OTP_MAX_ATTEMPTS).run();
  if (!counted.meta || !counted.meta.changes) {
    return json({ error: 'Bạn đã nhập sai quá ' + OTP_MAX_ATTEMPTS + ' lần, vui lòng gửi lại mã mới', code: 'otp_expired' }, 409);
  }
  const expected = Buffer.from(String(otp.code_hash), 'hex');
  const given = Buffer.from(otpHash(env, otpId, code), 'hex');
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) {
    const left = OTP_MAX_ATTEMPTS - Number(otp.attempts || 0) - 1;
    return json({ error: left > 0 ? 'Mã OTP không đúng, bạn còn ' + left + ' lần thử' : 'Mã OTP không đúng. Vui lòng gửi lại mã mới.', field: 'code', code: left > 0 ? 'otp_wrong' : 'otp_expired' }, 400);
  }
  const ready = await checkApply(env, user, body);
  if (ready.response) return ready.response;
  if (ready.payloadHash !== otp.payload_hash) {
    return json({ error: 'Thông tin đã thay đổi sau khi gửi mã. Vui lòng xem lại bản yêu cầu và gửi lại mã OTP.', code: 'otp_payload' }, 409);
  }
  const consumed = await env.DB.prepare('UPDATE insurance_otps SET used_at = ? WHERE id = ? AND used_at IS NULL').bind(now, otpId).run();
  if (!consumed.meta || !consumed.meta.changes) return json({ error: 'Mã OTP đã được sử dụng', code: 'otp_expired' }, 409);
  if (ready.order) return confirmOrderApply(request, env, user, otp, ready);
  if (!env.PRIVATE_STORAGE) return bad('Chưa cấu hình kho lưu trữ ảnh, vui lòng liên hệ Việt Cam', 503);

  const { program, application, riceType, serial, serialRead, proof, serial2, serialRead2, proof2, benefitAmount } = ready;
  const premiumFee = Number(program.premium_fee || 0);
  const quotaTotal = Number(program.quota_total || 0);
  const budgetTotal = Number(program.budget_total || 0);
  const durationDays = Number(program.duration_days || 30);
  const policyCode = newPolicyCode(now) + '-P';
  const proofKey = 'insurance/' + user.id + '/' + policyCode + '-seri.' + PROOF_TYPES[proof.type];
  await env.PRIVATE_STORAGE.put(proofKey, proof.bytes, { httpMetadata: { contentType: proof.type } });
  const proofKey2 = proof2 ? 'insurance/' + user.id + '/' + policyCode + '-seri2.' + PROOF_TYPES[proof2.type] : null;
  const dropProof = () => (env.PRIVATE_STORAGE.remove
    ? Promise.all([proofKey, proofKey2].filter(Boolean).map((key) => env.PRIVATE_STORAGE.remove(key).catch(() => {}))) : null);
  if (proof2) {
    try {
      await env.PRIVATE_STORAGE.put(proofKey2, proof2.bytes, { httpMetadata: { contentType: proof2.type } });
    } catch (error) {
      await dropProof();
      throw error;
    }
  }
  const buyer = application.buyer;
  const insured = application.insured;
  const otpByEmail = otp.channel === 'email';
  const stored = { ...application, riceType, serial, serialRead, serial2, serialRead2, otpPhone: otp.phone, otpChannel: otpByEmail ? 'email' : 'sms', confirmedAt: now };
  if (otpByEmail) stored.otpEmail = otp.sent_to || '';
  try {
    await env.DB.batch([
      // Một số seri có thể nằm ở cột serial hoặc serial2 nên chỉ mục duy nhất từng cột chưa đủ: xếp hàng các lần đăng ký
      // rồi kiểm tra chéo hai cột ngay trong giao dịch.
      env.DB.prepare("SELECT 1 AS ok FROM (SELECT pg_advisory_xact_lock(hashtext('insurance-serial'))) AS l"),
      env.DB.prepare(
        `SELECT 1 / (CASE WHEN EXISTS (SELECT 1 FROM insurance_policies WHERE status <> 'cancelled'
           AND (serial IN (?, ?) OR serial2 IN (?, ?))) THEN 0 ELSE 1 END) AS ok`,
      ).bind(serial, serial2 || serial, serial, serial2 || serial),
      env.DB.prepare(
        `INSERT INTO insurance_policies (id, code, program_id, order_code, order_id, seq, product_name,
           customer_name, customer_phone, customer_email, beneficiary_name, beneficiary_id, beneficiary_dob,
           beneficiary_gender, beneficiary_phone, beneficiary_email,
           status, premium_fee, premium_status, benefit_amount, qr_token, agent_code, issued_at, activated_at, expires_at,
           source, user_id, beneficiary_relation, id_hash, consent_at, consent_version, consent_ip, consent_ua,
           proof_key, proof_sha256, serial, application, phone_verified_at, insurer, rice_type, serial2, proof_key2, proof_sha256_2)
         VALUES (?,?,?,NULL,NULL,1,?,?,?,?,?,?,?,?,?,?,'activated',?,'pending',?,?,NULL,?,?,?,'packaging',?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      ).bind(
        crypto.randomUUID(), policyCode, program.id, (riceType === 'tim-than' ? 'Gạo tím than · ' : '') + 'Seri ' + serial + (serial2 ? ' + ' + serial2 : ''),
        buyer.name, buyer.phone, buyer.email || '',
        insured.name, insured.idNumber, insured.dob, insured.gender, insured.phone, insured.email || null,
        premiumFee, benefitAmount, newToken(), now, now, now + durationDays * 86400,
        user.id, application.insuredSameAsBuyer ? 'self' : 'relative', await cccdHash(insured.idNumber),
        now, application.version, clientIp(request), cleanText(request.headers.get('user-agent'), 300),
        proofKey, proof.sha256, serial, JSON.stringify(stored), otpByEmail ? null : now,
        application.insurer, riceType, serial2 || null, proofKey2, proof2 ? proof2.sha256 : null,
      ),
      env.DB.prepare(
        `SELECT 1 / (CASE WHEN (SELECT COUNT(*) FROM insurance_policies WHERE program_id = ? AND status <> 'cancelled') <= ?
             AND (? <= 0 OR (SELECT COALESCE(SUM(premium_fee),0) FROM insurance_policies WHERE program_id = ? AND status <> 'cancelled') <= ?)
           THEN 1 ELSE 0 END) AS ok`,
      ).bind(program.id, quotaTotal, premiumFee, program.id, budgetTotal),
    ]);
  } catch (error) {
    await dropProof();
    const msg = String((error && error.message) || error);
    if (/duplicate key|unique|division by zero/i.test(msg)) {
      const taken = (await serialUsed(env, serial)) ? 'serial' : serial2 && (await serialUsed(env, serial2)) ? 'serial2' : '';
      if (taken) return json({ error: serialUsedMessage(taken === 'serial' ? serial : serial2), field: taken, code: 'serial_used' }, 409);
    }
    if (/division by zero/i.test(msg)) return json({ error: 'Chương trình đã hết suất bảo hiểm. Cảm ơn bạn đã quan tâm!', code: 'quota' }, 409);
    throw error;
  }
  const row = await env.DB.prepare(SELECT_POLICY + ' WHERE i.code = ?').bind(policyCode).first();
  const edited = [[serialRead, serial], [serialRead2, serial2]].filter(([read, typed]) => read && read !== typed).map(([read]) => read);
  await notify(env, {
    type: 'insurance.registered', module: 'bao-hiem', ref: policyCode, link: '/admin/bao-hiem?q=' + policyCode,
    title: 'Đăng ký bảo hiểm mới ' + policyCode,
    body: buyer.name + ' · ' + INSURER_NAMES[application.insurer] + ' · seri ' + serial + (serial2 ? ' + ' + serial2 : '') + (application.insuredSameAsBuyer ? '' : ' · NĐBH: ' + insured.name) +
      (edited.length ? ' · KHÁCH SỬA SERI (ảnh đọc ra ' + edited.join(', ') + ')' : ''),
  }).catch(() => {});
  return json({ ok: true, policy: mineView(row) }, 201);
}

/**
 * Xác nhận OTP cho suất theo đơn hàng: ghi Bản yêu cầu vào suất có sẵn. Đơn đã được xác nhận → có hiệu lực
 * và tính thời hạn từ lúc này; chưa xác nhận → giữ 'issued', có hiệu lực khi Việt Cam xác nhận đơn (activateOrderPolicies).
 */
async function confirmOrderApply(request, env, user, otp, ready) {
  const { order: row, application, now } = ready;
  const buyer = application.buyer;
  const insured = application.insured;
  const otpByEmail = otp.channel === 'email';
  const stored = { ...application, serial: '', serialRead: '', orderCode: row.order_code || '', otpPhone: otp.phone, otpChannel: otpByEmail ? 'email' : 'sms', confirmedAt: now };
  if (otpByEmail) stored.otpEmail = otp.sent_to || '';
  const result = await env.DB.prepare(
    `UPDATE insurance_policies SET customer_name = ?, customer_phone = ?, customer_email = ?,
       beneficiary_name = ?, beneficiary_id = ?, beneficiary_dob = ?, beneficiary_gender = ?, beneficiary_phone = ?,
       beneficiary_email = ?, beneficiary_relation = ?, id_hash = ?, user_id = COALESCE(user_id, ?),
       consent_at = ?, consent_version = ?, consent_ip = ?, consent_ua = ?, application = ?, phone_verified_at = ?,
       insurer = ?, benefit_amount = ?
     WHERE code = ? AND (beneficiary_id IS NULL OR beneficiary_id = '') AND status IN ('issued', 'activated')`,
  ).bind(
    buyer.name, buyer.phone, buyer.email || '',
    insured.name, insured.idNumber, insured.dob, insured.gender, insured.phone, insured.email || null,
    application.insuredSameAsBuyer ? 'self' : 'relative', await cccdHash(insured.idNumber), user.id,
    now, application.version, clientIp(request), cleanText(request.headers.get('user-agent'), 300),
    JSON.stringify(stored), otpByEmail ? null : now, application.insurer, ready.benefitAmount, row.code,
  ).run();
  if (!result.meta || !result.meta.changes) {
    return json({ error: 'Suất này đã đăng ký người được bảo hiểm. Cần sửa thông tin, vui lòng liên hệ Việt Cam.', code: 'slot_done' }, 409);
  }
  if (row.order_code) await activateOrderPolicies(env, row.order_code);
  const updated = await env.DB.prepare(SELECT_POLICY + ' WHERE i.code = ?').bind(row.code).first();
  await notify(env, {
    type: 'insurance.registered', module: 'bao-hiem', ref: row.code, link: '/admin/bao-hiem?q=' + row.code,
    title: 'Đăng ký bảo hiểm ' + row.code,
    body: buyer.name + ' · ' + INSURER_NAMES[application.insurer] + ' · đơn ' + (row.order_code || '') + ' · suất ' + (row.seq || 1) + (application.insuredSameAsBuyer ? '' : ' · NĐBH: ' + insured.name),
  }).catch(() => {});
  return json({ ok: true, policy: { ...mineView(updated), orderCode: row.order_code || '' } }, 201);
}

/**
 * GET /insurance/policies/:code/application — Bản yêu cầu bảo hiểm (IE_1) khách đã ký khi đăng ký bằng QR bao bì.
 * Có số CCCD đầy đủ nên chỉ trả cho chính tài khoản đã đăng ký suất; người khác → 404.
 * Trình duyệt tự điền lại mẫu Word từ dữ liệu này (đúng nội dung lúc khách xác nhận OTP).
 */
async function applicationOf(request, env, code) {
  const { user, response } = await requireUser(request, env);
  if (response) return response;
  if (!(await checkRateLimit(request, 'ins-app:' + user.id, 30, 60))) {
    return bad('Bạn thử quá nhiều lần, vui lòng đợi một phút', 429);
  }
  const row = await env.DB.prepare(SELECT_POLICY + ' WHERE i.code = ?').bind(cleanText(code, 40).toUpperCase()).first();
  if (!row || row.user_id !== user.id) return bad('Không tìm thấy suất bảo hiểm này', 404);
  const app = parseApplication(row.application);
  if (!app || row.insurer === 'mic') return bad('Suất này không đăng ký bằng Bản yêu cầu bảo hiểm', 409);
  const { otpPhone, otpEmail, otpChannel, ...application } = app;
  return json({
    application: {
      code: row.code,
      status: row.status,
      programName: row.program_name || '',
      durationDays: Number(row.duration_days || 30),
      startAt: Number(row.activated_at || app.confirmedAt || 0),
      signedAt: Number(row.phone_verified_at || app.confirmedAt || row.activated_at || 0),
      data: application,
    },
  }, 200, { 'Cache-Control': 'private, no-store' });
}

/**
 * Chủ đơn khai người được bảo hiểm cho một suất của đơn web (đơn đã xác nhận thì có hiệu lực từ lúc khai).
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
    `SELECT i.*, o.user_id AS order_user, o.created_at AS order_created FROM insurance_policies i
     LEFT JOIN orders o ON o.id = i.order_id WHERE i.code = ?`,
  ).bind(cleanText(code, 40).toUpperCase()).first();
  // Không phải chủ đơn → trả 404 như không tồn tại (không lộ mã suất của người khác).
  if (!row || row.source === 'packaging' || (row.order_user !== user.id && row.user_id !== user.id)) {
    return bad('Không tìm thấy suất bảo hiểm này', 404);
  }
  const now = Math.floor(Date.now() / 1000);
  // 'issued' = đơn chưa được xác nhận (khai trước được); 'activated' còn hạn.
  if (!(row.status === 'issued' || (row.status === 'activated' && !(row.expires_at && Number(row.expires_at) <= now)))) {
    return bad('Suất bảo hiểm này không còn hiệu lực', 409);
  }
  if (row.beneficiary_id) {
    return bad('Suất này đã khai báo người được bảo hiểm. Cần sửa thông tin, vui lòng liên hệ Việt Cam.', 409);
  }
  if (registration(row).lapsed) {
    return json({ error: LAPSED_MESSAGE, code: 'slot_lapsed' }, 409);
  }
  const checked = validateInsured(body, { name: row.customer_name || user.name, phone: row.customer_phone || user.phone, email: row.customer_email || user.email });
  if (checked.error) return json({ error: checked.error, field: checked.field }, 400);
  const { relation, name, idNumber: cccd, dob, gender, phone, email } = checked.data;
  if (body.consent !== true) {
    return json({ error: 'Vui lòng đồng ý chia sẻ thông tin cho đơn vị bảo hiểm', field: 'consent' }, 400);
  }
  const result = await env.DB.prepare(
    `UPDATE insurance_policies SET beneficiary_name = ?, beneficiary_id = ?, beneficiary_dob = ?, beneficiary_relation = ?,
       beneficiary_gender = ?, beneficiary_phone = ?, beneficiary_email = ?,
       id_hash = ?, user_id = COALESCE(user_id, ?), consent_at = ?, consent_version = ?, consent_ip = ?, consent_ua = ?, insurer = 'baominh'
     WHERE code = ? AND (beneficiary_id IS NULL OR beneficiary_id = '')`,
  ).bind(
    name, cccd, dob, relation, gender, phone, email || null, await cccdHash(cccd), user.id, now, CONSENT_VERSION, clientIp(request),
    cleanText(request.headers.get('user-agent'), 300), row.code,
  ).run();
  if (!result.meta || !result.meta.changes) {
    return bad('Suất này đã khai báo người được bảo hiểm. Cần sửa thông tin, vui lòng liên hệ Việt Cam.', 409);
  }
  if (row.order_code) await activateOrderPolicies(env, row.order_code);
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
  return json({ certificate: certificateData(row, status) }, 200, { 'Cache-Control': 'private, no-store' });
}

/** Suất bảo hiểm khách đã kích hoạt bằng tài khoản của mình. */
async function mine(request, env) {
  const { user, response } = await requireUser(request, env);
  if (response) return response;
  const { results } = await env.DB.prepare(
    SELECT_POLICY + ' WHERE i.user_id = ? ORDER BY COALESCE(i.activated_at, i.issued_at) DESC LIMIT 20',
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
  if (segments[1] === 'scan' && segments[2] === 'id' && request.method === 'POST') return scanId(request, env);
  if (segments[1] === 'scan' && segments[2] === 'serial' && request.method === 'POST') return scanSerial(request, env);
  if (segments[1] === 'apply' && segments[2] === 'channel' && request.method === 'GET') return applyChannel(env);
  if (segments[1] === 'serial' && segments[2] === 'check' && request.method === 'POST') return checkSerialCode(request, env);
  if (segments[1] === 'apply' && segments[2] === 'otp' && request.method === 'POST') return requestOtp(request, env);
  if (segments[1] === 'apply' && segments[2] === 'confirm' && request.method === 'POST') return confirmApply(request, env);
  if (segments[1] === 'policies' && segments[2] && segments[3] === 'declare' && request.method === 'POST') {
    return declare(request, env, segments[2]);
  }
  if (segments[1] === 'policies' && segments[2] && segments[3] === 'slot' && request.method === 'GET') {
    return orderSlotView(request, env, segments[2]);
  }
  if (segments[1] === 'policies' && segments[2] && segments[3] === 'application' && request.method === 'GET') {
    return applicationOf(request, env, segments[2]);
  }
  if (segments[1] === 'policies' && segments[2] && segments[3] === 'certificate' && request.method === 'GET') {
    return certificate(request, env, segments[2]);
  }

  return null;
}

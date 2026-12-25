// Admin — chương trình bảo hiểm, suất/quyền lợi (QR), phí bảo hiểm, đại lý.

import { json, bad, cleanText, clampInt, number, cacheDel } from '../../lib/http.js';
import { PROVINCES_34 } from '../../../src/constants/provinces-34.js';
import { paging, searchTerm, nowSeconds, shortCode } from '../../lib/admin.js';
import { INSURER_NAMES, MAX_MIN_ORDER_KG } from '../../../src/lib/insurance-rule.js';
import { activateOrderPolicies, registration, certificateData, cccdHash, cccdInfo, issueForProgram, parseApplication, validateInsured, newToken, parseBenefits, parseQualityItems } from '../../lib/insurance.js';

/** Trường mới (v67): kiểu quyền lợi, bảo hiểm chất lượng gạo. */
function extraProgramFields(body, existing) {
  const out = {
    benefitMode: existing ? (existing.benefit_mode === 'choose' ? 'choose' : 'all') : 'all',
    qualityTitle: existing ? existing.quality_title || null : null,
    qualityItems: existing ? existing.quality_items || null : null,
    registerUrl: existing ? existing.register_url || null : null,
    minOrderKg: existing ? Number(existing.min_order_kg || 0) : 0,
  };
  if (body.minOrderKg !== undefined) {
    const kg = Number(body.minOrderKg);
    if (!Number.isFinite(kg) || kg < 0 || kg > MAX_MIN_ORDER_KG) {
      return { error: 'Số kg tối thiểu để được tặng 1 suất phải từ 0 đến ' + MAX_MIN_ORDER_KG };
    }
    out.minOrderKg = Math.round(kg * 100) / 100;
  }
  if (body.benefitMode !== undefined) out.benefitMode = body.benefitMode === 'choose' ? 'choose' : 'all';
  if (body.qualityTitle !== undefined) out.qualityTitle = cleanText(body.qualityTitle, 120) || null;
  if (body.qualityItems !== undefined) {
    const items = parseQualityItems(JSON.stringify(Array.isArray(body.qualityItems) ? body.qualityItems : []));
    out.qualityItems = items.length ? JSON.stringify(items) : null;
  }
  if (body.registerUrl !== undefined) {
    const raw = cleanText(body.registerUrl, 500);
    if (raw && !safeHttpsUrl(raw)) return { error: 'Link đăng ký bảo hiểm phải là địa chỉ https:// hợp lệ' };
    out.registerUrl = raw || null;
  }
  return { data: out };
}

function safeHttpsUrl(value) {
  try { return new URL(value).protocol === 'https:'; } catch (_) { return false; }
}

async function saveExtraFields(env, id, d) {
  await env.DB.prepare(
    'UPDATE insurance_programs SET benefit_mode = ?, quality_title = ?, quality_items = ?, register_url = ?, min_order_kg = ? WHERE id = ?',
  ).bind(d.benefitMode, d.qualityTitle, d.qualityItems, d.registerUrl, d.minOrderKg, id).run();
}

const POLICY_STATUSES = ['issued', 'activated', 'expired', 'cancelled'];
const PREMIUM_STATUSES = ['pending', 'paid'];
const PROGRAM_STATUSES = ['draft', 'active', 'paused', 'ended'];

/** Khối lượng tối thiểu một túi (kg) để được tính suất; 0 = mọi túi đều tính. */
function minBagKgOf(value, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0 || n > 1000) return Number(fallback || 0);
  return Math.round(n * 100) / 100;
}
const AGENT_TYPES = ['dealer', 'koc', 'ctv'];

// ------------------------------------------------------------- chương trình

async function listPrograms(request, env) {
  const { results } = await env.DB.prepare(
    `SELECT p.*,
            COUNT(i.id) AS issued,
            COALESCE(SUM(CASE WHEN i.status = 'activated' THEN 1 ELSE 0 END),0) AS activated,
            COALESCE(SUM(CASE WHEN i.status NOT IN ('cancelled') THEN i.premium_fee ELSE 0 END),0) AS premium
     FROM insurance_programs p
     LEFT JOIN insurance_policies i ON i.program_id = p.id
     GROUP BY p.id
     ORDER BY p.created_at DESC
     LIMIT 50`,
  ).all();

  return json({
    programs: (results || []).map((p) => {
      const issued = Number(p.issued || 0);
      const premium = Number(p.premium || 0);
      const quotaTotal = Number(p.quota_total || 0);
      const budgetTotal = Number(p.budget_total || 0);
      return {
        id: p.id, code: p.code, name: p.name, partner: p.partner || '', status: p.status,
        quotaTotal, budgetTotal, premiumFee: Number(p.premium_fee || 0),
        benefitAmount: Number(p.benefit_amount || 0), durationDays: Number(p.duration_days || 0),
        minBags: Number(p.min_bags || 1), minBagKg: Number(p.min_bag_kg || 0), minOrderKg: Number(p.min_order_kg || 0), benefits: parseBenefits(p.benefits), startsAt: p.starts_at, endsAt: p.ends_at || 0,
        terms: p.terms || '', createdAt: p.created_at,
        benefitMode: p.benefit_mode === 'choose' ? 'choose' : 'all',
        qualityTitle: p.quality_title || '', qualityItems: parseQualityItems(p.quality_items),
        registerUrl: p.register_url || '',
        issued, activated: Number(p.activated || 0), premium,
        quotaLeft: Math.max(0, quotaTotal - issued),
        budgetLeft: Math.max(0, budgetTotal - premium),
        quotaUsedPercent: quotaTotal > 0 ? Math.min(100, Math.round((issued / quotaTotal) * 100)) : 0,
        budgetUsedPercent: budgetTotal > 0 ? Math.min(100, Math.round((premium / budgetTotal) * 100)) : 0,
      };
    }),
  });
}

async function createProgram(request, env) {
  let body;
  try { body = await request.json(); } catch (_) { return bad('Dữ liệu không hợp lệ'); }

  const name = cleanText(body.name, 160);
  if (!name) return bad('Vui lòng nhập tên chương trình');
  const extra = extraProgramFields(body, null);
  if (extra.error) return bad(extra.error);

  const id = crypto.randomUUID();
  const now = nowSeconds();
  const status = PROGRAM_STATUSES.includes(cleanText(body.status, 20)) ? cleanText(body.status, 20) : 'draft';

  await env.DB.prepare(
    `INSERT INTO insurance_programs (id, code, name, partner, status, quota_total, budget_total,
       premium_fee, benefit_amount, duration_days, min_bags, starts_at, ends_at, terms, created_at, min_bag_kg, benefits)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
  ).bind(
    id, cleanText(body.code, 40).toUpperCase() || shortCode('VC-', 6), name, cleanText(body.partner, 120), status,
    clampInt(body.quotaTotal, 0, 10000000, 0), clampInt(body.budgetTotal, 0, 1000000000000, 0),
    clampInt(body.premiumFee, 0, 100000000, 0), clampInt(body.benefitAmount, 0, 100000000000, 0),
    clampInt(body.durationDays, 1, 3650, 30), clampInt(body.minBags, 1, 1000, 1),
    clampInt(body.startsAt, 0, 4102444800, now), cleanText(body.endsAt, 20) ? clampInt(body.endsAt, 0, 4102444800, 0) : null,
    cleanText(body.terms, 4000), now, minBagKgOf(body.minBagKg, 0),
    JSON.stringify(parseBenefits(JSON.stringify(body.benefits || []))),
  ).run();
  await saveExtraFields(env, id, extra.data);

  return json({ ok: true, id }, 201);
}

async function updateProgram(request, env, id) {
  let body;
  try { body = await request.json(); } catch (_) { return bad('Dữ liệu không hợp lệ'); }

  const existing = await env.DB.prepare('SELECT * FROM insurance_programs WHERE id = ?').bind(id).first();
  if (!existing) return bad('Chương trình không tồn tại', 404);
  const extra = extraProgramFields(body, existing);
  if (extra.error) return bad(extra.error);
  await saveExtraFields(env, id, extra.data);

  const status = body.status !== undefined && PROGRAM_STATUSES.includes(cleanText(body.status, 20))
    ? cleanText(body.status, 20)
    : existing.status;

  await env.DB.prepare(
    `UPDATE insurance_programs SET name = ?, partner = ?, status = ?, quota_total = ?, budget_total = ?,
       premium_fee = ?, benefit_amount = ?, duration_days = ?, min_bags = ?, ends_at = ?, terms = ?,
       min_bag_kg = ?, benefits = ?
     WHERE id = ?`,
  ).bind(
    body.name !== undefined ? cleanText(body.name, 160) || existing.name : existing.name,
    body.partner !== undefined ? cleanText(body.partner, 120) : existing.partner,
    status,
    body.quotaTotal !== undefined ? clampInt(body.quotaTotal, 0, 10000000, existing.quota_total) : existing.quota_total,
    body.budgetTotal !== undefined ? clampInt(body.budgetTotal, 0, 1000000000000, existing.budget_total) : existing.budget_total,
    body.premiumFee !== undefined ? clampInt(body.premiumFee, 0, 100000000, existing.premium_fee) : existing.premium_fee,
    body.benefitAmount !== undefined ? clampInt(body.benefitAmount, 0, 100000000000, existing.benefit_amount) : existing.benefit_amount,
    body.durationDays !== undefined ? clampInt(body.durationDays, 1, 3650, existing.duration_days) : existing.duration_days,
    body.minBags !== undefined ? clampInt(body.minBags, 1, 1000, existing.min_bags) : existing.min_bags,
    body.endsAt !== undefined ? (cleanText(body.endsAt, 20) ? clampInt(body.endsAt, 0, 4102444800, 0) : null) : existing.ends_at,
    body.terms !== undefined ? cleanText(body.terms, 4000) : existing.terms,
    body.minBagKg !== undefined ? minBagKgOf(body.minBagKg, existing.min_bag_kg) : Number(existing.min_bag_kg || 0),
    body.benefits !== undefined ? JSON.stringify(parseBenefits(JSON.stringify(body.benefits))) : existing.benefits,
    id,
  ).run();

  return json({ ok: true, status });
}

async function issuePolicies(request, env, id) {
  const program = await env.DB.prepare('SELECT id FROM insurance_programs WHERE id = ?').bind(id).first();
  if (!program) return bad('Chương trình không tồn tại', 404);

  const result = await issueForProgram(env, id);
  if (!result.ok) return bad(result.error || 'Không cấp được suất bảo hiểm');
  return json(result);
}

// ------------------------------------------------------------------ suất/QR

function policyRow(row) {
  return {
    id: row.id, code: row.code, programId: row.program_id, programName: row.program_name || '',
    programDurationDays: Number(row.duration_days || 0),
    orderCode: row.order_code || '', seq: Number(row.seq || 1), productName: row.product_name || '',
    customerName: row.customer_name || '', customerPhone: row.customer_phone || '',
    customerEmail: row.customer_email || '',
    beneficiaryName: row.beneficiary_name || '', beneficiaryId: row.beneficiary_id || '',
    status: row.status, premiumFee: Number(row.premium_fee || 0), premiumStatus: row.premium_status,
    premiumPaidAt: Number(row.premium_paid_at || 0), benefitAmount: Number(row.benefit_amount || 0),
    token: row.qr_token, agentCode: row.agent_code || '',
    issuedAt: row.issued_at, activatedAt: Number(row.activated_at || 0), expiresAt: Number(row.expires_at || 0),
    source: row.source || 'order', relation: row.beneficiary_relation || '', beneficiaryDob: row.beneficiary_dob || '',
    consentAt: Number(row.consent_at || 0), consentVersion: row.consent_version || '',
    // Đủ các ô của Giấy chứng nhận Bảo Minh (giới tính / SĐT / email của người được bảo hiểm; suất cũ: suy ra / của người mua).
    beneficiaryGender: row.beneficiary_gender || cccdInfo(row.beneficiary_id).gender || '',
    beneficiaryPhone: row.beneficiary_phone || (row.beneficiary_id ? row.customer_phone || '' : ''),
    beneficiaryEmail: row.beneficiary_email || '',
    orderStatus: row.order_status || '',
    consentIp: row.consent_ip || '',
    ...registration(row),
    hasInfo: !!row.beneficiary_id,
    // Suất từ QR bao bì: ảnh mua hàng + nơi mua; 'issued' = chờ duyệt.
    awaitingReview: row.source === 'packaging' && row.status === 'issued',
    hasProof: !!row.proof_key,
    purchasePlace: row.purchase_place || '',
    reviewNote: row.review_note || '',
    reviewedAt: Number(row.reviewed_at || 0),
    proofDuplicates: Number(row.proof_dups || 0),
    userPackaging30d: Number(row.user_pkg_30d || 0),
    // Đăng ký theo Bản yêu cầu (QR bao bì): seri + ảnh seri (hasProof), bản yêu cầu đầy đủ, lúc xác nhận OTP.
    serial: row.serial || '',
    serial2: row.serial2 || '',
    hasProof2: !!row.proof_key2,
    riceType: row.rice_type || '',
    insurer: row.insurer || '',
    application: parseApplication(row.application),
    phoneVerifiedAt: Number(row.phone_verified_at || 0),
  };
}

/** Bộ lọc dùng chung cho danh sách & xuất Excel người đăng ký bảo hiểm. */
function policyFilter(url) {
  const status = cleanText(url.searchParams.get('status'), 20);
  const program = cleanText(url.searchParams.get('program'), 60);
  const premium = cleanText(url.searchParams.get('premium'), 20);
  const info = cleanText(url.searchParams.get('info'), 20);
  const source = cleanText(url.searchParams.get('source'), 20);
  const insurer = cleanText(url.searchParams.get('insurer'), 20);
  const q = searchTerm(url);
  const clauses = [];
  const binds = [];
  const now = nowSeconds();
  // 'expired' gồm cả suất đã quá hạn nhưng chưa chuyển trạng thái; 'activated' chỉ suất còn hạn.
  if (status === 'expired') {
    clauses.push("(i.status = 'expired' OR (i.status = 'activated' AND i.expires_at IS NOT NULL AND i.expires_at <= ?))"); binds.push(now);
  } else if (status === 'activated') {
    clauses.push("i.status = 'activated' AND (i.expires_at IS NULL OR i.expires_at > ?)"); binds.push(now);
  } else if (POLICY_STATUSES.includes(status)) { clauses.push('i.status = ?'); binds.push(status); }
  if (PREMIUM_STATUSES.includes(premium)) { clauses.push('i.premium_status = ?'); binds.push(premium); }
  if (program) { clauses.push('i.program_id = ?'); binds.push(program); }
  if (source === 'order' || source === 'packaging') { clauses.push('i.source = ?'); binds.push(source); }
  if (INSURER_NAMES[insurer]) { clauses.push('i.insurer = ?'); binds.push(insurer); }
  if (status === 'review') clauses.push("i.source = 'packaging' AND i.status = 'issued'");
  if (status === 'issued') clauses.push("i.source <> 'packaging'");
  if (info === 'done') clauses.push("(i.beneficiary_id IS NOT NULL AND i.beneficiary_id <> '')");
  if (info === 'missing') clauses.push("(i.beneficiary_id IS NULL OR i.beneficiary_id = '') AND i.status IN ('issued', 'activated')");
  if (q) {
    clauses.push(`(i.code LIKE ? OR i.order_code LIKE ? OR i.customer_phone LIKE ? OR i.customer_name LIKE ? OR i.beneficiary_name LIKE ?
      OR i.beneficiary_id LIKE ? OR i.beneficiary_phone LIKE ? OR i.beneficiary_email LIKE ? OR i.serial LIKE ? OR i.serial2 LIKE ?)`);
    for (let k = 0; k < 10; k++) binds.push('%' + q + '%');
  }
  return { where: clauses.length ? clauses.join(' AND ') : '1 = 1', binds };
}

const POLICY_SELECT = `SELECT i.*, p.name AS program_name, p.duration_days, p.benefits AS program_benefits, o.status AS order_status, o.created_at AS order_created,
    (SELECT COUNT(*) FROM insurance_policies d WHERE i.proof_sha256 IS NOT NULL AND d.proof_sha256 = i.proof_sha256 AND d.id <> i.id) AS proof_dups,
    (SELECT COUNT(*) FROM insurance_policies u WHERE i.source = 'packaging' AND u.user_id = i.user_id AND u.source = 'packaging'
       AND u.id <> i.id AND u.issued_at > i.issued_at - 30 * 86400 AND u.issued_at < i.issued_at + 30 * 86400) AS user_pkg_30d
  FROM insurance_policies i
  LEFT JOIN insurance_programs p ON p.id = i.program_id
  LEFT JOIN orders o ON o.id = i.order_id`;

/** Thống kê nhanh cho màn "Đăng ký bảo hiểm" (toàn bộ, không theo bộ lọc). */
async function registrationStats(env) {
  const now = nowSeconds();
  const row = await env.DB.prepare(
    `SELECT COUNT(*) AS total,
       COALESCE(SUM(CASE WHEN beneficiary_id IS NOT NULL AND beneficiary_id <> '' AND status <> 'cancelled' THEN 1 ELSE 0 END),0) AS registered,
       COALESCE(SUM(CASE WHEN (beneficiary_id IS NULL OR beneficiary_id = '') AND status IN ('issued','activated') THEN 1 ELSE 0 END),0) AS missing,
       COALESCE(SUM(CASE WHEN status = 'issued' AND source <> 'packaging' THEN 1 ELSE 0 END),0) AS pending,
       COALESCE(SUM(CASE WHEN status = 'issued' AND source = 'packaging' THEN 1 ELSE 0 END),0) AS review,
       COALESCE(SUM(CASE WHEN status = 'activated' AND (expires_at IS NULL OR expires_at > ?) THEN 1 ELSE 0 END),0) AS active,
       COALESCE(SUM(CASE WHEN status = 'expired' OR (status = 'activated' AND expires_at IS NOT NULL AND expires_at <= ?) THEN 1 ELSE 0 END),0) AS expired,
       COALESCE(SUM(CASE WHEN status = 'cancelled' THEN 1 ELSE 0 END),0) AS cancelled,
       COALESCE(SUM(CASE WHEN issued_at >= ? THEN 1 ELSE 0 END),0) AS last7
     FROM insurance_policies`,
  ).bind(now, now, now - 7 * 86400).first();
  const n = (k) => Number((row && row[k]) || 0);
  return { total: n('total'), registered: n('registered'), missing: n('missing'), pending: n('pending'), review: n('review'), active: n('active'), expired: n('expired'), cancelled: n('cancelled'), last7: n('last7') };
}

function csvCell(value) {
  const v = String(value === null || value === undefined ? '' : value);
  // Chặn công thức khi mở bằng Excel (=, +, -, @ ở đầu ô) và giữ số CCCD / SĐT dạng chữ (không mất số 0 đầu).
  const safe = /^[=+\-@]/.test(v) ? "'" + v : v;
  return '"' + safe.replace(/"/g, '""') + '"';
}

function vnDateTime(seconds, withTime) {
  if (!seconds) return '';
  const opts = { timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', year: 'numeric' };
  if (withTime) Object.assign(opts, { hour: '2-digit', minute: '2-digit', hour12: false });
  return new Intl.DateTimeFormat('vi-VN', opts).format(new Date(Number(seconds) * 1000));
}

const STATUS_TEXT = { issued: 'Chờ hiệu lực', activated: 'Đang hiệu lực', expired: 'Hết hạn', cancelled: 'Đã huỷ' };

function dmy(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
  return m ? m[3] + '/' + m[2] + '/' + m[1] : '';
}

/** Các cột của Bản yêu cầu bảo hiểm (suất đăng ký theo mẫu IE_1) — suất cũ để trống. */
function applicationCells(row) {
  const app = parseApplication(row.application);
  if (!app) return [row.serial || '', '', '', '', '', '', '', '', '', '', ''];
  const b = app.buyer || {};
  const ben = app.beneficiary || {};
  return [
    [row.serial, row.serial2].filter(Boolean).join(' + '), b.name || '', dmy(b.dob), b.idNumber || '', b.gender || '', b.taxCode || '', b.phone || '', b.email || '',
    b.address || '', ben.mode === 'designated' ? ben.name + ' · CCCD ' + ben.idNumber + ' · ' + ben.relation : 'Theo luật định',
    vnDateTime(row.phone_verified_at, true),
  ];
}

/** GET /admin/policies/export — danh sách người đăng ký bảo hiểm ra CSV (mở bằng Excel), theo bộ lọc đang chọn. */
async function exportPolicies(request, env, url) {
  const { where, binds } = policyFilter(url);
  const { results } = await env.DB.prepare(POLICY_SELECT + ` WHERE ${where} ORDER BY i.issued_at DESC LIMIT 10000`).bind(...binds).all();
  const now = nowSeconds();
  const head = ['Mã suất', 'Bảo hiểm', 'Trạng thái', 'Họ và tên NĐBH', 'Ngày sinh', 'Số CCCD/Hộ chiếu', 'Giới tính', 'Mối quan hệ với BMBH',
    'Số điện thoại', 'Email', 'Hiệu lực từ', 'Hiệu lực đến', 'Ngày cấp', 'Mã đơn', 'Người mua', 'SĐT người mua', 'Email người mua',
    'Sản phẩm', 'Nguồn', 'Ngày đăng ký', 'Đồng ý chia sẻ lúc', 'Nơi mua (QR bao bì)', 'Ghi chú duyệt',
    'Số seri', 'BMBH: Họ tên', 'BMBH: Ngày sinh', 'BMBH: CCCD', 'BMBH: Giới tính', 'BMBH: Mã số thuế', 'BMBH: Điện thoại',
    'BMBH: Email', 'BMBH: Địa chỉ', 'Người thụ hưởng', 'Xác nhận OTP lúc'];
  const lines = [head.map(csvCell).join(',')];
  for (const row of results || []) {
    const status = row.status === 'activated' && row.expires_at && Number(row.expires_at) <= now ? 'expired' : row.status;
    const c = certificateData(row, status);
    const dob = /^(\d{4})-(\d{2})-(\d{2})$/.exec(c.insured.dob || '');
    lines.push([
      row.code, INSURER_NAMES[row.insurer] || 'Chưa chọn', row.source === 'packaging' && status === 'issued' ? 'Chờ duyệt' : registration(row, now).lapsed ? 'Quá hạn đăng ký' : STATUS_TEXT[status] || status, c.insured.name.toUpperCase(), dob ? dob[3] + '/' + dob[2] + '/' + dob[1] : '',
      c.insured.idNumber, row.beneficiary_id ? c.insured.gender : '',
      row.beneficiary_id ? c.insured.relationText || (c.insured.relation === 'relative' ? 'Người thân của khách hàng mua gạo Việt Cam' : 'Khách hàng mua gạo Việt Cam') : '',
      row.beneficiary_id ? c.insured.phone : '', row.beneficiary_id ? c.insured.email : '',
      vnDateTime(c.startAt, true), vnDateTime(c.endAt, true), vnDateTime(c.issuedAt),
      row.order_code || '', row.customer_name || '', row.customer_phone || '', row.customer_email || '',
      row.product_name || '', row.source === 'packaging' ? 'QR trên bao bì' : 'Đơn hàng web',
      vnDateTime(row.issued_at, true), vnDateTime(row.consent_at, true),
      row.purchase_place || '', row.review_note || '',
      ...applicationCells(row),
    ].map(csvCell).join(','));
  }
  const stamp = new Date().toISOString().slice(0, 10);
  return new Response('\uFEFF' + lines.join('\r\n'), {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="dang-ky-bao-hiem-' + stamp + '.csv"',
      'Cache-Control': 'private, no-store',
    },
  });
}

/** GET /admin/policies/:code/certificate — dữ liệu điền Giấy chứng nhận (Word) cho admin. */
async function policyCertificate(request, env, code) {
  const row = await env.DB.prepare(POLICY_SELECT + ' WHERE i.code = ?').bind(code).first();
  if (!row) return bad('Không tìm thấy suất bảo hiểm', 404);
  if (row.insurer === 'mic') return bad('Suất MIC An Tâm: Giấy chứng nhận do MIC cấp', 409);
  if (!row.beneficiary_id) return bad('Suất này chưa có thông tin người được bảo hiểm', 409);
  const now = nowSeconds();
  const status = row.status === 'activated' && row.expires_at && Number(row.expires_at) <= now ? 'expired' : row.status;
  return json({ certificate: certificateData(row, status) }, 200, { 'Cache-Control': 'private, no-store' });
}

async function listPolicies(request, env, url) {
  const { page, pageSize, offset } = paging(url, 30);
  const { where, binds } = policyFilter(url);
  const [rows, totalRow, stats] = await Promise.all([
    env.DB.prepare(POLICY_SELECT + ` WHERE ${where} ORDER BY i.issued_at DESC, i.seq ASC LIMIT ? OFFSET ?`).bind(...binds, pageSize, offset).all(),
    env.DB.prepare(`SELECT COUNT(*) AS n FROM insurance_policies i WHERE ${where}`).bind(...binds).first(),
    registrationStats(env),
  ]);
  const total = Number((totalRow && totalRow.n) || 0);
  return json({
    policies: (rows.results || []).map(policyRow),
    stats,
    summary: { issued: stats.total, activated: stats.active, cancelled: stats.cancelled, premium: 0 },
    total,
    page,
    hasMore: offset + (rows.results || []).length < total,
  }, 200, { 'Cache-Control': 'private, no-store' });
}

async function getPolicy(request, env, code) {
  const row = await env.DB.prepare(
    `SELECT i.*, p.name AS program_name, p.duration_days
     FROM insurance_policies i LEFT JOIN insurance_programs p ON p.id = i.program_id
     WHERE i.code = ?`,
  ).bind(code).first();
  if (!row) return bad('Không tìm thấy suất bảo hiểm', 404);
  return json({ policy: policyRow(row) });
}

async function updatePolicy(request, env, code) {
  let body;
  try { body = await request.json(); } catch (_) { return bad('Dữ liệu không hợp lệ'); }

  const existing = await env.DB.prepare(
    `SELECT i.*, p.duration_days FROM insurance_policies i
     LEFT JOIN insurance_programs p ON p.id = i.program_id WHERE i.code = ?`,
  ).bind(code).first();
  if (!existing) return bad('Không tìm thấy suất bảo hiểm', 404);

  // Thông tin người được bảo hiểm theo Giấy chứng nhận (admin sửa khi khách báo nhầm) — kiểm tra trước khi ghi gì.
  let insured = null;
  if (body.insured && typeof body.insured === 'object') {
    const checked = validateInsured(body.insured, {});
    if (checked.error) return json({ error: checked.error, field: checked.field }, 400);
    insured = checked.data;
  }

  const status = body.status !== undefined && POLICY_STATUSES.includes(cleanText(body.status, 20))
    ? cleanText(body.status, 20)
    : existing.status;
  const premiumStatus = body.premiumStatus !== undefined && PREMIUM_STATUSES.includes(cleanText(body.premiumStatus, 20))
    ? cleanText(body.premiumStatus, 20)
    : existing.premium_status;

  const now = nowSeconds();
  const justActivated = status === 'activated' && existing.status !== 'activated';
  const activatedAt = justActivated ? now : Number(existing.activated_at || 0);
  const durationDays = Number(existing.duration_days || 30);
  const expiresAt = justActivated
    ? now + durationDays * 86400
    : Number(body.expiresAt || existing.expires_at || 0) || null;

  await env.DB.prepare(
    `UPDATE insurance_policies SET status = ?, premium_status = ?, premium_paid_at = ?,
       beneficiary_name = ?, beneficiary_id = ?, beneficiary_dob = ?, agent_code = ?,
       customer_name = ?, customer_phone = ?, activated_at = ?, expires_at = ?
     WHERE code = ?`,
  ).bind(
    status,
    premiumStatus,
    premiumStatus === 'paid' ? Number(existing.premium_paid_at || 0) || now : null,
    body.beneficiaryName !== undefined ? cleanText(body.beneficiaryName, 120) : existing.beneficiary_name,
    body.beneficiaryId !== undefined ? cleanText(body.beneficiaryId, 40) : existing.beneficiary_id,
    body.beneficiaryDob !== undefined ? cleanText(body.beneficiaryDob, 20) : existing.beneficiary_dob,
    body.agentCode !== undefined ? cleanText(body.agentCode, 40) : existing.agent_code,
    body.customerName !== undefined ? cleanText(body.customerName, 120) : existing.customer_name,
    body.customerPhone !== undefined ? cleanText(body.customerPhone, 40) : existing.customer_phone,
    activatedAt || null,
    expiresAt,
    code,
  ).run();

  if (insured) {
    const d = insured;
    await env.DB.prepare(
      `UPDATE insurance_policies SET beneficiary_name = ?, beneficiary_id = ?, beneficiary_dob = ?, beneficiary_gender = ?,
         beneficiary_phone = ?, beneficiary_email = ?, beneficiary_relation = ?, id_hash = ?, insurer = COALESCE(insurer, 'baominh')
       WHERE code = ?`,
    ).bind(d.name, d.idNumber, d.dob, d.gender, d.phone, d.email || null, d.relation, await cccdHash(d.idNumber), code).run();
    // Suất đăng ký theo Bản yêu cầu: sửa luôn bản yêu cầu đã lưu cho khớp (NĐBH là BMBH → sửa cả phần Bên mua bảo hiểm).
    const app = parseApplication(existing.application);
    if (app) {
      const patch = { name: d.name, idNumber: d.idNumber, dob: d.dob, gender: d.gender, phone: d.phone, email: d.email || '' };
      app.insured = { ...app.insured, ...patch };
      if (app.insuredSameAsBuyer) app.buyer = { ...app.buyer, ...patch };
      app.editedAt = now;
      await env.DB.prepare('UPDATE insurance_policies SET application = ? WHERE code = ?').bind(JSON.stringify(app), code).run();
    }
  }

  // Admin khai hộ khách cho suất của đơn đã xác nhận → có hiệu lực từ lúc này.
  if (insured && status === 'issued' && existing.source === 'order' && existing.order_code) {
    await activateOrderPolicies(env, existing.order_code);
  }
  return json({ ok: true, status, premiumStatus });
}

/** GET /admin/policies/:code/proof — ảnh túi gạo / hoá đơn khách gửi khi kích hoạt từ QR bao bì. */
async function policyProof(env, code, second) {
  const row = await env.DB.prepare('SELECT ' + (second ? 'proof_key2' : 'proof_key') + ' AS proof_key FROM insurance_policies WHERE code = ?').bind(code).first();
  if (!row || !row.proof_key || !env.PRIVATE_STORAGE) return bad('Không có ảnh', 404);
  const object = await env.PRIVATE_STORAGE.get(row.proof_key);
  if (!object) return bad('Không tìm thấy ảnh', 404);
  const ext = row.proof_key.split('.').pop();
  const type = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
  return new Response(object.body, {
    headers: {
      'Content-Type': type, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
    },
  });
}

/**
 * POST /admin/policies/:code/review { action: 'approve' | 'reject', note } — duyệt suất bao bì chờ duyệt.
 * Duyệt: có hiệu lực từ lúc này, thời hạn theo chương trình. Từ chối: huỷ suất, lưu lý do (khách xem được).
 */
async function reviewPolicy(request, env, code) {
  let body;
  try { body = await request.json(); } catch (_) { return bad('Dữ liệu không hợp lệ'); }
  const action = cleanText(body.action, 10);
  const note = cleanText(body.note, 300);
  const row = await env.DB.prepare(
    `SELECT i.*, p.duration_days FROM insurance_policies i LEFT JOIN insurance_programs p ON p.id = i.program_id WHERE i.code = ?`,
  ).bind(code).first();
  if (!row) return bad('Không tìm thấy suất bảo hiểm', 404);
  if (row.source !== 'packaging' || row.status !== 'issued') return bad('Suất này không ở trạng thái chờ duyệt', 409);
  const now = nowSeconds();
  if (action === 'reject') {
    if (note.length < 3) return bad('Vui lòng ghi lý do từ chối (khách sẽ thấy lý do này)');
    await env.DB.prepare(
      "UPDATE insurance_policies SET status = 'cancelled', review_note = ?, reviewed_at = ? WHERE code = ? AND status = 'issued'",
    ).bind(note, now, code).run();
    return json({ ok: true, status: 'cancelled' });
  }
  if (action !== 'approve') return bad('Thao tác không hợp lệ');
  // Từ 22/12/2026 một người được đăng ký nhiều suất (mỗi túi gạo một suất) — không chặn theo CCCD nữa.
  const expiresAt = now + Number(row.duration_days || 30) * 86400;
  const result = await env.DB.prepare(
    `UPDATE insurance_policies SET status = 'activated', activated_at = ?, expires_at = ?, review_note = ?, reviewed_at = ?
     WHERE code = ? AND status = 'issued'`,
  ).bind(now, expiresAt, note || null, now, code).run();
  if (!result.meta || !result.meta.changes) return bad('Suất đã được xử lý', 409);
  return json({ ok: true, status: 'activated', activatedAt: now, expiresAt });
}

async function regenerateQr(request, env, code) {
  const token = newToken();
  const result = await env.DB.prepare('UPDATE insurance_policies SET qr_token = ? WHERE code = ?').bind(token, code).run();
  if (!result.meta || result.meta.changes === 0) return bad('Không tìm thấy suất bảo hiểm', 404);
  return json({ ok: true, token });
}

// ------------------------------------------------------------ phí bảo hiểm

async function listPremiums(request, env, url) {
  const { page, pageSize, offset } = paging(url, 20);
  const status = cleanText(url.searchParams.get('status'), 20);
  const where = PREMIUM_STATUSES.includes(status) ? 'i.premium_status = ?' : '1 = 1';
  const binds = PREMIUM_STATUSES.includes(status) ? [status] : [];

  const [rows, totalRow, sumRow] = await Promise.all([
    env.DB.prepare(
      `SELECT i.*, p.name AS program_name, p.duration_days
       FROM insurance_policies i LEFT JOIN insurance_programs p ON p.id = i.program_id
       WHERE ${where} ORDER BY i.issued_at DESC LIMIT ? OFFSET ?`,
    ).bind(...binds, pageSize, offset).all(),
    env.DB.prepare(`SELECT COUNT(*) AS n FROM insurance_policies i WHERE ${where}`).bind(...binds).first(),
    env.DB.prepare(
      `SELECT COALESCE(SUM(i.premium_fee),0) AS total,
              COALESCE(SUM(CASE WHEN i.premium_status = 'paid' THEN i.premium_fee ELSE 0 END),0) AS paid,
              COALESCE(SUM(CASE WHEN i.premium_status = 'pending' THEN i.premium_fee ELSE 0 END),0) AS pending,
              COALESCE(SUM(CASE WHEN i.premium_status = 'pending' THEN 1 ELSE 0 END),0) AS pending_count
       FROM insurance_policies i`,
    ).first(),
  ]);

  const total = Number((totalRow && totalRow.n) || 0);
  return json({
    premiums: (rows.results || []).map(policyRow),
    summary: {
      total: Number((sumRow && sumRow.total) || 0),
      paid: Number((sumRow && sumRow.paid) || 0),
      pending: Number((sumRow && sumRow.pending) || 0),
      pendingCount: Number((sumRow && sumRow.pending_count) || 0),
    },
    total,
    page,
    hasMore: offset + (rows.results || []).length < total,
  });
}

async function payPremiums(request, env) {
  let body;
  try { body = await request.json(); } catch (_) { return bad('Dữ liệu không hợp lệ'); }

  const now = nowSeconds();
  const codes = Array.isArray(body.codes) ? body.codes.slice(0, 200).map((c) => cleanText(c, 40)).filter(Boolean) : [];

  if (!codes.length) {
    // "Thanh toán toàn bộ phần còn chờ" — một câu UPDATE có WHERE, không quét từng dòng.
    const result = await env.DB.prepare(
      "UPDATE insurance_policies SET premium_status = 'paid', premium_paid_at = ? WHERE premium_status = 'pending'",
    ).bind(now).run();
    return json({ ok: true, updated: Number((result.meta && result.meta.changes) || 0) });
  }

  const statements = codes.map((code) =>
    env.DB.prepare("UPDATE insurance_policies SET premium_status = 'paid', premium_paid_at = ? WHERE code = ? AND premium_status = 'pending'")
      .bind(now, code),
  );
  const results = await env.DB.batch(statements);
  const updated = (results || []).reduce((sum, r) => sum + Number((r && r.meta && r.meta.changes) || 0), 0);
  return json({ ok: true, updated });
}

// ------------------------------------------------------------------ đại lý

// ---------------------------------------------------------- thông tin công khai của đại lý (trang /dai-ly)
const MAX_URL = 600;
/** Ảnh / link: chỉ chấp nhận https://… hoặc ảnh đã tải lên (/api/media/…). */
function safeUrl(value) {
  const v = cleanText(value, MAX_URL);
  if (!v) return '';
  if (/^\/api\/media\/[\w./-]+$/.test(v)) return v;
  try {
    const u = new URL(v);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : null;
  } catch (_) { return null; }
}
function slugify(text) {
  return String(text || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
}
/** Đọc các trường công khai từ body (giữ giá trị cũ khi không gửi). Trả { data } hoặc { error }. */
async function readPublicFields(env, body, existing, id, name) {
  const pick = (key, col, max) => (body[key] !== undefined ? cleanText(body[key], max) : (existing ? existing[col] || '' : ''));
  const data = {
    isPublic: body.isPublic !== undefined ? (body.isPublic ? 1 : 0) : (existing ? Number(existing.is_public) || 0 : 0),
    address: pick('address', 'address', 200),
    province: pick('province', 'province', 60),
    district: pick('district', 'district', 80),
    hours: pick('hours', 'hours', 120),
    intro: pick('intro', 'intro', 600),
    zalo: pick('zalo', 'zalo', 120),
    publicOrder: body.publicOrder !== undefined ? clampInt(body.publicOrder, 0, 9999, 0) : (existing ? Number(existing.public_order) || 0 : 0),
  };
  if (data.province && !PROVINCES_34.includes(data.province)) return { error: 'Tỉnh/thành không hợp lệ', field: 'province' };
  for (const [key, col, label] of [['logo', 'logo', 'Logo'], ['photo', 'photo', 'Ảnh cửa hàng'], ['mapUrl', 'map_url', 'Link bản đồ']]) {
    const v = body[key] !== undefined ? safeUrl(body[key]) : (existing ? existing[col] || '' : '');
    if (v === null) return { error: label + ' phải là đường dẫn https:// hợp lệ', field: key };
    data[key] = v;
  }
  let slug = body.slug !== undefined ? slugify(body.slug) : (existing ? existing.slug || '' : '');
  if (data.isPublic) {
    if (!data.address || !data.province) return { error: 'Đại lý hiện trên web cần có địa chỉ và tỉnh/thành', field: 'address' };
    if (!slug) slug = slugify(name);
    // Tránh trùng đường dẫn /dai-ly/<slug>.
    let candidate = slug;
    for (let n = 2; n < 50; n++) {
      const clash = await env.DB.prepare('SELECT id FROM agents WHERE slug = ? AND id <> ?').bind(candidate, id).first();
      if (!clash) break;
      candidate = slug + '-' + n;
    }
    slug = candidate;
  }
  data.slug = slug || null;
  return { data };
}
async function savePublicFields(env, id, d) {
  await env.DB.prepare(
    `UPDATE agents SET is_public = ?, slug = ?, address = ?, province = ?, district = ?, hours = ?, intro = ?,
       logo = ?, photo = ?, zalo = ?, map_url = ?, public_order = ? WHERE id = ?`,
  ).bind(d.isPublic, d.slug, d.address || null, d.province || null, d.district || null, d.hours || null, d.intro || null,
    d.logo || null, d.photo || null, d.zalo || null, d.mapUrl || null, d.publicOrder, id).run();
  await cacheDel(env, ['cache:dealers']);
}

function agentRow(row) {
  return {
    id: row.id, code: row.code, name: row.name, type: row.type, phone: row.phone || '',
    email: row.email || '', region: row.region || '', tier: row.tier || '',
    commissionRate: Number(row.commission_rate || 0), creditLimit: Number(row.credit_limit || 0),
    status: row.status, note: row.note || '', createdAt: row.created_at,
    policies: Number(row.policies || 0), activated: Number(row.activated || 0),
    premium: Number(row.premium || 0),
    isPublic: Number(row.is_public) === 1, slug: row.slug || '', address: row.address || '',
    province: row.province || '', district: row.district || '', hours: row.hours || '', intro: row.intro || '',
    logo: row.logo || '', photo: row.photo || '', zalo: row.zalo || '', mapUrl: row.map_url || '',
    publicOrder: Number(row.public_order || 0),
  };
}

async function listAgents(request, env, url) {
  const { page, pageSize, offset } = paging(url, 20);
  const q = searchTerm(url);
  const where = q ? '(a.name LIKE ? OR a.code LIKE ? OR a.phone LIKE ? OR a.region LIKE ?)' : '1 = 1';
  const binds = q ? ['%' + q + '%', '%' + q + '%', '%' + q + '%', '%' + q + '%'] : [];

  const [rows, totalRow, sumRow] = await Promise.all([
    env.DB.prepare(
      `SELECT a.*, COUNT(i.id) AS policies,
              COALESCE(SUM(CASE WHEN i.status = 'activated' THEN 1 ELSE 0 END),0) AS activated,
              COALESCE(SUM(i.premium_fee),0) AS premium
       FROM agents a LEFT JOIN insurance_policies i ON i.agent_code = a.code
       WHERE ${where}
       GROUP BY a.id ORDER BY a.created_at DESC LIMIT ? OFFSET ?`,
    ).bind(...binds, pageSize, offset).all(),
    env.DB.prepare(`SELECT COUNT(*) AS n FROM agents a WHERE ${where}`).bind(...binds).first(),
    env.DB.prepare(
      `SELECT COUNT(*) AS agents,
              COALESCE(SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END),0) AS active,
              COALESCE(SUM(credit_limit),0) AS credit
       FROM agents`,
    ).first(),
  ]);

  const total = Number((totalRow && totalRow.n) || 0);
  return json({
    agents: (rows.results || []).map(agentRow),
    summary: {
      agents: Number((sumRow && sumRow.agents) || 0),
      active: Number((sumRow && sumRow.active) || 0),
      credit: Number((sumRow && sumRow.credit) || 0),
    },
    total,
    page,
    hasMore: offset + (rows.results || []).length < total,
  });
}

async function createAgent(request, env) {
  let body;
  try { body = await request.json(); } catch (_) { return bad('Dữ liệu không hợp lệ'); }

  const name = cleanText(body.name, 160);
  if (!name) return bad('Vui lòng nhập tên đại lý');

  const code = cleanText(body.code, 40).toUpperCase() || shortCode('DL', 6);
  const clash = await env.DB.prepare('SELECT id FROM agents WHERE code = ?').bind(code).first();
  if (clash) return bad('Mã đại lý đã tồn tại');

  const id = crypto.randomUUID();
  const type = AGENT_TYPES.includes(cleanText(body.type, 12)) ? cleanText(body.type, 12) : 'dealer';
  const pub = await readPublicFields(env, body, null, id, name);
  if (pub.error) return bad(pub.error, 400, { field: pub.field });
  if (pub.data.isPublic && type !== 'dealer') return bad('Chỉ đại lý (không phải KOC/CTV) mới hiện trên trang Đại lý', 400);

  await env.DB.prepare(
    `INSERT INTO agents (id, code, name, type, phone, email, region, tier, commission_rate, credit_limit, status, note, created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
  ).bind(
    id, code, name, type, cleanText(body.phone, 30), cleanText(body.email, 120), cleanText(body.region, 80),
    cleanText(body.tier, 40), number(body.commissionRate, 8), clampInt(body.creditLimit, 0, 100000000000, 0),
    cleanText(body.status, 20) === 'paused' ? 'paused' : 'active', cleanText(body.note, 300), nowSeconds(),
  ).run();
  await savePublicFields(env, id, pub.data);

  return json({ ok: true, id, code }, 201);
}

async function updateAgent(request, env, id) {
  let body;
  try { body = await request.json(); } catch (_) { return bad('Dữ liệu không hợp lệ'); }

  const existing = await env.DB.prepare('SELECT * FROM agents WHERE id = ?').bind(id).first();
  if (!existing) return bad('Đại lý không tồn tại', 404);
  const nextName = body.name !== undefined ? cleanText(body.name, 160) || existing.name : existing.name;
  const nextType = body.type !== undefined && AGENT_TYPES.includes(cleanText(body.type, 12)) ? cleanText(body.type, 12) : existing.type;
  const pub = await readPublicFields(env, body, existing, id, nextName);
  if (pub.error) return bad(pub.error, 400, { field: pub.field });
  if (pub.data.isPublic && nextType !== 'dealer') return bad('Chỉ đại lý (không phải KOC/CTV) mới hiện trên trang Đại lý', 400);

  await env.DB.prepare(
    `UPDATE agents SET name = ?, type = ?, phone = ?, email = ?, region = ?, tier = ?,
       commission_rate = ?, credit_limit = ?, status = ?, note = ? WHERE id = ?`,
  ).bind(
    body.name !== undefined ? cleanText(body.name, 160) || existing.name : existing.name,
    body.type !== undefined && AGENT_TYPES.includes(cleanText(body.type, 12)) ? cleanText(body.type, 12) : existing.type,
    body.phone !== undefined ? cleanText(body.phone, 30) : existing.phone,
    body.email !== undefined ? cleanText(body.email, 120) : existing.email,
    body.region !== undefined ? cleanText(body.region, 80) : existing.region,
    body.tier !== undefined ? cleanText(body.tier, 40) : existing.tier,
    body.commissionRate !== undefined ? number(body.commissionRate, existing.commission_rate) : existing.commission_rate,
    body.creditLimit !== undefined ? clampInt(body.creditLimit, 0, 100000000000, existing.credit_limit) : existing.credit_limit,
    body.status !== undefined ? (cleanText(body.status, 20) === 'paused' ? 'paused' : 'active') : existing.status,
    body.note !== undefined ? cleanText(body.note, 300) : existing.note,
    id,
  ).run();
  await savePublicFields(env, id, pub.data);

  return json({ ok: true });
}

export async function handle(request, env, segments, url) {
  if (segments[0] === 'programs') {
    if (!segments[1] && request.method === 'GET') return listPrograms(request, env);
    if (!segments[1] && request.method === 'POST') return createProgram(request, env);
    if (segments[1] && segments[2] === 'issue' && request.method === 'POST') return issuePolicies(request, env, segments[1]);
    if (segments[1] && request.method === 'PATCH') return updateProgram(request, env, segments[1]);
  }

  if (segments[0] === 'policies') {
    if (!segments[1] && request.method === 'GET') return listPolicies(request, env, url);
    if (segments[1] === 'export' && request.method === 'GET') return exportPolicies(request, env, url);
    if (segments[1] && segments[2] === 'certificate' && request.method === 'GET') return policyCertificate(request, env, segments[1]);
    if (segments[1] && segments[2] === 'proof' && request.method === 'GET') return policyProof(env, segments[1], url.searchParams.get('n') === '2');
    if (segments[1] && segments[2] === 'review' && request.method === 'POST') return reviewPolicy(request, env, segments[1]);
    if (segments[1] && segments[2] === 'qr' && request.method === 'POST') return regenerateQr(request, env, segments[1]);
    if (segments[1] && request.method === 'GET') return getPolicy(request, env, segments[1]);
    if (segments[1] && request.method === 'PATCH') return updatePolicy(request, env, segments[1]);
  }

  if (segments[0] === 'premiums') {
    if (!segments[1] && request.method === 'GET') return listPremiums(request, env, url);
    if (segments[1] === 'pay' && request.method === 'POST') return payPremiums(request, env);
  }

  if (segments[0] === 'agents') {
    if (!segments[1] && request.method === 'GET') return listAgents(request, env, url);
    if (!segments[1] && request.method === 'POST') return createAgent(request, env);
    if (segments[1] && request.method === 'PATCH') return updateAgent(request, env, segments[1]);
  }

  return null;
}

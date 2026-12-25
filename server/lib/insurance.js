// Cấp suất bảo hiểm — số suất của đơn tính theo src/lib/insurance-rule.js (gạo tím than: mỗi túi; loại khác: mỗi 10kg).
// Mỗi suất = một người được bảo hiểm.
//
// Quy tắc idempotent: (order_code, seq) là UNIQUE, nên bấm "cấp suất" nhiều lần chỉ bù đúng
// số suất còn thiếu cho mỗi đơn, không bao giờ sinh trùng. Hạn mức (quota_total) và ngân sách
// (budget_total) được kiểm tra trước khi ghi, và cả hai đều suy ra từ chính bảng policies —
// không có cột đếm nào có thể lệch khỏi dữ liệu thật.

import { PER_BAG_SLUG, insurerOf, insurerOptions, missingKg, registerDeadline, slotsFromTotals, totalsOf } from '../../src/lib/insurance-rule.js';

const MAX_ORDERS_PER_RUN = 200;
const MAX_POLICIES_PER_RUN = 500;
const MAX_BAGS_PER_ORDER = 100;

// Cột tổng túi đủ điều kiện của một đơn (i = order_items, p = products) — cùng nghĩa với totalsOf() ở insurance-rule.js.
// Sản phẩm chưa khai khối lượng KHÔNG được tính khi chương trình có điều kiện kg — thà thiếu suất còn hơn cấp sai.
// Bind: 6 lần min_bag_kg (totalsBinds).
const ELIGIBLE = '(? <= 0 OR COALESCE(p.weight_kg, 0) >= ?)';
const TOTALS_SQL = `
  COALESCE(SUM(CASE WHEN ${ELIGIBLE} AND i.product_id LIKE '%${PER_BAG_SLUG}%' THEN i.qty ELSE 0 END),0) AS per_bag_bags,
  COALESCE(SUM(CASE WHEN ${ELIGIBLE} AND i.product_id NOT LIKE '%${PER_BAG_SLUG}%' THEN i.qty ELSE 0 END),0) AS other_bags,
  COALESCE(SUM(CASE WHEN ${ELIGIBLE} AND i.product_id NOT LIKE '%${PER_BAG_SLUG}%' THEN i.qty * COALESCE(p.weight_kg, 0) ELSE 0 END),0) AS other_kg`;
const totalsBinds = (program) => Array(6).fill(Number(program.min_bag_kg || 0));
const totalsFromRow = (row) => ({
  perBagBags: Number((row && row.per_bag_bags) || 0),
  otherBags: Number((row && row.other_bags) || 0),
  otherKg: Number((row && row.other_kg) || 0),
});

/** Số suất của đơn / giỏ theo chương trình. */
function slotsOf(program, totals) {
  return Math.min(slotsFromTotals(totals, program.min_order_kg), MAX_BAGS_PER_ORDER);
}

function pad(value) {
  return String(value).padStart(2, '0');
}

export function newPolicyCode(now) {
  const date = new Date(now * 1000);
  const stamp = String(date.getFullYear()).slice(2) + pad(date.getMonth() + 1) + pad(date.getDate());
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return 'BH' + stamp + '-' + rand;
}

export function newToken() {
  return crypto.randomUUID().replace(/-/g, '');
}

/** benefits (JSON trong DB) → danh sách đã làm sạch; hỏng / trống → []. */
export function parseBenefits(raw) {
  let list = [];
  try { list = JSON.parse(raw || '[]'); } catch (_) { list = []; }
  if (!Array.isArray(list)) return [];
  return list.slice(0, 8).map((item) => ({
    icon: String((item && item.icon) || 'shield-plus').replace(/[^a-z0-9-]/g, '').slice(0, 40) || 'shield-plus',
    title: String((item && item.title) || '').slice(0, 120),
    amount: Math.max(0, Math.round(Number(item && item.amount) || 0)),
    note: String((item && item.note) || '').slice(0, 160),
    logo: safeLogo(item && item.logo),
  })).filter((item) => item.title);
}

/** Logo đơn vị bảo hiểm: chỉ nhận ảnh trong hệ thống (/api/media/… đã tải lên, hoặc /images/…). */
function safeLogo(value) {
  const url = String(value || '').trim();
  return /^\/(api\/media|images)\/[A-Za-z0-9._\/-]{1,180}$/.test(url) && !url.includes('..') ? url : '';
}

export async function activeProgram(env) {
  return env.DB.prepare(
    "SELECT * FROM insurance_programs WHERE status = 'active' ORDER BY starts_at DESC LIMIT 1",
  ).first();
}

export async function programStats(env, programId) {
  const row = await env.DB.prepare(
    `SELECT COUNT(*) AS issued,
            COALESCE(SUM(CASE WHEN status = 'activated' THEN 1 ELSE 0 END),0) AS activated,
            COALESCE(SUM(CASE WHEN status = 'cancelled' THEN 1 ELSE 0 END),0) AS cancelled,
            COALESCE(SUM(CASE WHEN status <> 'cancelled' THEN premium_fee ELSE 0 END),0) AS premium
     FROM insurance_policies WHERE program_id = ?`,
  ).bind(programId).first();
  return {
    issued: Number((row && row.issued) || 0),
    activated: Number((row && row.activated) || 0),
    cancelled: Number((row && row.cancelled) || 0),
    premium: Number((row && row.premium) || 0),
  };
}

/**
 * Cấp đủ số suất còn thiếu cho các đơn đủ điều kiện (đã xác nhận / đang giao / hoàn thành).
 * Suất cấp ra ở trạng thái 'issued', CHƯA tính ngày: thời hạn chạy từ khi khách đăng ký xong người được bảo hiểm
 * (activateOrderPolicies), để khách đăng ký muộn không bị mất ngày.
 * Trả về số suất vừa tạo + hạn mức và ngân sách còn lại để UI báo ngay.
 */
export async function issueForProgram(env, programId) {
  const program = await env.DB.prepare('SELECT * FROM insurance_programs WHERE id = ?').bind(programId).first();
  if (!program) return { ok: false, error: 'Chương trình không tồn tại' };

  const now = Math.floor(Date.now() / 1000);
  if (program.status !== 'active') {
    return { ok: true, created: 0, skipped: 0, note: 'Chương trình đang tạm dừng — không cấp suất mới.' };
  }
  if (program.ends_at && Number(program.ends_at) < now) {
    return { ok: true, created: 0, skipped: 0, note: 'Chương trình đã hết thời gian.' };
  }

  const [usedRow, budgetRow, orderRes, existingRes, agentRes] = await Promise.all([
    env.DB.prepare('SELECT COUNT(*) AS n FROM insurance_policies WHERE program_id = ?').bind(program.id).first(),
    env.DB.prepare('SELECT COALESCE(SUM(premium_fee),0) AS s FROM insurance_policies WHERE program_id = ?').bind(program.id).first(),
    env.DB.prepare(
      `SELECT o.code AS order_code, o.id AS order_id, o.user_id, o.name, o.phone, o.email, o.ref_code,
              ${TOTALS_SQL},
              MIN(i.name) AS product_name
       FROM orders o JOIN order_items i ON i.order_id = o.id
       LEFT JOIN products p ON p.id = i.product_id
       WHERE o.status IN ('confirmed','shipping','completed')
       GROUP BY o.id
       ORDER BY o.created_at DESC
       LIMIT ?`,
    ).bind(...totalsBinds(program), MAX_ORDERS_PER_RUN).all(),
    env.DB.prepare('SELECT order_code, COUNT(*) AS n FROM insurance_policies WHERE program_id = ? GROUP BY order_code')
      .bind(program.id).all(),
    env.DB.prepare('SELECT code FROM agents').all(),
  ]);

  const used = Number((usedRow && usedRow.n) || 0);
  const premiumTotal = Number((budgetRow && budgetRow.s) || 0);
  const quotaTotal = Number(program.quota_total || 0);
  const budgetTotal = Number(program.budget_total || 0);
  const premiumFee = Number(program.premium_fee || 0);
  const benefit = Number(program.benefit_amount || 0);
  const minBags = Math.max(1, Number(program.min_bags || 1));

  let quotaLeft = quotaTotal - used;
  let budgetLeft = budgetTotal - premiumTotal;

  const issuedPerOrder = new Map((existingRes.results || []).map((row) => [row.order_code, Number(row.n) || 0]));
  const agentCodes = new Set((agentRes.results || []).map((row) => row.code));

  const statements = [];
  let created = 0;
  let skipped = 0;
  let truncated = false;

  for (const order of orderRes.results || []) {
    const bags = slotsOf(program, totalsFromRow(order));
    const already = issuedPerOrder.get(order.order_code) || 0;
    if (bags < minBags) { skipped += 1; continue; }
    let need = bags - already;
    if (need <= 0) { skipped += 1; continue; }
    if (quotaLeft <= 0) { truncated = true; break; }

    let seq = already + 1;
    while (need > 0 && created < MAX_POLICIES_PER_RUN && quotaLeft > 0) {
      if (premiumFee > 0 && budgetLeft < premiumFee) { truncated = true; break; }
      statements.push(
        env.DB.prepare(
          `INSERT INTO insurance_policies (id, code, program_id, order_code, order_id, seq, product_name,
             customer_name, customer_phone, customer_email, status, premium_fee, premium_status,
             benefit_amount, qr_token, agent_code, issued_at,
             source, user_id, beneficiary_name, beneficiary_relation)
           VALUES (?,?,?,?,?,?,?,?,?,?,'issued',?,'pending',?,?,?,?,'order',?,?,'self')`,
        ).bind(
          crypto.randomUUID(), newPolicyCode(now) + '-' + seq, program.id, order.order_code, order.order_id,
          seq, order.product_name || '', order.name, order.phone || '', order.email || '',
          premiumFee, benefit, newToken(),
          agentCodes.has(order.ref_code) ? order.ref_code : null, now,
          order.user_id || null, order.name || '',
        ),
      );
      created += 1;
      quotaLeft -= 1;
      budgetLeft -= premiumFee;
      seq += 1;
      need -= 1;
    }
    if (created >= MAX_POLICIES_PER_RUN) { truncated = true; break; }
  }

  if (statements.length) await env.DB.batch(statements);

  return {
    ok: true,
    created,
    skipped,
    quotaLeft: quotaTotal - used - created,
    budgetLeft: budgetTotal - premiumTotal - created * premiumFee,
    truncated,
  };
}

/** Ẩn bớt thông tin cá nhân khi tra cứu công khai (trang kích hoạt QR). */
export function maskName(name) {
  const value = String(name || '').trim();
  if (!value) return '';
  const parts = value.split(/\s+/);
  return parts
    .map((part, index) => (index === parts.length - 1 ? part.charAt(0) + '***' : part))
    .join(' ');
}

// ------------------------------------------------------------ tự kích hoạt khi mua ngoài (cửa hàng / đại lý)

/** Phiên bản nội dung đồng ý chia sẻ thông tin — đổi khi sửa câu chữ đồng ý trên trang kích hoạt. */
export const CONSENT_VERSION = 'bh-2026-12';

/** Số CCCD / mã định danh cá nhân: đúng 12 chữ số (bỏ khoảng trắng, dấu chấm). Sai → ''. */
export function normalizeCccd(value) {
  const digits = String(value || '').replace(/[\s.-]/g, '');
  return /^[0-9]{12}$/.test(digits) ? digits : '';
}

export async function cccdHash(digits) {
  const data = new TextEncoder().encode('cccd:' + digits);
  const buf = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** 012345678901 → 0123****8901 (hiện cho khách xem lại, không lộ đủ số). */
/** Chương trình có quyền lợi Bảo hiểm Bảo Minh (giấy chứng nhận theo mẫu Bảo Minh Bến Nghé). */
export function isBaoMinhProgram(benefitsRaw) {
  return parseBenefits(benefitsRaw).some((b) => insurerOf(b) === 'baominh');
}

/** Các bảo hiểm khách được chọn trong một chương trình (dòng DB): [{ key, title, amount, … }]. */
export function programInsurers(program) {
  return insurerOptions({
    benefitMode: program && program.benefit_mode === 'choose' ? 'choose' : 'all',
    benefits: parseBenefits(program && program.benefits),
  });
}

/** Suất có Giấy chứng nhận khi: đã/đang có hiệu lực, đã khai CCCD người được bảo hiểm, thuộc chương trình Bảo Minh. */
export function hasCertificate(row, status) {
  return row.insurer !== 'mic' && (status === 'activated' || status === 'expired') && !!row.beneficiary_id && isBaoMinhProgram(row.program_benefits);
}

/**
 * Giới tính và năm sinh suy ra từ số CCCD 12 số (Thông tư 59/2021/TT-BCA): chữ số thứ 4 là mã thế kỷ + giới tính
 * (chẵn = Nam, lẻ = Nữ; 0–1 thế kỷ 20, 2–3 thế kỷ 21, …), chữ số 5–6 là hai số cuối năm sinh.
 */
export function cccdInfo(value) {
  const v = String(value || '');
  if (!/^\d{12}$/.test(v)) return { gender: '', birthYear: 0 };
  const code = Number(v[3]);
  const century = [1900, 1900, 2000, 2000, 2100, 2100, 2200, 2200, 1800, 1800][code];
  return { gender: code % 2 === 0 ? 'Nam' : 'Nữ', birthYear: century + Number(v.slice(4, 6)) };
}

/**
 * Dữ liệu điền Giấy chứng nhận (mẫu Bảo Minh) của một suất — dùng chung cho trang khách và admin.
 * Giới tính / SĐT / email: ưu tiên thông tin khách khai cho người được bảo hiểm; suất cũ chưa có thì suy từ
 * CCCD / lấy của người mua.
 */
export function certificateData(row, status) {
  const info = cccdInfo(row.beneficiary_id);
  return {
    code: row.code,
    status,
    programName: row.program_name || '',
    insured: {
      name: row.beneficiary_name || '',
      dob: row.beneficiary_dob || '',
      birthYear: info.birthYear,
      idNumber: row.beneficiary_id || '',
      gender: row.beneficiary_gender || info.gender,
      relation: row.beneficiary_relation === 'relative' ? 'relative' : 'self',
      // Đăng ký theo Bản yêu cầu: mối quan hệ với Bên mua bảo hiểm do khách ghi (vd. "Bản thân", "Con").
      relationText: (parseApplication(row.application) || { insured: {} }).insured.relation || '',
      phone: row.beneficiary_phone || row.customer_phone || '',
      email: row.beneficiary_email || (row.beneficiary_relation === 'relative' ? '' : row.customer_email || ''),
    },
    startAt: Number(row.activated_at || 0),
    endAt: Number(row.expires_at || 0),
    issuedAt: Number(row.activated_at || row.consent_at || 0),
  };
}

export function maskCccd(value) {
  const v = String(value || '');
  return v.length >= 8 ? v.slice(0, 4) + '****' + v.slice(-4) : v ? '****' : '';
}

/** Danh sách cam kết của bảo hiểm chất lượng gạo (JSON mảng chuỗi) → tối đa 6 dòng đã làm sạch. */
export function parseQualityItems(raw) {
  let list = [];
  try { list = JSON.parse(raw || '[]'); } catch (_) { list = []; }
  if (!Array.isArray(list)) return [];
  return list.map((item) => String(item || '').trim().slice(0, 140)).filter(Boolean).slice(0, 6);
}

/** Ngày sinh 'YYYY-MM-DD' hợp lệ (không ở tương lai, không quá 120 tuổi) → giữ nguyên; sai → ''. */
export function normalizeDob(value) {
  const v = String(value || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return '';
  const date = new Date(v + 'T00:00:00Z');
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== v) return '';
  const now = new Date();
  if (date > now) return '';
  if (now.getUTCFullYear() - date.getUTCFullYear() > 120) return '';
  return v;
}

// ------------------------------------------------------------ thông tin người được bảo hiểm (theo Giấy chứng nhận Bảo Minh)
//
// Các ô cần điền của mẫu "GIẤY CHỨNG NHẬN BẢO HIỂM-SỨC KHỎE TOÀN DIỆN.docx": Họ và tên, Ngày sinh, Số CCCD/Hộ chiếu,
// Giới tính, Mối quan hệ với Bên mua bảo hiểm, Số điện thoại, Email. Thời hạn và Ngày cấp do hệ thống điền.

/** Số CCCD 12 số hoặc hộ chiếu Việt Nam (1 chữ cái + 7–8 số). Sai → ''. */
export function normalizeIdDoc(value) {
  const v = String(value || '').replace(/[\s.-]/g, '').toUpperCase();
  if (/^[0-9]{12}$/.test(v)) return v;
  if (/^[A-Z][0-9]{7,8}$/.test(v)) return v;
  return '';
}

/**
 * Kiểm tra & làm sạch thông tin một người được bảo hiểm. `fallback` = thông tin người mua (điền sẵn khi "bản thân").
 * Trả { data } hoặc { error, field }.
 */
export function validateInsured(input, fallback = {}) {
  const body = input || {};
  const relation = body.relation === 'relative' ? 'relative' : 'self';
  const self = relation === 'self';
  const name = String(body.name || (self ? fallback.name : '') || '').replace(/\s+/g, ' ').trim().slice(0, 120);
  if (name.length < 2) return { error: 'Vui lòng nhập họ tên người được bảo hiểm', field: 'name' };
  const idNumber = normalizeIdDoc(body.idNumber);
  if (!idNumber) return { error: 'Số CCCD phải gồm 12 chữ số (hoặc số hộ chiếu, vd. C1234567)', field: 'idNumber' };
  const dob = normalizeDob(body.dob);
  if (!dob) return { error: 'Vui lòng nhập ngày sinh hợp lệ', field: 'dob' };
  // Ngày sinh phải trước hôm nay (giờ Việt Nam) — chặn trường hợp để nguyên ngày mặc định của ô chọn ngày.
  const todayVn = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
  if (dob >= todayVn) return { error: 'Ngày sinh phải trước ngày hôm nay', field: 'dob' };
  // CCCD 12 số mã hoá năm sinh (chữ số 4–6) — năm sinh khai phải khớp.
  const idYear = cccdInfo(idNumber).birthYear;
  if (idYear && idYear !== Number(dob.slice(0, 4))) {
    return { error: 'Năm sinh không khớp số CCCD (CCCD cho năm sinh ' + idYear + ')', field: 'dob' };
  }
  const derived = cccdInfo(idNumber).gender;
  const gender = body.gender === 'Nam' || body.gender === 'Nữ' ? body.gender : derived;
  if (!gender) return { error: 'Vui lòng chọn giới tính', field: 'gender' };
  const phone = String(body.phone || (self ? fallback.phone : '') || '').replace(/[\s.()-]/g, '').slice(0, 20);
  if (!/^\+?[0-9]{9,12}$/.test(phone)) return { error: 'Vui lòng nhập số điện thoại hợp lệ', field: 'phone' };
  const email = String(body.email || (self ? fallback.email : '') || '').trim().slice(0, 120);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: 'Email không hợp lệ', field: 'email' };
  return { data: { relation, name, idNumber, dob, gender, phone, email } };
}

// ------------------------------------------------------------ Bản yêu cầu bảo hiểm (mẫu IE_1 của Bảo Minh)
//
// Ô của mẫu "IE_1.BẢN YÊU CẦU BẢO HIỂM-SỨC KHỎE TOÀN DIỆN.docx":
//  - Bên mua bảo hiểm (BMBH): họ tên, ngày sinh, số CCCD/hộ chiếu, giới tính, mã số thuế, điện thoại, email, địa chỉ.
//  - Người được bảo hiểm (NĐBH): "BMBH là NĐBH" (đánh dấu) HOẶC họ tên, ngày sinh, CCCD, giới tính, mối quan hệ với
//    BMBH, điện thoại, email.
//  - Người thụ hưởng: theo luật định HOẶC theo chỉ định (họ tên, CCCD, mối quan hệ với NĐBH).
//  - Thời hạn, quyền lợi A/B/C, phí: hệ thống điền theo chương trình.
// Trình duyệt kiểm tra y hệt (src/lib/bao-minh-application.ts → checkApplication).

const APPLICATION_VERSIONS = { baominh: 'ie1-2026-12', mic: 'mic-an-tam-2026-12' };

function ageOn(dob, onIso) {
  const [y, m, d] = dob.split('-').map(Number);
  const [ty, tm, td] = onIso.split('-').map(Number);
  return ty - y - (tm < m || (tm === m && td < d) ? 1 : 0);
}

function cleanPerson(raw, prefix, { needAddress = false, needRelation = false } = {}) {
  const p = raw || {};
  const name = String(p.name || '').replace(/\s+/g, ' ').trim().slice(0, 120);
  if (name.length < 2) return { error: 'Vui lòng nhập họ và tên', field: prefix + '.name' };
  const idNumber = normalizeIdDoc(p.idNumber);
  if (!idNumber) return { error: 'Số CCCD phải gồm 12 chữ số (hoặc số hộ chiếu, vd. C1234567)', field: prefix + '.idNumber' };
  const dob = normalizeDob(p.dob);
  if (!dob) return { error: 'Vui lòng nhập ngày sinh hợp lệ', field: prefix + '.dob' };
  const todayVn = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
  if (dob >= todayVn) return { error: 'Ngày sinh phải trước ngày hôm nay', field: prefix + '.dob' };
  const idYear = cccdInfo(idNumber).birthYear;
  if (idYear && idYear !== Number(dob.slice(0, 4))) {
    return { error: 'Năm sinh không khớp số CCCD (CCCD cho năm sinh ' + idYear + ')', field: prefix + '.dob' };
  }
  const gender = p.gender === 'Nam' || p.gender === 'Nữ' ? p.gender : cccdInfo(idNumber).gender;
  if (!gender) return { error: 'Vui lòng chọn giới tính', field: prefix + '.gender' };
  const phone = String(p.phone || '').replace(/[\s.()-]/g, '').replace(/^\+84/, '0').slice(0, 20);
  if (!/^0[0-9]{9}$/.test(phone)) return { error: 'Số điện thoại phải gồm 10 chữ số, bắt đầu bằng 0', field: prefix + '.phone' };
  const email = String(p.email || '').trim().slice(0, 120);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: 'Email không hợp lệ', field: prefix + '.email' };
  const out = { name, dob, idNumber, gender, phone, email };
  if (needAddress) {
    const address = String(p.address || '').replace(/\s+/g, ' ').trim().slice(0, 300);
    if (address.length < 5) return { error: 'Vui lòng nhập địa chỉ', field: prefix + '.address' };
    out.address = address;
    const taxCode = String(p.taxCode || '').replace(/[\s.]/g, '').slice(0, 20);
    if (taxCode && !/^[0-9]{10}(-?[0-9]{3})?$|^[0-9]{12}$/.test(taxCode)) {
      return { error: 'Mã số thuế gồm 10, 12 hoặc 13 chữ số (để trống nếu không có)', field: prefix + '.taxCode' };
    }
    out.taxCode = taxCode;
  }
  if (needRelation) {
    const relation = String(p.relation || '').replace(/\s+/g, ' ').trim().slice(0, 60);
    if (relation.length < 2) return { error: 'Vui lòng ghi mối quan hệ với Bên mua bảo hiểm', field: prefix + '.relation' };
    out.relation = relation;
  }
  return { data: out };
}

/**
 * Kiểm tra & làm sạch bản yêu cầu bảo hiểm. Trả { data } hoặc { error, field } (field dạng 'buyer.dob', 'insured.name',
 * 'beneficiary.idNumber', 'serial', 'consent').
 */
export function validateApplication(input, insurers = ['baominh']) {
  const body = input || {};
  // Khách phải tự chọn khi chương trình có từ 2 bảo hiểm; chỉ có 1 thì mặc định là bảo hiểm đó.
  const insurer = insurers.length === 1 ? insurers[0] : String(body.insurer || '');
  if (!insurers.includes(insurer) || (body.insurer && body.insurer !== insurer)) {
    return { error: 'Vui lòng chọn 1 trong ' + insurers.length + ' bảo hiểm', field: 'insurer' };
  }
  const todayVn = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
  const buyer = cleanPerson(body.buyer, 'buyer', { needAddress: true });
  if (buyer.error) return buyer;
  if (ageOn(buyer.data.dob, todayVn) < 18) {
    return { error: 'Bên mua bảo hiểm phải đủ 18 tuổi. Người dưới 18 tuổi vui lòng nhờ bố/mẹ đứng tên Bên mua bảo hiểm.', field: 'buyer.dob' };
  }
  // MIC gửi Giấy chứng nhận qua email.
  if (insurer === 'mic' && !buyer.data.email) return { error: 'Vui lòng nhập email — MIC gửi Giấy chứng nhận qua email này', field: 'buyer.email' };
  const sameAsBuyer = body.insuredSameAsBuyer !== false;
  let insured;
  if (sameAsBuyer) {
    insured = { ...buyer.data, relation: 'Bản thân' };
    delete insured.address;
    delete insured.taxCode;
  } else {
    const checked = cleanPerson(body.insured, 'insured', { needRelation: true });
    if (checked.error) return checked;
    insured = checked.data;
    if (insured.idNumber === buyer.data.idNumber) {
      return { error: 'Người được bảo hiểm trùng CCCD với Bên mua bảo hiểm — nếu là cùng một người, hãy tích ô "Bên mua bảo hiểm cũng là người được bảo hiểm"', field: 'insured.idNumber' };
    }
  }
  // Điều kiện tham gia (Tóm tắt quy tắc): NĐBH từ đủ 15 ngày tuổi đến 65 tuổi khi bắt đầu hiệu lực.
  const insuredField = sameAsBuyer ? 'buyer.dob' : 'insured.dob';
  if (ageOn(insured.dob, todayVn) > 65) return { error: 'Người được bảo hiểm phải từ 65 tuổi trở xuống (theo điều kiện tham gia)', field: insuredField };
  if ((Date.parse(todayVn) - Date.parse(insured.dob)) / 86400000 < 15) {
    return { error: 'Người được bảo hiểm phải đủ 15 ngày tuổi', field: insuredField };
  }
  const b = body.beneficiary || {};
  let beneficiary = { mode: 'law', name: '', idNumber: '', relation: '' };
  if (insurer === 'baominh' && b.mode === 'designated') {
    const name = String(b.name || '').replace(/\s+/g, ' ').trim().slice(0, 120);
    if (name.length < 2) return { error: 'Vui lòng nhập họ tên người thụ hưởng', field: 'beneficiary.name' };
    const idNumber = normalizeIdDoc(b.idNumber);
    if (!idNumber) return { error: 'Số CCCD người thụ hưởng gồm 12 chữ số (hoặc số hộ chiếu)', field: 'beneficiary.idNumber' };
    const relation = String(b.relation || '').replace(/\s+/g, ' ').trim().slice(0, 60);
    if (relation.length < 2) return { error: 'Vui lòng ghi mối quan hệ của người thụ hưởng với người được bảo hiểm', field: 'beneficiary.relation' };
    beneficiary = { mode: 'designated', name, idNumber, relation };
  }
  if (body.consent !== true) return { error: 'Vui lòng đồng ý Điều khoản bảo vệ dữ liệu cá nhân và Cam kết', field: 'consent' };
  return {
    data: {
      version: APPLICATION_VERSIONS[insurer],
      insurer,
      buyer: buyer.data,
      insuredSameAsBuyer: sameAsBuyer,
      insured,
      beneficiary,
    },
  };
}

/** Bản yêu cầu đã lưu (JSON ở cột application) → đối tượng; hỏng/không có → null. */
export function parseApplication(raw) {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw);
    return value && typeof value === 'object' && value.buyer ? value : null;
  } catch (_) {
    return null;
  }
}

/** Số suất bảo hiểm của một đơn theo quy tắc của chương trình. */
async function eligibleBags(env, program, orderId) {
  const row = await env.DB.prepare(
    `SELECT ${TOTALS_SQL}, MIN(i.name) AS product_name
     FROM order_items i LEFT JOIN products p ON p.id = i.product_id WHERE i.order_id = ?`,
  ).bind(...totalsBinds(program), orderId).first();
  const totals = totalsFromRow(row);
  return { bags: slotsOf(program, totals), totals, productName: (row && row.product_name) || '' };
}

/**
 * Tạo suất ngay khi khách đặt đơn (trạng thái 'issued' = chờ Việt Cam xác nhận đơn), kèm thông tin người được
 * bảo hiểm khách đã điền ở trang thanh toán (insured[k] cho suất k+1; thiếu → khách điền sau ở trang đơn hàng).
 * Có hiệu lực khi đơn được xác nhận VÀ đã đăng ký (activateOrderPolicies); huỷ đơn → huỷ suất (admin/sales.js).
 * Lỗi ở đây không được làm hỏng đơn hàng — nơi gọi tự bắt lỗi.
 */
export async function issueForOrder(env, order, insured, consent) {
  const program = await activeProgram(env);
  if (!program) return { created: 0 };
  const now = Math.floor(Date.now() / 1000);
  if (program.ends_at && Number(program.ends_at) < now) return { created: 0 };
  const { bags, productName } = await eligibleBags(env, program, order.id);
  if (bags < Math.max(1, Number(program.min_bags || 1))) return { created: 0 };
  const used = await env.DB.prepare('SELECT COUNT(*) AS n FROM insurance_policies WHERE program_id = ?').bind(program.id).first();
  const room = Math.max(0, Number(program.quota_total || 0) - Number((used && used.n) || 0));
  const count = Math.min(bags, room);
  const statements = [];
  for (let seq = 1; seq <= count; seq++) {
    const info = (insured || [])[seq - 1] || null;
    statements.push(env.DB.prepare(
      `INSERT INTO insurance_policies (id, code, program_id, order_code, order_id, seq, product_name,
         customer_name, customer_phone, customer_email, status, premium_fee, premium_status, benefit_amount, qr_token,
         agent_code, issued_at, source, user_id, beneficiary_name, beneficiary_relation, beneficiary_id, beneficiary_dob,
         beneficiary_gender, beneficiary_phone, beneficiary_email, id_hash, consent_at, consent_version, consent_ip, consent_ua, insurer)
       VALUES (?,?,?,?,?,?,?,?,?,?,'issued',?,'pending',?,?,NULL,?,'order',?,?,?,?,?,?,?,?,?,?,?,?,?,?)
       ON CONFLICT DO NOTHING`,
    ).bind(
      crypto.randomUUID(), newPolicyCode(now) + '-' + seq, program.id, order.code, order.id, seq, productName,
      order.name || '', order.phone || '', order.email || '',
      Number(program.premium_fee || 0), Number(program.benefit_amount || 0), newToken(), now, order.userId || null,
      info ? info.name : order.name || '', info ? info.relation : 'self', info ? info.idNumber : null, info ? info.dob : null,
      info ? info.gender : null, info ? info.phone : null, info ? info.email || null : null,
      info ? await cccdHash(info.idNumber) : null,
      info ? now : null, info ? CONSENT_VERSION : null, info ? consent.ip : null, info ? consent.ua : null,
      info ? 'baominh' : null,
    ));
  }
  if (statements.length) await env.DB.batch(statements);
  return { created: statements.length };
}

/**
 * Suất của đơn có hiệu lực khi ĐỦ hai điều kiện: đơn đã được xác nhận và khách đã đăng ký người được bảo hiểm.
 * Gọi ở cả hai phía (xác nhận đơn, đăng ký xong) — việc nào xong sau thì thời hạn tính từ lúc đó.
 */
export async function activateOrderPolicies(env, orderCode) {
  const now = Math.floor(Date.now() / 1000);
  const result = await env.DB.prepare(
    `UPDATE insurance_policies SET status = 'activated', activated_at = ?,
       expires_at = ? + COALESCE((SELECT p.duration_days FROM insurance_programs p WHERE p.id = insurance_policies.program_id), 30) * 86400
     WHERE order_code = ? AND status = 'issued' AND source = 'order'
       AND beneficiary_id IS NOT NULL AND beneficiary_id <> ''
       AND EXISTS (SELECT 1 FROM orders o WHERE o.code = insurance_policies.order_code AND o.status IN ('confirmed','shipping','completed'))`,
  ).bind(now, now, orderCode).run();
  return Number((result.meta && result.meta.changes) || 0);
}

// ------------------------------------------------------------ suất theo đơn web (trang đơn hàng)

/** Suất của một đơn — dạng hiển thị cho chủ đơn (CCCD đã che). */
/**
 * Ưu đãi bảo hiểm của một đơn (hiện cạnh QR thanh toán để người mua biết trước): số túi đủ điều kiện
 * theo chương trình đang chạy — cùng điều kiện khối lượng với lúc cấp suất. Không có chương trình,
 * đơn đã huỷ hoặc không túi nào đủ điều kiện → null.
 */
export async function orderInsuranceOffer(env, orderRow) {
  if (!orderRow || orderRow.status === 'cancelled') return null;
  const program = await activeProgram(env);
  if (!program) return null;
  // Đơn đã có suất (kể cả đặt trước khi đổi quy tắc) → nói đúng số suất đã cấp, không tính lại.
  const issued = await env.DB.prepare(
    "SELECT COUNT(*) AS n FROM insurance_policies WHERE order_id = ? AND status <> 'cancelled'",
  ).bind(orderRow.id).first();
  const count = Number((issued && issued.n) || 0) || (await eligibleBags(env, program, orderRow.id)).bags;
  return offerFromBags(program, count);
}

/** Ưu đãi bảo hiểm cho giỏ hàng ở trang thanh toán: items = [{ id, qty }] (tối đa 50 dòng). */
export async function cartInsuranceOffer(env, items) {
  const program = await activeProgram(env);
  if (!program) return null;
  const list = (Array.isArray(items) ? items : []).slice(0, 50)
    .map((item) => ({ id: String((item && item.id) || '').slice(0, 80), qty: Math.max(0, Math.min(9999, Math.floor(Number(item && item.qty) || 0))) }))
    .filter((item) => item.id && item.qty > 0);
  if (!list.length) return null;
  const { results } = await env.DB.prepare(
    'SELECT id, weight_kg FROM products WHERE id IN (' + list.map(() => '?').join(',') + ')',
  ).bind(...list.map((item) => item.id)).all();
  const weight = new Map((results || []).map((row) => [row.id, Number(row.weight_kg || 0)]));
  const totals = totalsOf(list.map((item) => ({ ...item, weightKg: weight.get(item.id) || 0 })), program.min_bag_kg);
  // Chưa đủ kg → vẫn trả ưu đãi với bags = 0 và số kg còn thiếu, để giỏ hàng nhắc khách mua thêm.
  return offerFromBags(program, slotsOf(program, totals), missingKg(totals, program.min_order_kg));
}

function offerFromBags(program, bags, missing = 0) {
  if (bags < Math.max(1, Number(program.min_bags || 1)) && !(missing > 0)) return null;
  const minBagKg = Number(program.min_bag_kg || 0);
  return {
    name: program.name,
    bags,
    minBagKg,
    minOrderKg: Number(program.min_order_kg || 0),
    missingKg: missing,
    durationDays: Number(program.duration_days || 30),
    benefitMode: program.benefit_mode === 'choose' ? 'choose' : 'all',
    benefits: parseBenefits(program.benefits).map((b) => ({ title: b.title, note: b.note, amount: b.amount, logo: b.logo })),
    registerUrl: program.register_url || '',
    // Số người khách điền thông tin ngay ở trang thanh toán (tối đa); suất còn lại điền sau ở trang đơn hàng.
    formLimit: Math.min(bags, CHECKOUT_INSURED_MAX),
  };
}

/** Trang thanh toán nhận tối đa ngần này người được bảo hiểm trong một đơn. */
export const CHECKOUT_INSURED_MAX = 20;

/**
 * Hạn đăng ký của một suất (dòng DB kèm order_created = ngày đặt đơn). Chỉ áp cho suất theo đơn chưa khai người được
 * bảo hiểm; lapsed = đã quá hạn → khách không tự đăng ký được nữa (admin vẫn khai hộ được khi cần).
 */
export function registration(row, now = Math.floor(Date.now() / 1000)) {
  const open = (row.source || 'order') === 'order' && !row.beneficiary_id && (row.status === 'issued' || row.status === 'activated');
  const registerBy = open ? registerDeadline(row.order_created || row.issued_at) : 0;
  return { registerBy, lapsed: registerBy > 0 && now > registerBy };
}

export async function orderPolicies(env, orderCode) {
  const { results } = await env.DB.prepare(
    `SELECT i.*, p.name AS program_name, p.benefits AS program_benefits, o.created_at AS order_created FROM insurance_policies i
     LEFT JOIN insurance_programs p ON p.id = i.program_id LEFT JOIN orders o ON o.id = i.order_id
     WHERE i.order_code = ? ORDER BY i.seq ASC`,
  ).bind(orderCode).all();
  const now = Math.floor(Date.now() / 1000);
  return (results || []).map((row) => {
    let status = row.status;
    if (status === 'activated' && row.expires_at && Number(row.expires_at) <= now) status = 'expired';
    const reg = registration(row, now);
    return {
      ...reg,
      code: row.code,
      seq: Number(row.seq || 1),
      programName: row.program_name || '',
      status,
      relation: row.beneficiary_relation || 'self',
      beneficiaryName: row.beneficiary_name || '',
      beneficiaryId: maskCccd(row.beneficiary_id),
      needsInfo: (status === 'activated' || status === 'issued') && !row.beneficiary_id && !reg.lapsed,
      hasCertificate: hasCertificate(row, status),
      insurer: row.insurer || '',
      hasApplication: Boolean(row.application) && row.insurer !== 'mic',
      activatedAt: Number(row.activated_at || 0),
      expiresAt: Number(row.expires_at || 0),
    };
  });
}

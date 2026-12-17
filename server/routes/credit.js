// Đăng ký mua hàng công nợ (GĐ5) — phía khách. Phải đăng nhập; hồ sơ gắn với tài khoản.
//   GET    /api/credit-insurance                    quyền lợi bảo hiểm theo hạn mức (công khai; null khi tắt)
//   GET    /api/credit-applications/mine            hồ sơ của tôi + chính sách công nợ đã duyệt (nếu có)
//   POST   /api/credit-applications                 gửi hồ sơ (kèm fileIds đã tải lên)
//   PUT    /api/credit-applications/:id             bổ sung thông tin khi Việt Cam yêu cầu (needs_info → pending)
//   POST   /api/credit-applications/:id/cancel      rút hồ sơ đang mở
//   POST   /api/credit-files                        bắt đầu tải tệp { name, type, size }
//   PUT    /api/credit-files/:id/chunks/:index      một phần tệp (thân request = dữ liệu nhị phân, ≤ 3MB)
//   POST   /api/credit-files/:id/complete           ghép, kiểm tra chữ ký tệp, lưu vào kho riêng tư
//   GET    /api/credit-files/:id                    tải tệp (chủ hồ sơ hoặc nhân viên có quyền 'cong-no')
//   DELETE /api/credit-files/:id                    gỡ tệp (khi hồ sơ chưa gửi / đang cần bổ sung)
// Gửi hồ sơ KHÔNG cấp quyền gì: chỉ khi được duyệt (routes/admin/credit.js) tài khoản mới có chính sách công nợ.

import { json, bad, cleanText, checkRateLimit, isOwner } from '../lib/http.js';
import { notify, vnd } from '../lib/notify.js';
import { requireUser } from '../lib/auth.js';
import { loadAccess } from '../lib/rbac.js';
import { can, STAFF_ROLES } from '../lib/roles.js';
import {
  CHUNK_BYTES, FILE_TYPES, MAX_FILES, MAX_FILE_BYTES, OPEN_CREDIT, creditAccount, creditCode, filesFor, formatApplication, formatFile,
  formatProfile, formatReceivable, nowSec, parseCreditForm, safeFileName, sniffType, streamFile,
} from '../lib/credit.js';
import { creditInsuranceEligible, loadCreditInsurance, publicCreditInsurance } from '../lib/credit-insurance.js';

const NO_STORE = { 'Cache-Control': 'private, no-store' };

/** Sổ công nợ của khách: các khoản phải thu (khoản thu đã huỷ không hiện) + đơn công nợ chờ xác nhận. */
async function ledgerFor(env, userId, now) {
  const [recs, pending] = await Promise.all([
    env.DB.prepare("SELECT * FROM receivables WHERE user_id = ? AND status <> 'cancelled' ORDER BY (status = 'open') DESC, due_at ASC LIMIT 100").bind(userId).all(),
    env.DB.prepare(
      `SELECT code, total, status, created_at FROM orders o WHERE o.user_id = ? AND o.payment_method = 'credit' AND o.status <> 'cancelled'
         AND NOT EXISTS (SELECT 1 FROM receivables r WHERE r.order_id = o.id) ORDER BY created_at DESC LIMIT 50`,
    ).bind(userId).all(),
  ]);
  const rows = recs.results || [];
  const grouped = {};
  if (rows.length) {
    const { results } = await env.DB.prepare(
      `SELECT * FROM receivable_payments WHERE receivable_id IN (${rows.map(() => '?').join(',')}) AND voided_at IS NULL ORDER BY paid_at`,
    ).bind(...rows.map((r) => r.id)).all();
    for (const p of results || []) (grouped[p.receivable_id] = grouped[p.receivable_id] || []).push(p);
  }
  return {
    receivables: rows.map((r) => {
      const out = formatReceivable(r, grouped[r.id] || [], now);
      delete out.lastPaymentId;
      out.payments = out.payments.map(({ id, amount, methodLabel, reference, paidAt }) => ({ id, amount, methodLabel, reference, paidAt }));
      return out;
    }),
    pendingOrders: (pending.results || []).map((o) => ({ code: o.code, total: Number(o.total), status: o.status, createdAt: Number(o.created_at) })),
  };
}

async function mine(env, user) {
  const now = nowSec();
  const [apps, profile, account, insurance] = await Promise.all([
    env.DB.prepare('SELECT * FROM credit_applications WHERE user_id = ? ORDER BY created_at DESC LIMIT 10').bind(user.id).all(),
    env.DB.prepare('SELECT * FROM credit_profiles WHERE user_id = ?').bind(user.id).first(),
    creditAccount(env, user.id, now),
    loadCreditInsurance(env),
  ]);
  const rows = apps.results || [];
  const grouped = await filesFor(env, rows.map((r) => r.id));
  let ledger = null;
  if (account) {
    const { profile: _p, ...summary } = account;
    ledger = { ...summary, ...(await ledgerFor(env, user.id, now)) };
  }
  const formattedProfile = formatProfile(profile);
  // Quyền lợi bảo hiểm tính theo hạn mức ĐÃ DUYỆT (không theo mức khách đề nghị).
  if (formattedProfile) formattedProfile.insuranceEligible = creditInsuranceEligible(insurance, formattedProfile.creditLimit);
  return json({
    applications: rows.map((r) => formatApplication(r, grouped[r.id] || [])),
    profile: formattedProfile,
    ledger,
    insurance: publicCreditInsurance(insurance),
  }, 200, NO_STORE);
}

/** Tệp của chính khách, đã tải xong, chưa gắn hồ sơ khác. */
async function claimableFiles(env, user, fileIds, applicationId = null) {
  const ids = [...new Set((Array.isArray(fileIds) ? fileIds : []).map((id) => cleanText(id, 80)).filter(Boolean))];
  if (!ids.length) return { ids: [] };
  const { results } = await env.DB.prepare(
    `SELECT id, application_id FROM credit_files WHERE id IN (${ids.map(() => '?').join(',')}) AND user_id = ? AND status = 'ready'`,
  ).bind(...ids, user.id).all();
  const ok = (results || []).filter((f) => !f.application_id || f.application_id === applicationId);
  if (ok.length !== ids.length) return { error: 'Có tệp đính kèm không hợp lệ hoặc chưa tải xong. Vui lòng tải lại tệp.' };
  return { ids };
}

async function isStaff(env, user) {
  const access = await loadAccess(env, user.id);
  return access.roleKeys.some((key) => STAFF_ROLES.includes(key));
}

async function submit(request, env, user) {
  let body;
  try { body = await request.json(); } catch (_) { return bad('Dữ liệu không hợp lệ'); }
  const parsed = parseCreditForm(body || {});
  if (parsed.error) return bad(parsed.error);
  const v = parsed.values;
  if (await isStaff(env, user)) return bad('Tài khoản nhân viên không đăng ký mua hàng công nợ', 409);
  const open = await env.DB.prepare(
    `SELECT code FROM credit_applications WHERE user_id = ? AND status IN (${OPEN_CREDIT.map(() => '?').join(',')})`,
  ).bind(user.id, ...OPEN_CREDIT).first();
  if (open) return bad('Bạn đang có hồ sơ ' + open.code + ' đang xử lý. Vui lòng chờ kết quả hoặc rút hồ sơ đó trước.', 409);
  const files = await claimableFiles(env, user, body.fileIds);
  if (files.error) return bad(files.error);
  if (files.ids.length > MAX_FILES) return bad('Tối đa ' + MAX_FILES + ' tệp đính kèm');
  if (!(await checkRateLimit(request, 'credit-apply:' + user.id, 5, 86400))) {
    return bad('Bạn đã gửi quá nhiều hồ sơ trong hôm nay, vui lòng thử lại vào ngày mai', 429);
  }

  const id = crypto.randomUUID();
  const now = nowSec();
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const code = creditCode();
    try {
      await env.DB.batch([
        env.DB.prepare(
          `INSERT INTO credit_applications (id, code, user_id, status, business_name, tax_code, business_address, representative,
             contact_name, phone, email, website, products, monthly_kg, monthly_value, requested_limit, requested_term_days, note,
             consent_at, submitted_at, created_at, updated_at)
           VALUES (?,?,?,'new',?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        ).bind(id, code, user.id, v.businessName, v.taxCode, v.businessAddress, v.representative, v.contactName, v.phone, v.email,
          v.website || null, v.products, v.monthlyKg, v.monthlyValue, v.requestedLimit, v.requestedTermDays, v.note || null,
          now, now, now, now),
        ...files.ids.map((fid) => env.DB.prepare(
          "UPDATE credit_files SET application_id = ? WHERE id = ? AND user_id = ? AND status = 'ready' AND application_id IS NULL",
        ).bind(id, fid, user.id)),
      ]);
      const row = await env.DB.prepare('SELECT * FROM credit_applications WHERE id = ?').bind(id).first();
      const grouped = await filesFor(env, [id]);
      await notify(env, {
        type: 'credit.new', module: 'cong-no', ref: code, link: '/admin/cong-no',
        title: 'Hồ sơ mua hàng công nợ mới ' + code,
        body: v.businessName + ' · đề nghị hạn mức ' + vnd(v.requestedLimit),
      });
      return json({ application: formatApplication(row, grouped[id] || []) }, 201, NO_STORE);
    } catch (error) {
      const message = String((error && error.message) || error);
      if (/idx_credit_apps_one_open/i.test(message)) return bad('Bạn đang có hồ sơ đang xử lý', 409);
      if (!/code/i.test(message)) throw error;
    }
  }
  return bad('Không tạo được mã hồ sơ, vui lòng thử lại', 500);
}

async function resubmit(request, env, user, id) {
  let body;
  try { body = await request.json(); } catch (_) { return bad('Dữ liệu không hợp lệ'); }
  const row = await env.DB.prepare('SELECT * FROM credit_applications WHERE id = ? AND user_id = ?').bind(id, user.id).first();
  if (!row) return bad('Không tìm thấy hồ sơ', 404);
  if (row.status !== 'needs_info') return bad('Chỉ sửa được hồ sơ khi Việt Cam yêu cầu bổ sung thông tin', 409);
  const parsed = parseCreditForm(body || {});
  if (parsed.error) return bad(parsed.error);
  const v = parsed.values;
  const files = await claimableFiles(env, user, body.fileIds, id);
  if (files.error) return bad(files.error);
  const attached = await env.DB.prepare("SELECT id FROM credit_files WHERE application_id = ? AND status = 'ready'").bind(id).all();
  const already = new Set((attached.results || []).map((f) => f.id));
  const added = files.ids.filter((fid) => !already.has(fid));
  if (already.size + added.length > MAX_FILES) return bad('Tối đa ' + MAX_FILES + ' tệp đính kèm');
  const now = nowSec();
  try {
    await env.DB.batch([
    env.DB.prepare(
      `UPDATE credit_applications SET status = 'pending', business_name = ?, tax_code = ?, business_address = ?, representative = ?,
         contact_name = ?, phone = ?, email = ?, website = ?, products = ?, monthly_kg = ?, monthly_value = ?, requested_limit = ?,
         requested_term_days = ?, note = ?, consent_at = ?, submitted_at = ?, updated_at = ?
       WHERE id = ? AND user_id = ? AND status = 'needs_info'`,
    ).bind(v.businessName, v.taxCode, v.businessAddress, v.representative, v.contactName, v.phone, v.email, v.website || null,
      v.products, v.monthlyKg, v.monthlyValue, v.requestedLimit, v.requestedTermDays, v.note || null, now, now, now, id, user.id),
    env.DB.prepare('SELECT 1 / COUNT(*) AS ok FROM credit_applications WHERE id = ? AND status = ? AND updated_at = ?').bind(id, 'pending', now),
    ...added.map((fid) => env.DB.prepare(
      "UPDATE credit_files SET application_id = ? WHERE id = ? AND user_id = ? AND status = 'ready' AND application_id IS NULL",
    ).bind(id, fid, user.id)),
    ]);
  } catch (error) {
    // Hồ sơ vừa đổi trạng thái (nhân viên xử lý / khách rút) → không ghi đè.
    if (/division by zero/i.test(String(error && error.message))) return bad('Hồ sơ vừa thay đổi trạng thái, vui lòng tải lại trang', 409);
    throw error;
  }
  await notify(env, {
    type: 'credit.resubmitted', module: 'cong-no', ref: id, link: '/admin/cong-no',
    title: 'Khách đã bổ sung hồ sơ công nợ', body: v.businessName,
  });
  return mine(env, user);
}

async function cancel(env, user, id) {
  const now = nowSec();
  const result = await env.DB.prepare(
    `UPDATE credit_applications SET status = 'cancelled', updated_at = ? WHERE id = ? AND user_id = ? AND status IN (${OPEN_CREDIT.map(() => '?').join(',')})`,
  ).bind(now, id, user.id, ...OPEN_CREDIT).run();
  if (!result.meta || !result.meta.changes) return bad('Không tìm thấy hồ sơ đang xử lý', 404);
  return mine(env, user);
}

// ------------------------------------------------------------------ tệp đính kèm

async function startFile(request, env, user) {
  let body;
  try { body = await request.json(); } catch (_) { return bad('Dữ liệu không hợp lệ'); }
  if (!env.PRIVATE_STORAGE) return bad('Chưa cấu hình kho lưu trữ tài liệu', 503);
  const type = cleanText(body.type, 60).toLowerCase();
  const size = Number(body.size);
  const name = safeFileName(body.name);
  if (!FILE_TYPES[type]) return bad('Chỉ nhận tệp PDF, JPG hoặc PNG');
  if (!Number.isInteger(size) || size <= 0) return bad('Tệp rỗng hoặc không hợp lệ');
  if (size > MAX_FILE_BYTES) return bad('Tệp vượt quá 10MB, vui lòng chọn tệp nhỏ hơn');
  const pending = await env.DB.prepare(
    "SELECT COUNT(*) AS n FROM credit_files WHERE user_id = ? AND application_id IS NULL AND status <> 'removed' AND created_at > ?",
  ).bind(user.id, nowSec() - 86400).first();
  if (Number((pending && pending.n) || 0) >= MAX_FILES * 3) return bad('Bạn đã tải quá nhiều tệp chưa dùng. Vui lòng gửi hồ sơ hoặc thử lại sau.', 429);
  if (!(await checkRateLimit(request, 'credit-file:' + user.id, 40, 86400))) return bad('Bạn đã tải quá nhiều tệp hôm nay, vui lòng thử lại vào ngày mai', 429);
  // Dọn phần tệp tải dở quá 1 ngày.
  await env.DB.prepare("DELETE FROM credit_files WHERE status = 'uploading' AND created_at < ?").bind(nowSec() - 86400).run();
  const id = crypto.randomUUID();
  await env.DB.prepare(
    "INSERT INTO credit_files (id, user_id, name, content_type, size, status, created_at) VALUES (?,?,?,?,?,'uploading',?)",
  ).bind(id, user.id, name, type, size, nowSec()).run();
  return json({ file: { id, name, size, contentType: type }, chunkSize: CHUNK_BYTES, chunks: Math.ceil(size / CHUNK_BYTES) }, 201, NO_STORE);
}

async function putChunk(request, env, user, id, rawIndex) {
  const file = await env.DB.prepare('SELECT * FROM credit_files WHERE id = ? AND user_id = ?').bind(id, user.id).first();
  if (!file) return bad('Không tìm thấy tệp', 404);
  if (file.status !== 'uploading') return bad('Tệp đã tải xong', 409);
  const size = Number(file.size);
  const total = Math.ceil(size / CHUNK_BYTES);
  const index = Number(rawIndex);
  if (!Number.isInteger(index) || index < 0 || index >= total) return bad('Phần tệp không hợp lệ');
  const declared = Number(request.headers.get('content-length') || 0);
  if (declared > CHUNK_BYTES) return bad('Phần tệp quá lớn', 413);
  const bytes = new Uint8Array(await request.arrayBuffer());
  const expected = index === total - 1 ? size - CHUNK_BYTES * (total - 1) : CHUNK_BYTES;
  if (bytes.byteLength !== expected) return bad('Kích thước phần tệp không khớp', 400);
  await env.DB.prepare(
    'INSERT INTO upload_chunks (file_id, idx, data, created_at) VALUES (?,?,?,?) ON CONFLICT (file_id, idx) DO UPDATE SET data = excluded.data',
  ).bind(id, index, Buffer.from(bytes), nowSec()).run();
  return json({ ok: true, index }, 200, NO_STORE);
}

async function completeFile(env, user, id) {
  const file = await env.DB.prepare('SELECT * FROM credit_files WHERE id = ? AND user_id = ?').bind(id, user.id).first();
  if (!file) return bad('Không tìm thấy tệp', 404);
  if (file.status === 'ready') return json({ file: formatFile(file) }, 200, NO_STORE);
  if (file.status !== 'uploading') return bad('Tệp không còn hiệu lực', 409);
  const size = Number(file.size);
  const total = Math.ceil(size / CHUNK_BYTES);
  const { results } = await env.DB.prepare('SELECT idx, data FROM upload_chunks WHERE file_id = ? ORDER BY idx').bind(id).all();
  const chunks = results || [];
  if (chunks.length !== total || chunks.some((c, i) => Number(c.idx) !== i)) return bad('Tệp chưa tải đủ, vui lòng thử lại', 409);
  const bytes = Buffer.concat(chunks.map((c) => Buffer.from(c.data)));
  if (bytes.byteLength !== size) return bad('Kích thước tệp không khớp', 400);
  const sniffed = sniffType(bytes.subarray(0, 16));
  if (sniffed !== file.content_type) {
    await env.DB.prepare("UPDATE credit_files SET status = 'removed' WHERE id = ?").bind(id).run();
    await env.DB.prepare('DELETE FROM upload_chunks WHERE file_id = ?').bind(id).run();
    return bad('Nội dung tệp không đúng định dạng PDF / JPG / PNG', 415);
  }
  const digest = Buffer.from(await crypto.subtle.digest('SHA-256', bytes)).toString('hex');
  const key = 'credit/' + user.id + '/' + id + '.' + FILE_TYPES[file.content_type];
  await env.PRIVATE_STORAGE.put(key, bytes, { httpMetadata: { contentType: file.content_type } });
  await env.DB.batch([
    env.DB.prepare("UPDATE credit_files SET status = 'ready', storage_key = ?, sha256 = ? WHERE id = ? AND status = 'uploading'").bind(key, digest, id),
    env.DB.prepare('DELETE FROM upload_chunks WHERE file_id = ?').bind(id),
  ]);
  const fresh = await env.DB.prepare('SELECT * FROM credit_files WHERE id = ?').bind(id).first();
  return json({ file: formatFile(fresh) }, 200, NO_STORE);
}

async function downloadFile(env, user, id) {
  const file = await env.DB.prepare("SELECT * FROM credit_files WHERE id = ? AND status = 'ready'").bind(id).first();
  if (!file) return bad('Không tìm thấy tệp', 404);
  if (file.user_id !== user.id && !isOwner(env)) {
    const access = await loadAccess(env, user.id);
    if (!can(access.permissions, 'cong-no', 'r')) return bad('Không tìm thấy tệp', 404);
  }
  return streamFile(env, file);
}

async function removeFile(env, user, id) {
  const file = await env.DB.prepare(
    `SELECT f.*, a.status AS app_status FROM credit_files f LEFT JOIN credit_applications a ON a.id = f.application_id
     WHERE f.id = ? AND f.user_id = ? AND f.status <> 'removed'`,
  ).bind(id, user.id).first();
  if (!file) return bad('Không tìm thấy tệp', 404);
  if (file.application_id && file.app_status !== 'needs_info') return bad('Hồ sơ đã gửi: chỉ gỡ tệp khi Việt Cam yêu cầu bổ sung', 409);
  await env.DB.prepare("UPDATE credit_files SET status = 'removed' WHERE id = ?").bind(id).run();
  await env.DB.prepare('DELETE FROM upload_chunks WHERE file_id = ?').bind(id).run();
  if (file.storage_key && env.PRIVATE_STORAGE && env.PRIVATE_STORAGE.remove) await env.PRIVATE_STORAGE.remove(file.storage_key).catch(() => {});
  return json({ ok: true }, 200, NO_STORE);
}

export async function handle(request, env, segments) {
  const [head, id, sub, index] = segments;
  if (head === 'credit-insurance' && !id && request.method === 'GET') {
    return json({ insurance: publicCreditInsurance(await loadCreditInsurance(env)) }, 200, { 'Cache-Control': 'public, max-age=300' });
  }
  if (head !== 'credit-applications' && head !== 'credit-files') return null;
  const { user, response } = await requireUser(request, env);
  if (!user) return response;
  const cleanId = cleanText(id, 80);
  if (head === 'credit-applications') {
    if (id === 'mine' && request.method === 'GET') return mine(env, user);
    if (!id && request.method === 'POST') return submit(request, env, user);
    if (cleanId && !sub && request.method === 'PUT') return resubmit(request, env, user, cleanId);
    if (cleanId && sub === 'cancel' && request.method === 'POST') return cancel(env, user, cleanId);
  } else {
    if (!id && request.method === 'POST') return startFile(request, env, user);
    if (cleanId && sub === 'chunks' && request.method === 'PUT') return putChunk(request, env, user, cleanId, index);
    if (cleanId && sub === 'complete' && request.method === 'POST') return completeFile(env, user, cleanId);
    if (cleanId && !sub && request.method === 'GET') return downloadFile(env, user, cleanId);
    if (cleanId && !sub && request.method === 'DELETE') return removeFile(env, user, cleanId);
  }
  return bad('Không tìm thấy API', 404);
}

// Admin — Trung tâm quản lý hồ sơ tài sản & đầu tư (/api/admin/assets), phân hệ 'ho-so-tai-san'.
//
//   GET    /admin/assets                          4 thư mục + mục + tệp + bộ hồ sơ đã xuất
//   POST   /admin/assets/records                  thêm mục · PUT /records/:id sửa · DELETE /records/:id xoá (khi không còn tệp)
//   GET    /admin/assets/records/:id/history      lịch sử giá trị / số lượng / tiến độ
//   POST   /admin/assets/files                    bắt đầu tải tệp → PUT /files/:id/chunks/:i → POST /files/:id/complete
//   GET    /admin/assets/files/:id?part=n         tải tệp theo phần (Vercel giới hạn thân phản hồi)
//   PATCH  /admin/assets/files/:id                đổi loại / mục · DELETE gỡ tệp
//   POST   /admin/assets/dossiers                 ghi nhận một bộ hồ sơ xuất cho ngân hàng
//
// Quyền do routes/admin.js kiểm tra. Mặc định CHỈ Quản trị cấp cao; cấp thêm người khác qua vai trò riêng,
// và chỉ Quản trị cấp cao mới cấp được (server/lib/roles.js SUPER_ONLY_MODULES).

import { json, bad, cleanText } from '../../lib/http.js';
import { shortCode } from '../../lib/admin.js';
import { CHUNK_BYTES, FILE_TYPES, nowSec, safeFileName, sniffType } from '../../lib/credit.js';
import {
  ASSET_FOLDERS, DOC_TYPES, MAX_ASSET_FILE_BYTES, folderOf, formatAssetFile, formatDossier, formatHistory, formatRecord, parseRecord,
} from '../../lib/assets.js';

const NO_STORE = { 'Cache-Control': 'private, no-store' };
const actorOf = (guard) => (guard.user ? guard.user.email : 'owner');
const readBody = async (request) => { try { return (await request.json()) || {}; } catch (_) { return null; } };

async function overview(env) {
  const [records, files, dossiers, stock] = await Promise.all([
    env.DB.prepare('SELECT * FROM asset_records WHERE deleted_at IS NULL ORDER BY created_at').all(),
    env.DB.prepare("SELECT * FROM asset_files WHERE status = 'ready' ORDER BY created_at").all(),
    env.DB.prepare('SELECT * FROM asset_dossiers ORDER BY created_at DESC LIMIT 50').all(),
    // Tồn kho đang bán trên web — chỉ để tham khảo, KHÔNG cộng vào giá trị tài sản (tránh tính 2 lần).
    env.DB.prepare('SELECT COALESCE(SUM(stock),0) AS bags, COALESCE(SUM(stock * COALESCE(weight_kg,0)),0) AS kg, COALESCE(SUM(stock * price),0) AS value FROM products WHERE active <> 0').first(),
  ]);
  return json({
    folders: ASSET_FOLDERS,
    records: (records.results || []).map(formatRecord),
    files: (files.results || []).map(formatAssetFile),
    dossiers: (dossiers.results || []).map(formatDossier),
    webStock: { bags: Number(stock.bags), kg: Number(stock.kg), value: Number(stock.value) },
    maxFileBytes: MAX_ASSET_FILE_BYTES,
  }, 200, NO_STORE);
}

const HISTORY_SQL = `INSERT INTO asset_history (id, record_id, value, quantity, unit, spent, progress, status, note, created_by, created_at)
  SELECT ?, r.id, r.value, r.quantity, r.unit, r.spent, r.progress, r.status, ?, ?, ? FROM asset_records r WHERE r.id = ? AND r.version = ?`;

async function createRecord(request, env, guard) {
  const body = await readBody(request);
  if (!body) return bad('Dữ liệu không hợp lệ');
  const folder = folderOf(cleanText(body.folder, 40));
  if (!folder) return bad('Thư mục không hợp lệ');
  const { values: v, error } = parseRecord(body, folder);
  if (error) return bad(error);
  const id = crypto.randomUUID();
  const now = nowSec();
  const by = actorOf(guard);
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO asset_records (id, folder, title, status, location, owner, note, unit, value, quantity, spent, progress,
         valued_on, start_on, due_on, details, version, created_by, updated_by, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1,?,?,?,?)`,
    ).bind(id, folder.key, v.title, v.status, v.location, v.owner, v.note, v.unit, v.value, v.quantity, v.spent, v.progress,
      v.valuedOn, v.startOn, v.dueOn, JSON.stringify(v.details), by, by, now, now),
    env.DB.prepare(HISTORY_SQL).bind(crypto.randomUUID(), 'Tạo mục', by, now, id, 1),
  ]);
  return json({ id }, 201, NO_STORE);
}

const findRecord = (env, id) => env.DB.prepare('SELECT * FROM asset_records WHERE id = ? AND deleted_at IS NULL').bind(id).first();

async function updateRecord(request, env, id, guard) {
  const body = await readBody(request);
  if (!body) return bad('Dữ liệu không hợp lệ');
  const row = await findRecord(env, id);
  if (!row) return bad('Không tìm thấy mục', 404);
  const { values: v, error } = parseRecord(body, folderOf(row.folder));
  if (error) return bad(error);
  const version = Number(row.version);
  const conflict = () => bad('Mục này vừa được người khác sửa. Vui lòng đóng, mở lại rồi sửa tiếp.', 409);
  if (Number(body.version) !== version) return conflict();
  const now = nowSec();
  const by = actorOf(guard);
  const before = formatRecord(row);
  const tracked = ['value', 'quantity', 'unit', 'spent', 'progress', 'status'].some((k) => before[k] !== v[k]);
  const changeNote = cleanText(body.changeNote, 300);
  // Một câu lệnh: sửa được mới ghi lịch sử (người lưu sau với phiên bản cũ không ghi gì).
  const updated = await env.DB.prepare(
    `WITH u AS (
       UPDATE asset_records SET title = ?, status = ?, location = ?, owner = ?, note = ?, unit = ?, value = ?, quantity = ?, spent = ?,
         progress = ?, valued_on = ?, start_on = ?, due_on = ?, details = ?, version = version + 1, updated_by = ?, updated_at = ?
       WHERE id = ? AND version = ? AND deleted_at IS NULL RETURNING *
     ), h AS (
       INSERT INTO asset_history (id, record_id, value, quantity, unit, spent, progress, status, note, created_by, created_at)
       SELECT ?, u.id, u.value, u.quantity, u.unit, u.spent, u.progress, u.status, ?, u.updated_by, u.updated_at FROM u WHERE CAST(? AS INTEGER) = 1
     ) SELECT id FROM u`,
  ).bind(v.title, v.status, v.location, v.owner, v.note, v.unit, v.value, v.quantity, v.spent, v.progress, v.valuedOn, v.startOn, v.dueOn,
    JSON.stringify(v.details), by, now, id, version, crypto.randomUUID(), changeNote, tracked || changeNote ? 1 : 0).first();
  if (!updated) return conflict();
  return json({ ok: true }, 200, NO_STORE);
}

async function deleteRecord(env, id, guard) {
  const row = await env.DB.prepare(
    `UPDATE asset_records SET deleted_at = ?, updated_by = ? WHERE id = ? AND deleted_at IS NULL
       AND NOT EXISTS (SELECT 1 FROM asset_files f WHERE f.record_id = asset_records.id AND f.status = 'ready') RETURNING id`,
  ).bind(nowSec(), actorOf(guard), id).first();
  if (row) return json({ ok: true }, 200, NO_STORE);
  return (await findRecord(env, id)) ? bad('Mục này còn tệp đính kèm. Hãy gỡ hoặc chuyển tệp sang mục khác trước khi xoá.', 409) : bad('Không tìm thấy mục', 404);
}

async function history(env, id) {
  const { results } = await env.DB.prepare('SELECT * FROM asset_history WHERE record_id = ? ORDER BY created_at DESC LIMIT 200').bind(id).all();
  return json({ history: (results || []).map(formatHistory) }, 200, NO_STORE);
}

/** Mục đính kèm phải cùng thư mục; '' = tệp chung của thư mục. */
async function linkProblem(env, folderKey, recordId) {
  if (!recordId) return '';
  const record = await findRecord(env, recordId);
  return record && record.folder === folderKey ? '' : 'Mục đính kèm không thuộc thư mục này';
}

async function startFile(request, env, guard) {
  const body = await readBody(request);
  if (!body) return bad('Dữ liệu không hợp lệ');
  if (!env.PRIVATE_STORAGE) return bad('Chưa cấu hình kho lưu trữ tài liệu', 503);
  const folder = folderOf(cleanText(body.folder, 40));
  if (!folder) return bad('Thư mục không hợp lệ');
  const type = cleanText(body.type, 60).toLowerCase();
  const size = Number(body.size);
  const docType = cleanText(body.docType, 30);
  const recordId = cleanText(body.recordId, 80);
  if (!Object.hasOwn(FILE_TYPES, type)) return bad('Chỉ nhận tệp PDF, JPG hoặc PNG');
  if (!DOC_TYPES.includes(docType)) return bad('Vui lòng chọn loại tài liệu');
  if (!Number.isInteger(size) || size <= 0) return bad('Tệp rỗng hoặc không hợp lệ');
  if (size > MAX_ASSET_FILE_BYTES) return bad('Tệp vượt quá 25MB, vui lòng chọn tệp nhỏ hơn');
  const problem = await linkProblem(env, folder.key, recordId);
  if (problem) return bad(problem);
  const now = nowSec();
  await env.DB.prepare("DELETE FROM asset_files WHERE status = 'uploading' AND created_at < ?").bind(now - 86400).run();
  const id = crypto.randomUUID();
  await env.DB.prepare(
    `INSERT INTO asset_files (id, folder, record_id, doc_type, name, content_type, size, status, uploaded_by, created_at)
     VALUES (?,?,?,?,?,?,?,'uploading',?,?)`,
  ).bind(id, folder.key, recordId || null, docType, safeFileName(body.name), type, size, actorOf(guard), now).run();
  return json({ id, chunkSize: CHUNK_BYTES, chunks: Math.ceil(size / CHUNK_BYTES) }, 201, NO_STORE);
}

const uploading = (env, id, guard) => env.DB.prepare("SELECT * FROM asset_files WHERE id = ? AND uploaded_by = ? AND status = 'uploading'").bind(id, actorOf(guard)).first();

async function putChunk(request, env, id, rawIndex, guard) {
  const file = await uploading(env, id, guard);
  if (!file) return bad('Không tìm thấy tệp đang tải', 404);
  const size = Number(file.size);
  const total = Math.ceil(size / CHUNK_BYTES);
  const index = Number(rawIndex);
  if (!Number.isInteger(index) || index < 0 || index >= total) return bad('Phần tệp không hợp lệ');
  if (Number(request.headers.get('content-length') || 0) > CHUNK_BYTES) return bad('Phần tệp quá lớn', 413);
  const bytes = Buffer.from(await request.arrayBuffer());
  if (bytes.byteLength !== (index === total - 1 ? size - CHUNK_BYTES * (total - 1) : CHUNK_BYTES)) return bad('Kích thước phần tệp không khớp');
  await env.DB.prepare(
    'INSERT INTO asset_chunks (file_id, idx, data) VALUES (?,?,?) ON CONFLICT (file_id, idx) DO UPDATE SET data = excluded.data',
  ).bind(id, index, bytes).run();
  return json({ ok: true }, 200, NO_STORE);
}

async function completeFile(env, id, guard) {
  const file = await uploading(env, id, guard);
  if (!file) return bad('Không tìm thấy tệp đang tải', 404);
  const { results } = await env.DB.prepare('SELECT idx, data FROM asset_chunks WHERE file_id = ? ORDER BY idx').bind(id).all();
  const bytes = Buffer.concat((results || []).map((c) => Buffer.from(c.data)));
  if (bytes.byteLength !== Number(file.size)) return bad('Tệp chưa tải đủ, vui lòng thử lại', 409);
  if (sniffType(bytes.subarray(0, 16)) !== file.content_type) {
    await env.DB.prepare('DELETE FROM asset_files WHERE id = ?').bind(id).run();
    return bad('Nội dung tệp không đúng định dạng PDF / JPG / PNG', 415);
  }
  const digest = Buffer.from(await crypto.subtle.digest('SHA-256', bytes)).toString('hex');
  const key = 'assets/' + file.folder + '/' + id + '.' + FILE_TYPES[file.content_type];
  await env.PRIVATE_STORAGE.put(key, bytes, { httpMetadata: { contentType: file.content_type } });
  await env.DB.batch([
    env.DB.prepare("UPDATE asset_files SET status = 'ready', storage_key = ?, sha256 = ? WHERE id = ? AND status = 'uploading'").bind(key, digest, id),
    env.DB.prepare('DELETE FROM asset_chunks WHERE file_id = ?').bind(id),
  ]);
  return json({ ok: true, id }, 200, NO_STORE);
}

const readyFile = (env, id) => env.DB.prepare("SELECT * FROM asset_files WHERE id = ? AND status = 'ready'").bind(id).first();

async function downloadPart(env, id, url) {
  const file = await readyFile(env, id);
  if (!file || !env.PRIVATE_STORAGE) return bad('Không tìm thấy tệp', 404);
  const part = Number(url.searchParams.get('part') || 0);
  const total = Math.ceil(Number(file.size) / CHUNK_BYTES);
  if (!Number.isInteger(part) || part < 0 || part >= total) return bad('Phần tệp không hợp lệ');
  const start = part * CHUNK_BYTES;
  const bytes = await env.PRIVATE_STORAGE.getRange(file.storage_key, start, Math.min(Number(file.size), start + CHUNK_BYTES));
  if (!bytes) return bad('Không tìm thấy tệp trong kho lưu trữ', 404);
  return new Response(bytes, {
    headers: {
      ...NO_STORE, 'Content-Type': 'application/octet-stream', 'Content-Disposition': 'attachment',
      'X-Parts': String(total), 'X-Content-Type-Options': 'nosniff',
    },
  });
}

async function updateFile(request, env, id) {
  const body = await readBody(request);
  if (!body) return bad('Dữ liệu không hợp lệ');
  const file = await readyFile(env, id);
  if (!file) return bad('Không tìm thấy tệp', 404);
  const docType = body.docType === undefined ? file.doc_type : cleanText(body.docType, 30);
  const recordId = body.recordId === undefined ? file.record_id || '' : cleanText(body.recordId, 80);
  if (!DOC_TYPES.includes(docType)) return bad('Loại tài liệu không hợp lệ');
  const problem = await linkProblem(env, file.folder, recordId);
  if (problem) return bad(problem);
  await env.DB.prepare("UPDATE asset_files SET doc_type = ?, record_id = ? WHERE id = ? AND status = 'ready'").bind(docType, recordId || null, id).run();
  return json({ ok: true }, 200, NO_STORE);
}

async function removeFile(env, id) {
  const file = await readyFile(env, id);
  if (!file) return bad('Không tìm thấy tệp', 404);
  // Xoá khỏi kho trước: nếu kho lỗi thì tệp vẫn còn trong danh sách để thử lại, không để sót bản mồ côi.
  if (!env.PRIVATE_STORAGE || !(await env.PRIVATE_STORAGE.remove(file.storage_key))) return bad('Kho lưu trữ chưa xoá được tệp, vui lòng thử lại', 502);
  await env.DB.prepare("UPDATE asset_files SET status = 'removed' WHERE id = ?").bind(id).run();
  return json({ ok: true }, 200, NO_STORE);
}

/** Ghi lại ảnh chụp nội dung bộ hồ sơ tại lúc xuất — số liệu lấy từ database, không tin số trình duyệt gửi. */
async function createDossier(request, env, guard) {
  const body = await readBody(request);
  if (!body) return bad('Dữ liệu không hợp lệ');
  const bank = cleanText(body.bank, 120);
  if (bank.length < 2) return bad('Vui lòng nhập tên ngân hàng');
  const ids = (list) => (Array.isArray(list) ? [...new Set(list.map((x) => cleanText(x, 80)).filter(Boolean))].slice(0, 500) : []);
  const recordIds = ids(body.recordIds);
  const fileIds = ids(body.fileIds);
  if (!recordIds.length && !fileIds.length) return bad('Vui lòng chọn ít nhất một mục hoặc tệp');
  const pick = async (list, sql) => (list.length ? (await env.DB.prepare(sql.replace('$IDS', list.map(() => '?').join(','))).bind(...list).all()).results || [] : []);
  const [records, files] = await Promise.all([
    pick(recordIds, 'SELECT * FROM asset_records WHERE deleted_at IS NULL AND id IN ($IDS) ORDER BY created_at'),
    pick(fileIds, "SELECT * FROM asset_files WHERE status = 'ready' AND id IN ($IDS) ORDER BY created_at"),
  ]);
  if (records.length !== recordIds.length || files.length !== fileIds.length) return bad('Danh sách vừa thay đổi. Vui lòng tải lại trang rồi chọn lại.', 409);
  const content = {
    purpose: cleanText(body.purpose, 500),
    records: records.map((r) => { const { note, updatedBy, version, ...rest } = formatRecord(r); return rest; }),
    files: files.map((f) => { const { uploadedBy, ...rest } = formatAssetFile(f); return rest; }),
  };
  const row = { id: crypto.randomUUID(), code: shortCode('HS', 6), bank, created_by: actorOf(guard), created_at: nowSec(), content: JSON.stringify(content) };
  await env.DB.prepare('INSERT INTO asset_dossiers (id, code, bank, content, created_by, created_at) VALUES (?,?,?,?,?,?)')
    .bind(row.id, row.code, row.bank, row.content, row.created_by, row.created_at).run();
  return json({ dossier: formatDossier(row) }, 201, NO_STORE);
}

export async function handle(request, env, segments, url, guard) {
  if (segments[0] !== 'assets') return null;
  const [, group, rawId, sub, index] = segments;
  const id = cleanText(rawId, 80);
  const m = request.method;
  if (!group && m === 'GET') return overview(env);
  if (group === 'records') {
    if (!id && m === 'POST') return createRecord(request, env, guard);
    if (id && !sub && m === 'PUT') return updateRecord(request, env, id, guard);
    if (id && !sub && m === 'DELETE') return deleteRecord(env, id, guard);
    if (id && sub === 'history' && m === 'GET') return history(env, id);
  }
  if (group === 'files') {
    if (!id && m === 'POST') return startFile(request, env, guard);
    if (id && sub === 'chunks' && m === 'PUT') return putChunk(request, env, id, index, guard);
    if (id && sub === 'complete' && m === 'POST') return completeFile(env, id, guard);
    if (id && !sub && m === 'GET') return downloadPart(env, id, url);
    if (id && !sub && m === 'PATCH') return updateFile(request, env, id);
    if (id && !sub && m === 'DELETE') return removeFile(env, id);
  }
  if (group === 'dossiers' && !id && m === 'POST') return createDossier(request, env, guard);
  return null;
}

// Trung tâm quản lý hồ sơ tài sản & đầu tư — hằng số, kiểm tra dữ liệu, định dạng.
// Khu vực NỘI BỘ: chỉ phân hệ quản trị 'ho-so-tai-san' đọc / ghi (routes/admin/assets.js). Không có API công khai.

import { cleanText } from './http.js';

/** 4 thư mục cố định. kind quyết định các ô thông tin riêng của mục trong thư mục. */
export const ASSET_FOLDERS = [
  { key: 'dat-dai', kind: 'land', icon: 'map', name: 'Hồ sơ đất đai Công Thành Út Hạnh' },
  { key: 'lua-gao', kind: 'stock', icon: 'wheat', name: 'Hồ sơ hàng lúa, gạo tồn kho' },
  { key: 'kcn-long-phung', kind: 'project', icon: 'factory', name: 'Dự án Khu công nghiệp Long Phụng' },
  { key: 'nha-may', kind: 'project', icon: 'building-2', name: 'Dự án nhà máy chế biến' },
];
export const folderOf = (key) => ASSET_FOLDERS.find((f) => f.key === key) || null;

export const DOC_TYPES = ['land_certificate', 'contract', 'photo', 'legal', 'financial', 'other'];

export const RECORD_STATUSES = {
  land: ['active', 'mortgaged', 'pending', 'closed'],
  stock: ['active', 'mortgaged', 'closed'],
  project: ['planning', 'active', 'paused', 'done'],
};

/** Ô thông tin riêng theo loại thư mục (lưu JSON): tên → độ dài tối đa. */
export const DETAIL_FIELDS = {
  land: { parcelNo: 60, mapSheet: 60, certificateNo: 80, certificateDate: 10, landUse: 160, useTerm: 80 },
  stock: { batch: 80, quality: 160 },
  project: { investor: 160, legalStatus: 200 },
};

export const UNITS = ['m2', 'ha', 'kg', 'tan', 'bao'];
export const MAX_ASSET_FILE_BYTES = 25 * 1024 * 1024;
const MAX_VND = 1_000_000_000_000_000;

function amount(value, max, decimals) {
  if (value === null || value === undefined || value === '') return null;
  const n = typeof value === 'number' ? value : Number(String(value).trim());
  if (!Number.isFinite(n) || n < 0 || n > max) return NaN;
  const f = 10 ** decimals;
  return Math.round(n * f) / f;
}

export function isoDate(value) {
  const s = cleanText(value, 10);
  if (!s) return null;
  const d = new Date(s + 'T00:00:00Z');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s) return undefined;
  return s;
}

export function parseRecord(body, folder) {
  const kind = folder.kind;
  const v = {
    title: cleanText(body.title, 160),
    status: cleanText(body.status, 20) || RECORD_STATUSES[kind][0],
    location: cleanText(body.location, 300),
    owner: cleanText(body.owner, 160),
    note: cleanText(body.note, 2000),
    unit: cleanText(body.unit, 10),
    value: amount(body.value, MAX_VND, 0),
    quantity: amount(body.quantity, 1e12, 3),
    spent: kind === 'project' ? amount(body.spent, MAX_VND, 0) : null,
    progress: kind === 'project' ? amount(body.progress, 100, 0) : null,
    valuedOn: isoDate(body.valuedOn),
    startOn: kind === 'project' ? isoDate(body.startOn) : null,
    dueOn: kind === 'project' ? isoDate(body.dueOn) : null,
    details: {},
  };
  if (v.title.length < 2) return { error: 'Vui lòng nhập tên mục' };
  if (!RECORD_STATUSES[kind].includes(v.status)) return { error: 'Trạng thái không hợp lệ' };
  if (Number.isNaN(v.value)) return { error: 'Giá trị phải là số tiền từ 0 trở lên' };
  if (Number.isNaN(v.quantity)) return { error: 'Số lượng / diện tích phải là số từ 0 trở lên' };
  if (Number.isNaN(v.spent)) return { error: 'Số tiền đã giải ngân phải là số từ 0 trở lên' };
  if (Number.isNaN(v.progress)) return { error: 'Tiến độ phải từ 0 đến 100%' };
  if (v.quantity !== null && !UNITS.includes(v.unit)) return { error: 'Vui lòng chọn đơn vị' };
  if (v.quantity === null) v.unit = '';
  if (v.valuedOn === undefined || v.startOn === undefined || v.dueOn === undefined) return { error: 'Ngày không hợp lệ' };
  if (v.startOn && v.dueOn && v.dueOn < v.startOn) return { error: 'Ngày dự kiến hoàn thành phải sau ngày bắt đầu' };
  const raw = body.details && typeof body.details === 'object' ? body.details : {};
  for (const [key, max] of Object.entries(DETAIL_FIELDS[kind])) {
    const text = cleanText(raw[key], max);
    if (text) v.details[key] = text;
  }
  if (v.details.certificateDate && !isoDate(v.details.certificateDate)) return { error: 'Ngày cấp giấy chứng nhận không hợp lệ' };
  return { values: v };
}

const num = (x) => (x === null || x === undefined ? null : Number(x));

export function formatRecord(r) {
  let details = {};
  try { details = JSON.parse(r.details || '{}'); } catch (_) { /* giữ rỗng */ }
  return {
    id: r.id, folder: r.folder, title: r.title, status: r.status, location: r.location || '', owner: r.owner || '',
    note: r.note || '', unit: r.unit || '', value: num(r.value), quantity: num(r.quantity), spent: num(r.spent),
    progress: num(r.progress), valuedOn: r.valued_on || '', startOn: r.start_on || '', dueOn: r.due_on || '',
    details, version: Number(r.version), updatedAt: Number(r.updated_at), updatedBy: r.updated_by || '',
  };
}

export function formatAssetFile(f) {
  return {
    id: f.id, folder: f.folder, recordId: f.record_id || '', docType: f.doc_type, name: f.name, contentType: f.content_type,
    size: Number(f.size), createdAt: Number(f.created_at), uploadedBy: f.uploaded_by || '',
  };
}

export function formatHistory(h) {
  return {
    id: h.id, value: num(h.value), quantity: num(h.quantity), unit: h.unit || '', spent: num(h.spent), progress: num(h.progress),
    status: h.status, note: h.note || '', by: h.created_by || '', createdAt: Number(h.created_at),
  };
}

export function formatDossier(d) {
  let content = {};
  try { content = JSON.parse(d.content); } catch (_) { /* giữ rỗng */ }
  return { id: d.id, code: d.code, bank: d.bank, createdBy: d.created_by || '', createdAt: Number(d.created_at), content };
}

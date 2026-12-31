// API Trung tâm hồ sơ tài sản & đầu tư (nội bộ) — /api/admin/assets.
import { ApiError, authFetch, del, get, patch, post, put } from '../lib/api.ts';

export type FolderKind = 'land' | 'stock' | 'project';
export interface AssetFolder { key: string; kind: FolderKind; icon: string; name: string }
export interface AssetRecord {
  id: string; folder: string; title: string; status: string; location: string; owner: string; note: string; unit: string;
  value: number | null; quantity: number | null; spent: number | null; progress: number | null;
  valuedOn: string; startOn: string; dueOn: string; details: Record<string, string>; version: number; updatedAt: number; updatedBy: string;
}
export interface AssetFile {
  id: string; folder: string; recordId: string; docType: string; name: string; contentType: string; size: number; createdAt: number; uploadedBy: string;
}
export interface AssetHistory {
  id: string; value: number | null; quantity: number | null; unit: string; spent: number | null; progress: number | null;
  status: string; note: string; by: string; createdAt: number;
}
export interface Dossier {
  id: string; code: string; bank: string; createdBy: string; createdAt: number;
  content: { purpose: string; records: AssetRecord[]; files: AssetFile[] };
}
export interface AssetOverview {
  folders: AssetFolder[]; records: AssetRecord[]; files: AssetFile[]; dossiers: Dossier[];
  webStock: { bags: number; kg: number; value: number }; maxFileBytes: number;
}

const ROOT = '/admin/assets';
const at = (group: string, id: string) => ROOT + '/' + group + '/' + encodeURIComponent(id);

export const fetchAssets = () => get<AssetOverview>(ROOT);
export const createAssetRecord = (body: object) => post<{ id: string }>(ROOT + '/records', body);
export const updateAssetRecord = (id: string, body: object) => put<{ ok: boolean }>(at('records', id), body);
export const deleteAssetRecord = (id: string) => del<{ ok: boolean }>(at('records', id));
export const fetchAssetHistory = (id: string) => get<{ history: AssetHistory[] }>(at('records', id) + '/history');
export const updateAssetFile = (id: string, body: { docType?: string; recordId?: string }) => patch<{ ok: boolean }>(at('files', id), body);
export const deleteAssetFile = (id: string) => del<{ ok: boolean }>(at('files', id));
export const createDossier = (body: { bank: string; purpose: string; recordIds: string[]; fileIds: string[] }) =>
  post<{ dossier: Dossier }>(ROOT + '/dossiers', body);

async function failure(response: Response, fallback: string): Promise<never> {
  let message = fallback;
  try { const data = await response.json(); if (data && data.error) message = data.error; } catch (_) { /* rỗng */ }
  throw new ApiError(message, response.status);
}

export async function uploadAssetFile(file: File, meta: { folder: string; recordId: string; docType: string }, onProgress: (ratio: number) => void) {
  const start = await post<{ id: string; chunkSize: number; chunks: number }>(ROOT + '/files', { ...meta, name: file.name, type: file.type, size: file.size });
  for (let i = 0; i < start.chunks; i += 1) {
    const response = await authFetch(at('files', start.id) + '/chunks/' + i, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: file.slice(i * start.chunkSize, Math.min(file.size, (i + 1) * start.chunkSize)),
    });
    if (!response.ok) await failure(response, 'Tải tệp thất bại, vui lòng thử lại');
    onProgress((i + 1) / (start.chunks + 1));
  }
  await post(at('files', start.id) + '/complete', {});
}

/** Tải tệp riêng tư về trình duyệt (ghép các phần 3MB). */
export async function loadAssetFile(file: { id: string; size: number; contentType: string }): Promise<Blob> {
  const parts: Blob[] = [];
  let total = 1;
  for (let i = 0; i < total; i += 1) {
    const response = await authFetch(at('files', file.id) + '?part=' + i);
    if (!response.ok) await failure(response, 'Không tải được tệp');
    total = Number(response.headers.get('X-Parts')) || 1;
    parts.push(await response.blob());
  }
  const blob = new Blob(parts, { type: file.contentType });
  if (blob.size !== file.size) throw new Error('Tệp tải về không đủ, vui lòng thử lại');
  return blob;
}

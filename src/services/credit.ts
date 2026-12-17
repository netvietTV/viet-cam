// Đăng ký mua hàng công nợ (GĐ5) — server/routes/credit.js.
// Tài liệu tải lên theo từng phần ≤ 3MB (giới hạn thân request của Vercel), server ghép và kiểm tra
// chữ ký tệp rồi lưu vào kho riêng tư. Tải xuống phải kèm token nên dùng authFetch + blob.

import { ApiError, authFetch, get, post, put, del } from '../lib/api.ts';

export type CreditStatus = 'new' | 'pending' | 'reviewing' | 'needs_info' | 'approved' | 'rejected' | 'cancelled';

export interface CreditFile {
  id: string;
  name: string;
  contentType: string;
  size: number;
  status: string;
  createdAt: number;
}

export interface CreditApplication {
  id: string;
  code: string;
  status: CreditStatus;
  statusLabel: string;
  businessName: string;
  taxCode: string;
  businessAddress: string;
  representative: string;
  contactName: string;
  phone: string;
  email: string;
  website: string;
  products: string;
  monthlyKg: number | null;
  monthlyValue: number | null;
  requestedLimit: number;
  requestedTermDays: number;
  note: string;
  approvedLimit: number | null;
  approvedTermDays: number | null;
  reviewNote: string;
  reviewedAt: number | null;
  approvedAt: number | null;
  submittedAt: number;
  createdAt: number;
  updatedAt: number;
  files: CreditFile[];
}

export interface CreditProfile {
  creditLimit: number;
  termDays: number;
  status: 'active' | 'suspended';
  statusLabel: string;
  statusNote: string;
  approvedBy: string;
  approvedAt: number;
  updatedAt: number;
  /** Hạn mức đã duyệt đạt ngưỡng quyền lợi bảo hiểm (server tính). */
  insuranceEligible?: boolean;
}

/** Quyền lợi bảo hiểm theo hạn mức công nợ (Admin → Công nợ → Quyền lợi bảo hiểm). */
export interface CreditInsuranceBenefit {
  code: string;
  title: string;
  amount: number;
}

export interface CreditInsurance {
  minLimit: number;
  insurer: string;
  programName: string;
  benefits: CreditInsuranceBenefit[];
  topAmount: number;
  note: string;
}

let insuranceCache: Promise<CreditInsurance | null> | null = null;

/** Đọc 1 lần mỗi lượt tải trang (null = chương trình đang tắt hoặc lỗi mạng). */
export function fetchCreditInsurance(): Promise<CreditInsurance | null> {
  if (!insuranceCache) {
    insuranceCache = get<{ insurance: CreditInsurance | null }>('/credit-insurance')
      .then((data) => (data && data.insurance) || null)
      .catch(() => { insuranceCache = null; return null; });
  }
  return insuranceCache;
}

export interface ReceivablePaymentView {
  id: string;
  amount: number;
  methodLabel: string;
  reference: string;
  paidAt: number;
}

export interface ReceivableView {
  id: string;
  orderCode: string;
  amount: number;
  paidAmount: number;
  remaining: number;
  termDays: number;
  recordedAt: number;
  dueAt: number;
  status: 'open' | 'paid' | 'cancelled';
  statusLabel: string;
  overdue: boolean;
  overdueDays: number;
  payments: ReceivablePaymentView[];
}

export interface PendingCreditOrder {
  code: string;
  total: number;
  status: string;
  createdAt: number;
}

/** Sổ công nợ (GĐ6): hạn mức đang dùng = còn nợ + đơn công nợ chờ xác nhận. */
export interface CreditLedger {
  creditLimit: number;
  termDays: number;
  outstanding: number;
  pendingAmount: number;
  pendingCount: number;
  used: number;
  available: number;
  overdue: number;
  overdueCount: number;
  openCount: number;
  nextDueAt: number | null;
  canOrder: boolean;
  receivables: ReceivableView[];
  pendingOrders: PendingCreditOrder[];
}

export interface MyCredit {
  applications: CreditApplication[];
  profile: CreditProfile | null;
  ledger: CreditLedger | null;
  insurance?: CreditInsurance | null;
}

export interface CreditForm {
  businessName: string;
  taxCode: string;
  businessAddress: string;
  representative: string;
  contactName: string;
  phone: string;
  email: string;
  website: string;
  products: string;
  monthlyKg: string;
  monthlyValue: string;
  requestedLimit: string;
  requestedTermDays: string;
  note: string;
}

export const OPEN_CREDIT: CreditStatus[] = ['new', 'pending', 'reviewing', 'needs_info'];
export const CREDIT_FILE_TYPES = ['application/pdf', 'image/jpeg', 'image/png'];
export const CREDIT_MAX_FILE = 10 * 1024 * 1024;
export const CREDIT_MAX_FILES = 5;

export const fetchMyCredit = () => get<MyCredit>('/credit-applications/mine');
export const submitCredit = (form: CreditForm, fileIds: string[], consent: boolean) =>
  post<{ application: CreditApplication }>('/credit-applications', { ...form, fileIds, consent });
export const resubmitCredit = (id: string, form: CreditForm, fileIds: string[], consent: boolean) =>
  put<MyCredit>('/credit-applications/' + encodeURIComponent(id), { ...form, fileIds, consent });
export const cancelCredit = (id: string) => post<MyCredit>('/credit-applications/' + encodeURIComponent(id) + '/cancel', {});
export const removeCreditFile = (id: string) => del<{ ok: boolean }>('/credit-files/' + encodeURIComponent(id));

async function failure(response: Response): Promise<never> {
  let message = 'Tải tệp thất bại, vui lòng thử lại';
  try { const data = await response.json(); if (data && data.error) message = data.error; } catch (_) { /* rỗng */ }
  throw new ApiError(message, response.status);
}

/** Tải một tệp lên theo từng phần; onProgress nhận 0..1. */
export async function uploadCreditFile(file: File, onProgress?: (ratio: number) => void): Promise<CreditFile> {
  const type = file.type === 'image/jpg' ? 'image/jpeg' : file.type;
  const start = await post<{ file: { id: string }; chunkSize: number; chunks: number }>('/credit-files', { name: file.name, type, size: file.size });
  const id = start.file.id;
  for (let i = 0; i < start.chunks; i += 1) {
    const part = file.slice(i * start.chunkSize, Math.min(file.size, (i + 1) * start.chunkSize));
    const response = await authFetch('/credit-files/' + encodeURIComponent(id) + '/chunks/' + i, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: part,
    });
    if (!response.ok) await failure(response);
    if (onProgress) onProgress((i + 1) / (start.chunks + 1));
  }
  const done = await post<{ file: CreditFile }>('/credit-files/' + encodeURIComponent(id) + '/complete', {});
  if (onProgress) onProgress(1);
  return done.file;
}

/** Tải tệp có kiểm tra quyền về máy (token gửi trong header nên không dùng được link thường). */
export async function downloadPrivateFile(path: string, name: string): Promise<void> {
  const response = await authFetch(path);
  if (!response.ok) await failure(response);
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

export const fileSizeText = (bytes: number) =>
  bytes >= 1024 * 1024 ? (bytes / 1024 / 1024).toLocaleString('vi-VN', { maximumFractionDigits: 1 }) + ' MB' : Math.max(1, Math.round(bytes / 1024)) + ' KB';

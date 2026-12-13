// Yêu cầu báo giá (RFQ) — server/routes/quotations.js. Đơn giá do Việt Cam lập; khách chỉ gửi
// sản phẩm, số lượng, địa điểm giao và ghi chú.

import { get, post } from '../lib/api.ts';

export type QuoteStatus = 'requested' | 'processing' | 'quoted' | 'expired' | 'ordered' | 'declined' | 'cancelled';

export interface QuoteItem {
  id: string;
  productId: string | null;
  name: string;
  thumb: string;
  weightKg: number | null;
  requestedQty: number;
  qty: number;
  unitPrice: number | null;
  lineTotal: number | null;
}

export interface Quotation {
  id: string;
  code: string;
  status: QuoteStatus;
  statusLabel: string;
  contactName: string;
  phone: string;
  email: string;
  companyName: string;
  taxCode: string;
  province: string;
  district: string;
  ward: string;
  detail: string;
  address: string;
  desiredDate: string;
  customerNote: string;
  subtotal: number | null;
  discount: number | null;
  shippingFee: number | null;
  total: number | null;
  validUntil: number | null;
  terms: string;
  revision: number;
  quotedAt: number | null;
  responseNote: string;
  respondedAt: number | null;
  orderCode: string;
  createdAt: number;
  updatedAt: number;
  items: QuoteItem[];
}

export interface QuoteRequestInput {
  items: { id: string; qty: number }[];
  contactName: string;
  phone: string;
  email: string;
  companyName: string;
  taxCode: string;
  province: string;
  district: string;
  ward: string;
  detail: string;
  desiredDate: string;
  note: string;
}

const path = (code: string) => '/quotations/' + encodeURIComponent(code);

export const fetchMyQuotations = () => get<{ quotations: Quotation[] }>('/quotations');
export const fetchQuotation = (code: string) => get<{ quotation: Quotation }>(path(code));
export const createQuotation = (input: QuoteRequestInput) => post<{ quotation: Quotation }>('/quotations', input);
export const acceptQuotation = (code: string, revision: number, payment: string, note: string) =>
  post<{ quotation: Quotation; orderCode: string }>(path(code) + '/accept', { revision, payment, note });
export const declineQuotation = (code: string, reason: string) => post<{ quotation: Quotation }>(path(code) + '/decline', { reason });
export const cancelQuotation = (code: string, reason = '') => post<{ quotation: Quotation }>(path(code) + '/cancel', { reason });

export const QUOTE_TONES: Record<QuoteStatus, string> = {
  requested: 'wait', processing: 'wait', quoted: 'ok', expired: 'off', ordered: 'ok', declined: 'off', cancelled: 'off',
};

// Order API — checkout, order history, order detail and voucher validation.

import { api, get, post } from '../lib/api.ts';
import type { Order, OrdersResponse, VoucherCheckResponse } from '../types/index.ts';

export interface CreateOrderBody {
  items: { id: string; qty: number }[];
  name: string;
  phone: string;
  email: string;
  province: string;
  district: string;
  ward: string;
  detail: string;
  note: string;
  shipping: string;
  payment: string;
  voucher: string;
  refCode: string;
  idempotencyKey: string;
  /** Người được bảo hiểm của từng suất (theo thứ tự túi); null = điền sau ở trang đơn hàng. */
  insured?: (Record<string, string> | null)[];
  insuranceConsent?: boolean;
}

export const createOrder = (body: CreateOrderBody): Promise<{ order: Order; duplicate?: boolean }> =>
  post<{ order: Order; duplicate?: boolean }>('/orders', body);

export const fetchOrders = (page = 1): Promise<OrdersResponse> => get<OrdersResponse>('/orders?page=' + page);

export const fetchOrder = (code: string): Promise<{ order: Order }> =>
  api<{ order: Order }>('/orders/' + encodeURIComponent(code));

export const checkVoucher = (code: string, subtotal: number, items: { id: string }[] = []): Promise<VoucherCheckResponse> =>
  post<VoucherCheckResponse>('/vouchers/check', { code, subtotal, items: items.map((item) => ({ id: item.id })) });

// Order API — checkout, order history, order detail and voucher validation.

import { api, get, post, put } from '../lib/api.ts';
import type { InvoiceBuyer, Order, OrderInvoice, OrderRefund, OrdersResponse, VoucherCheckResponse } from '../types/index.ts';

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
  /** Có = khách cần xuất hoá đơn. */
  invoice?: InvoiceBuyer;
  /** Người được bảo hiểm của từng suất (theo thứ tự túi); null = điền sau ở trang đơn hàng. */
  insured?: (Record<string, string> | null)[];
  insuranceConsent?: boolean;
}

export const createOrder = (body: CreateOrderBody): Promise<{ order: Order; duplicate?: boolean }> =>
  post<{ order: Order; duplicate?: boolean }>('/orders', body);

export const fetchOrders = (page = 1): Promise<OrdersResponse> => get<OrdersResponse>('/orders?page=' + page);

export const fetchOrder = (code: string): Promise<{ order: Order }> =>
  api<{ order: Order }>('/orders/' + encodeURIComponent(code));

/** Khách tự huỷ đơn chờ xác nhận, chưa thanh toán. */
export const cancelOrder = (code: string) => post<{ ok: boolean; status: string }>('/orders/' + encodeURIComponent(code) + '/cancel', {});

/** Đơn đã thanh toán, chưa giao: yêu cầu huỷ và hoàn tiền. */
export const requestRefund = (code: string, body: Record<string, string>) =>
  post<{ refund: OrderRefund }>('/orders/' + encodeURIComponent(code) + '/refund', body);
export const withdrawRefund = (code: string) => post<{ refund: OrderRefund }>('/orders/' + encodeURIComponent(code) + '/refund/withdraw', {});
export const fetchBanks = () => get<{ banks: { code: string; name: string; fullName: string }[] }>('/banks');

export const saveOrderInvoice = (code: string, buyer: InvoiceBuyer): Promise<{ invoice: OrderInvoice }> =>
  put<{ invoice: OrderInvoice }>('/orders/' + encodeURIComponent(code) + '/invoice', buyer);

export const checkVoucher = (code: string, subtotal: number, items: { id: string }[] = []): Promise<VoucherCheckResponse> =>
  post<VoucherCheckResponse>('/vouchers/check', { code, subtotal, items: items.map((item) => ({ id: item.id })) });

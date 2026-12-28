// Phương thức thanh toán đang nhận — đọc từ GET /api/payment-methods.
// "Chuyển khoản / VietQR" chỉ hiện khi Admin có ít nhất một tài khoản nhận tiền đang bật
// (Admin → Cài đặt → Thanh toán). Chưa tải xong / lỗi mạng: coi như chưa nhận chuyển khoản.
import { get } from './api.ts';
import { useStore } from '../hooks/use-store.ts';
import { PAY_OPTIONS } from '../constants/index.ts';
import type { PayOption } from '../constants/index.ts';

let bank = false;
let loaded = false;
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();

function load(): void {
  if (loaded || loading) return;
  loading = get<{ bank: boolean }>('/payment-methods')
    .then((data) => {
      loaded = true;
      bank = data.bank === true;
      listeners.forEach((fn) => fn());
    })
    .catch(() => { loading = null; });
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  load();
  return () => listeners.delete(listener);
}

/** Đang nhận chuyển khoản hay không. */
export function useBankTransfer(): boolean {
  return useStore(subscribe, () => bank);
}

export function payOptionsFor(bankOn: boolean): PayOption[] {
  return bankOn ? PAY_OPTIONS : PAY_OPTIONS.filter((o) => o.key !== 'bank');
}

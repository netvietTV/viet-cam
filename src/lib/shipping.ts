// Phí giao hàng công khai — đọc từ GET /api/shipping (cấu hình ở Admin → Vận chuyển → Phí giao hàng).
// Không ghi cứng phí trong giao diện: chưa tải xong thì các chỗ hiển thị phí chờ (loaded = false).
// Server luôn tính lại phí khi đặt hàng, con số ở đây chỉ để khách xem trước.
import { get } from './api.ts';
import { money } from './money.ts';
import { useStore } from '../hooks/use-store.ts';

export interface ShipOption {
  key: string;
  label: string;
  desc: string;
  fee: number;
  /** Ngưỡng miễn phí (chỉ giao tiêu chuẩn); null = không miễn phí. */
  freeFrom: number | null;
}

export interface ShippingInfo {
  loaded: boolean;
  freeThreshold: number;
  options: ShipOption[];
}

let state: ShippingInfo = { loaded: false, freeThreshold: 0, options: [] };
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();

function load(): void {
  if (state.loaded || loading) return;
  loading = get<{ freeThreshold: number; options: ShipOption[] }>('/shipping')
    .then((data) => {
      state = { loaded: true, freeThreshold: Number(data.freeThreshold) || 0, options: Array.isArray(data.options) ? data.options : [] };
      listeners.forEach((fn) => fn());
    })
    .catch(() => { loading = null; });
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  load();
  return () => listeners.delete(listener);
}

export function useShipping(): ShippingInfo {
  return useStore(subscribe, () => state);
}

/** Phí xem trước cho một hình thức giao (server tính lại khi đặt hàng). */
export function shippingFeeOf(info: ShippingInfo, key: string, subtotal: number): number {
  const option = info.options.find((o) => o.key === key) || info.options[0];
  if (!option) return 0;
  if (option.freeFrom && subtotal >= option.freeFrom) return 0;
  return option.fee;
}

/** "miễn phí từ 500.000₫" — rỗng khi không có chương trình miễn phí. */
export function freeShipText(info: ShippingInfo, prefix = 'miễn phí từ '): string {
  return info.freeThreshold > 0 ? prefix + money(info.freeThreshold) : '';
}

/** Giao tiêu chuẩn (hình thức đầu tiên đang bật) — dùng cho các dòng giới thiệu ngắn. */
export function mainOption(info: ShippingInfo): ShipOption | null {
  return info.options.find((o) => o.key === 'standard') || info.options[0] || null;
}

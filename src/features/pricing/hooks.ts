// Giá hiển thị cho khách đối tác (GĐ4). Chỉ để HIỂN THỊ — server tính lại giá khi đặt hàng.
//   usePartnerPrices(ids): bậc giá sỉ / giá riêng của tài khoản cho các sản phẩm (trang sản phẩm)
//   useQuote(items):       đơn giá từng dòng theo đúng quy tắc đặt hàng (giỏ hàng, thanh toán)

import { api } from '../../lib/api.ts';
import { useStore } from '../../hooks/use-store.ts';
import { getSession, subscribeSession } from '../auth/store.ts';
import { setCartMaxQty } from '../cart/store.ts';

export interface PriceTier { minKg: number; unitPrice: number }
export interface PartnerProductPrice {
  retailPrice: number;
  weightKg: number | null;
  customerPrice: number | null;
  customerPriceEndsAt: number | null;
  tiers: PriceTier[];
}
export interface PartnerPricesResponse {
  partner: boolean;
  groups: string[];
  products: Record<string, PartnerProductPrice>;
}
export interface QuoteLine {
  id: string;
  qty: number;
  unitPrice: number;
  retailPrice: number;
  source: 'retail' | 'flash' | 'price_list' | 'customer';
  sourceLabel: string;
  listName: string;
  kg: number;
  lineTotal: number;
  stock: number;
}
export interface QuoteResponse {
  lines: QuoteLine[];
  subtotal: number;
  hasPartnerPrice: boolean;
  hasFlash?: boolean;
  maxQty: number;
  partner: boolean;
}

export const PARTNER_MAX_QTY = 9999;

export function usePartnerPrices(ids: string[]): PartnerPricesResponse | null {
  const session = useStore(subscribeSession, getSession);
  const userId = session.user ? session.user.id : '';
  const key = ids.join(',');
  const [data, setData] = React.useState<PartnerPricesResponse | null>(null);
  React.useEffect(() => {
    if (!userId || !key) { setData(null); setCartMaxQty(99); return; }
    let alive = true;
    api<PartnerPricesResponse>('/pricing/products?ids=' + encodeURIComponent(key))
      .then((res) => {
        if (!alive) return;
        setCartMaxQty(res.partner ? PARTNER_MAX_QTY : 99);
        setData(res);
      })
      .catch(() => alive && setData(null));
    return () => { alive = false; };
  }, [userId, key]);
  return data;
}

export function useQuote(items: { id: string; qty: number }[]): QuoteResponse | null {
  const session = useStore(subscribeSession, getSession);
  const userId = session.user ? session.user.id : '';
  const key = items.map((i) => i.id + ':' + i.qty).join('|');
  const [data, setData] = React.useState<QuoteResponse | null>(null);
  React.useEffect(() => {
    if (!key || !session.loaded) { setData(null); return; }
    let alive = true;
    const timer = setTimeout(() => {
      api<QuoteResponse>('/pricing/quote', { method: 'POST', body: { items: items.map((i) => ({ id: i.id, qty: i.qty })) } })
        .then((res) => {
          if (!alive) return;
          setCartMaxQty(res.maxQty);
          setData(res);
        })
        .catch(() => alive && setData(null));
    }, 250);
    return () => { alive = false; clearTimeout(timer); };
  }, [key, userId, session.loaded]);
  return data;
}

/** Đơn giá theo bậc cho số túi đang chọn (giống server: giá thấp nhất trong các bậc đạt ngưỡng). */
export function partnerUnitPrice(p: PartnerProductPrice | undefined, qty: number): { unitPrice: number; label: string } | null {
  if (!p) return null;
  if (p.customerPrice) return { unitPrice: p.customerPrice, label: 'Giá riêng của bạn' };
  const kg = p.weightKg ? p.weightKg * qty : 0;
  let best: PriceTier | null = null;
  for (const t of p.tiers) if (t.minKg <= kg && (!best || t.unitPrice < best.unitPrice)) best = t;
  return best ? { unitPrice: best.unitPrice, label: 'Giá sỉ' } : null;
}

// Thống kê: Google Analytics 4 (G-3P1VBCD3HH) và Google Tag Manager (GTM-5MGKTH9F), cùng gắn trong
// index.html — chỉ trang bán hàng, không có ở trang quản trị.
// Sự kiện thương mại điện tử chuẩn GA4, gửi qua gtag: view_item · add_to_cart · begin_checkout · purchase
// (tiền VND). Lượt xem trang khi chuyển trang do GA4 tự đếm (đo lường nâng cao) — không gửi thêm ở đây
// để tránh đếm trùng. Không bao giờ gửi tên, số điện thoại, email hay địa chỉ của khách.

export interface AnalyticsItem {
  item_id: string;
  item_name: string;
  price: number;
  quantity: number;
}

function send(event: string, params: Record<string, unknown>): void {
  try {
    const w = window as any;
    if (typeof w.gtag === 'function') w.gtag('event', event, params);
  } catch {
    /* Thống kê không bao giờ được làm hỏng việc mua hàng. */
  }
}

const sum = (items: AnalyticsItem[]) => items.reduce((total, item) => total + item.price * item.quantity, 0);

export function trackViewItem(item: AnalyticsItem): void {
  send('view_item', { currency: 'VND', value: item.price * item.quantity, items: [item] });
}

export function trackAddToCart(item: AnalyticsItem): void {
  send('add_to_cart', { currency: 'VND', value: item.price * item.quantity, items: [item] });
}

export function trackBeginCheckout(items: AnalyticsItem[]): void {
  if (!items.length) return;
  send('begin_checkout', { currency: 'VND', value: sum(items), items });
}

export function trackPurchase(order: { code: string; total: number; shippingFee: number; discount: number; voucherCode?: string }, items: AnalyticsItem[]): void {
  send('purchase', {
    transaction_id: order.code,
    currency: 'VND',
    value: Number(order.total) || 0,
    shipping: Number(order.shippingFee) || 0,
    discount: Number(order.discount) || 0,
    coupon: order.voucherCode || undefined,
    items,
  });
}

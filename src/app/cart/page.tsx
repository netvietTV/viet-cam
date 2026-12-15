import { Icon } from '../../components/icon.tsx';
import { EmptyState } from '../../components/empty-state.tsx';
import { useStore } from '../../hooks/use-store.ts';
import { getCart, getCartMaxQty, removeItem, setQty, subscribeCart } from '../../features/cart/store.ts';
import { useQuote } from '../../features/pricing/hooks.ts';
import type { QuoteLine } from '../../features/pricing/hooks.ts';
import { toast } from '../../features/toast/store.ts';
import { useShipping, shippingFeeOf } from '../../lib/shipping.ts';
import { money } from '../../lib/money.ts';
import { navigate } from '../../lib/format.ts';
import type { CartItem } from '../../types/index.ts';

function CartRow({ item, line }: { item: CartItem; line?: QuoteLine }) {
  const unit = line ? line.unitPrice : item.price;
  const partnerPrice = line && (line.source === 'price_list' || line.source === 'customer');
  const href = '/san-pham/' + encodeURIComponent(item.id);
  return (
    <div className="cart-row" data-id={item.id}>
      <a href={href}>
        <img src={item.thumb} alt={item.name} width={78} height={78} loading="lazy" />
      </a>
      <div>
        <a className="nm" href={href}>
          {item.name}
        </a>
        <div className="row" style={{ marginTop: 6, gap: 10 }}>
          <span className="price" style={{ fontSize: 15 }}>
            {money(unit)}
          </span>
          {partnerPrice && line && line.retailPrice > unit ? <span className="price-old">{money(line.retailPrice)}</span> : null}
          {partnerPrice && line ? <span className="cart-src">{line.sourceLabel}</span> : <span className="chip chip-green">Chính hãng</span>}
        </div>
      </div>
      <div className="cart-line-right" style={{ display: 'grid', gap: 8, justifyItems: 'end' }}>
        <button
          className="rm"
          type="button"
          data-remove={item.id}
          onClick={() => {
            removeItem(item.id);
            if (!getCart().length) toast('Giỏ hàng đã trống', '');
          }}
        >
          <Icon name="trash-2" size={13} /> Xoá
        </button>
        <div className="qty">
          <button type="button" data-step="-1" aria-label="Giảm" onClick={() => setQty(item.id, item.qty - 1)}>
            −
          </button>
          <input
            type="number"
            min={1}
            max={getCartMaxQty()}
            value={item.qty}
            data-qty-input
            aria-label="Số lượng"
            onChange={(event: any) => setQty(item.id, event.target.value)}
          />
          <button type="button" data-step="1" aria-label="Tăng" onClick={() => setQty(item.id, item.qty + 1)}>
            +
          </button>
        </div>
        <div className="bold line-total">{money(unit * item.qty)}</div>
      </div>
    </div>
  );
}

export default function CartPage() {
  const shipInfo = useShipping();
  const items = useStore(subscribeCart, getCart);
  const quote = useQuote(items);
  const lineOf = (id: string) => (quote ? quote.lines.find((l) => l.id === id) : undefined);

  if (!items.length) {
    return (
      <div className="container page">
        <div className="card">
          <EmptyState
            icon="shopping-cart"
            title="Giỏ hàng đang trống"
            sub="Khám phá các loại gạo của Việt Cam."
            action={
              <a className="btn" href="/danh-muc/all">
                Mua sắm ngay
              </a>
            }
          />
        </div>
      </div>
    );
  }

  const subtotal = items.reduce((sum, item) => sum + (lineOf(item.id) ? (lineOf(item.id) as QuoteLine).unitPrice : item.price) * item.qty, 0);
  // Phí giao tiêu chuẩn theo cấu hình Admin (xem trước; server tính lại khi đặt hàng).
  const shipping = shippingFeeOf(shipInfo, 'standard', subtotal);
  const threshold = shipInfo.freeThreshold;
  const missing = threshold > 0 ? Math.max(0, threshold - subtotal) : 0;
  const progress = threshold > 0 ? Math.min(100, Math.round((subtotal / threshold) * 100)) : 0;

  return (
    <div className="container page">
      <nav className="breadcrumb">
        <a href="/">Trang chủ</a> <span>/</span> <span>Giỏ hàng</span>
      </nav>
      <h1 style={{ fontSize: 22, marginBottom: 14 }}>{'Giỏ hàng của bạn (' + items.length + ' sản phẩm)'}</h1>

      <div className="cart-grid">
        <div className="card">
          <div style={{ padding: '14px 16px', borderBottom: '1px solid var(--line)', fontWeight: 700, fontSize: 14 }}>Sản phẩm</div>
          <div id="cart-rows">
            {items.map((item) => (
              <CartRow key={item.id} item={item} line={lineOf(item.id)} />
            ))}
          </div>
          <div className="cart-foot">
            <a className="btn btn-ghost btn-sm" href="/danh-muc/all">
              <Icon name="arrow-left" size={14} /> Chọn thêm sản phẩm
            </a>
            <span className="tiny muted">Việt Cam giao hàng toàn quốc trong 1–3 ngày</span>
          </div>
        </div>

        <aside className="summary card pad" style={{ display: 'grid', gap: 8 }}>
          <b style={{ fontSize: 15 }}>Tóm tắt đơn hàng</b>
          {!shipInfo.loaded || threshold <= 0 ? null : missing > 0 ? (
            <>
              <p className="tiny muted">
                Mua thêm <b style={{ color: 'var(--red)' }}>{money(missing)}</b> để được miễn phí vận chuyển
              </p>
              <div className="free-ship-bar">
                <i style={{ width: progress + '%' }}></i>
              </div>
            </>
          ) : (
            <p className="tiny" style={{ color: '#0c7a37' }}>
              <b>🎉 Đơn hàng được miễn phí vận chuyển</b>
            </p>
          )}
          <div className="summary-row">
            <span>Tạm tính</span>
            <b id="sum-subtotal">{money(subtotal)}</b>
          </div>
          <div className="summary-row">
            <span>Phí vận chuyển</span>
            <b id="sum-ship">{!shipInfo.loaded ? '…' : shipping ? money(shipping) : 'Miễn phí'}</b>
          </div>
          <div className="summary-row summary-total">
            <span>Tổng cộng</span>
            <span className="price" id="sum-total">
              {money(subtotal + shipping)}
            </span>
          </div>
          <button
            className="btn btn-block btn-lg"
            type="button"
            id="go-checkout"
            style={{ marginTop: 6 }}
            onClick={() => {
              if (!getCart().length) {
                toast('Giỏ hàng đang trống', 'err');
                return;
              }
              navigate('/thanh-toan');
            }}
          >
            Tiến hành thanh toán
          </button>
          <a className="btn btn-outline btn-block" id="cart-rfq" href="/yeu-cau-bao-gia?tu=gio-hang">
            <Icon name="file-text" size={15} /> Yêu cầu báo giá cho giỏ hàng này
          </a>
          <a className="btn btn-ghost btn-block" href="/danh-muc/all">
            Tiếp tục mua sắm
          </a>
          <p className="tiny muted center">Thanh toán an toàn · Kiểm tra hàng trước khi trả tiền</p>
        </aside>
      </div>
    </div>
  );
}

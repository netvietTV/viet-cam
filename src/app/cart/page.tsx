import { CartInsuranceLine } from '../../components/insurance-cart-line.tsx';
import { Icon } from '../../components/icon.tsx';
import { ConfirmDialog } from '../../components/confirm-dialog.tsx';
import { CheckoutSteps, MobileTotalBar } from '../../components/checkout-steps.tsx';
import { useStore } from '../../hooks/use-store.ts';
import { addToCart, clearCart, getCart, getCartMaxQty, removeItem, restoreItem, setQty, subscribeCart } from '../../features/cart/store.ts';
import { useQuote } from '../../features/pricing/hooks.ts';
import type { QuoteLine } from '../../features/pricing/hooks.ts';
import { toast } from '../../features/toast/store.ts';
import { fetchProducts } from '../../services/catalog.ts';
import { useShipping, shippingFeeOf } from '../../lib/shipping.ts';
import { useBankTransfer } from '../../lib/payment-methods.ts';
import { BRAND, HOTLINE_HREF } from '../../lib/brand.ts';
import { money } from '../../lib/money.ts';
import { navigate } from '../../lib/format.ts';
import type { CartItem, Product } from '../../types/index.ts';

function CartLine({ item, line, onRemove }: { item: CartItem; line?: QuoteLine; onRemove: (item: CartItem) => void }) {
  const unit = line ? line.unitPrice : item.price;
  const partnerPrice = line && (line.source === 'price_list' || line.source === 'customer');
  const href = '/san-pham/' + encodeURIComponent(item.id);
  return (
    <li className="cl-item" data-id={item.id}>
      <a className="cl-img" href={href}>
        <img src={item.thumb} alt={item.name} width={112} height={112} loading="lazy" />
      </a>
      <div className="cl-body">
        <div className="cl-head">
          <a className="cl-name" href={href}>{item.name}</a>
          <button className="cl-remove" type="button" data-remove={item.id} aria-label={'Bỏ ' + item.name} title="Bỏ khỏi giỏ" onClick={() => onRemove(item)}>
            <Icon name="x" size={17} />
          </button>
        </div>
        <div className="cl-price">
          <b>{money(unit)}</b>
          {partnerPrice && line && line.retailPrice > unit ? <s>{money(line.retailPrice)}</s> : null}
          {partnerPrice && line ? <span className="cart-src">{line.sourceLabel}</span> : <span className="chip chip-green">Chính hãng</span>}
        </div>
        <div className="cl-foot">
          <div className="cl-qty" role="group" aria-label="Số lượng">
            <button type="button" data-step="-1" aria-label={item.qty > 1 ? 'Giảm' : 'Bỏ khỏi giỏ'} onClick={() => (item.qty > 1 ? setQty(item.id, item.qty - 1) : onRemove(item))}>
              <Icon name={item.qty > 1 ? 'minus' : 'trash-2'} size={14} />
            </button>
            <input type="number" min={1} max={getCartMaxQty()} value={item.qty} data-qty-input aria-label="Số lượng" onChange={(event: any) => setQty(item.id, event.target.value)} />
            <button type="button" data-step="1" aria-label="Tăng" onClick={() => setQty(item.id, item.qty + 1)}>
              <Icon name="plus" size={14} />
            </button>
          </div>
          <b className="cl-total line-total">{money(unit * item.qty)}</b>
        </div>
      </div>
    </li>
  );
}

function SuggestCard({ product }: { product: Product }) {
  const href = '/san-pham/' + encodeURIComponent(product.id);
  return (
    <div className="cs-card">
      <a className="cs-img" href={href}><img src={product.thumb} alt={product.name} loading="lazy" width={64} height={64} /></a>
      <div className="cs-body">
        <a className="cs-name" href={href}>{product.name}</a>
        <div className="cs-row">
          <b>{money(product.finalPrice)}</b>
          <button type="button" className="cs-add" aria-label={'Thêm ' + product.name} onClick={() => { addToCart(product, 1); toast('Đã thêm vào giỏ hàng', 'ok'); }}>
            <Icon name="plus" size={15} />
          </button>
        </div>
      </div>
    </div>
  );
}

export default function CartPage() {
  const bankOn = useBankTransfer();
  const shipInfo = useShipping();
  const items = useStore(subscribeCart, getCart);
  const quote = useQuote(items);
  const lineOf = (id: string) => (quote ? quote.lines.find((l) => l.id === id) : undefined);
  const [removed, setRemoved] = React.useState<{ item: CartItem; index: number } | null>(null);
  const [catalog, setCatalog] = React.useState<Product[]>([]);
  const [askClear, setAskClear] = React.useState(false);
  const [askRemove, setAskRemove] = React.useState<CartItem | null>(null);

  React.useEffect(() => {
    fetchProducts({ page: 1, pageSize: 12, sort: 'popular' })
      .then((result) => setCatalog(result.items || []))
      .catch(() => {});
  }, []);
  React.useEffect(() => {
    if (!removed) return;
    const timer = setTimeout(() => setRemoved(null), 6000);
    return () => clearTimeout(timer);
  }, [removed]);

  const remove = (item: CartItem) => {
    setRemoved({ item, index: items.findIndex((row) => row.id === item.id) });
    removeItem(item.id);
  };

  const inCart = new Set(items.map((item) => item.id));
  // Gợi ý mua kèm: sản phẩm bán chạy còn hàng, có giá bán online, chưa có trong giỏ.
  const suggestions = catalog.filter((p) => !p.contactPrice && p.finalPrice > 0 && Number(p.stock) > 0 && !inCart.has(p.id));

  const undoBar = removed ? (
    <div className="cl-undo" role="status">
      <span>Đã bỏ <b>{removed.item.name}</b> khỏi giỏ.</span>
      <button type="button" onClick={() => { restoreItem(removed.item, removed.index); setRemoved(null); }}>Hoàn tác</button>
    </div>
  ) : null;

  const head = (
    <section className="ck-band">
      <div className="container">
        <CheckoutSteps current={0} />
        <div className="ck-band-row">
          <h1>Giỏ hàng của bạn</h1>
          {items.length ? <span className="muted">{items.reduce((s, i) => s + i.qty, 0) + ' sản phẩm · ' + items.length + ' loại'}</span> : null}
        </div>
      </div>
    </section>
  );

  if (!items.length) {
    return (
      <>
        {head}
        <div className="container page ck-page">
          {undoBar}
          <div className="ck-empty">
            <span className="ck-empty-icon"><Icon name="shopping-bag" size={30} /></span>
            <h2>Giỏ hàng đang trống</h2>
            <p className="muted">Khám phá các loại gạo của Việt Cam — mua từ 10kg được tặng bảo hiểm.</p>
            <div className="ck-empty-actions">
              <a className="btn btn-lg" href="/danh-muc/all">Mua sắm ngay</a>
              <a className="btn btn-outline btn-lg" href="/don-hang">Đơn hàng đã đặt</a>
            </div>
          </div>
          {suggestions.length ? (
            <div className="cs-block">
              <h2>Được mua nhiều</h2>
              <div className="cs-grid">{suggestions.slice(0, 3).map((p) => <SuggestCard key={p.id} product={p} />)}</div>
            </div>
          ) : null}
        </div>
      </>
    );
  }

  const subtotal = items.reduce((sum, item) => sum + (lineOf(item.id) ? (lineOf(item.id) as QuoteLine).unitPrice : item.price) * item.qty, 0);
  const saved = items.reduce((sum, item) => {
    const line = lineOf(item.id);
    return sum + (line && line.retailPrice > line.unitPrice ? (line.retailPrice - line.unitPrice) * item.qty : 0);
  }, 0);
  const count = items.reduce((sum, item) => sum + item.qty, 0);
  // Phí giao tiêu chuẩn theo cấu hình Admin (xem trước; server tính lại khi đặt hàng).
  const shipping = shippingFeeOf(shipInfo, 'standard', subtotal);
  const threshold = shipInfo.freeThreshold;
  const missing = threshold > 0 ? Math.max(0, threshold - subtotal) : 0;
  const progress = threshold > 0 ? Math.min(100, Math.round((subtotal / threshold) * 100)) : 0;
  const goCheckout = () => {
    if (!getCart().length) {
      toast('Giỏ hàng đang trống', 'err');
      return;
    }
    navigate('/thanh-toan');
  };

  return (
    <>
      {head}
      <div className="container page ck-page">
        {undoBar}
        <div className="ck-grid">
          <div className="ck-main">
            {shipInfo.loaded && threshold > 0 ? (
              <div className={'cl-free' + (missing > 0 ? '' : ' ok')}>
                <p>
                  <span className="cl-free-icon"><Icon name={missing > 0 ? 'truck' : 'check'} size={16} /></span>
                  {missing > 0 ? (
                    <span>Mua thêm <b className="text-red">{money(missing)}</b> để được <b>miễn phí giao hàng</b></span>
                  ) : (
                    <b>Đơn hàng được miễn phí giao hàng</b>
                  )}
                </p>
                <div className="free-ship-bar"><i style={{ width: progress + '%' }}></i></div>
              </div>
            ) : null}

            <ul className="cl-list" id="cart-rows">
              {items.map((item) => <CartLine key={item.id} item={item} line={lineOf(item.id)} onRemove={setAskRemove} />)}
            </ul>

            <div className="cl-actions">
              <a href="/danh-muc/all"><Icon name="arrow-left" size={15} /> Tiếp tục mua sắm</a>
              <button type="button" id="cart-clear" onClick={() => setAskClear(true)}>
                Xoá tất cả
              </button>
            </div>
            <ConfirmDialog
              open={!!askRemove}
              danger
              title="Bỏ sản phẩm khỏi giỏ?"
              message={askRemove ? askRemove.name + ' (' + askRemove.qty + ' túi) sẽ bị bỏ khỏi giỏ hàng.' : ''}
              confirmText="Bỏ khỏi giỏ"
              cancelText="Giữ lại"
              onCancel={() => setAskRemove(null)}
              onConfirm={() => { const it = askRemove; setAskRemove(null); if (it) remove(it); }}
            />
            <ConfirmDialog
              open={askClear}
              danger
              title="Xoá toàn bộ giỏ hàng?"
              message={'Tất cả ' + count + ' sản phẩm sẽ bị xoá khỏi giỏ hàng.'}
              confirmText="Xoá tất cả"
              cancelText="Giữ lại"
              onCancel={() => setAskClear(false)}
              onConfirm={() => { setAskClear(false); clearCart(); }}
            />

            {suggestions.length ? (
              <div className="cs-block">
                <h2>Thường được mua kèm</h2>
                <div className="cs-grid">{suggestions.slice(0, 3).map((p) => <SuggestCard key={p.id} product={p} />)}</div>
              </div>
            ) : null}
          </div>

          <aside className="ck-side">
            <div className="ck-sum">
              <h2>Tóm tắt đơn hàng</h2>
              <dl>
                <div className="summary-row"><dt>{'Tạm tính (' + count + ' sản phẩm)'}</dt><dd id="sum-subtotal">{money(subtotal)}</dd></div>
                {saved > 0 ? <div className="summary-row ck-good"><dt>Giá sỉ / giá riêng đã giảm</dt><dd>{'−' + money(saved)}</dd></div> : null}
                <div className="summary-row"><dt>Phí giao hàng</dt><dd id="sum-ship" className={shipping ? '' : 'ck-good'}>{!shipInfo.loaded ? '…' : shipping ? money(shipping) : 'Miễn phí'}</dd></div>
                <div className="summary-row ck-sum-total"><dt>Tổng cộng</dt><dd className="price" id="sum-total">{money(subtotal + shipping)}</dd></div>
              </dl>
              <button className="btn btn-block btn-lg" type="button" id="go-checkout" onClick={goCheckout}>
                Tiến hành đặt hàng <Icon name="arrow-right" size={17} />
              </button>
              <a className="btn btn-outline btn-block" id="cart-rfq" href="/yeu-cau-bao-gia?tu=gio-hang">
                <Icon name="file-text" size={15} /> Yêu cầu báo giá cho giỏ hàng này
              </a>
              <ul className="ck-trust">
                <li id="cart-insurance"><Icon name="shield-check" size={15} /> <CartInsuranceLine items={items} /></li>
                <li><Icon name="hand-coins" size={15} /> Thanh toán khi nhận hàng{bankOn ? ' hoặc chuyển khoản' : ''}</li>
                <li><Icon name="package-check" size={15} /> Kiểm tra túi gạo trước khi trả tiền</li>
              </ul>
            </div>
            <div className="ck-help">
              <span className="ck-help-icon"><Icon name="headset" size={19} /></span>
              <span className="ck-help-text">Cần tư vấn chọn gạo?<b>{BRAND.hotline}</b></span>
              <a className="btn btn-sm" href={HOTLINE_HREF}>Gọi</a>
            </div>
          </aside>
        </div>
      </div>

      <MobileTotalBar label={'Tổng cộng' + (shipping ? '' : ' · miễn phí giao')} total={money(subtotal + shipping)}>
        <button className="btn" type="button" onClick={goCheckout}>Đặt hàng <Icon name="arrow-right" size={16} /></button>
      </MobileTotalBar>
    </>
  );
}

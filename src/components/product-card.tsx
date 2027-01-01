import { Icon } from './icon.tsx';
import { GiftTag } from './insurance-gift.tsx';
import { addToCart } from '../features/cart/store.ts';
import { useWholesalePrice } from '../features/pricing/wholesale.tsx';
import { toast } from '../features/toast/store.ts';
import { money } from '../lib/money.ts';
import { HOTLINE_HREF } from '../lib/brand.ts';
import type { Product } from '../types/index.ts';

export interface ProductCardProps {
  product: Product;
}

/** 5 → "5kg", 2.5 → "2,5kg" */
export function kgLabel(kg: number | null | undefined): string {
  return String(kg || 0).replace('.', ',') + 'kg';
}

export function ProductCard({ product }: ProductCardProps) {
  const [added, setAdded] = React.useState(false);
  const timer = React.useRef<any>(null);

  React.useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const href = '/san-pham/' + encodeURIComponent(product.id);
  const price = product.finalPrice !== undefined ? product.finalPrice : product.price;
  const off = Number(product.discountPercent) || 0;
  // Đang Flash Sale mà không có giá gốc → gạch giá bán thường để khách thấy mức giảm.
  const reference = Number(product.priceOld) || (product.flash ? Number(product.price) : 0);
  const old = reference > Number(price) ? reference : 0;
  const contact = !!product.contactPrice;
  const wholesalePrice = useWholesalePrice(contact ? product.id : '');
  // Giá liên hệ: không bán online nên tồn kho web không có ý nghĩa — không hiện "Tạm hết hàng".
  const soldOut = !contact && Number(product.stock) <= 0;

  const onAdd = () => {
    addToCart(product, 1);
    toast('Đã thêm vào giỏ hàng', 'ok');
    setAdded(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setAdded(false), 900);
  };

  const brand = product.brand || 'Việt Cam';
  const bag = product.weightKg ? 'Túi ' + kgLabel(product.weightKg) : '';
  return (
    <article className={'pcard' + (contact ? ' pcard-contact' : '')}>
      <a className="pcard-media" href={href} aria-label={product.name}>
        <img src={product.thumb} alt={product.name} width={300} height={300} loading="lazy" />
        <div className="pcard-flag">
          {off > 0 ? <span className="pcard-off">{'-' + off + '%'}</span> : null}
          {product.badge ? <span className="pcard-tag">{product.badge}</span> : null}
        </div>
        {soldOut ? <div className="pcard-soldout">Tạm hết hàng</div> : null}
        <GiftTag product={product} />
      </a>
      <div className="pcard-body">
        <span className="pcard-brand">{brand}{bag ? <i>{bag}</i> : null}</span>
        <a className="pcard-name" href={href}>
          {product.name}
        </a>
        {product.short && product.short.trim().toLowerCase() !== bag.toLowerCase() ? <p className="pcard-short">{product.short}</p> : null}
        <div className="pcard-foot">
          <div className="pcard-prices">
            {wholesalePrice ? (
              <>
                <span className="price">{money(wholesalePrice)}<small>/kg</small></span>
                <span className="pcard-bag">{'Giá sỉ · ' + money(wholesalePrice * 1000) + '/tấn'}</span>
              </>
            ) : contact ? (
              <>
                <span className="price">Giá liên hệ</span>
                <span className="pcard-bag">Gọi / Zalo để báo giá</span>
              </>
            ) : product.pricePerKg ? (
              <>
                <span className="pcard-price">
                  <span className="price">{money(price)}</span>
                  {old ? <span className="price-old">{money(old)}</span> : null}
                </span>
                <span className="pcard-bag">{'≈ ' + money(product.pricePerKg) + '/kg'}</span>
              </>
            ) : (
              <span className="pcard-price">
                <span className="price">{money(price)}</span>
                {old ? <span className="price-old">{money(old)}</span> : null}
              </span>
            )}
          </div>
          {wholesalePrice ? (
            <a className="pcard-add" href={'/yeu-cau-bao-gia?tinh=' + encodeURIComponent(product.id)} aria-label={'Đặt mua sỉ ' + product.name}>
              <Icon name="shopping-bag" size={17} />
            </a>
          ) : contact ? (
            <a className="pcard-add" href={HOTLINE_HREF} aria-label={'Gọi Việt Cam để được báo giá ' + product.name}>
              <Icon name="phone" size={17} />
            </a>
          ) : soldOut ? null : (
            <button
              className={'pcard-add' + (added ? ' added' : '')}
              type="button"
              onClick={onAdd}
              aria-label={'Thêm ' + product.name + ' vào giỏ hàng'}
            >
              <Icon name={added ? 'check' : 'shopping-bag'} size={17} />
            </button>
          )}
        </div>
      </div>
    </article>
  );
}

export interface ProductGridProps {
  items: Product[] | null | undefined;
  extraClass?: string;
}

export function ProductGrid({ items, extraClass = '' }: ProductGridProps) {
  if (!items || !items.length) return null;
  return (
    <div className={'grid-products ' + extraClass}>
      {items.map((product) => (
        <ProductCard key={product.id} product={product} />
      ))}
    </div>
  );
}

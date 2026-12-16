import { Icon } from './icon.tsx';
import { addToCart } from '../features/cart/store.ts';
import { toast } from '../features/toast/store.ts';
import { money } from '../lib/money.ts';
import { soldLabel } from '../lib/format.ts';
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
  // Giá liên hệ: không bán online nên tồn kho web không có ý nghĩa — không hiện "Tạm hết hàng".
  const soldOut = !contact && Number(product.stock) <= 0;

  const onAdd = () => {
    addToCart(product, 1);
    toast('Đã thêm vào giỏ hàng', 'ok');
    setAdded(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setAdded(false), 900);
  };

  return (
    <article className="pcard">
      <a className="pcard-media" href={href} aria-label={product.name}>
        <img src={product.thumb} alt={product.name} width={300} height={300} loading="lazy" />
        <div className="pcard-flag">
          {off > 0 ? <span className="pcard-off">{'-' + off + '%'}</span> : null}
          {product.badge ? <span className="pcard-tag">{product.badge}</span> : null}
        </div>
        {soldOut ? <div className="pcard-soldout">Tạm hết hàng</div> : null}
      </a>
      <div className="pcard-body">
        <a className="pcard-name" href={href}>
          {product.name}
        </a>
        {contact ? (
          <>
            <div className="pcard-price">
              <span className="price">Giá liên hệ</span>
            </div>
            <div className="pcard-bag">{product.weightKg ? 'Túi ' + kgLabel(product.weightKg) + ' · gọi để báo giá' : 'Gọi để được báo giá'}</div>
          </>
        ) : product.pricePerKg ? (
          <>
            <div className="pcard-price">
              <span className="price">{money(product.pricePerKg)}</span>
              <span className="price-unit">/kg</span>
            </div>
            <div className="pcard-bag">
              {money(price) + ' / túi ' + kgLabel(product.weightKg)}
              {old ? <span className="price-old">{money(old)}</span> : null}
            </div>
          </>
        ) : (
          <div className="pcard-price">
            <span className="price">{money(price)}</span>
            {old ? <span className="price-old">{money(old)}</span> : null}
          </div>
        )}
        <div className="pcard-meta">
          <span className="stars">★</span>
          <span>{(Number(product.rating) || 5).toFixed(1)}</span>
          <span className="muted">·</span>
          <span>{'Đã bán ' + soldLabel(product.sold)}</span>
        </div>
      </div>
      {contact ? (
        <a className="pcard-add" href={HOTLINE_HREF} aria-label={'Gọi Việt Cam để được báo giá ' + product.name}>
          <Icon name="phone" size={16} />
        </a>
      ) : soldOut ? null : (
        <button
          className="pcard-add"
          type="button"
          onClick={onAdd}
          style={added ? { background: '#17a94a', color: '#fff' } : undefined}
          aria-label={'Thêm ' + product.name + ' vào giỏ hàng'}
        >
          <Icon name="plus" size={17} />
        </button>
      )}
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

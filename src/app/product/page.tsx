import { GiftLine, GiftPerkText, GiftTag } from '../../components/insurance-gift.tsx';
import { Icon } from '../../components/icon.tsx';
import { ProductGrid, kgLabel } from '../../components/product-card.tsx';
import { LoadingRow } from '../../components/loading-row.tsx';
import { PageError } from '../../components/page-error.tsx';
import { useLoad } from '../../hooks/use-load.ts';
import { setSeo } from '../../lib/seo.ts';
import { trackViewItem } from '../../lib/analytics.ts';
import { useStore } from '../../hooks/use-store.ts';
import { submitReview as submitReviewApi, fetchProduct, fetchCategories } from '../../services/catalog.ts';
import { getSession, subscribeSession } from '../../features/auth/store.ts';
import { addToCart } from '../../features/cart/store.ts';
import { BRAND, HOTLINE_HREF, ZALO_HREF } from '../../lib/brand.ts';
import { useWholesalePrice } from '../../features/pricing/wholesale.tsx';
import { PARTNER_MAX_QTY, partnerUnitPrice, usePartnerPrices } from '../../features/pricing/hooks.ts';
import type { PartnerProductPrice } from '../../features/pricing/hooks.ts';
import { toast } from '../../features/toast/store.ts';
import { errorMessage } from '../../lib/api.ts';
import { useShipping, mainOption } from '../../lib/shipping.ts';
import { useBankTransfer } from '../../lib/payment-methods.ts';
import { formatDate, initials, navigate, pad2, stars } from '../../lib/format.ts';
import { money } from '../../lib/money.ts';
import { BrandMark } from '../../components/brand-logo.tsx';
import type { PageProps, Product, Review } from '../../types/index.ts';

const GROUP_LABELS: Record<string, string> = { wholesale: 'khách mua sỉ', agent: 'đại lý', distributor: 'nhà phân phối' };

/** Bảng giá dành riêng cho tài khoản đối tác: giá riêng hoặc các bậc giá sỉ theo khối lượng. */
function PartnerPriceBox({ price, qty, groups }: { price: PartnerProductPrice; qty: number; groups: string[] }) {
  const applied = partnerUnitPrice(price, qty);
  const kg = price.weightKg ? price.weightKg * qty : 0;
  const who = groups.map((g) => GROUP_LABELS[g]).filter(Boolean).join(', ');
  return (
    <section className="pd-partner" aria-label="Giá dành cho đối tác">
      <header>
        <Icon name="badge-check" size={16} />
        <b>{price.customerPrice ? 'Giá thoả thuận riêng của bạn' : 'Bảng giá ' + (who || 'đối tác')}</b>
      </header>
      {price.customerPrice ? (
        <p>
          <b className="pd-partner-price">{money(price.customerPrice)}</b> / túi{price.weightKg ? ' ' + kgLabel(price.weightKg) : ''}
          {price.customerPriceEndsAt ? <span className="tiny muted">{' · áp dụng đến ' + formatDate(price.customerPriceEndsAt)}</span> : null}
        </p>
      ) : (
        <table className="pd-partner-tiers">
          <thead><tr><th>Khối lượng mỗi lần đặt</th><th>Đơn giá / túi</th></tr></thead>
          <tbody>
            {price.tiers.map((t) => {
              const bags = price.weightKg ? Math.ceil(t.minKg / price.weightKg) : 0;
              const on = applied && applied.unitPrice === t.unitPrice && t.minKg <= kg;
              return (
                <tr key={t.minKg} className={on ? 'on' : ''}>
                  <td>{t.minKg > 0 ? 'Từ ' + t.minKg.toLocaleString('vi-VN') + ' kg' + (bags > 1 ? ' (' + bags + ' túi)' : '') : 'Mọi số lượng'}</td>
                  <td><b>{money(t.unitPrice)}</b>{price.weightKg ? <span className="tiny muted">{' · ' + money(Math.round(t.unitPrice / price.weightKg)) + '/kg'}</span> : null}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      <p className="tiny">
        {applied
          ? <>Đặt <b>{qty}</b> túi{kg ? ' (' + kg.toLocaleString('vi-VN') + ' kg)' : ''}: <b>{money(applied.unitPrice)}</b>/túi · tạm tính <b>{money(applied.unitPrice * qty)}</b></>
          : <>Đặt {qty} túi{kg ? ' (' + kg.toLocaleString('vi-VN') + ' kg)' : ''}: đang tính giá lẻ — tăng số lượng để đạt bậc giá sỉ.</>}
      </p>
      <p className="tiny muted">Giá cuối cùng được xác nhận khi đặt hàng. Không áp dụng cùng Flash Sale và mã giảm giá.</p>
    </section>
  );
}

export default function ProductPage({ params }: PageProps) {
  const shipInfo = useShipping();
  const id = params.id || '';
  const { data, error, loading, reload } = useLoad(() => fetchProduct(id), [id]);
  const session = useStore(subscribeSession, getSession);
  const partnerPrices = usePartnerPrices(id ? [id] : []);
  const wholesalePrice = useWholesalePrice(data && data.product && data.product.contactPrice ? data.product.id : '');

  const [imageIndex, setImageIndex] = React.useState(0);
  const [qty, setQty] = React.useState(1);
  const [tab, setTab] = React.useState('desc');
  const bankOn = useBankTransfer();
  // Tên danh mục cho breadcrumb (API danh mục có cache) — chưa tải xong thì tạm dùng slug.
  const [categoryNames, setCategoryNames] = React.useState<Record<string, string>>({});
  React.useEffect(() => {
    fetchCategories()
      .then((list) => setCategoryNames(Object.fromEntries(list.map((c) => [c.slug, c.name]))))
      .catch(() => {});
  }, []);
  const [rating, setRating] = React.useState(5);
  const [reviewText, setReviewText] = React.useState('');
  const [submitting, setSubmitting] = React.useState(false);
  // Thanh mua cố định (điện thoại): hiện khi khối nút "Thêm vào giỏ / Mua ngay" đã cuộn khỏi màn hình.
  const actionsRef = React.useRef<HTMLDivElement | null>(null);
  const [buyBar, setBuyBar] = React.useState(false);
  React.useEffect(() => {
    const el = actionsRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(([entry]) => setBuyBar(!entry.isIntersecting), { threshold: 0 });
    io.observe(el);
    return () => io.disconnect();
  }, [data]);
  React.useEffect(() => {
    document.body.classList.toggle('has-buybar', buyBar);
    return () => document.body.classList.remove('has-buybar');
  }, [buyBar]);

  React.useEffect(() => {
    if (!data || !data.product) return;
    const p = data.product;
    setSeo({
      title: /việt cam/i.test(p.name) ? p.name : p.name + ' | Việt Cam',
      description: p.short || p.name,
      image: p.thumb,
      type: 'product',
    });
    trackViewItem({ item_id: String(p.id), item_name: p.name, price: Number(p.finalPrice) || 0, quantity: 1 });
  }, [data]);

  if (loading && !data) return <LoadingRow text="Đang tải…" />;
  if (error || !data) return <PageError message={error || 'Sản phẩm không tồn tại hoặc đã ngừng kinh doanh'} />;

  const product = data.product;
  const reviews: Review[] = data.reviews || [];
  const images = product.images && product.images.length ? product.images : [product.thumb];
  const current = images[Math.min(imageIndex, images.length - 1)] || product.thumb;
  const price = product.finalPrice;
  const off = product.discountPercent;
  const shipMain = mainOption(shipInfo);
  const freeShip = !!(shipMain && shipMain.freeFrom && price >= shipMain.freeFrom);
  const stock = Number(product.stock) || 0;
  // Đang Flash Sale: không cho chọn quá số suất còn lại / giới hạn mỗi đơn (server cũng kiểm tra lại).
  const flash = product.flash || null;
  const flashCap = flash ? Math.min(flash.remaining, flash.perOrderLimit || 99) : 99;
  // Khách sỉ / đại lý / NPP đã duyệt: đặt số lượng lớn; giá theo bậc do server tính lại khi đặt hàng.
  const partnerPrice: PartnerProductPrice | undefined = partnerPrices ? partnerPrices.products[product.id] : undefined;
  const isPartner = !!(partnerPrices && partnerPrices.partner);
  const maxQty = partnerPrice
    ? Math.max(1, Math.min(PARTNER_MAX_QTY, stock))
    : Math.max(1, Math.min(isPartner ? PARTNER_MAX_QTY : 99, stock, flashCap));
  const applied = partnerUnitPrice(partnerPrice, qty);
  // "Giá liên hệ" (giá bán 0): không bán online — trừ đối tác đã có bảng giá riêng cho sản phẩm này.
  const contact = !!product.contactPrice && !partnerPrice;
  const user = session.user;

  const stepQty = (delta: number) => setQty((value) => Math.min(maxQty, Math.max(1, value + delta)));

  const add = (thenCheckout: boolean) => {
    addToCart(applied ? { ...product, finalPrice: applied.unitPrice } : product, qty);
    if (thenCheckout) {
      navigate('/thanh-toan');
      return;
    }
    toast('Đã thêm vào giỏ hàng', 'ok');
  };

  const sendReview = async () => {
    const content = reviewText.trim();
    if (content.length < 5) {
      toast('Vui lòng nhập nội dung đánh giá', 'err');
      return;
    }
    setSubmitting(true);
    try {
      await submitReviewApi(product.id, { rating, content });
      toast('Cảm ơn bạn đã đánh giá sản phẩm!', 'ok');
      setReviewText('');
      reload();
    } catch (submitError) {
      toast(errorMessage(submitError), 'err');
    } finally {
      setSubmitting(false);
    }
  };

  const unit = applied ? applied.unitPrice : price;
  const subtotal = unit * qty;
  const freeGap = shipMain && shipMain.freeFrom ? Math.max(0, shipMain.freeFrom - subtotal) : 0;
  const freePct = shipMain && shipMain.freeFrom ? Math.min(100, Math.round((subtotal / shipMain.freeFrom) * 100)) : 0;
  const catName = categoryNames[product.categorySlug] || product.categorySlug.replace(/-/g, ' ');
  const producer = product.brand && !/việt cam/i.test(product.brand) ? product.brand : 'Việt Cam';
  const specs: [string, string][] = [
    ['Thương hiệu', product.brand || 'Việt Cam'],
    ['Danh mục', catName],
    ...(product.weightKg ? [['Quy cách', 'Túi ' + kgLabel(product.weightKg)] as [string, string]] : []),
    ...(!contact && product.pricePerKg ? [['Giá quy đổi', money(product.pricePerKg) + '/kg'] as [string, string]] : []),
    ['Phân phối', 'Công ty CP XNK ĐT TM DV Việt Cam'],
  ];
  const shipLine = !shipMain
    ? 'Giao hàng toàn quốc.'
    : 'Giao tiêu chuẩn: phí ' + money(shipMain.fee) + (shipMain.freeFrom ? ', miễn phí cho đơn từ ' + money(shipMain.freeFrom) : '') + '.';

  return (
    <div className="container page">
      <nav className="breadcrumb">
        <a href="/">Trang chủ</a> <span>/</span>{' '}
        <a href={'/danh-muc/' + product.categorySlug}>{catName}</a> <span>/</span>{' '}
        <span>{product.name.slice(0, 48)}</span>
      </nav>

      <div className="pd-grid">
        <div className={'pd-gallery' + (images.length > 1 ? ' has-thumbs' : '')}>
          {images.length > 1 ? (
            <div className="pd-thumbs">
              {images.map((src, index) => (
                <button
                  key={src + index}
                  type="button"
                  data-thumb={src}
                  className={index === imageIndex ? 'active' : undefined}
                  onClick={() => setImageIndex(index)}
                >
                  <img src={src} alt={'Ảnh ' + (index + 1)} width={62} height={62} loading="lazy" />
                </button>
              ))}
            </div>
          ) : null}
          <div className="pd-main-img">
            <img id="pd-main-img" src={current} alt={product.name} width={600} height={600} />
            {off > 0 && !contact ? <span className="pd-img-off">{'-' + off + '%'}</span> : null}
            <GiftTag product={product} />
          </div>
        </div>

        <div className="pd-info">
          <div className="pd-tags">
            <span className="pd-brand">
              <Icon name="badge-check" size={14} /> {product.brand || 'Việt Cam'}
            </span>
            {product.isFlash ? <span className="chip chip-dark">FLASH SALE</span> : null}
            {product.badge && product.badge !== product.brand ? <span className="chip chip-blue">{product.badge}</span> : null}
            {contact ? null : (
              <span className={'pd-stock' + (stock > 0 ? '' : ' out')}>{stock > 0 ? 'Còn hàng' : 'Tạm hết hàng'}</span>
            )}
          </div>

          <h1 className="pd-title">{product.name}</h1>
          {product.short ? <p className="pd-short">{product.short}</p> : null}

          <div className="pd-meta">
            <span>
              <span className="stars">{stars(product.rating)}</span> {(Number(product.rating) || 5).toFixed(1)}
            </span>
            <span>·</span>
            <span>{product.reviewCount} đánh giá</span>
            <span>·</span>
            <span>{'Đã bán ' + product.sold}</span>
          </div>

          <div className="pd-buy">
            <div className="pd-price-box">
              {contact ? (
                <div className="pd-contact-price">
                  {wholesalePrice ? (
                    <div className="pd-price-line">
                      <span className="pd-price-big">{money(wholesalePrice)}</span>
                      <span className="pd-price-unit">/kg · giá sỉ</span>
                    </div>
                  ) : <span className="pd-price-big">Giá liên hệ</span>}
                  <span className="tiny muted">{wholesalePrice ? <><b>{money(wholesalePrice * 1000) + '/tấn'}</b>. Đặt mua theo tấn, chưa gồm phí vận chuyển.</> : (product.weightKg ? 'Túi ' + kgLabel(product.weightKg) + ' · ' : '') + 'Gọi hotline hoặc nhắn Zalo để Việt Cam báo giá và nhận đơn.'}</span>
                </div>
              ) : (
                <>
                  <div className="pd-price-line">
                    <span className="pd-price-big">{money(price)}</span>
                    {product.weightKg ? <span className="pd-price-unit">{'/ túi ' + kgLabel(product.weightKg)}</span> : null}
                    {(product.priceOld || (flash ? product.price : 0)) > price ? (
                      <span className="price-old" style={{ fontSize: 15 }}>
                        {money(product.priceOld || product.price)}
                      </span>
                    ) : null}
                    {off > 0 ? <span className="pcard-off">{'-' + off + '%'}</span> : null}
                  </div>
                  {product.pricePerKg ? <div className="pd-kg-note">{'≈ ' + money(product.pricePerKg) + '/kg'}</div> : null}
                </>
              )}

              {data.vouchers && data.vouchers.length ? (
                <div className="pd-voucher-row">
                  {data.vouchers.map((voucher) => (
                    <span key={voucher.code}>
                      <Icon name="ticket" size={11} /> {voucher.code}
                    </span>
                  ))}
                </div>
              ) : null}
            </div>

            {partnerPrice ? <PartnerPriceBox price={partnerPrice} qty={qty} groups={partnerPrices ? partnerPrices.groups : []} /> : null}

            {flash ? <FlashStrip flash={flash} /> : null}

            {contact ? null : (
              <div className="pd-row">
                <span className="pd-row-label">{product.weightKg ? 'Số túi' : 'Số lượng'}</span>
                <div className="qty">
                  <button type="button" data-qty="-1" aria-label="Giảm" onClick={() => stepQty(-1)}>
                    −
                  </button>
                  <input
                    id="pd-qty"
                    type="number"
                    min={1}
                    max={maxQty}
                    value={qty}
                    aria-label="Số lượng"
                    onChange={(event: any) => {
                      const next = parseInt(event.target.value, 10) || 1;
                      setQty(Math.min(maxQty, Math.max(1, next)));
                    }}
                  />
                  <button type="button" data-qty="1" aria-label="Tăng" onClick={() => stepQty(1)}>
                    +
                  </button>
                </div>
                <span className="tiny muted">{stock > 0 ? 'Còn ' + stock + (product.weightKg ? ' túi' : ' sản phẩm') : 'Tạm hết hàng'}</span>
                {stock > 0 ? (
                  <span className="pd-subtotal">
                    Tạm tính <b>{money(subtotal)}</b>
                  </span>
                ) : null}
              </div>
            )}

            {!contact && shipMain && shipMain.freeFrom ? (
              <div className="pd-freeship">
                <div className="pd-freeship-text">
                  <Icon name="truck" size={15} />
                  {freeGap > 0 ? (
                    <span>
                      Mua thêm <b>{money(freeGap)}</b> để được miễn phí giao hàng
                    </span>
                  ) : (
                    <span>
                      <b>Đơn này được miễn phí giao hàng</b>
                    </span>
                  )}
                </div>
                <div className="pd-freeship-bar"><i style={{ width: freePct + '%' }} /></div>
              </div>
            ) : null}

            {contact || stock > 0 ? <GiftLine product={product} qty={qty} maxQty={maxQty} onPick={setQty} contact={contact} /> : null}

            {contact ? (
              <div className="pd-actions" ref={actionsRef}>
                {wholesalePrice ? (
                  <a className="btn btn-lg" id="pd-wholesale" href={'/yeu-cau-bao-gia?tinh=' + encodeURIComponent(product.id)}>
                    <Icon name="shopping-bag" size={17} />
                    Đặt mua sỉ
                  </a>
                ) : null}
                <a className={'btn btn-lg' + (wholesalePrice ? ' btn-outline' : '')} id="pd-call" href={HOTLINE_HREF}>
                  <Icon name="phone" size={17} />
                  {'Gọi ' + BRAND.hotline}
                </a>
                {ZALO_HREF && !wholesalePrice ? (
                  <a className="btn btn-outline btn-lg" id="pd-zalo" href={ZALO_HREF} target="_blank" rel="noopener">
                    <Icon name="message-circle" size={17} />
                    Nhắn Zalo báo giá
                  </a>
                ) : null}
              </div>
            ) : (
              <div className="pd-actions" ref={actionsRef}>
                <button className="btn btn-outline btn-lg" type="button" id="pd-add" disabled={stock <= 0} onClick={() => add(false)}>
                  <Icon name="shopping-cart" size={17} />
                  Thêm vào giỏ
                </button>
                <button className="btn btn-lg" type="button" id="pd-buy" disabled={stock <= 0} onClick={() => add(true)}>
                  Mua ngay
                </button>
              </div>
            )}
          </div>

          <div className="pd-perks">
            <div>
              <Icon name="truck" size={19} />
              <b>{!shipMain ? 'Giao toàn quốc' : freeShip ? 'Miễn phí giao' : 'Giao toàn quốc'}</b>
              <span>{shipMain && shipMain.freeFrom ? 'Miễn phí từ ' + money(shipMain.freeFrom) : '2–4 ngày'}</span>
            </div>
            <div>
              <Icon name="package-check" size={19} />
              <b>Kiểm tra khi nhận</b>
              <span>Xem túi gạo trước khi trả tiền</span>
            </div>
            <div>
              <Icon name="rotate-ccw" size={19} />
              <b>Đổi trả 7 ngày</b>
              <span>Nếu gạo lỗi, sai quy cách</span>
            </div>
            <div>
              <Icon name="shield-check" size={19} />
              <b>Tặng bảo hiểm</b>
              <a href="/bao-hiem"><GiftPerkText product={product} /></a>
            </div>
          </div>

          <div className={'pd-buybar' + (buyBar ? ' show' : '')} aria-hidden={!buyBar}>
            <img src={product.thumb} alt="" width={44} height={44} />
            <div className="pd-buybar-price">
              {contact ? (
                <>{wholesalePrice ? <b>{money(wholesalePrice)}<small>/kg giá sỉ</small></b> : <b>Giá liên hệ</b>}<span>{product.name}</span></>
              ) : (
                <>
                  <b>{money(product.pricePerKg || price)}{product.pricePerKg ? <small>/kg</small> : null}</b>
                  <span>{product.pricePerKg ? money(price) + ' · túi ' + kgLabel(product.weightKg) : qty > 1 ? 'SL: ' + qty : product.name}</span>
                </>
              )}
            </div>
            {contact ? (
              wholesalePrice
                ? <a className="btn pd-buybar-buy" href={'/yeu-cau-bao-gia?tinh=' + encodeURIComponent(product.id)} tabIndex={buyBar ? 0 : -1}>Đặt mua sỉ</a>
                : <a className="btn pd-buybar-buy" href={HOTLINE_HREF} tabIndex={buyBar ? 0 : -1}>Gọi báo giá</a>
            ) : stock > 0 ? (
              <>
                <button className="btn btn-outline pd-buybar-add" type="button" aria-label="Thêm vào giỏ" tabIndex={buyBar ? 0 : -1} onClick={() => add(false)}>
                  <Icon name="shopping-cart" size={19} />
                </button>
                <button className="btn pd-buybar-buy" type="button" tabIndex={buyBar ? 0 : -1} onClick={() => add(true)}>
                  Mua ngay
                </button>
              </>
            ) : (
              <button className="btn pd-buybar-buy" type="button" disabled>Tạm hết hàng</button>
            )}
          </div>

          <div className="shop-card">
            <BrandMark size={30} tile />
            <div style={{ flex: 1 }}>
              <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                <b>Việt Cam</b>
                <span className="chip chip-green">Cửa hàng chính thức</span>
              </div>
              <div className="shop-stats">
                <span>{producer === 'Việt Cam' ? 'Thương hiệu & phân phối: Việt Cam' : 'Thương hiệu: ' + producer + ' · Phân phối: Việt Cam'}</span>
              </div>
            </div>
            <a className="btn btn-ghost btn-sm" href="/tro-giup">
              Liên hệ
            </a>
          </div>
        </div>
      </div>

      <div className="pd-lower">
        <div className="card pad pd-tabs-card">
          <div className="tabs">
            <button type="button" className={tab === 'desc' ? 'active' : undefined} data-tab="desc" onClick={() => setTab('desc')}>
              Mô tả sản phẩm
            </button>
            <button type="button" className={tab === 'spec' ? 'active' : undefined} data-tab="spec" onClick={() => setTab('spec')}>
              Thông số
            </button>
            <button type="button" className={tab === 'rev' ? 'active' : undefined} data-tab="rev" onClick={() => setTab('rev')}>
              {'Đánh giá (' + product.reviewCount + ')'}
            </button>
            <button type="button" className={tab === 'policy' ? 'active' : undefined} data-tab="policy" onClick={() => setTab('policy')}>
              Chính sách &amp; vận chuyển
            </button>
          </div>

          <div data-panel="desc" className={tab === 'desc' ? undefined : 'hide'}>
            <div className="prose">
              <p>{product.description}</p>
            </div>
          </div>

          <div data-panel="spec" className={tab === 'spec' ? undefined : 'hide'}>
            <table className="pd-spec">
              <tbody>
                {specs.map(([k, v]) => (
                  <tr key={k}>
                    <th>{k}</th>
                    <td>{v}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div data-panel="rev" className={tab === 'rev' ? undefined : 'hide'}>
            <div style={{ display: 'grid', gap: 14 }}>
              <div className="row-between">
                <div className="row">
                  <span className="stars-static">{stars(product.rating)}</span>
                  <b>{(Number(product.rating) || 5).toFixed(1)}/5</b>
                  <span className="tiny muted">{'(' + product.reviewCount + ' đánh giá)'}</span>
                </div>
                <p className="tiny muted">
                  {'Hiển thị ' + reviews.length + ' đánh giá gần nhất trong ' + product.reviewCount + ' đánh giá đã xác thực.'}
                </p>
              </div>

              {user ? (
                <div className="card pad" style={{ display: 'grid', gap: 10 }}>
                  <b>Viết đánh giá của bạn</b>
                  <div className="row" id="rating-picker" style={{ gap: 4 }}>
                    {[5, 4, 3, 2, 1].map((value) => (
                      <button
                        key={value}
                        type="button"
                        className="link-btn"
                        data-rate={value}
                        style={{ fontSize: 22, color: value <= rating ? '#f5a623' : '#d7dce3' }}
                        onClick={() => setRating(value)}
                        aria-label={'Chấm ' + value + ' sao'}
                      >
                        ★
                      </button>
                    ))}
                  </div>
                  <textarea
                    className="textarea"
                    id="review-content"
                    placeholder="Chia sẻ cảm nhận của bạn về sản phẩm…"
                    maxLength={800}
                    value={reviewText}
                    onChange={(event: any) => setReviewText(event.target.value)}
                  ></textarea>
                  <button
                    className="btn btn-sm"
                    id="review-submit"
                    type="button"
                    style={{ justifySelf: 'start' }}
                    disabled={submitting}
                    onClick={sendReview}
                  >
                    {submitting ? 'Đang gửi…' : 'Gửi đánh giá'}
                  </button>
                </div>
              ) : (
                <div className="notice">
                  Bạn cần{' '}
                  <a href="/dang-nhap" style={{ color: 'var(--blue)', fontWeight: 600 }}>
                    đăng nhập
                  </a>{' '}
                  để viết đánh giá sản phẩm.
                </div>
              )}

              {reviews.length ? (
                reviews.map((review) => (
                  <div className="review-item" key={review.id}>
                    <div className="review-head">
                      <span className="review-avatar">{initials(review.name)}</span>
                      <b>{review.name}</b>
                      <span className="stars-static">{stars(review.rating)}</span>
                      <span className="tiny muted" style={{ marginLeft: 'auto' }}>
                        {formatDate(review.created_at)}
                      </span>
                    </div>
                    <p style={{ fontSize: 13.5, color: '#35404f' }}>{review.content}</p>
                  </div>
                ))
              ) : (
                <p className="tiny muted">Chưa có đánh giá nào cho sản phẩm này.</p>
              )}
            </div>
          </div>

          <div data-panel="policy" className={tab === 'policy' ? undefined : 'hide'}>
            <div className="prose">
              <p>• Việt Cam bán trực tiếp, không qua shop thứ ba — mọi đơn hàng đều có hoá đơn.</p>
              <p>• Đổi trả tận nhà trong 48h nếu sai quy cách/bao bì hư hỏng, 7 ngày nếu gạo ẩm mốc trong túi chưa mở.</p>
              <p>{'• ' + shipLine + ' Chi tiết tại trang '}<a href="/chinh-sach-van-chuyen">Chính sách vận chuyển</a>.</p>
              <p>• Thanh toán {bankOn ? 'COD hoặc chuyển khoản/VietQR' : 'khi nhận hàng (COD)'} — được kiểm tra túi gạo trước khi trả tiền.</p>
            </div>
          </div>
        </div>

        <aside className="pd-bulk">
          <Icon name="building-2" size={26} />
          <h3>Mua số lượng lớn?</h3>
          <p>Nhà hàng, bếp ăn, đại lý, quà tặng doanh nghiệp: gửi yêu cầu để nhận báo giá sỉ theo khối lượng.</p>
          <a className="btn btn-gold" id="pd-rfq" href={'/yeu-cau-bao-gia?sp=' + encodeURIComponent(product.id) + '&sl=' + qty}>
            <Icon name="file-text" size={15} /> Yêu cầu báo giá
          </a>
          <div className="pd-bulk-contact">
            <a href={HOTLINE_HREF}>
              <Icon name="phone" size={14} /> {BRAND.hotline}
            </a>
            {ZALO_HREF ? (
              <a href={ZALO_HREF} target="_blank" rel="noopener">
                <Icon name="message-circle" size={14} /> Zalo
              </a>
            ) : null}
          </div>
        </aside>
      </div>

      {data.related && data.related.length ? (
        <section className="section">
          <div className="section-head">
            <h2>Sản phẩm tương tự</h2>
            <a className="link" href={'/danh-muc/' + product.categorySlug}>
              Xem thêm <Icon name="chevron-right" size={14} />
            </a>
          </div>
          <ProductGrid items={data.related} />
        </section>
      ) : null}
    </div>
  );
}

/** Dải Flash Sale trên trang sản phẩm: tên chương trình, đếm ngược tới giờ kết thúc, số suất còn lại. */
function FlashStrip({ flash }: { flash: NonNullable<Product['flash']> }) {
  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const diff = Math.max(0, flash.endsAt - now);
  const h = Math.floor(diff / 3600000);
  const m = Math.floor((diff % 3600000) / 60000);
  const sec = Math.floor((diff % 60000) / 1000);
  const soldPct = flash.quota ? Math.min(100, Math.round((flash.sold / flash.quota) * 100)) : 0;
  return (
    <div className="pd-flash" role="status">
      <div className="pd-flash-top">
        <b>
          <Icon name="zap" size={16} /> {flash.saleName}
        </b>
        {diff > 0 ? (
          <span className="pd-flash-time">
            {'Kết thúc sau '}
            <span className="box">{pad2(h)}</span>:<span className="box">{pad2(m)}</span>:<span className="box">{pad2(sec)}</span>
          </span>
        ) : (
          <span className="pd-flash-time">Đã kết thúc — tải lại trang để xem giá mới</span>
        )}
      </div>
      <div className="pd-flash-bar" aria-hidden="true">
        <i style={{ width: soldPct + '%' }} />
      </div>
      <div className="tiny">
        {'Còn ' + flash.remaining + ' suất giá Flash Sale'}
        {flash.perOrderLimit ? ' · tối đa ' + flash.perOrderLimit + ' mỗi đơn' : ''}
      </div>
    </div>
  );
}

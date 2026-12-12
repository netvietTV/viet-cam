import { Icon } from '../components/icon.tsx';
import { ProductCard, ProductGrid } from '../components/product-card.tsx';
import { EmptyState } from '../components/empty-state.tsx';
import { LoadingRow } from '../components/loading-row.tsx';
import { PageError } from '../components/page-error.tsx';
import { CopyButton } from '../components/copy-button.tsx';
import { useLoad } from '../hooks/use-load.ts';
import { fetchHome, fetchProducts } from '../services/catalog.ts';
import { FLASH_TICK_MS, HERO_SLIDES, HERO_INTERVAL_MS, TRUST_ITEMS } from '../constants/home-content.ts';
import { money } from '../lib/money.ts';
import { pad2 } from '../lib/format.ts';
import type { Category, HomeData, Product, Voucher } from '../types/index.ts';

interface HomeBundle {
  home: HomeData;
  suggestions: Product[];
}

export default function HomePage() {
  const { data, error, loading } = useLoad<HomeBundle>(async () => {
    const [home, suggest] = await Promise.all([
      fetchHome(),
      fetchProducts({ page: 1, pageSize: 12, sort: 'discount' }).catch(() => null),
    ]);
    return { home, suggestions: (suggest && suggest.items) || [] };
  }, []);

  const [slide, setSlide] = React.useState(0);
  const [cycle, setCycle] = React.useState(0);
  const [now, setNow] = React.useState(() => Date.now());

  React.useEffect(() => {
    const timer = setInterval(() => setSlide((index) => (index + 1) % HERO_SLIDES.length), HERO_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [cycle]);

  const flashEndsAt = (data && data.home.flash && data.home.flash.endsAt) || 0;

  React.useEffect(() => {
    if (!flashEndsAt) return;
    const timer = setInterval(() => setNow(Date.now()), FLASH_TICK_MS);
    return () => clearInterval(timer);
  }, [flashEndsAt]);

  const goToSlide = (index: number) => {
    setSlide(index);
    setCycle((value) => value + 1);
  };

  if (loading && !data) return <LoadingRow text="Đang tải…" />;
  if (error || !data) return <PageError message={error || 'Vui lòng thử lại.'} />;

  const home = data.home;
  const stats = home.stats || { products: 0, customers: 0, orders: 0 };
  const categories: Category[] = home.categories || [];
  const flash = home.flash;
  const vouchers: Voucher[] = home.vouchers || [];
  const diff = Math.max(0, flashEndsAt - now);
  const hours = Math.floor(diff / 3600000);
  const minutes = Math.floor((diff % 3600000) / 60000);
  const seconds = Math.floor((diff % 60000) / 1000);

  return (
    <div className="container page">
      <div className="hero-grid">
        <div className="hero-main">
          {HERO_SLIDES.map((item, index) => (
            <div
              key={item.title}
              className={'hero-slide' + (index === slide ? ' active' : '')}
              data-slide={index}
              style={{ backgroundImage: 'url(' + item.image + ')' }}
            >
              <span className="hero-eyebrow">
                <span className="dot"></span>
                {item.eyebrow}
              </span>
              <h1 className="hero-title">{item.title}</h1>
              <p className="hero-sub">{item.sub}</p>
              <div className="hero-cta">
                {item.cta.map((cta) => (
                  <a key={cta.label} className={cta.cls} href={cta.href}>
                    {cta.label}
                  </a>
                ))}
              </div>
            </div>
          ))}
          <div className="hero-dots">
            {HERO_SLIDES.map((item, index) => (
              <button
                key={item.title}
                type="button"
                data-dot={index}
                className={index === slide ? 'active' : undefined}
                aria-label={'Banner ' + (index + 1)}
                onClick={() => goToSlide(index)}
              ></button>
            ))}
          </div>
        </div>
        <div className="hero-side">
          <a className="side-card red" href="#/flash-sale">
            <h3>⚡ Flash Sale mỗi ngày</h3>
            <p>Giảm tới 62% — số lượng có hạn</p>
            <span className="go">
              Săn ngay <Icon name="arrow-right" size={14} />
            </span>
            <Icon name="zap" size={96} />
          </a>
          <a className="side-card green" href="#/affiliate">
            <h3>KOC &amp; Cộng tác viên</h3>
            <p>Hoa hồng tới 12% mỗi đơn hàng</p>
            <span className="go">
              Tham gia miễn phí <Icon name="arrow-right" size={14} />
            </span>
            <Icon name="trending-up" size={96} />
          </a>
        </div>
      </div>

      <div className="trust-strip">
        {TRUST_ITEMS.map((item) => (
          <div key={item.title} className={'trust-item ' + item.cls}>
            <div className="ti-ico">
              <Icon name={item.icon} size={19} />
            </div>
            <div>
              <strong>{item.title}</strong>
              <span>{item.sub}</span>
            </div>
          </div>
        ))}
      </div>

      <div className="row" style={{ gap: 18, flexWrap: 'wrap', marginTop: 10 }}>
        <span className="tiny muted">
          <b style={{ color: '#17202f' }}>{stats.products || 0}</b> sản phẩm gạo
        </span>
        <span className="tiny muted">
          <b style={{ color: '#17202f' }}>{stats.customers || 0}</b> khách hàng
        </span>
        <span className="tiny muted">
          <b style={{ color: '#17202f' }}>{stats.orders || 0}</b> đơn hàng đã xử lý
        </span>
      </div>

      {categories.length ? (
        <section className="section">
          <div className="section-head">
            <h2>
              <Icon name="layout-grid" size={18} /> Danh mục nổi bật
            </h2>
          </div>
          <div className="cats-grid">
            {categories.map((category) => (
              <a className="cat-tile" href={'#/danh-muc/' + category.slug} key={category.slug}>
                <span
                  className="ico"
                  style={{
                    background: (category.tint || '#fde9e7') + '1a',
                    color: category.tint || 'var(--red)',
                  }}
                >
                  <Icon name={category.icon || 'shopping-bag'} size={21} />
                </span>
                <span>{category.name}</span>
              </a>
            ))}
          </div>
        </section>
      ) : null}

      {flash && flash.items && flash.items.length ? (
        <section className="section">
          <div className="flash-box">
            <div className="flash-head">
              <h2>
                <Icon name="zap" size={20} /> Flash Sale hôm nay
              </h2>
              <div className="flash-count">
                {'Kết thúc sau '}
                <span className="box" id="flash-h">
                  {pad2(hours)}
                </span>
                :
                <span className="box" id="flash-m">
                  {pad2(minutes)}
                </span>
                :
                <span className="box" id="flash-s">
                  {pad2(seconds)}
                </span>
              </div>
            </div>
            <div className="hscroll">
              {flash.items.map((product) => (
                <ProductCard key={product.id} product={product} />
              ))}
            </div>
          </div>
        </section>
      ) : null}

      {vouchers.length ? (
        <section className="section">
          <div className="section-head">
            <h2>
              <Icon name="ticket-percent" size={18} /> Mã giảm giá đang chạy
            </h2>
            <a className="link" href="#/flash-sale">
              Xem tất cả <Icon name="chevron-right" size={14} />
            </a>
          </div>
          <div className="voucher-grid">
            {vouchers.map((voucher) => (
              <div className="voucher-card" key={voucher.code}>
                <div className="row-between">
                  <span className="chip chip-red">{voucher.code}</span>
                  <span className="tiny muted">{'Đơn từ ' + money(voucher.min_order)}</span>
                </div>
                <div className="tiny" style={{ color: '#35404f' }}>
                  {voucher.label || ''}
                </div>
                <CopyButton className="btn btn-outline btn-sm" text={voucher.code}>
                  Lưu mã
                </CopyButton>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <section className="section">
        <div className="section-head">
          <h2>
            <Icon name="flame" size={18} style={{ color: 'var(--red)' }} /> Bán chạy nhất tuần
          </h2>
          <a className="link" href="#/danh-muc/all">
            Xem tất cả <Icon name="chevron-right" size={14} />
          </a>
        </div>
        {home.bestsellers && home.bestsellers.length ? (
          <ProductGrid items={home.bestsellers} />
        ) : (
          <EmptyState
            icon="package-search"
            title="Chưa có sản phẩm nào"
            sub="Thêm sản phẩm trong trang quản trị để bắt đầu bán."
          />
        )}
      </section>

      {home.giftSets && home.giftSets.length ? (
        <section className="section">
          <div className="section-head">
            <h2>
              <Icon name="gift" size={18} style={{ color: 'var(--gold-600)' }} /> Combo &amp; quà tặng gạo
            </h2>
            <a className="link" href="#/danh-muc/qua-tang">
              Xem bộ quà <Icon name="chevron-right" size={14} />
            </a>
          </div>
          <ProductGrid items={home.giftSets} />
        </section>
      ) : null}

      <section className="aff-band">
        <div className="inner">
          <div>
            <span className="chip chip-red" style={{ background: 'rgba(255,255,255,.18)', color: '#fff' }}>
              Chương trình KOC &amp; Affiliate
            </span>
            <h2 style={{ marginTop: 10 }}>Bán gạo cùng Việt Cam — nhận hoa hồng tới 12%</h2>
            <p>
              Chia sẻ link sản phẩm tới người theo dõi, mỗi đơn hàng phát sinh bạn nhận hoa hồng. Theo dõi click, đơn hàng và
              thu nhập ngay trong dashboard.
            </p>
            <div style={{ marginTop: 14, display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <a className="btn" href="#/affiliate">
                Đăng ký làm KOC
              </a>
              <a className="btn btn-ghost" href="#/affiliate">
                Xem chính sách hoa hồng
              </a>
            </div>
          </div>
          <div className="aff-steps">
            <div className="aff-step">
              <b>01</b>
              <span>Đăng ký miễn phí, nhận mã giới thiệu riêng</span>
            </div>
            <div className="aff-step">
              <b>02</b>
              <span>Tạo link sản phẩm và chia sẻ lên TikTok / Facebook</span>
            </div>
            <div className="aff-step">
              <b>03</b>
              <span>Đơn hàng hoàn tất — hoa hồng về ví sau 7 ngày</span>
            </div>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="section-head">
          <h2>
            <Icon name="sparkles" size={18} style={{ color: 'var(--green)' }} /> Gợi ý hôm nay
          </h2>
          <a className="link" href="#/danh-muc/all">
            Tất cả sản phẩm <Icon name="chevron-right" size={14} />
          </a>
        </div>
        {data.suggestions.length ? (
          <ProductGrid items={data.suggestions} />
        ) : (
          <EmptyState icon="package-search" title="Chưa có sản phẩm" sub="Việt Cam đang cập nhật thêm gạo mới." />
        )}
      </section>
    </div>
  );
}

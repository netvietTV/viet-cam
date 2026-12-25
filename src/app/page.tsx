import { Icon } from '../components/icon.tsx';
import { ProductCard, ProductGrid } from '../components/product-card.tsx';
import { EmptyState } from '../components/empty-state.tsx';
import { LoadingRow } from '../components/loading-row.tsx';
import { PageError } from '../components/page-error.tsx';
import { CopyButton } from '../components/copy-button.tsx';
import { useLoad } from '../hooks/use-load.ts';
import { fetchHome, fetchNavInfo, fetchProducts } from '../services/catalog.ts';
import { fetchPosts } from '../services/posts.ts';
import { api } from '../lib/api.ts';
import { InsuranceBand, NewsStrip, PartnerBand, ProductShowcase, TrustDocs, ProtectionLayers, shortVnd } from './home-sections.tsx';
import type { HomeProgram } from './home-sections.tsx';
import { FLASH_TICK_MS, TRUST_ITEMS } from '../constants/home-content.ts';
import { useShipping, mainOption } from '../lib/shipping.ts';
import { CategoryIcon, RiceIcon } from '../components/rice-icons.tsx';
import { FALLBACK_SIDE, HeroBanner } from '../components/hero-banner.tsx';
import { money } from '../lib/money.ts';
import { pad2 } from '../lib/format.ts';
import type { Banner, Category, HomeData, PostCard, Product, Voucher } from '../types/index.ts';

interface HomeBundle {
  home: HomeData;
  products: Product[];
  navCategories: Category[];
  flashOn: boolean;
  program: HomeProgram | null;
  posts: PostCard[];
  hasDealers: boolean;
}

export default function HomePage() {
  const ship = mainOption(useShipping());
  const { data, error, loading } = useLoad<HomeBundle>(async () => {
    // Trang chủ chỉ chặn chờ /home; các khối phụ lỗi thì ẩn khối đó, không làm hỏng cả trang.
    const [home, list, nav, prog, news, dealers] = await Promise.all([
      fetchHome(),
      fetchProducts({ page: 1, pageSize: 24, sort: 'popular' }).catch(() => null),
      fetchNavInfo().catch(() => null),
      api<{ program: HomeProgram | null }>('/insurance/program').catch(() => null),
      fetchPosts({ page: 1, pageSize: 3 }).catch(() => null),
      api<{ total: number }>('/dealers').catch(() => null),
    ]);
    return {
      home,
      products: (list && list.items) || [],
      navCategories: nav ? nav.categories : [],
      flashOn: !!(nav && (nav.flash.live || nav.flash.upcoming)),
      program: (prog && prog.program) || null,
      posts: (news && news.posts) || [],
      hasDealers: !!(dealers && Number(dealers.total) > 0),
    };
  }, []);

  const [now, setNow] = React.useState(() => Date.now());

  const flashEndsAt = (data && data.home.flash && data.home.flash.endsAt) || 0;

  React.useEffect(() => {
    if (!flashEndsAt) return;
    const timer = setInterval(() => setNow(Date.now()), FLASH_TICK_MS);
    return () => clearInterval(timer);
  }, [flashEndsAt]);

  if (loading && !data) return <LoadingRow text="Đang tải…" />;
  if (error || !data) return <PageError message={error || 'Vui lòng thử lại.'} />;

  const home = data.home;
  const stats = home.stats || { products: 0, customers: 0, orders: 0 };
  // Danh mục nổi bật: đủ mọi danh mục; danh mục chưa có hàng hiện mờ "Sắp có hàng" (không bấm được) và xếp sau.
  const navCats = data.navCategories.length ? data.navCategories : home.categories || [];
  const hasCounts = navCats.some((c) => typeof c.productCount === 'number');
  const isEmpty = (c: Category) => hasCounts && !(c.productCount || 0);
  const categories: Category[] = [...navCats.filter((c) => !isEmpty(c)), ...navCats.filter(isEmpty)];
  const program = data.program;
  // Ô bên phải banner trỏ tới Flash Sale khi không có chương trình → thay bằng ô quyền lợi bảo hiểm.
  const insTile: Banner = {
    id: 'home-insurance-tile', placement: 'side', eyebrow: '', tone: 'blue', icon: 'shield-check', image: '',
    title: program && program.benefitMode === 'all' && program.benefits.length >= 2 ? 'Mua gạo tặng bảo hiểm kép' : 'Mua gạo tặng bảo hiểm',
    sub: program && program.benefits.length ? program.benefits.map((b) => b.title + ' ' + shortVnd(Number(b.amount) || 0)).join(program.benefitMode === 'choose' ? ' hoặc ' : ' + ') : 'Mua từ 10kg · hiệu lực 01 tháng',
    cta: [{ label: 'Xem quyền lợi', href: '/bao-hiem' }],
  } as Banner;
  const sideRaw = home.banners ? home.banners.side : FALLBACK_SIDE;
  const side = data.flashOn ? sideRaw : sideRaw.map((b) => (b.cta && b.cta[0] && /^\/flash-sale/.test(b.cta[0].href) ? insTile : b));
  const flash = home.flash;
  const vouchers: Voucher[] = home.vouchers || [];
  const diff = Math.max(0, flashEndsAt - now);
  // Hết giờ khi khách đang xem → ẩn mục Flash Sale (giá đã về giá thường ở server).
  const flashLive = !!(flash && flash.items && flash.items.length && diff > 0);
  const flashTitle = flashLive ? flash.items[0].flash?.saleName || 'Flash Sale' : '';
  const upcoming = flash && !flashLive ? flash.upcoming : null;
  const hours = Math.floor(diff / 3600000);
  const minutes = Math.floor((diff % 3600000) / 60000);
  const seconds = Math.floor((diff % 60000) / 1000);

  return (
    <div className="container page">
      <HeroBanner
        hero={(home.banners && home.banners.hero) || []}
        side={side}
      />

      <div className="trust-strip">
        {TRUST_ITEMS.map((item) => (
          <div key={item.title} className={'trust-item ' + item.cls}>
            <div className="ti-ico">
              <RiceIcon name={item.icon} size={40} />
            </div>
            <div>
              <strong>{item.sub === 'shipping' && ship && ship.freeFrom ? 'Freeship từ ' + money(ship.freeFrom) : item.title}</strong>
              <span>{item.sub === 'shipping' ? (ship ? ship.desc : 'Giao tận nơi') : item.sub}</span>
            </div>
          </div>
        ))}
      </div>

      {/* Số liệu nhỏ (vài khách, 0 đơn) làm shop mới trông kém tin cậy — chỉ hiện khi đã đủ lớn. */}
      {(stats.orders || 0) >= 100 ? (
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
      ) : null}

      {categories.length ? (
        <section className="section">
          <div className="section-head">
            <h2>
              <Icon name="layout-grid" size={18} /> Danh mục nổi bật
            </h2>
          </div>
          <div className="cats-grid">
            {categories.map((category) =>
              isEmpty(category) ? (
                <div className="cat-tile soon" key={category.slug} aria-disabled="true">
                  <span className="ico">
                    <CategoryIcon slug={category.slug} size={52} />
                  </span>
                  <span>{category.name}</span>
                  <em className="cat-soon">Sắp có hàng</em>
                </div>
              ) : (
                <a className="cat-tile" href={'/danh-muc/' + category.slug} key={category.slug}>
                  <span className="ico">
                    <CategoryIcon slug={category.slug} size={52} />
                  </span>
                  <span>{category.name}</span>
                  {category.productCount ? <em className="cat-count">{category.productCount + ' sản phẩm'}</em> : null}
                </a>
              ),
            )}
          </div>
        </section>
      ) : null}

      {flashLive ? (
        <section className="section">
          <div className="flash-box">
            <div className="flash-head">
              <h2>
                <Icon name="zap" size={20} /> {flashTitle}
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
            <a className="flash-more" href="/flash-sale">
              Xem tất cả sản phẩm Flash Sale <Icon name="chevron-right" size={14} />
            </a>
          </div>
        </section>
      ) : upcoming && upcoming.startsAt > now ? (
        <section className="section">
          <a className="flash-upcoming" href="/flash-sale">
            <Icon name="zap" size={18} />
            <span>
              <b>{upcoming.name}</b>
              {' — bắt đầu lúc ' + new Date(upcoming.startsAt).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' })}
            </span>
            <Icon name="chevron-right" size={16} />
          </a>
        </section>
      ) : null}

      {vouchers.length ? (
        <section className="section">
          <div className="section-head">
            <h2>
              <Icon name="ticket-percent" size={18} /> Mã giảm giá đang chạy
            </h2>
            <a className="link" href="/flash-sale">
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

      <ProductShowcase products={data.products.length ? data.products : home.bestsellers || []} categories={data.navCategories} />

      <InsuranceBand program={program} />

      <ProtectionLayers />

      <TrustDocs />

      <PartnerBand hasDealers={data.hasDealers} />

      {home.giftSets && home.giftSets.length ? (
        <section className="section">
          <div className="section-head">
            <h2>
              <Icon name="gift" size={18} style={{ color: 'var(--gold-600)' }} /> Combo &amp; quà tặng gạo
            </h2>
            <a className="link" href="/danh-muc/qua-tang">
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
              <a className="btn btn-gold" href="/affiliate">
                Đăng ký làm KOC
              </a>
              <a className="btn btn-ghost" href="/affiliate">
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


      <NewsStrip posts={data.posts} />
    </div>
  );
}

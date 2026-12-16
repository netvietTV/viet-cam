// Các khối nội dung của trang chủ. Mọi số liệu lấy từ API (sản phẩm, chương trình bảo hiểm, bài viết)
// hoặc từ giấy tờ thật đã đăng ở trang Chứng nhận (INFO_PAGES['chung-nhan']) — không tự đặt số liệu.

import { Icon } from '../components/icon.tsx';
import { RiceIcon } from '../components/rice-icons.tsx';
import { ProductGrid } from '../components/product-card.tsx';
import { EmptyState } from '../components/empty-state.tsx';
import { INFO_PAGES, certImage, viDate } from '../constants/info-content.js';
import { BRAND, HOTLINE_HREF } from '../lib/brand.ts';
import type { Category, PostCard, Product } from '../types/index.ts';

export interface HomeProgram {
  name: string;
  durationDays: number;
  minBagKg: number;
  benefitMode: string;
  benefits: { title: string; note: string; amount: number; logo?: string }[];
}

/** 30000000 → "30 triệu". */
export function shortVnd(amount: number): string {
  if (amount >= 1e9) return (amount / 1e9).toLocaleString('vi-VN', { maximumFractionDigits: 1 }) + ' tỷ';
  if (amount >= 1e6) return (amount / 1e6).toLocaleString('vi-VN', { maximumFractionDigits: 1 }) + ' triệu';
  return amount.toLocaleString('vi-VN') + 'đ';
}

function months(days: number): string {
  return days >= 28 && days % 30 <= 2 ? String(Math.round(days / 30)).padStart(2, '0') + ' tháng' : days + ' ngày';
}

/* ------------------------------------------------------------------ Sản phẩm */

// Danh mục gạo Việt Cam đóng gói tại Công Thành Út Hạnh (giá liên hệ) — slug giữ nguyên để không hỏng đường dẫn cũ.
const PARTNER_CAT = 'gao-ut-hanh';

/** Sản phẩm trang chủ: Gạo Việt Cam (lọc theo danh mục) + khối riêng cho dòng gạo túi 5kg hút chân không (giá liên hệ). */
export function ProductShowcase({ products, categories }: { products: Product[]; categories: Category[] }) {
  const [tab, setTab] = React.useState('');
  const own = products.filter((p) => p.categorySlug !== PARTNER_CAT);
  const partner = products.filter((p) => p.categorySlug === PARTNER_CAT);
  const partnerCat = categories.find((c) => c.slug === PARTNER_CAT);
  const tabs = categories.filter((c) => c.slug !== PARTNER_CAT && own.some((p) => p.categorySlug === c.slug));
  const shown = tab ? own.filter((p) => p.categorySlug === tab) : own;
  return (
    <>
      <section className="section hm-products" id="home-products">
        <div className="section-head hm-head">
          <div>
            <span className="hm-kicker">Gạo Việt Cam</span>
            <h2>Chọn gạo cho bữa cơm nhà bạn</h2>
            <p className="hm-sub">Mỗi túi gạo kèm quyền lợi bảo hiểm · giao tận nhà · thanh toán khi nhận hàng</p>
          </div>
          <a className="link" href="/tim-kiem">
            Tất cả sản phẩm <Icon name="chevron-right" size={14} />
          </a>
        </div>
        {tabs.length > 1 ? (
          <div className="hm-tabs" role="tablist" aria-label="Lọc theo danh mục">
            <button type="button" role="tab" aria-selected={!tab} className={!tab ? 'on' : ''} onClick={() => setTab('')}>
              Tất cả
            </button>
            {tabs.map((c) => (
              <button key={c.slug} type="button" role="tab" aria-selected={tab === c.slug} className={tab === c.slug ? 'on' : ''} onClick={() => setTab(c.slug)}>
                {c.name}
              </button>
            ))}
          </div>
        ) : null}
        {shown.length ? (
          <div className={shown.length <= 3 ? 'hm-grid-3' : ''}>
            <ProductGrid items={shown.slice(0, 8)} />
          </div>
        ) : (
          <EmptyState icon="package-search" title="Chưa có sản phẩm" sub="Việt Cam đang cập nhật thêm gạo mới." />
        )}
      </section>

      {partner.length ? (
        <section className="hm-partner" id="home-gao-viet-cam">
          <div className="hm-partner-intro">
            <span className="hm-kicker light">Túi 5kg hút chân không</span>
            <h2>{partnerCat ? partnerCat.name : 'Gạo Việt Cam'}</h2>
            <p>
              Mười loại gạo thương hiệu Việt Cam, mỗi loại một nhãn riêng, túi hút chân không 5kg. Đóng gói tại nhà máy Công ty TNHH
              MTV Công Thành Út Hạnh.
            </p>
            <ul className="hm-partner-points">
              <li><Icon name="badge-check" size={16} /> Đóng gói tại cơ sở đủ điều kiện ATTP</li>
              <li><Icon name="flask-conical" size={16} /> Phiếu kiểm nghiệm Eurofins (ST25)</li>
              <li><Icon name="phone" size={16} /> Giá sỉ, lẻ: gọi hoặc nhắn Zalo để báo giá</li>
            </ul>
            <div className="hm-partner-cta">
              <a className="btn btn-gold" href={'/danh-muc/' + PARTNER_CAT}>
                {'Xem ' + (partnerCat && partnerCat.productCount ? partnerCat.productCount + ' loại gạo' : 'tất cả')} <Icon name="arrow-right" size={15} />
              </a>
              <a className="btn btn-ghost-light" href={HOTLINE_HREF}>
                <Icon name="phone" size={15} /> {BRAND.hotline}
              </a>
            </div>
            <a className="hm-partner-doc" href="/chung-nhan#kiem-nghiem-ut-hanh">
              Xem giấy chứng nhận &amp; phiếu kiểm nghiệm <Icon name="chevron-right" size={13} />
            </a>
          </div>
          <div className="hm-partner-row">
            <ProductGrid items={partner.slice(0, 6)} />
          </div>
        </section>
      ) : null}
    </>
  );
}

/* ------------------------------------------------------------------ Bảo hiểm */

export function InsuranceBand({ program }: { program: HomeProgram | null }) {
  if (!program || !program.benefits || !program.benefits.length) return null;
  const all = program.benefitMode === 'all' && program.benefits.length >= 2;
  return (
    <section className="hm-ins" id="home-insurance">
      <div className="hm-ins-text">
        <span className="hm-kicker light">Quyền lợi đi kèm mỗi túi gạo</span>
        <h2>{all ? 'Mua gạo tặng bảo hiểm kép' : 'Mua gạo tặng bảo hiểm'}</h2>
        <p>
          {'Mỗi túi gạo Việt Cam từ ' + program.minBagKg + 'kg = 01 suất bảo hiểm, hiệu lực ' + months(program.durationDays) + '. '}
          {all ? 'Mỗi suất hưởng đồng thời ' + program.benefits.length + ' quyền lợi: ' + program.benefits.map((b) => (b.note || b.title) + ' đến ' + shortVnd(Number(b.amount) || 0)).join(' và ') + '.' : program.benefits.length >= 2 ? 'Chọn một trong các gói quyền lợi.' : 'Quyền lợi: ' + (program.benefits[0].note || program.benefits[0].title) + ' đến ' + shortVnd(Number(program.benefits[0].amount) || 0) + '.'}
        </p>
        <ol className="hm-ins-steps">
          <li><b>1</b>Mua túi gạo trên web hoặc tại đại lý</li>
          <li><b>2</b>Việt Cam xác nhận đơn, hoặc kích hoạt tại vietcam360.vn/bao-hiem</li>
          <li><b>3</b>Bảo hiểm có hiệu lực ngay, bổ sung CCCD là xong</li>
        </ol>
        <div className="hm-ins-cta">
          <a className="btn btn-gold" href="/bao-hiem">
            Xem chương trình <Icon name="arrow-right" size={15} />
          </a>
          <a className="btn btn-ghost-light" href="/the-le-bao-hiem">Thể lệ</a>
        </div>
      </div>
      <div className="hm-ins-cards">
        {program.benefits.map((b) => (
          <div className="hm-ins-card" key={b.title}>
            <div className="hm-ins-logo">
              {b.logo ? <img src={b.logo} alt={b.title} loading="lazy" /> : <Icon name="shield-check" size={28} />}
            </div>
            <span className="hm-ins-note">{b.note || b.title}</span>
            <span className="hm-ins-amt">
              <small>quyền lợi đến</small>
              {Number(b.amount).toLocaleString('vi-VN')}đ
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ Minh bạch */

type CertDoc = { id: string; title: string; issuer: string; date: string; pages: string[] };
type CertGroup = { id: string; title: string; docs: CertDoc[] };

/** Ba bằng chứng đã đăng nguyên bản ở trang Chứng nhận: vùng trồng, kiểm nghiệm, đối tác. */
/** Trang chủ: tóm tắt 5 lớp bảo vệ (nội dung dùng chung với trang Giới thiệu). */
export function ProtectionLayers() {
  const layers = INFO_PAGES['ve-chung-toi'].layers;
  return (
    <section className="section hm-layers">
      <div className="container">
        <div className="hm-layers-box">
          <div className="hm-layers-head">
            <span className="hm-kicker">Việt Cam 360 · Gạo ngon mỗi nhà</span>
            <h2>5 lớp bảo vệ – từ vùng trồng đến người tiêu dùng</h2>
            <p>Chất lượng trong từng hạt gạo – An tâm trong mỗi bữa cơm.</p>
            <a className="btn" href="/gioi-thieu#5-lop-bao-ve">Tìm hiểu hệ sinh thái Việt Cam <Icon name="arrow-right" size={16} /></a>
          </div>
          <ol className="hm-layers-list">
            {layers.items.map((it: any, i: number) => (
              <li key={it.title}>
                <span>{String(i + 1).padStart(2, '0')}</span>
                <RiceIcon name={it.icon} size={34} />
                <b>{it.title}</b>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}

export function TrustDocs() {
  const groups: CertGroup[] = ((INFO_PAGES as any)['chung-nhan'] || {}).groups || [];
  const byId = (id: string) => groups.find((g) => g.id === id);
  const farm = byId('vung-nguyen-lieu');
  const lab = byId('kiem-nghiem');
  const partners = byId('doi-tac');
  const cards = [
    farm && farm.docs[0]
      ? { key: 'farm', icon: 'sprout', label: 'Vùng trồng', title: farm.docs[0].title, text: 'Hợp tác xã có ngành nghề chính là trồng lúa — phường Ngã Năm, thành phố Cần Thơ.', img: farm.docs[0].pages[0] }
      : null,
    lab && lab.docs.length
      ? { key: 'lab', icon: 'flask-conical', label: 'Kiểm nghiệm', title: lab.docs.length + ' mẫu gạo × 29 chỉ tiêu', text: 'CASE-SMQ chi nhánh Cần Thơ, ngày ' + viDate(lab.docs[0].date) + ': độc tố vi nấm, kim loại nặng, thuốc BVTV, vi sinh.', img: lab.docs[0].pages[0] }
      : null,
    partners && partners.docs.length
      ? { key: 'partner', icon: 'handshake', label: 'Đối tác chiến lược', title: partners.docs.slice(0, 2).map((d) => d.title.replace(/^Đối tác chiến lược — /, '')).join(' · '), text: 'Giấy chứng nhận đối tác — nền tảng của chương trình mua gạo nhận quyền lợi bảo hiểm.', img: partners.docs[0].pages[0] }
      : null,
  ].filter(Boolean) as { key: string; icon: string; label: string; title: string; text: string; img: string }[];
  if (!cards.length) return null;
  return (
    <section className="section" id="home-trust">
      <div className="section-head hm-head">
        <div>
          <span className="hm-kicker">Minh bạch từ ruộng lúa đến bữa cơm</span>
          <h2>Giấy tờ đăng nguyên bản để bạn tự kiểm tra</h2>
        </div>
        <a className="link" href="/chung-nhan">
          Xem chứng nhận <Icon name="chevron-right" size={14} />
        </a>
      </div>
      <div className="hm-docs">
        {cards.map((c) => (
          <a className="hm-doc" href={'/chung-nhan#' + (c.key === 'farm' ? 'vung-nguyen-lieu' : c.key === 'lab' ? 'kiem-nghiem' : 'doi-tac')} key={c.key}>
            <span className="hm-doc-img">
              <img src={certImage(c.img, true)} alt={c.title} loading="lazy" />
            </span>
            <span className="hm-doc-body">
              <span className="hm-doc-label">
                <Icon name={c.icon} size={14} /> {c.label}
              </span>
              <b>{c.title}</b>
              <span>{c.text}</span>
            </span>
          </a>
        ))}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ Khách sỉ */

const PARTNER_CARDS = [
  { icon: 'file-signature', title: 'Mua sỉ – Yêu cầu báo giá', text: 'Gửi sản phẩm, số lượng và nơi giao; Việt Cam lập báo giá riêng cho bạn.', href: '/yeu-cau-bao-gia', cta: 'Gửi yêu cầu' },
  { icon: 'store', title: 'Đăng ký đại lý, nhà phân phối', text: 'Hồ sơ được Việt Cam xét duyệt; tài khoản được duyệt mua theo bảng giá riêng.', href: '/dang-ky-dai-ly', cta: 'Đăng ký đại lý' },
];
const DEALER_CARD = { icon: 'map-pin', title: 'Tìm đại lý gần bạn', text: 'Xem danh sách đại lý Việt Cam theo tỉnh, thành để mua gạo gần nhà hoặc nhập hàng.', href: '/dai-ly', cta: 'Xem hệ thống đại lý' };
const HOTLINE_CARD = { icon: 'phone', title: 'Gọi hotline đặt sỉ', text: 'Trao đổi trực tiếp về số lượng, giá và lịch giao hàng (' + BRAND.workHours + ').', href: HOTLINE_HREF, cta: BRAND.hotline };

/** hasDealers: đã có đại lý công khai thì dẫn tới danh sách đại lý, chưa có thì hiện hotline (tránh trang trống). */
export function PartnerBand({ hasDealers }: { hasDealers: boolean }) {
  const cards = [...PARTNER_CARDS, hasDealers ? DEALER_CARD : HOTLINE_CARD];
  return (
    <section className="section hm-b2b" id="home-b2b">
      <div className="hm-b2b-intro">
        <span className="hm-kicker">Khách sỉ · Đại lý · Doanh nghiệp</span>
        <h2>Nhập gạo Việt Cam số lượng lớn</h2>
        <p>Nhà hàng, bếp ăn, cửa hàng và đại lý có quy trình mua riêng: báo giá theo số lượng, bảng giá đại lý.</p>
      </div>
      <div className="hm-b2b-cards">
        {cards.map((c) => (
          <a className="hm-b2b-card" href={c.href} key={c.href}>
            <span className="hm-b2b-ico">
              <Icon name={c.icon} size={22} />
            </span>
            <b>{c.title}</b>
            <span>{c.text}</span>
            <span className="hm-b2b-cta">
              {c.cta} <Icon name="arrow-right" size={14} />
            </span>
          </a>
        ))}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ Tin tức */

export function NewsStrip({ posts }: { posts: PostCard[] }) {
  if (!posts.length) return null;
  return (
    <section className="section" id="home-news">
      <div className="section-head hm-head">
        <div>
          <span className="hm-kicker">Tin tức & kiến thức gạo</span>
          <h2>Nấu ngon, bảo quản đúng</h2>
        </div>
        <a className="link" href="/tin-tuc">
          Xem tất cả <Icon name="chevron-right" size={14} />
        </a>
      </div>
      <div className="hm-news">
        {posts.map((p) => (
          <a className="hm-post" href={'/tin-tuc/' + p.slug} key={p.slug}>
            <span className="hm-post-img">
              {p.cover ? <img src={p.cover} alt={p.coverAlt || p.title} loading="lazy" /> : <Icon name="newspaper" size={36} />}
            </span>
            <span className="hm-post-body">
              <span className="hm-post-meta">
                {p.categoryName || 'Tin tức'}
                {p.readingMinutes ? ' · ' + p.readingMinutes + ' phút đọc' : ''}
              </span>
              <b>{p.title}</b>
              {p.excerpt ? <span className="hm-post-ex">{p.excerpt}</span> : null}
            </span>
          </a>
        ))}
      </div>
    </section>
  );
}

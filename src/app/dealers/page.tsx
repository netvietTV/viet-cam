// Trang Đại lý (/dai-ly): danh sách đại lý công khai, tìm theo tên/địa chỉ, lọc theo tỉnh/thành.
// Dữ liệu: /api/dealers (server/routes/dealers.js) — chỉ đại lý admin bật "Hiện trên trang Đại lý".
// Lần tải đầu server đã dựng sẵn HTML + dữ liệu có cấu trúc cho Google (server/seo.js · dealersPage).

import { Icon } from '../../components/icon.tsx';
import { CreditInsuranceBand } from '../../components/credit-insurance.tsx';
import { LoadingRow } from '../../components/loading-row.tsx';
import { PageError } from '../../components/page-error.tsx';
import { useLoad } from '../../hooks/use-load.ts';
import { api } from '../../lib/api.ts';
import { BRAND, HOTLINE_HREF } from '../../lib/brand.ts';
import { setSeo } from '../../lib/seo.ts';
import type { PageProps } from '../../types/index.ts';

interface Dealer {
  slug: string;
  code: string;
  name: string;
  phone: string;
  zalo: string;
  address: string;
  district: string;
  province: string;
  area: string;
  hours: string;
  intro: string;
  logo: string;
  photo: string;
  mapUrl: string;
}
interface DealersResponse {
  dealers: Dealer[];
  provinces: { name: string; count: number }[];
  total: number;
}

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase();
const digits = (s: string) => s.replace(/[^0-9]/g, '');

function fullAddress(d: Dealer): string {
  return [d.address, d.district, d.province].filter(Boolean).join(', ');
}
function directionsUrl(d: Dealer): string {
  if (d.mapUrl) return d.mapUrl;
  return 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(d.name + ', ' + fullAddress(d));
}
function zaloUrl(d: Dealer): string {
  const z = d.zalo || d.phone;
  if (/^https?:\/\//i.test(z)) return z;
  const n = digits(z);
  return n ? 'https://zalo.me/' + n : '';
}

function DealerCard({ dealer, highlight }: { dealer: Dealer; highlight: boolean }) {
  const zalo = zaloUrl(dealer);
  return (
    <article className={'dl-card' + (highlight ? ' is-target' : '')} id={dealer.slug}>
      <div className="dl-media">
        {dealer.photo ? (
          <img src={dealer.photo} alt={'Cửa hàng ' + dealer.name} loading="lazy" width={480} height={300} />
        ) : (
          <div className="dl-media-ph" aria-hidden="true">
            <img src="/images/logo-mark.webp" alt="" width={96} height={76} />
          </div>
        )}
        {dealer.logo ? <img className="dl-logo" src={dealer.logo} alt={'Logo ' + dealer.name} width={56} height={56} loading="lazy" /> : null}
        {dealer.province ? <span className="dl-prov">{dealer.province}</span> : null}
      </div>
      <div className="dl-body">
        <h3>{dealer.name}</h3>
        <ul className="dl-info">
          <li>
            <Icon name="map-pin" size={15} />
            <span>{fullAddress(dealer) || 'Đang cập nhật địa chỉ'}</span>
          </li>
          {dealer.phone ? (
            <li>
              <Icon name="phone" size={15} />
              <a href={'tel:' + digits(dealer.phone)}>{dealer.phone}</a>
            </li>
          ) : null}
          {dealer.hours ? (
            <li>
              <Icon name="clock" size={15} />
              <span>{dealer.hours}</span>
            </li>
          ) : null}
          {dealer.area ? (
            <li>
              <Icon name="navigation" size={15} />
              <span>{'Khu vực: ' + dealer.area}</span>
            </li>
          ) : null}
        </ul>
        {dealer.intro ? <p className="dl-intro">{dealer.intro}</p> : null}
        <div className="dl-actions">
          {dealer.phone ? (
            <a className="btn btn-sm" href={'tel:' + digits(dealer.phone)}>
              <Icon name="phone" size={14} /> Gọi
            </a>
          ) : null}
          {zalo ? (
            <a className="btn btn-outline btn-sm" href={zalo} target="_blank" rel="noopener noreferrer">
              <Icon name="message-circle" size={14} /> Zalo
            </a>
          ) : null}
          <a className="btn btn-outline btn-sm" href={directionsUrl(dealer)} target="_blank" rel="noopener noreferrer">
            <Icon name="navigation" size={14} /> Chỉ đường
          </a>
        </div>
      </div>
    </article>
  );
}

export default function DealersPage(_props: PageProps) {
  const { data, error, loading } = useLoad<DealersResponse>(() => api<DealersResponse>('/dealers'), []);
  const [q, setQ] = React.useState('');
  const [province, setProvince] = React.useState('');
  const [target, setTarget] = React.useState(() => decodeURIComponent((location.hash || '').slice(1)));

  React.useEffect(() => {
    setSeo({
      title: 'Hệ thống đại lý gạo Việt Cam — tìm đại lý gần bạn | Việt Cam',
      description: 'Danh sách đại lý gạo Việt Cam: địa chỉ, số điện thoại, giờ mở cửa và chỉ đường. Mua gạo ST25, Nàng Hoa 9, Tím Than chính hãng gần bạn.',
      image: '/images/dai-ly-he-thong.jpg',
      path: '/dai-ly',
    });
  }, []);

  // Link /dai-ly#<slug> (từ admin hoặc chia sẻ) → cuộn tới đại lý đó và làm nổi bật.
  React.useEffect(() => {
    if (!data || !target) return;
    const el = document.getElementById(target);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const t = setTimeout(() => setTarget(''), 2600);
    return () => clearTimeout(t);
  }, [data]);

  const all = data ? data.dealers : [];
  const term = fold(q.trim());
  const shown = all.filter((d) =>
    (!province || d.province === province) &&
    (!term || fold([d.name, d.address, d.district, d.province, d.area, d.phone].join(' ')).includes(term)));
  const filtering = !!(term || province);

  return (
    <div className="ip dl-page">
      <header className="ip-hero ip-hero-dai-ly dl-art dl-art-shelf">
        <img className="ip-hero-img" src="/images/dai-ly-he-thong.jpg" alt="Gạo Việt Cam tại hệ thống đại lý" width={2400} height={760} fetchPriority="high" />
        <div className="ip-hero-shade" />
        <div className="container ip-hero-inner">
          <nav className="ip-crumbs" aria-label="Breadcrumb">
            <a href="/">Trang chủ</a>
            <Icon name="chevron-right" size={13} />
            <span aria-current="page">Đại lý</span>
          </nav>
          <span className="ip-kicker">Hệ thống phân phối</span>
          <h1>Đại lý Việt Cam gần bạn</h1>
          <p className="ip-lead">
            Mua gạo Việt Cam chính hãng tại đại lý trong khu vực — gọi trước để giữ hàng, hoặc đặt trực tuyến và nhận tại nhà trong 1–3 ngày.
          </p>
        </div>
      </header>

      <div className="container ip-body">
        <CreditInsuranceBand id="dl-insurance" />
        <section aria-labelledby="dl-list-h">
          <div className="dl-toolbar">
            <h2 id="dl-list-h" className="ip-h2" style={{ margin: 0 }}>
              {data ? (filtering ? shown.length + ' / ' + all.length + ' đại lý' : all.length + ' đại lý') : 'Danh sách đại lý'}
            </h2>
            <div className="dl-filters">
              <label className="dl-search">
                <Icon name="search" size={16} />
                <input
                  className="input"
                  type="search"
                  placeholder="Tìm theo tên, địa chỉ, số điện thoại…"
                  value={q}
                  aria-label="Tìm đại lý"
                  onChange={(e: any) => setQ(e.target.value)}
                />
              </label>
              <select className="select" value={province} aria-label="Lọc theo tỉnh / thành" onChange={(e: any) => setProvince(e.target.value)}>
                <option value="">Tất cả tỉnh / thành</option>
                {(data ? data.provinces : []).map((p) => (
                  <option key={p.name} value={p.name}>{p.name + ' (' + p.count + ')'}</option>
                ))}
              </select>
            </div>
          </div>

          {data && data.provinces.length > 1 ? (
            <div className="dl-chips" role="group" aria-label="Chọn nhanh tỉnh / thành">
              <button type="button" className={'dl-chip' + (!province ? ' on' : '')} onClick={() => setProvince('')}>Tất cả</button>
              {data.provinces.map((p) => (
                <button type="button" key={p.name} className={'dl-chip' + (province === p.name ? ' on' : '')} onClick={() => setProvince(p.name)}>
                  {p.name} <span>{p.count}</span>
                </button>
              ))}
            </div>
          ) : null}

          {loading && !data ? (
            <LoadingRow text="Đang tải danh sách đại lý…" />
          ) : error || !data ? (
            <PageError message={error || 'Vui lòng thử lại.'} />
          ) : !all.length ? (
            <div className="dl-empty">
              <Icon name="store" size={40} />
              <h3>Việt Cam đang mở rộng hệ thống đại lý</h3>
              <p className="muted">
                Danh sách đại lý sẽ được cập nhật tại đây. Trong lúc chờ, bạn có thể đặt gạo trực tuyến hoặc gọi hotline để được tư vấn điểm mua gần nhất.
              </p>
              <div className="dl-actions" style={{ justifyContent: 'center' }}>
                <a className="btn btn-sm" href={HOTLINE_HREF}>
                  <Icon name="phone" size={14} /> {BRAND.hotline}
                </a>
                <a className="btn btn-outline btn-sm" href="/danh-muc/all">Đặt gạo trực tuyến</a>
              </div>
            </div>
          ) : !shown.length ? (
            <div className="dl-empty">
              <Icon name="search-x" size={40} />
              <h3>Không có đại lý phù hợp</h3>
              <p className="muted">Thử từ khoá khác hoặc chọn tỉnh / thành khác.</p>
              <button className="btn btn-outline btn-sm" type="button" onClick={() => { setQ(''); setProvince(''); }}>
                Xem tất cả đại lý
              </button>
            </div>
          ) : (
            <div className="dl-grid">
              {shown.map((d) => (
                <DealerCard key={d.slug} dealer={d} highlight={target === d.slug} />
              ))}
            </div>
          )}
        </section>

        <section className="dl-join" aria-labelledby="dl-join-h">
          <div>
            <span className="ip-kicker" style={{ color: 'var(--brand)' }}>Hợp tác cùng Việt Cam</span>
            <h2 id="dl-join-h">Trở thành đại lý Việt Cam</h2>
            <p>
              Bạn có cửa hàng tạp hoá, đại lý gạo hoặc điểm bán tại địa phương? Gửi hồ sơ đăng ký trực tuyến — Việt Cam xem xét và liên hệ trao đổi chính sách hợp tác.
            </p>
          </div>
          <div className="dl-actions">
            <a className="btn" href="/dang-ky-dai-ly">
              <Icon name="file-text" size={15} /> Đăng ký hợp tác
            </a>
            <a className="btn btn-outline" href="/yeu-cau-bao-gia">
              <Icon name="calculator" size={15} /> Yêu cầu báo giá
            </a>
            <a className="btn btn-outline" href={HOTLINE_HREF}>
              <Icon name="phone" size={15} /> {'Gọi ' + BRAND.hotline}
            </a>
          </div>
        </section>
      </div>
    </div>
  );
}

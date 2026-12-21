import { Icon } from '../../components/icon.tsx';
import { StatusChip } from '../../components/status-chip.tsx';
import { LoadingRow } from '../../components/loading-row.tsx';
import { CopyButton } from '../../components/copy-button.tsx';
import { useLoad } from '../../hooks/use-load.ts';
import { useStore } from '../../hooks/use-store.ts';
import { getSession, patchSessionUser, subscribeSession } from '../../features/auth/store.ts';
import { fetchAffiliateMe, joinAffiliate } from '../../services/affiliate.ts';
import { toast } from '../../features/toast/store.ts';
import { errorMessage } from '../../lib/api.ts';
import { AFFILIATE_TIERS } from '../../constants/index.ts';
import { AFFILIATE_FAQ } from '../../constants/info-pages.ts';
import { formatDate, refreshApp } from '../../lib/format.ts';
import { money } from '../../lib/money.ts';
import type { AffiliateMe, PublicUser } from '../../types/index.ts';

function Hero({ signedIn }: { signedIn: boolean }) {
  const loginHref = '/dang-nhap?next=' + encodeURIComponent('/affiliate');
  return (
    <section className="aff-hero">
      <div className="aff-hero-text">
        <span className="aff-kicker">Chương trình Affiliate chính thức của Việt Cam</span>
        <h1>Bán hàng cùng Việt Cam — hoa hồng tới 12% mỗi đơn</h1>
        <p>
          Bạn là KOC, reviewer hay chỉ đơn giản là người có ảnh hưởng tới bạn bè? Nhận link riêng, chia sẻ sản phẩm gạo của
          Việt Cam và theo dõi thu nhập theo thời gian thực.
        </p>
        <div className="aff-hero-chips">
          <span><Icon name="percent" size={14} /> Hoa hồng tới 12%</span>
          <span><Icon name="calendar-check" size={14} /> Đối soát 7 ngày</span>
          <span><Icon name="gift" size={14} /> Miễn phí tham gia</span>
        </div>
        <div className="aff-hero-cta">
          {signedIn ? (
            <a className="btn btn-gold btn-lg" href="#aff-join">
              Đăng ký ngay <Icon name="arrow-right" size={16} />
            </a>
          ) : (
            <>
              <a className="btn btn-gold btn-lg" href={loginHref}>
                Đăng nhập để tham gia
              </a>
              <a className="btn btn-ghost-light btn-lg" href={'/dang-ky?next=' + encodeURIComponent('/affiliate')}>
                Tạo tài khoản miễn phí
              </a>
            </>
          )}
        </div>
      </div>
      <div className="aff-hero-card" aria-hidden="true">
        <div className="aff-card-head">
          <span className="aff-card-dot" />
          <b>Link giới thiệu của bạn</b>
        </div>
        <code>{location.host.replace(/^www\./, '')}/?ref=MA-CUA-BAN</code>
        <div className="aff-card-rates">
          <div>
            <small>{AFFILIATE_TIERS.ctv.label}</small>
            <b>8%</b>
          </div>
          <div className="on">
            <small>{AFFILIATE_TIERS.koc.label}</small>
            <b>12%</b>
          </div>
        </div>
        <p>Hoa hồng tính trên mỗi đơn hàng hoàn tất qua link của bạn.</p>
      </div>
    </section>
  );
}

function TierCards() {
  return (
    <section className="section">
      <div className="section-head hm-head">
        <div>
          <span className="hm-kicker">Quyền lợi</span>
          <h2>Hai hạng cộng tác viên</h2>
        </div>
      </div>
      <div className="tier-grid">
        <div className="tier-card">
          <span className="chip chip-blue">{AFFILIATE_TIERS.ctv.label}</span>
          <div className="rate">8%</div>
          <p className="tiny muted">Hoa hồng trên mỗi đơn hàng hoàn tất</p>
          <ul>
            <li><Icon name="check" size={15} /> Miễn phí, tham gia ngay trong 30 giây</li>
            <li><Icon name="check" size={15} /> Link sản phẩm riêng, theo dõi click</li>
            <li><Icon name="check" size={15} /> Hoa hồng chi trả hàng tuần</li>
            <li><Icon name="check" size={15} /> Áp dụng toàn bộ danh mục Việt Cam</li>
          </ul>
        </div>
        <div className="tier-card featured">
          <span className="tier-flag">Hoa hồng cao nhất</span>
          <span className="chip chip-red">{AFFILIATE_TIERS.koc.label}</span>
          <div className="rate">12%</div>
          <p className="tiny muted">Dành cho nhà sáng tạo nội dung có kênh từ 1.000 follow</p>
          <ul>
            <li><Icon name="check" size={15} /> Hoa hồng cao nhất, ưu đãi mã riêng cho fan</li>
            <li><Icon name="check" size={15} /> Được tài trợ sản phẩm review hàng tháng</li>
            <li><Icon name="check" size={15} /> Ưu tiên lên sóng livestream Việt Cam</li>
            <li><Icon name="check" size={15} /> Hỗ trợ brief nội dung từ team Việt Cam</li>
          </ul>
        </div>
      </div>
    </section>
  );
}

function Steps() {
  const steps = [
    { icon: 'user-plus', title: 'Đăng ký', sub: 'Đăng nhập Việt Cam, chọn hạng CTV/KOC và nhận mã giới thiệu riêng.' },
    { icon: 'share-2', title: 'Chia sẻ link', sub: 'Lấy link sản phẩm trong dashboard, đăng lên TikTok/Facebook/Story của bạn.' },
    { icon: 'wallet', title: 'Nhận hoa hồng', sub: 'Đơn hàng hoàn tất, hoa hồng được ghi nhận và chi trả sau 7 ngày đối soát.' },
  ];
  return (
    <section className="koc-steps">
      <div className="koc-steps-head">
        <span className="hm-kicker light">Bắt đầu thế nào?</span>
        <h2>Quy trình 3 bước</h2>
      </div>
      <div className="koc-steps-grid">
        {steps.map((st, index) => (
          <div className="koc-step" key={st.title}>
            <span className="koc-step-no">{'0' + (index + 1)}</span>
            <Icon name={st.icon} size={22} />
            <b>{st.title}</b>
            <p>{st.sub}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

function Faq() {
  return (
    <section className="section">
      <div className="section-head">
        <h2>Câu hỏi thường gặp</h2>
      </div>
      <div style={{ display: 'grid', gap: 10 }}>
        {AFFILIATE_FAQ.map((item) => (
          <div className="card pad" key={item[0]}>
            <b style={{ fontSize: 14.5 }}>{item[0]}</b>
            <p className="tiny muted" style={{ marginTop: 5 }}>
              {item[1]}
            </p>
          </div>
        ))}
      </div>
    </section>
  );
}

function JoinForm() {
  const [tier, setTier] = React.useState('ctv');
  const [social, setSocial] = React.useState('');
  const [busy, setBusy] = React.useState(false);

  const join = async () => {
    setBusy(true);
    try {
      const data = await joinAffiliate(tier, social);
      toast('Đăng ký thành công! Mã giới thiệu: ' + data.refCode, 'ok');
      patchSessionUser({ isAffiliate: true, refCode: data.refCode, tier: data.tier, commissionRate: data.commissionRate });
      refreshApp();
    } catch (error) {
      toast(errorMessage(error), 'err');
      setBusy(false);
    }
  };

  const tiers = [
    { key: 'ctv', label: AFFILIATE_TIERS.ctv.label, rate: 8, desc: AFFILIATE_TIERS.ctv.desc },
    { key: 'koc', label: AFFILIATE_TIERS.koc.label, rate: 12, desc: AFFILIATE_TIERS.koc.desc },
  ];

  return (
    <section className="section aff-join" id="aff-join">
      <div className="aff-join-side">
        <span className="hm-kicker">Tham gia ngay</span>
        <h2>Nhận mã giới thiệu trong 30 giây</h2>
        <p>Chọn hạng phù hợp, thêm kênh của bạn (nếu có) và bắt đầu chia sẻ link sản phẩm Việt Cam.</p>
      </div>
      <div className="card pad aff-join-card">
        <b style={{ fontSize: 16 }}>Đăng ký tham gia chương trình</b>
        <div className="field">
          <label>Chọn hạng tham gia</label>
          <div className="radio-list">
            {tiers.map((option) => (
              <label className={'radio-card' + (tier === option.key ? ' selected' : '')} key={option.key}>
                <input
                  type="radio"
                  name="tier"
                  value={option.key}
                  checked={tier === option.key}
                  onChange={() => setTier(option.key)}
                />
                <span style={{ flex: 1 }}>
                  <b>{option.label + ' — ' + option.rate + '%'}</b>
                  <span>{option.desc}</span>
                </span>
              </label>
            ))}
          </div>
        </div>
        <div className="field">
          <label htmlFor="aff-social">Kênh của bạn (không bắt buộc)</label>
          <input
            className="input"
            id="aff-social"
            placeholder="tiktok.com/@kenhcuaban hoặc link Facebook/YouTube"
            value={social}
            onChange={(event: any) => setSocial(event.target.value)}
          />
        </div>
        <button className="btn btn-lg" type="button" id="join-affiliate" disabled={busy} onClick={join}>
          {busy ? 'Đang tạo mã…' : 'Nhận mã giới thiệu'}
        </button>
        <p className="tiny muted">
          Bằng việc đăng ký, bạn đồng ý với điều khoản chương trình Affiliate của Việt Cam: không spam, không tự đặt đơn bằng
          link của mình, hoa hồng không áp dụng cho đơn huỷ/hoàn.
        </p>
      </div>
    </section>
  );
}

function Dashboard({ me }: { me: AffiliateMe }) {
  const origin = location.origin;
  const refCode = me.refCode || '';
  const refLink = origin + '/?ref=' + refCode;
  const featured = me.featured || [];
  const recentOrders = me.recentOrders || [];
  const tierLabel = (AFFILIATE_TIERS[me.tier || 'ctv'] || AFFILIATE_TIERS.ctv).label;

  return (
    <div className="container page">
      <nav className="breadcrumb">
        <a href="/">Trang chủ</a> <span>/</span> <span>KOC &amp; Affiliate</span>
      </nav>

      <div className="page-head">
        <div>
          <h1>Dashboard Affiliate</h1>
          <p className="tiny muted" style={{ marginTop: 4 }}>
            Hạng: <b>{tierLabel}</b>
            {' · Hoa hồng ' + me.commissionRate + '% mỗi đơn'}
          </p>
        </div>
        <span className="chip chip-green">
          <span className="badge-dot"></span> Đang hoạt động
        </span>
      </div>

      <div className="stat-grid">
        <div className="stat-card">
          <span className="v">{me.clicks || 0}</span>
          <span className="k">Lượt click link</span>
        </div>
        <div className="stat-card">
          <span className="v">{me.orderCount || 0}</span>
          <span className="k">Đơn hàng phát sinh</span>
        </div>
        <div className="stat-card">
          <span className="v">{money(me.revenue || 0)}</span>
          <span className="k">Doanh thu từ link</span>
        </div>
        <div className="stat-card">
          <span className="v" style={{ color: 'var(--red)' }}>
            {money(me.commission || 0)}
          </span>
          <span className="k">Hoa hồng tạm tính</span>
        </div>
      </div>

      <section className="section">
        <div className="card pad" style={{ display: 'grid', gap: 10 }}>
          <b style={{ fontSize: 15 }}>Link giới thiệu của bạn</b>
          <div className="refbox">
            <code>{refLink}</code>
            <CopyButton text={refLink}>Sao chép</CopyButton>
          </div>
          <p className="tiny muted">
            Mã giới thiệu: <b>{refCode}</b> · Mọi đơn hàng khách đặt sau khi bấm link trong 30 ngày đều được ghi nhận cho bạn.
          </p>
        </div>
      </section>

      <section className="section">
        <div className="section-head">
          <h2>Sản phẩm nên đẩy</h2>
          <a className="link" href="/danh-muc/all">
            Tất cả sản phẩm
          </a>
        </div>
        <div className="link-grid">
          {featured.map((product) => {
            const url = origin + '/?ref=' + refCode + '/san-pham/' + product.id;
            return (
              <div className="link-item" key={product.id}>
                <img src={product.thumb} alt={product.name} width={46} height={46} loading="lazy" />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div
                    className="tiny bold"
                    style={{
                      display: '-webkit-box',
                      WebkitLineClamp: 1,
                      WebkitBoxOrient: 'vertical',
                      overflow: 'hidden',
                    }}
                  >
                    {product.name}
                  </div>
                  <div className="tiny" style={{ color: 'var(--red)', fontWeight: 700 }}>
                    {product.price > 0 ? money(product.price) : 'Giá liên hệ'}
                  </div>
                </div>
                <CopyButton className="btn btn-ghost btn-sm" text={url}>
                  Copy link
                </CopyButton>
              </div>
            );
          })}
        </div>
      </section>

      <section className="section">
        <div className="section-head">
          <h2>Hoa hồng gần đây</h2>
        </div>
        <div className="tbl-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>Mã đơn</th>
                <th>Giá trị đơn</th>
                <th>Hoa hồng</th>
                <th>Trạng thái</th>
                <th>Ngày</th>
              </tr>
            </thead>
            <tbody>
              {recentOrders.length ? (
                recentOrders.map((order) => (
                  <tr key={order.code}>
                    <td>
                      <b>{order.code}</b>
                    </td>
                    <td>{money(order.total)}</td>
                    <td style={{ color: '#0c7a37', fontWeight: 700 }}>{'+' + money(order.commission)}</td>
                    <td>
                      <StatusChip status={order.status} />
                    </td>
                    <td className="tiny muted">{formatDate(order.createdAt)}</td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={5} className="tiny muted">
                    Chưa có đơn hàng nào từ link của bạn.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <p className="tiny muted" style={{ marginTop: 10 }}>
          Hoa hồng được chốt sau 7 ngày kể từ khi đơn hoàn tất (trừ đơn huỷ/hoàn tiền). Thanh toán qua chuyển khoản vào ngày 5
          và 20 hàng tháng.
        </p>
      </section>
    </div>
  );
}

export default function AffiliatePage() {
  const session = useStore(subscribeSession, getSession);
  const user: PublicUser | null = session.user;

  const { data: me, loading } = useLoad<AffiliateMe | null>(async () => {
    if (!getSession().user) return null;
    try {
      return await fetchAffiliateMe();
    } catch (_) {
      return null;
    }
  }, [user ? user.id : 'anon']);

  if (!user) {
    return (
      <div className="container page">
        <Hero signedIn={false} />
        <TierCards />
        <Steps />
        <Faq />
      </div>
    );
  }

  if (loading && !me) return <LoadingRow text="Đang tải…" />;

  if (me && me.isAffiliate) return <Dashboard me={me} />;

  return (
    <div className="container page">
      <Hero signedIn={true} />
      <TierCards />
      <JoinForm />
      <Steps />
      <Faq />
    </div>
  );
}

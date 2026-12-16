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
  return (
    <section className="aff-hero">
      <span className="chip chip-red" style={{ background: 'rgba(226,35,26,.3)', color: '#ffd9d3' }}>
        Chương trình Affiliate chính thức của Việt Cam
      </span>
      <h1 style={{ marginTop: 12 }}>Bán hàng cùng Việt Cam — hoa hồng tới 12% mỗi đơn</h1>
      <p style={{ marginTop: 10, maxWidth: '56ch', color: 'rgba(255,255,255,.78)', fontSize: 14.5 }}>
        Bạn là KOC, reviewer hay chỉ đơn giản là người có ảnh hưởng tới bạn bè? Nhận link riêng, chia sẻ sản phẩm gạo của
        Việt Cam và theo dõi thu nhập theo thời gian thực.
      </p>
      <div className="stat-grid" style={{ marginTop: 22, gridTemplateColumns: 'repeat(3,minmax(0,1fr))' }}>
        <div className="stat-card" style={{ background: 'rgba(255,255,255,.07)', borderColor: 'rgba(255,255,255,.14)' }}>
          <span className="v" style={{ color: '#fff' }}>
            12%
          </span>
          <span className="k" style={{ color: 'rgba(255,255,255,.7)' }}>
            Hoa hồng tối đa cho KOC
          </span>
        </div>
        <div className="stat-card" style={{ background: 'rgba(255,255,255,.07)', borderColor: 'rgba(255,255,255,.14)' }}>
          <span className="v" style={{ color: '#fff' }}>
            7 ngày
          </span>
          <span className="k" style={{ color: 'rgba(255,255,255,.7)' }}>
            Đối soát &amp; chi trả hoa hồng
          </span>
        </div>
        <div className="stat-card" style={{ background: 'rgba(255,255,255,.07)', borderColor: 'rgba(255,255,255,.14)' }}>
          <span className="v" style={{ color: '#fff' }}>
            0₫
          </span>
          <span className="k" style={{ color: 'rgba(255,255,255,.7)' }}>
            Chi phí tham gia
          </span>
        </div>
      </div>
      {signedIn ? null : (
        <div style={{ marginTop: 20, display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <a className="btn btn-lg" href={'/dang-nhap?next=' + encodeURIComponent('/affiliate')}>
            Đăng nhập để tham gia
          </a>
          <a className="btn btn-ghost btn-lg" href={'/dang-nhap?next=' + encodeURIComponent('/affiliate')}>
            Tạo tài khoản miễn phí
          </a>
        </div>
      )}
    </section>
  );
}

function TierCards() {
  return (
    <section className="section">
      <div className="section-head">
        <h2>Hai hạng cộng tác viên</h2>
      </div>
      <div className="tier-grid">
        <div className="tier-card">
          <span className="chip chip-blue">{AFFILIATE_TIERS.ctv.label}</span>
          <div className="rate">8%</div>
          <p className="tiny muted">Hoa hồng trên mỗi đơn hàng hoàn tất</p>
          <ul>
            <li>✓ Miễn phí, tham gia ngay trong 30 giây</li>
            <li>✓ Link sản phẩm riêng, theo dõi click</li>
            <li>✓ Hoa hồng chi trả hàng tuần</li>
            <li>✓ Áp dụng toàn bộ danh mục Việt Cam</li>
          </ul>
        </div>
        <div className="tier-card featured">
          <span className="chip chip-red">{AFFILIATE_TIERS.koc.label}</span>
          <div className="rate">12%</div>
          <p className="tiny muted">Dành cho nhà sáng tạo nội dung có kênh từ 1.000 follow</p>
          <ul>
            <li>✓ Hoa hồng cao nhất, ưu đãi mã riêng cho fan</li>
            <li>✓ Được tài trợ sản phẩm review hàng tháng</li>
            <li>✓ Ưu tiên lên sóng livestream Việt Cam</li>
            <li>✓ Hỗ trợ brief nội dung từ team Việt Cam</li>
          </ul>
        </div>
      </div>
    </section>
  );
}

function Steps() {
  return (
    <section className="section">
      <div className="section-head">
        <h2>Quy trình 3 bước</h2>
      </div>
      <div className="step-grid">
        <div className="step-card">
          <span className="step-num">1</span>
          <b>Đăng ký</b>
          <p className="tiny muted">Đăng nhập Việt Cam, chọn hạng CTV/KOC và nhận mã giới thiệu riêng.</p>
        </div>
        <div className="step-card">
          <span className="step-num">2</span>
          <b>Chia sẻ link</b>
          <p className="tiny muted">Lấy link sản phẩm trong dashboard, đăng lên TikTok/Facebook/Story của bạn.</p>
        </div>
        <div className="step-card">
          <span className="step-num">3</span>
          <b>Nhận hoa hồng</b>
          <p className="tiny muted">Đơn hàng hoàn tất, hoa hồng được ghi nhận và chi trả sau 7 ngày đối soát.</p>
        </div>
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
    <section className="section">
      <div className="card pad" style={{ display: 'grid', gap: 14, maxWidth: 640 }}>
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

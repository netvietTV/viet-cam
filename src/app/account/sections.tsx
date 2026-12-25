// Các mục trạng thái nằm ngay trong trang Tài khoản: Đơn hàng · Báo giá · Bảo hiểm · KOC.
// Chỉ đọc dữ liệu từ API sẵn có (/orders, /quotations, /insurance/mine, /affiliate/me) — không có dữ liệu giả.
// Trang chi tiết (đơn, báo giá, kích hoạt bảo hiểm, dashboard KOC) vẫn ở đường dẫn riêng.

import { INSURER_NAMES } from '../../lib/insurance-rule.js';
import { Icon } from '../../components/icon.tsx';
import { EmptyState } from '../../components/empty-state.tsx';
import { LoadingRow } from '../../components/loading-row.tsx';
import { PageError } from '../../components/page-error.tsx';
import { StatusChip } from '../../components/status-chip.tsx';
import { CopyButton } from '../../components/copy-button.tsx';
import { useLoad } from '../../hooks/use-load.ts';
import { fetchOrders } from '../../services/orders.ts';
import { QUOTE_TONES, fetchMyQuotations } from '../../services/quotations.ts';
import { fetchMyPolicies } from '../../services/admin.ts';
import { fetchAffiliateMe } from '../../services/affiliate.ts';
import { AFFILIATE_TIERS, ORDER_STATUSES, PAYMENT_LABELS } from '../../constants/index.ts';
import { formatDate } from '../../lib/format.ts';
import { money } from '../../lib/money.ts';
import type { Order, OrdersResponse } from '../../types/index.ts';

function SectionHead({ title, sub, action }: { title: string; sub?: string; action?: any }) {
  return (
    <header className="acc-sec-head">
      <div>
        <h2>{title}</h2>
        {sub ? <p>{sub}</p> : null}
      </div>
      {action || null}
    </header>
  );
}

// ------------------------------------------------------------------ Đơn hàng

const ORDER_FILTERS: { key: string; label: string; match: (s: string) => boolean }[] = [
  { key: 'all', label: 'Tất cả', match: () => true },
  ...ORDER_STATUSES.map(([key, label]) => ({ key, label, match: (s: string) => s === key })),
];

export function OrdersSection() {
  const [pages, setPages] = React.useState<Order[]>([]);
  const [page, setPage] = React.useState(1);
  const [more, setMore] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [filter, setFilter] = React.useState('all');
  const { data, error, loading } = useLoad<OrdersResponse>(() => fetchOrders(1), []);
  React.useEffect(() => {
    if (data) {
      setPages(data.orders || []);
      setMore(!!data.hasMore);
    }
  }, [data]);

  const loadMore = async () => {
    setBusy(true);
    try {
      const next = await fetchOrders(page + 1);
      setPages((cur) => [...cur, ...(next.orders || [])]);
      setPage(page + 1);
      setMore(!!next.hasMore);
    } finally {
      setBusy(false);
    }
  };

  if (loading && !data) return <LoadingRow text="Đang tải đơn hàng…" />;
  if (error || !data) return <PageError message={error || 'Không tải được đơn hàng'} />;

  const f = ORDER_FILTERS.find((x) => x.key === filter) || ORDER_FILTERS[0];
  const shown = pages.filter((o) => f.match(o.status));

  return (
    <section className="card pad acc-card" id="acc-orders">
      <SectionHead title="Đơn hàng của tôi" sub={data.total + ' đơn hàng'} action={<a className="btn btn-sm" href="/danh-muc/all">Mua thêm</a>} />
      {pages.length ? (
        <div className="acc-chips">
          {ORDER_FILTERS.map((x) => (
            <button key={x.key} type="button" className={'acc-chip' + (filter === x.key ? ' on' : '')} onClick={() => setFilter(x.key)}>
              {x.label + ' (' + pages.filter((o) => x.match(o.status)).length + ')'}
            </button>
          ))}
        </div>
      ) : null}
      {!pages.length ? (
        <EmptyState icon="package-open" title="Bạn chưa có đơn hàng nào" sub="Khám phá các loại gạo và đặt đơn đầu tiên tại Việt Cam." action={<a className="btn" href="/danh-muc/all">Mua sắm ngay</a>} />
      ) : !shown.length ? (
        <p className="tiny muted">Không có đơn nào ở trạng thái này.</p>
      ) : (
        <ul className="acc-list">
          {shown.map((o) => {
            const first = (o.items || [])[0];
            const count = (o.items || []).reduce((n, it) => n + it.qty, 0);
            return (
              <li key={o.code}>
                <a href={'/don-hang/' + encodeURIComponent(o.code)} className="acc-row">
                  {first && first.thumb ? <img src={first.thumb} alt="" width={52} height={52} loading="lazy" /> : <span className="acc-row-ico"><Icon name="package" size={20} /></span>}
                  <div className="acc-row-main">
                    <div className="acc-row-top">
                      <b>{o.code}</b>
                      <StatusChip status={o.status} />
                    </div>
                    <span className="acc-row-sub">
                      {(first ? first.name + (o.items.length > 1 ? ' và ' + (o.items.length - 1) + ' sản phẩm khác' : '') : count + ' sản phẩm') +
                        ' · ' + formatDate(o.createdAt) + ' · ' + (PAYMENT_LABELS[o.paymentMethod] || o.paymentMethod)}
                    </span>
                  </div>
                  <div className="acc-row-end">
                    <b>{money(o.total)}</b>
                    <span>Chi tiết <Icon name="chevron-right" size={13} /></span>
                  </div>
                </a>
              </li>
            );
          })}
        </ul>
      )}
      {more ? (
        <button className="btn btn-ghost btn-sm" type="button" disabled={busy} onClick={loadMore} style={{ justifySelf: 'center' }}>
          {busy ? 'Đang tải…' : 'Xem thêm đơn hàng'}
        </button>
      ) : null}
    </section>
  );
}

// ------------------------------------------------------------------ Báo giá

export function QuotesSection() {
  const { data, error, loading } = useLoad(() => fetchMyQuotations(), []);
  if (loading && !data) return <LoadingRow text="Đang tải báo giá…" />;
  if (error || !data) return <PageError message={error || 'Không tải được báo giá'} />;
  const list = data.quotations || [];
  return (
    <section className="card pad acc-card" id="acc-quotes">
      <SectionHead
        title="Báo giá của tôi"
        sub={list.length ? list.length + ' yêu cầu báo giá' : undefined}
        action={<a className="btn btn-sm" href="/yeu-cau-bao-gia"><Icon name="plus" size={14} /> Yêu cầu mới</a>}
      />
      {!list.length ? (
        <EmptyState icon="file-text" title="Chưa có yêu cầu báo giá" sub="Cần mua số lượng lớn? Gửi yêu cầu để Việt Cam lập báo giá riêng cho bạn." action={<a className="btn" href="/yeu-cau-bao-gia">Gửi yêu cầu báo giá</a>} />
      ) : (
        <ul className="acc-list">
          {list.map((q) => (
            <li key={q.id}>
              <a href={'/bao-gia/' + encodeURIComponent(q.code)} className="acc-row">
                <span className="acc-row-ico"><Icon name="file-text" size={20} /></span>
                <div className="acc-row-main">
                  <div className="acc-row-top">
                    <b>{q.code}</b>
                    <span className={'qt-chip qt-chip-' + QUOTE_TONES[q.status]}>{q.statusLabel}</span>
                  </div>
                  <span className="acc-row-sub">{q.items.map((it) => it.name + ' × ' + it.qty).join(' · ') + ' · gửi ' + formatDate(q.createdAt)}</span>
                </div>
                <div className="acc-row-end">
                  {q.total !== null ? <b>{money(q.total)}</b> : <span className="muted">Chờ báo giá</span>}
                  <span>Chi tiết <Icon name="chevron-right" size={13} /></span>
                </div>
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// ------------------------------------------------------------------ Bảo hiểm

const POLICY_LABEL: Record<string, string> = {
  issued: 'Chờ kích hoạt',
  activated: 'Đang hiệu lực',
  expired: 'Đã hết hạn',
  cancelled: 'Đã huỷ',
};
const POLICY_TONE: Record<string, string> = { issued: 'chip-red', activated: 'chip-green', expired: 'chip-grey', cancelled: 'chip-grey' };

export function InsuranceSection() {
  const { data, error, loading } = useLoad(() => fetchMyPolicies(), []);
  if (loading && !data) return <LoadingRow text="Đang tải bảo hiểm…" />;
  if (error || !data) return <PageError message={error || 'Không tải được suất bảo hiểm'} />;
  const list = data.policies || [];
  const pending = list.filter((p) => p.status === 'issued').length;
  const label = (p: { status: string; source: string; reviewNote?: string; needsInfo?: boolean; lapsed?: boolean }) =>
    p.lapsed ? 'Quá hạn đăng ký' : p.status === 'issued' ? (p.source === 'packaging' ? 'Chờ duyệt (cách đăng ký cũ)' : p.needsInfo ? 'Chưa đăng ký' : 'Chờ xác nhận đơn')
      : p.status === 'cancelled' && p.reviewNote ? 'Không được duyệt' : POLICY_LABEL[p.status] || p.status;
  return (
    <section className="card pad acc-card" id="acc-insurance">
      <SectionHead
        title="Bảo hiểm của tôi"
        sub={list.length ? list.length + ' suất bảo hiểm' + (pending ? ' · ' + pending + ' suất đang chờ' : '') : undefined}
        action={<a className="btn btn-sm" href="/kich-hoat">Kích hoạt / điền thông tin</a>}
      />
      {!list.length ? (
        <EmptyState icon="shield-check" title="Chưa có suất bảo hiểm" sub="Mua đủ 10kg gạo (riêng gạo tím than: mỗi túi 2kg) được tặng 01 suất bảo hiểm. Suất sẽ hiện ở đây sau khi đơn được xác nhận." action={<a className="btn" href="/bao-hiem">Xem chương trình</a>} />
      ) : (
        <ul className="acc-list">
          {list.map((p) => (
            <li key={p.code}>
              <div className="acc-row">
                <span className="acc-row-ico green"><Icon name="shield-check" size={20} /></span>
                <div className="acc-row-main">
                  <div className="acc-row-top">
                    <b>{p.code}</b>
                    <span className={'chip ' + (p.status === 'issued' ? 'chip-amber' : POLICY_TONE[p.status] || 'chip-grey')}>{label(p)}</span>
                  </div>
                  <span className="acc-row-sub">
                    {(INSURER_NAMES as Record<string, string>)[p.insurer || ''] ? <b>{(INSURER_NAMES as Record<string, string>)[p.insurer || ''] + ' · '}</b> : null}
                    {p.programName +
                      (p.beneficiaryName ? ' · ' + p.beneficiaryName : '') +
                      (p.activatedAt ? ' · hiệu lực ' + formatDate(p.activatedAt) + (p.expiresAt ? ' – ' + formatDate(p.expiresAt) : '') : '')}
                  </span>
                  {p.needsInfo && p.registerBy ? <span className="acc-row-sub">{'Đăng ký trước hết ngày '}<b>{formatDate(p.registerBy)}</b></span> : null}
                  {p.status === 'cancelled' && p.reviewNote ? <span className="acc-row-sub">{'Lý do: ' + p.reviewNote}</span> : null}
                </div>
                <div className="acc-row-end">
                  {p.needsInfo ? (
                    <a className="btn btn-sm" href={'/kich-hoat?suat=' + encodeURIComponent(p.code)} data-register={p.code}>Đăng ký bảo hiểm</a>
                  ) : p.status === 'issued' && p.source !== 'packaging' ? (
                    <a className="btn btn-sm" href={'/don-hang'}>Xem đơn</a>
                  ) : p.hasCertificate || p.hasApplication ? (
                    <span className="acc-doc-links">
                      {p.hasCertificate ? (
                        <a className="btn btn-sm btn-ghost" href={'/bao-hiem/giay-chung-nhan/' + encodeURIComponent(p.code)} data-cert={p.code}>
                          <Icon name="file-badge" size={15} /> Giấy chứng nhận
                        </a>
                      ) : null}
                      {p.hasApplication ? (
                        <a className="btn btn-sm btn-ghost" href={'/bao-hiem/ban-yeu-cau/' + encodeURIComponent(p.code)} data-app={p.code}>
                          <Icon name="file-text" size={15} /> Bản yêu cầu
                        </a>
                      ) : null}
                    </span>
                  ) : (
                    <span>{p.insurer === 'mic' ? 'MIC gửi Giấy chứng nhận qua email' : p.source === 'packaging' ? 'Từ mã trên bao bì' : 'Từ đơn hàng'}</span>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// ------------------------------------------------------------------ KOC

export function KocSection() {
  const { data, error, loading } = useLoad(() => fetchAffiliateMe(), []);
  if (loading && !data) return <LoadingRow text="Đang tải…" />;
  if (error || !data) return <PageError message={error || 'Không tải được thông tin KOC'} />;
  if (!data.isAffiliate) {
    return (
      <section className="card pad acc-card" id="acc-koc">
        <SectionHead title="KOC / Cộng tác viên" />
        <EmptyState icon="users" title="Bạn chưa tham gia chương trình" sub="Chia sẻ link sản phẩm Việt Cam và nhận hoa hồng cho mỗi đơn hàng hoàn tất." action={<a className="btn" href="/affiliate#aff-join">Đăng ký tham gia</a>} />
      </section>
    );
  }
  const refLink = location.origin + '/?ref=' + (data.refCode || '');
  const tierLabel = (AFFILIATE_TIERS[data.tier || 'ctv'] || AFFILIATE_TIERS.ctv).label;
  const recent = data.recentOrders || [];
  return (
    <section className="card pad acc-card" id="acc-koc">
      <SectionHead
        title="KOC / Cộng tác viên"
        sub={tierLabel + ' · hoa hồng ' + (data.commissionRate || 0) + '% mỗi đơn'}
        action={<a className="btn btn-sm" href="/affiliate">Mở dashboard</a>}
      />
      <div className="acc-koc-link">
        <code>{refLink}</code>
        <CopyButton text={refLink} className="btn btn-sm btn-outline" ariaLabel="Sao chép link giới thiệu">Sao chép</CopyButton>
      </div>
      <div className="acc-stats acc-stats-4">
        <div className="acc-stat"><span>Lượt click</span><b>{data.clicks || 0}</b></div>
        <div className="acc-stat"><span>Đơn phát sinh</span><b>{data.orderCount || 0}</b></div>
        <div className="acc-stat"><span>Doanh thu từ link</span><b>{money(data.revenue || 0)}</b></div>
        <div className="acc-stat"><span>Hoa hồng</span><b style={{ color: 'var(--brand)' }}>{money(data.commission || 0)}</b></div>
      </div>
      {recent.length ? (
        <>
          <h3 className="acc-sub-title">Đơn gần đây qua link của bạn</h3>
          <ul className="acc-list">
            {recent.slice(0, 5).map((o) => (
              <li key={o.code}>
                <div className="acc-row">
                  <span className="acc-row-ico"><Icon name="receipt" size={18} /></span>
                  <div className="acc-row-main">
                    <div className="acc-row-top">
                      <b>{o.code}</b>
                      {o.status ? <StatusChip status={o.status} /> : null}
                    </div>
                    <span className="acc-row-sub">{o.createdAt ? formatDate(o.createdAt) : ''}</span>
                  </div>
                  <div className="acc-row-end">
                    <b>{'+' + money(o.commission || 0)}</b>
                    <span>{'Đơn ' + money(o.total || 0)}</span>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </section>
  );
}

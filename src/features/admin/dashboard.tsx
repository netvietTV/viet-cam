// Phân hệ 1 — Dashboard tổng quan: doanh thu, túi bán, tỷ lệ kích hoạt, hạn mức, ngân sách,
// hiệu quả chương trình, việc cần xử lý trong ngày.

import { Icon } from '../../components/icon.tsx';
import { LoadingRow } from '../../components/loading-row.tsx';
import { PageError } from '../../components/page-error.tsx';
import { useLoad } from '../../hooks/use-load.ts';
import { fetchOverview, issuePolicies } from '../../services/admin.ts';
import { toast } from '../../features/toast/store.ts';
import { errorMessage } from '../../lib/api.ts';
import { formatDate } from '../../lib/format.ts';
import { money } from '../../lib/money.ts';
import { ORDER_STATUSES, STATUS_MAP } from '../../constants/index.ts';
import { BarChart } from './chart.tsx';
import { Chip, ExportBar, Kpi, Meter, ModuleHead } from './ui.tsx';
import { compact, compactMoney, percent } from './format.ts';
import type { AdminBusinessStats, AdminOverview } from '../../types/admin.ts';

const PERIODS: [number, string][] = [[7, '7 ngày'], [30, '30 ngày'], [90, '90 ngày']];

/** Thẻ KPI bấm được — dẫn sang phân hệ xử lý. */
function KpiLink({ to, children }: { to: string; children: any }) {
  return <a className="kpi-link" href={'/admin/' + to}>{children}</a>;
}

function share(part: number, whole: number): string {
  return whole > 0 ? Math.round((part / whole) * 100) + '%' : '0%';
}

/** GĐ8 — số liệu kinh doanh theo kỳ + việc chờ duyệt. */
function BusinessPanel({ b, days, setDays, loading }: { b: AdminBusinessStats; days: number; setDays: (d: number) => void; loading: boolean }) {
  return (
    <section className="adm-panel dash-biz" id="dash-business">
      <div className="adm-panel-head">
        <h2>Kinh doanh {days} ngày gần nhất</h2>
        <div className="seg" role="radiogroup" aria-label="Chọn kỳ">
          {PERIODS.map(([d, label]) => (
            <button
              key={d}
              type="button"
              role="radio"
              aria-checked={d === days}
              className={'seg-btn' + (d === days ? ' on' : '')}
              disabled={loading}
              onClick={() => setDays(d)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="adm-panel-body">
        <div className="adm-kpi">
          <Kpi label="Tổng doanh thu" value={compactMoney(b.revenue)} sub={money(b.revenue) + ' · đơn đã thu tiền'} tone="accent" icon="trending-up" />
          <KpiLink to="don-hang">
            <Kpi label="Chờ thu" value={compactMoney(b.awaiting)} sub="đơn chưa thu tiền, chưa tính vào doanh thu" icon="wallet" />
          </KpiLink>
          <KpiLink to="don-hang">
            <Kpi
              label="Doanh thu bán lẻ"
              value={compactMoney(b.revenueRetail)}
              sub={b.ordersRetail + ' đơn đã thu · ' + share(b.revenueRetail, b.revenue) + ' doanh thu'}
              icon="shopping-bag"
            />
          </KpiLink>
          <KpiLink to="don-hang">
            <Kpi
              label="Doanh thu bán sỉ"
              value={compactMoney(b.revenueWholesale)}
              sub={b.ordersWholesale + ' đơn đã thu (giá sỉ, báo giá) · ' + share(b.revenueWholesale, b.revenue)}
              icon="boxes"
            />
          </KpiLink>
          <KpiLink to="don-hang">
            <Kpi label="Đơn hàng mới" value={b.newOrders} sub={b.pending + ' đơn đang chờ xác nhận'} icon="shopping-cart" />
          </KpiLink>
          <KpiLink to="khach-hang">
            <Kpi label="Khách hàng mới" value={b.newCustomers} sub={'tổng ' + b.customers + ' tài khoản khách'} icon="user-plus" />
          </KpiLink>
          <KpiLink to="khach-hang">
            <Kpi label="Đại lý đang hoạt động" value={b.activeAgents} sub={b.wholesaleAccounts + ' khách sỉ · ' + b.pendingPartnerApps + ' hồ sơ chờ duyệt'} icon="handshake" />
          </KpiLink>
          <KpiLink to="cong-no">
            <Kpi
              label="Hồ sơ công nợ chờ duyệt"
              value={b.pendingCreditApps}
              sub={b.pendingCreditApps > 0 ? 'cần xem xét' : 'không có hồ sơ chờ'}
              tone={b.pendingCreditApps > 0 ? 'dark' : 'plain'}
              icon="file-clock"
            />
          </KpiLink>
          <KpiLink to="bao-gia">
            <Kpi
              label="Báo giá cần xử lý"
              value={b.openQuotes}
              sub={b.liveFlashSales > 0 ? b.liveFlashSales + ' Flash Sale đang chạy' : 'không có Flash Sale đang chạy'}
              icon="file-signature"
            />
          </KpiLink>
        </div>
      </div>
    </section>
  );
}

function StatusBreakdown({ overview }: { overview: AdminOverview }) {
  return (
    <div className="adm-list">
      {ORDER_STATUSES.map(([key, label]) => {
        const count = Number(overview.statusCounts[key] || 0);
        return (
          <div className="adm-list-row" key={key}>
            <span className="row" style={{ gap: 8 }}>
              <Chip tone={STATUS_MAP[key] ? STATUS_MAP[key].cls.replace('chip-', '') : 'grey'}>{label}</Chip>
            </span>
            <b>{count}</b>
          </div>
        );
      })}
    </div>
  );
}

export function DashboardModule() {
  const [days, setDays] = React.useState(30);
  const { data, error, loading, reload } = useLoad<AdminOverview>(() => fetchOverview(days), [days]);
  const [issuing, setIssuing] = React.useState(false);

  if (loading && !data) return <LoadingRow text="Đang tải dashboard…" />;
  if (error || !data) return <PageError message={error || 'Vui lòng thử lại.'} />;

  const overview = data;
  const policies = overview.policies;
  const program = overview.program;
  const roi = program && program.budgetUsed > 0 ? policies.programRevenue / program.budgetUsed : 0;

  const issue = async () => {
    if (!program) return;
    setIssuing(true);
    try {
      const result = await issuePolicies(program.id);
      toast(
        result.created > 0
          ? 'Đã cấp thêm ' + result.created + ' suất bảo hiểm cho các đơn đủ điều kiện'
          : result.note || 'Không còn đơn nào cần cấp suất mới',
        result.created > 0 ? 'ok' : '',
      );
      reload();
    } catch (issueError) {
      toast(errorMessage(issueError), 'err');
    } finally {
      setIssuing(false);
    }
  };

  const b = overview.business;
  const exportRows = [
    { k: 'Kỳ báo cáo', v: b.days + ' ngày gần nhất' },
    { k: 'Tổng doanh thu trong kỳ (đã thu tiền)', v: money(b.revenue) },
    { k: 'Chờ thu trong kỳ', v: money(b.awaiting) },
    { k: 'Doanh thu bán lẻ', v: money(b.revenueRetail) + ' (' + b.ordersRetail + ' đơn đã thu)' },
    { k: 'Doanh thu bán sỉ', v: money(b.revenueWholesale) + ' (' + b.ordersWholesale + ' đơn đã thu)' },
    { k: 'Đơn hàng mới', v: String(b.newOrders) },
    { k: 'Khách hàng mới', v: String(b.newCustomers) },
    { k: 'Đại lý đang hoạt động', v: String(b.activeAgents) },
    { k: 'Hồ sơ công nợ chờ duyệt', v: String(b.pendingCreditApps) },
    { k: 'Báo giá cần xử lý', v: String(b.openQuotes) },
    { k: 'Doanh thu toàn thời gian (đã thu tiền)', v: money(overview.revenue) },
    { k: 'Chờ thu toàn thời gian', v: money(overview.awaiting) },
    { k: 'Số túi gạo đã bán', v: String(overview.bags) },
    { k: 'Đơn hàng', v: String(overview.orders) },
    { k: 'Giá trị đơn trung bình', v: money(overview.aov) },
    { k: 'Suất bảo hiểm đã cấp', v: String(policies.issued) },
    { k: 'Suất đã kích hoạt', v: String(policies.activated) },
    { k: 'Tỷ lệ kích hoạt', v: policies.activationRate + '%' },
    { k: 'Phí bảo hiểm đã ghi nhận', v: money(policies.premium) },
    { k: 'Hạn mức còn lại', v: program ? String(program.quotaLeft) + '/' + String(program.quotaTotal) : '—' },
    { k: 'Ngân sách còn lại', v: program ? money(program.budgetLeft) : '—' },
    { k: 'Khách hàng', v: String(overview.customers) },
    { k: 'Đại lý / CTV', v: String(overview.affiliates) },
  ];

  return (
    <>
      <ModuleHead
        title="Tổng quan vận hành"
        sub="Số liệu tính trực tiếp từ đơn hàng và suất bảo hiểm đã cấp — không có số liệu nhập tay."
      >
        <ExportBar
          filename="vietcam-tong-quan"
          title="Việt Cam — Tổng quan vận hành"
          subtitle={formatDate(Math.floor(Date.now() / 1000), true)}
          columns={[
            { key: 'k', label: 'Chỉ số' },
            { key: 'v', label: 'Giá trị' },
          ]}
          rows={exportRows}
        />
        <button className="btn btn-sm" type="button" onClick={reload} disabled={loading}>
          <Icon name="refresh-cw" size={15} /> Làm mới
        </button>
      </ModuleHead>

      <BusinessPanel b={b} days={days} setDays={setDays} loading={loading} />

      <h3 className="dash-sub">Toàn thời gian & chương trình bảo hiểm</h3>
      <div className="adm-kpi">
        <Kpi label="Doanh thu" value={compactMoney(overview.revenue)} sub={'TB ' + money(overview.aov) + '/đơn · chờ thu ' + compactMoney(overview.awaiting)} tone="accent" icon="trending-up" />
        <Kpi label="Số túi đã bán" value={overview.bags} sub={overview.orders + ' đơn hàng'} tone="green" icon="package" />
        <Kpi
          label="Suất bảo hiểm đã cấp"
          value={policies.issued}
          sub={policies.activated + ' đã kích hoạt · ' + policies.cancelled + ' đã huỷ'}
          tone="blue"
          icon="shield-check"
        />
        <Kpi
          label="Tỷ lệ kích hoạt"
          value={policies.activationRate + '%'}
          sub={policies.issued > 0 ? policies.activated + '/' + policies.issued + ' suất' : 'chưa phát sinh suất'}
          tone="dark"
          icon="badge-check"
        />
        <Kpi label="Đơn hàng" value={overview.orders} sub={overview.pending + ' đơn chờ xác nhận'} icon="shopping-cart" />
        <Kpi
          label="Hạn mức còn lại"
          value={program ? compact(program.quotaLeft) : '—'}
          sub={program ? 'trên ' + compact(program.quotaTotal) + ' suất' : 'chưa có chương trình'}
          icon="gauge"
        />
        <Kpi
          label="Ngân sách còn lại"
          value={program ? compactMoney(program.budgetLeft) : '—'}
          sub={program ? 'đã dùng ' + compactMoney(program.budgetUsed) : 'chưa có chương trình'}
          icon="wallet"
        />
        <Kpi
          label="Hiệu quả chương trình"
          value={roi > 0 ? roi.toFixed(2).replace('.', ',') + 'x' : '—'}
          sub="doanh thu đơn có BH / phí BH"
          icon="sparkles"
        />
      </div>

      <div className="adm-split">
        <section className="adm-panel">
          <div className="adm-panel-head">
            <h2>Doanh thu 14 ngày gần nhất</h2>
            <span className="tiny muted">{money(overview.series.reduce((sum, point) => sum + point.revenue, 0))}</span>
          </div>
          <div className="adm-panel-body">
            <BarChart
              points={overview.series.map((point) => ({
                label: point.label,
                value: point.revenue,
                hint: point.orders + ' đơn đã thu',
              }))}
              format={(value) => compact(value)}
            />
          </div>
        </section>

        <section className="adm-panel">
          <div className="adm-panel-head">
            <h2>Chương trình bảo hiểm</h2>
            <a className="tiny bold" href="/admin/bao-hiem" style={{ color: 'var(--blue)' }}>Người đăng ký →</a>
          </div>
          <div className="adm-panel-body" style={{ display: 'grid', gap: 14 }}>
            {program ? (
              <>
                <div>
                  <div className="bold" style={{ fontSize: 13.5 }}>{program.name}</div>
                  <div className="adm-note">
                    {program.code + ' · ' + (program.partner || 'chưa có đối tác') + ' · quyền lợi ' + money(program.benefitAmount)}
                  </div>
                </div>
                <Meter
                  label="Hạn mức suất"
                  value={program.quotaUsed + '/' + program.quotaTotal}
                  percent={percent(program.quotaUsed, program.quotaTotal)}
                  tone="green"
                />
                <Meter
                  label="Ngân sách phí bảo hiểm"
                  value={compactMoney(program.budgetUsed) + ' / ' + compactMoney(program.budgetTotal)}
                  percent={percent(program.budgetUsed, program.budgetTotal)}
                  tone="blue"
                />
                <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
                  <span className="chip chip-grey">{'Phí/suất ' + money(program.premiumFee)}</span>
                  <span className="chip chip-grey">{'Thời hạn ' + (program.endsAt ? formatDate(program.endsAt) : 'không giới hạn')}</span>
                </div>
                <button className="btn btn-sm btn-block" type="button" onClick={issue} disabled={issuing}>
                  <Icon name="shield-plus" size={15} /> {issuing ? 'Đang cấp suất…' : 'Cấp suất còn thiếu'}
                </button>
                <p className="adm-note">
                  Hệ thống cấp đúng số suất còn thiếu cho các đơn đã xác nhận/hoàn thành. Bấm lại nhiều lần không sinh trùng.
                </p>
              </>
            ) : (
              <p className="tiny muted">Chưa có chương trình đang chạy. Tạo chương trình ở mục “Chương trình bảo hiểm”.</p>
            )}
          </div>
        </section>
      </div>

      <div className="adm-grid-2">
        <section className="adm-panel">
          <div className="adm-panel-head">
            <h2>Đơn hàng gần đây</h2>
            <a className="tiny bold" href="/admin/don-hang" style={{ color: 'var(--blue)' }}>Xem tất cả →</a>
          </div>
          <div className="tbl-wrap" style={{ border: 0, borderRadius: 0 }}>
            <table className="tbl">
              <thead>
                <tr>
                  <th>Mã đơn</th>
                  <th>Khách</th>
                  <th>Giá trị</th>
                  <th>Trạng thái</th>
                </tr>
              </thead>
              <tbody>
                {overview.recentOrders.map((order) => (
                  <tr key={order.code}>
                    <td>
                      <b>{order.code}</b>
                      <div className="tiny muted">{formatDate(order.createdAt, true)}</div>
                    </td>
                    <td>
                      {order.name}
                      <div className="tiny muted">{order.phone}</div>
                    </td>
                    <td>
                      <b>{money(order.total)}</b>
                    </td>
                    <td>
                      <Chip tone={STATUS_MAP[order.status] ? STATUS_MAP[order.status].cls.replace('chip-', '') : 'grey'}>
                        {STATUS_MAP[order.status] ? STATUS_MAP[order.status].label : order.status}
                      </Chip>
                    </td>
                  </tr>
                ))}
                {!overview.recentOrders.length ? (
                  <tr>
                    <td colSpan={4} className="tiny muted center" style={{ padding: 22 }}>
                      Chưa có đơn hàng nào.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </section>

        <section className="adm-panel">
          <div className="adm-panel-head">
            <h2>Việc cần xử lý</h2>
          </div>
          <div className="adm-panel-body" style={{ display: 'grid', gap: 12 }}>
            <div className="adm-list">
              <a className="adm-list-row" href="/admin/don-hang?status=pending">
                <span>Đơn chờ xác nhận</span>
                <b>{overview.pending}</b>
              </a>
              <a className="adm-list-row" href="/admin/van-chuyen">
                <span>Đơn chưa tạo vận đơn</span>
                <b>{overview.pendingShipments}</b>
              </a>
              <a className="adm-list-row" href="/admin/bao-hiem">
                <span>Suất bảo hiểm đã cấp</span>
                <b>{overview.policies.issued}</b>
              </a>
              <a className="adm-list-row" href="/admin/ton-kho">
                <span>Sản phẩm sắp hết hàng</span>
                <b>{overview.lowStock.length}</b>
              </a>
            </div>
            <div className="adm-note">
              {(overview.lowStock || []).map((item) => item.name + ' (' + item.stock + ')').join(' · ') || 'Tồn kho đang ổn định.'}
            </div>
            <div>
              <div className="tiny bold muted" style={{ marginBottom: 6 }}>PHÂN BỔ ĐƠN THEO TRẠNG THÁI</div>
              <StatusBreakdown overview={overview} />
            </div>
          </div>
        </section>
      </div>

      <div className="adm-grid-2">
        <section className="adm-panel">
          <div className="adm-panel-head">
            <h2>Bán chạy nhất</h2>
          </div>
          <div className="adm-panel-body">
            <div className="adm-list">
              {overview.topProducts.map((product) => (
                <div className="adm-list-row" key={product.id}>
                  <span className="row" style={{ gap: 9, minWidth: 0 }}>
                    <img src={product.thumb} alt="" width={34} height={34} style={{ borderRadius: 8, objectFit: 'cover' }} />
                    <span className="nm">{product.name}</span>
                  </span>
                  <span className="tiny muted adm-nowrap">{product.sold + ' đã bán · ' + money(product.price)}</span>
                </div>
              ))}
              {!overview.topProducts.length ? <p className="tiny muted">Chưa có dữ liệu bán hàng.</p> : null}
            </div>
          </div>
        </section>

        <section className="adm-panel">
          <div className="adm-panel-head">
            <h2>Tồn kho cần nhập thêm</h2>
            <a className="tiny bold" href="/admin/ton-kho" style={{ color: 'var(--blue)' }}>Nhập kho →</a>
          </div>
          <div className="adm-panel-body">
            <div className="adm-list">
              {overview.lowStock.map((item) => (
                <div className="adm-list-row" key={item.id}>
                  <span className="nm">{item.name}</span>
                  <Chip tone={item.stock === 0 ? 'red' : 'grey'}>{item.stock === 0 ? 'Hết hàng' : 'Còn ' + item.stock}</Chip>
                </div>
              ))}
              {!overview.lowStock.length ? <p className="tiny muted">Không có sản phẩm nào dưới ngưỡng tồn kho.</p> : null}
            </div>
          </div>
        </section>
      </div>
    </>
  );
}

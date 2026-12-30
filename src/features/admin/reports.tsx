// Phân hệ 14 — Báo cáo: doanh thu, túi bán, suất bảo hiểm, đại lý theo khoảng thời gian; xuất Excel/PDF.

import { DatePicker } from '../../components/date-picker.tsx';
import { Icon } from '../../components/icon.tsx';
import { LoadingRow } from '../../components/loading-row.tsx';
import { PageError } from '../../components/page-error.tsx';
import { useLoad } from '../../hooks/use-load.ts';
import { fetchReport } from '../../services/admin.ts';
import { formatDate } from '../../lib/format.ts';
import { money } from '../../lib/money.ts';
import { ORDER_STATUSES, STATUS_MAP } from '../../constants/index.ts';
import { BarChart } from './chart.tsx';
import { compactMoney, dateRangeLabel, fromDateInput, percent, toDateInput } from './format.ts';
import { Chip, EmptyRow, ExportBar, Kpi, Meter, ModuleHead } from './ui.tsx';
import type { ReportResponse } from '../../types/admin.ts';

const QUICK_RANGES: [string, number][] = [
  ['7 ngày', 7],
  ['30 ngày', 30],
  ['90 ngày', 90],
];

export function ReportsModule() {
  const now = Math.floor(Date.now() / 1000);
  const [from, setFrom] = React.useState(toDateInput(now - 29 * 86400));
  const [to, setTo] = React.useState(toDateInput(now));
  const [applied, setApplied] = React.useState({ from: fromDateInput(toDateInput(now - 29 * 86400)), to: fromDateInput(toDateInput(now), true) });

  const { data, error, loading } = useLoad<ReportResponse>(() => fetchReport(applied.from, applied.to), [applied.from, applied.to]);

  const apply = () => {
    const start = fromDateInput(from);
    const end = fromDateInput(to, true);
    if (!start || !end) return;
    setApplied({ from: start, to: end });
  };

  const quick = (days: number) => {
    const today = Math.floor(Date.now() / 1000);
    setFrom(toDateInput(today - (days - 1) * 86400));
    setTo(toDateInput(today));
    setApplied({ from: fromDateInput(toDateInput(today - (days - 1) * 86400)), to: fromDateInput(toDateInput(today), true) });
  };

  if (loading && !data) return <LoadingRow text="Đang tổng hợp báo cáo…" />;
  if (error || !data) return <PageError message={error || 'Vui lòng thử lại.'} />;

  const summary = data.summary;
  const period = dateRangeLabel(data.range.from, data.range.to);

  const summaryRows: { k: string; v: string }[] = [
    { k: 'Kỳ báo cáo', v: period },
    { k: 'Doanh thu (đã thu tiền)', v: money(summary.revenue) },
    { k: 'Chờ thu', v: money(summary.awaiting) },
    { k: 'Số túi gạo đã bán', v: String(summary.bags) },
    { k: 'Số đơn hàng', v: String(summary.orders) },
    { k: 'Giá trị đơn trung bình', v: money(summary.aov) },
    { k: 'Suất bảo hiểm đã cấp', v: String(summary.policies) },
    { k: 'Suất đã kích hoạt', v: String(summary.activated) },
    { k: 'Tỷ lệ kích hoạt', v: summary.activationRate + '%' },
    { k: 'Phí bảo hiểm phát sinh', v: money(summary.premium) },
    { k: 'Phí bảo hiểm đã trả', v: money(summary.premiumPaid) },
  ];

  return (
    <>
      <ModuleHead title="Báo cáo & đối soát số liệu" sub="Số liệu tổng hợp trực tiếp từ đơn hàng và suất bảo hiểm trong kỳ đã chọn.">
        <ExportBar
          filename={'vietcam-bao-cao-' + toDateInput(data.range.from) + '-' + toDateInput(data.range.to)}
          title={'Báo cáo kỳ ' + period}
          subtitle="Việt Cam — báo cáo quản trị"
          columns={[
            { key: 'k', label: 'Chỉ số' },
            { key: 'v', label: 'Giá trị' },
          ]}
          rows={summaryRows}
          summary={[
            ['Kỳ báo cáo', period],
            ['Doanh thu (đã thu tiền)', money(summary.revenue)],
            ['Chờ thu', money(summary.awaiting)],
            ['Số túi bán', String(summary.bags)],
            ['Suất bảo hiểm', String(summary.policies) + ' (kích hoạt ' + summary.activated + ')'],
          ]}
        />
      </ModuleHead>

      <section className="adm-panel">
        <div className="adm-panel-head" style={{ gap: 10 }}>
          <h2>Khoảng thời gian</h2>
          <div className="adm-toolbar">
            <DatePicker id="rp-from" className="dp-compact" value={from} onChange={setFrom} />
            <span className="tiny muted">→</span>
            <DatePicker id="rp-to" className="dp-compact" value={to} onChange={setTo} />
            <button className="btn btn-sm" type="button" id="rp-apply" onClick={apply}>
              <Icon name="search" size={14} /> Xem
            </button>
            {QUICK_RANGES.map(([label, days]) => (
              <button className="btn btn-ghost btn-sm" type="button" key={label} onClick={() => quick(days)}>
                {label}
              </button>
            ))}
          </div>
        </div>
      </section>

      <div className="adm-kpi">
        <Kpi label="Doanh thu" value={compactMoney(summary.revenue)} sub={summary.paidOrders + ' đơn đã thu · TB ' + money(summary.aov) + '/đơn'} tone="accent" icon="trending-up" />
        <Kpi label="Chờ thu" value={compactMoney(summary.awaiting)} sub="đơn chưa thu tiền" icon="wallet" />
        <Kpi label="Số túi bán" value={summary.bags} sub={summary.orders + ' đơn'} tone="green" icon="package" />
        <Kpi label="Suất bảo hiểm" value={summary.policies} sub={summary.activated + ' đã kích hoạt'} tone="blue" icon="shield-check" />
        <Kpi label="Tỷ lệ kích hoạt" value={summary.activationRate + '%'} tone="dark" icon="badge-check" />
      </div>

      <div className="adm-split">
        <section className="adm-panel">
          <div className="adm-panel-head">
            <h2>Doanh thu theo ngày</h2>
            <span className="tiny muted">{period}</span>
          </div>
          <div className="adm-panel-body">
            <BarChart
              points={data.daily.map((point) => ({ label: point.label, value: point.revenue, hint: point.orders + ' đơn đã thu' }))}
              format={(value) => compactMoney(value).replace('₫', '')}
            />
          </div>
        </section>

        <section className="adm-panel">
          <div className="adm-panel-head">
            <h2>Phí bảo hiểm & trạng thái đơn</h2>
          </div>
          <div className="adm-panel-body" style={{ display: 'grid', gap: 14 }}>
            <Meter
              label="Phí bảo hiểm đã thanh toán"
              value={compactMoney(summary.premiumPaid) + ' / ' + compactMoney(summary.premium)}
              percent={percent(summary.premiumPaid, summary.premium)}
              tone="green"
            />
            <Meter
              label="Tỷ lệ kích hoạt suất"
              value={summary.activated + ' / ' + summary.policies + ' suất'}
              percent={summary.activationRate}
              tone="blue"
            />
            <div className="adm-list">
              {ORDER_STATUSES.map(([key, label]) => (
                <div className="adm-list-row" key={key}>
                  <Chip tone={STATUS_MAP[key] ? STATUS_MAP[key].cls.replace('chip-', '') : 'grey'}>{label}</Chip>
                  <b>{Number(summary.statusCounts[key] || 0)}</b>
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>

      <section className="adm-panel adm-table-tight">
        <div className="adm-panel-head">
          <h2>Doanh thu theo danh mục</h2>
          <ExportBar
            filename="vietcam-bao-cao-danh-muc"
            title={'Doanh thu theo danh mục — ' + period}
            columns={[
              { key: 'name', label: 'Danh mục' },
              { key: 'bags', label: 'Túi', type: 'number' },
              { key: 'revenue', label: 'Doanh thu (đã thu)', type: 'number' },
            ]}
            rows={data.byCategory.map((row) => ({ name: row.name, bags: row.bags, revenue: row.revenue }))}
          />
        </div>
        <div className="tbl-wrap" style={{ border: 0, borderRadius: 0 }}>
          <table className="tbl">
            <thead>
              <tr>
                <th>Danh mục</th>
                <th>Túi bán</th>
                <th>Doanh thu (đã thu)</th>
                <th>Tỷ trọng</th>
              </tr>
            </thead>
            <tbody>
              {data.byCategory.map((row) => (
                <tr key={row.key}>
                  <td>{row.name}</td>
                  <td>{row.bags}</td>
                  <td><b>{money(row.revenue)}</b></td>
                  <td style={{ minWidth: 120 }}>
                    <Meter label="" value={percent(row.revenue, summary.revenue) + '%'} percent={percent(row.revenue, summary.revenue)} />
                  </td>
                </tr>
              ))}
              {!data.byCategory.length ? <EmptyRow colSpan={4} text="Chưa có doanh thu trong kỳ này." /> : null}
            </tbody>
          </table>
        </div>
      </section>

      <div className="adm-grid-2">
        <section className="adm-panel adm-table-tight">
          <div className="adm-panel-head">
            <h2>Suất bảo hiểm theo đại lý</h2>
            <ExportBar
              filename="vietcam-bao-cao-dai-ly"
              title={'Suất bảo hiểm theo đại lý — ' + period}
              columns={[
                { key: 'name', label: 'Đại lý' },
                { key: 'policies', label: 'Suất cấp', type: 'number' },
                { key: 'activated', label: 'Kích hoạt', type: 'number' },
                { key: 'premium', label: 'Phí', type: 'number' },
              ]}
              rows={data.byAgent.map((row) => ({ name: row.name, policies: row.policies, activated: row.activated, premium: row.premium }))}
            />
          </div>
          <div className="tbl-wrap" style={{ border: 0, borderRadius: 0 }}>
            <table className="tbl">
              <thead>
                <tr>
                  <th>Đại lý</th>
                  <th>Suất</th>
                  <th>Kích hoạt</th>
                  <th>Phí BH</th>
                </tr>
              </thead>
              <tbody>
                {data.byAgent.map((row) => (
                  <tr key={row.code}>
                    <td>
                      {row.name}
                      <div className="tiny muted">{row.code}</div>
                    </td>
                    <td>{row.policies}</td>
                    <td>{row.activated}</td>
                    <td>{compactMoney(row.premium)}</td>
                  </tr>
                ))}
                {!data.byAgent.length ? <EmptyRow colSpan={4} text="Chưa có suất nào gắn đại lý trong kỳ." /> : null}
              </tbody>
            </table>
          </div>
        </section>

        <section className="adm-panel adm-table-tight">
          <div className="adm-panel-head">
            <h2>Sản phẩm bán chạy trong kỳ</h2>
            <ExportBar
              filename="vietcam-bao-cao-san-pham"
              title={'Sản phẩm theo sản lượng — ' + period}
              columns={[
                { key: 'name', label: 'Sản phẩm' },
                { key: 'bags', label: 'Túi', type: 'number' },
                { key: 'revenue', label: 'Doanh thu (đã thu)', type: 'number' },
              ]}
              rows={data.byProduct.map((row) => ({ name: row.name, bags: row.bags, revenue: row.revenue }))}
            />
          </div>
          <div className="tbl-wrap" style={{ border: 0, borderRadius: 0 }}>
            <table className="tbl">
              <thead>
                <tr>
                  <th>Sản phẩm</th>
                  <th>Túi</th>
                  <th>Doanh thu (đã thu)</th>
                </tr>
              </thead>
              <tbody>
                {data.byProduct.map((row) => (
                  <tr key={row.id || row.name}>
                    <td style={{ maxWidth: 260 }}>{row.name}</td>
                    <td>{row.bags}</td>
                    <td>{compactMoney(row.revenue)}</td>
                  </tr>
                ))}
                {!data.byProduct.length ? <EmptyRow colSpan={3} text="Chưa có sản phẩm nào bán ra trong kỳ." /> : null}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <p className="adm-note">
        Số liệu cập nhật tới {formatDate(Math.floor(Date.now() / 1000), true)} · Xuất Excel để lưu trữ, xuất PDF để gửi đối tác.
      </p>
    </>
  );
}

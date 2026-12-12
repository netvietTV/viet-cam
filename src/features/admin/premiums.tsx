// Phân hệ 12 — Phí bảo hiểm: theo dõi phí phải trả cho từng suất và thanh toán cho đối tác.

import { Icon } from '../../components/icon.tsx';
import { LoadingRow } from '../../components/loading-row.tsx';
import { PageError } from '../../components/page-error.tsx';
import { useLoad } from '../../hooks/use-load.ts';
import { fetchPremiums, payPremiums } from '../../services/admin.ts';
import { toast } from '../../features/toast/store.ts';
import { errorMessage } from '../../lib/api.ts';
import { formatDate } from '../../lib/format.ts';
import { money } from '../../lib/money.ts';
import { POLICY_STATUS, PREMIUM_STATUS, labelOf } from './labels.ts';
import { compactMoney } from './format.ts';
import { Chip, EmptyRow, ExportBar, Kpi, ModuleHead, Pager, collectAll, confirmDialog } from './ui.tsx';
import type { InsurancePolicy, PremiumsResponse } from '../../types/admin.ts';

const TABS: [string, string][] = [
  ['', 'Tất cả'],
  ['pending', 'Chờ thanh toán'],
  ['paid', 'Đã thanh toán'],
];

export function PremiumsModule() {
  const [status, setStatus] = React.useState('');
  const [page, setPage] = React.useState(1);
  const [rows, setRows] = React.useState<InsurancePolicy[]>([]);
  const [hasMore, setHasMore] = React.useState(false);
  const [loadingMore, setLoadingMore] = React.useState(false);
  const [paying, setPaying] = React.useState(false);

  const { data, error, loading, reload } = useLoad<PremiumsResponse>(() => fetchPremiums(1, status), [status]);

  React.useEffect(() => {
    if (!data) return;
    setRows(data.premiums || []);
    setPage(1);
    setHasMore(!!data.hasMore);
  }, [data]);

  if (loading && !data) return <LoadingRow text="Đang tải phí bảo hiểm…" />;
  if (error || !data) return <PageError message={error || 'Vui lòng thử lại.'} />;

  const loadMore = async () => {
    setLoadingMore(true);
    try {
      const next = page + 1;
      const result = await fetchPremiums(next, status);
      setRows((current) => [...current, ...(result.premiums || [])]);
      setPage(next);
      setHasMore(!!result.hasMore);
    } catch (loadError) {
      toast(errorMessage(loadError), 'err');
    } finally {
      setLoadingMore(false);
    }
  };

  const pay = async (codes: string[], label: string) => {
    if (!codes.length) return;
    if (!(await confirmDialog({ title: label, confirmLabel: 'Ghi nhận thanh toán' }))) return;
    setPaying(true);
    try {
      const result = await payPremiums(codes);
      toast('Đã ghi nhận thanh toán ' + result.updated + ' suất', 'ok');
      reload();
    } catch (payError) {
      toast(errorMessage(payError), 'err');
    } finally {
      setPaying(false);
    }
  };

  const summary = data.summary;

  return (
    <>
      <ModuleHead title="Phí bảo hiểm" sub="Phí phát sinh theo từng suất đã cấp; đánh dấu đã thanh toán khi chuyển tiền cho đơn vị bảo hiểm.">
        <ExportBar
          filename="vietcam-phi-bao-hiem"
          title="Bảng phí bảo hiểm"
          columns={[
            { key: 'code', label: 'Mã suất' },
            { key: 'program', label: 'Chương trình' },
            { key: 'customer', label: 'Khách hàng' },
            { key: 'premium', label: 'Phí', type: 'number' },
            { key: 'status', label: 'Thanh toán' },
            { key: 'issuedAt', label: 'Cấp ngày' },
          ]}
          items={rows}
          mapRow={(policy) => ({
            code: policy.code,
            program: policy.programName,
            customer: policy.customerName,
            premium: policy.premiumFee,
            status: labelOf(PREMIUM_STATUS, policy.premiumStatus).label,
            issuedAt: formatDate(policy.issuedAt, true),
          })}
          loadAll={() => collectAll((page) => fetchPremiums(page, status), 'premiums')}
        />
        <button
          className="btn btn-sm"
          type="button"
          id="pay-all"
          disabled={paying || summary.pendingCount === 0}
          onClick={() => pay([], 'Ghi nhận đã thanh toán toàn bộ ' + summary.pendingCount + ' suất đang chờ (' + money(summary.pending) + ')?')}
        >
          <Icon name="check-check" size={15} /> Thanh toán tất cả
        </button>
      </ModuleHead>

      <div className="adm-kpi">
        <Kpi label="Tổng phí phát sinh" value={compactMoney(summary.total)} tone="accent" icon="receipt" />
        <Kpi label="Đã thanh toán" value={compactMoney(summary.paid)} tone="green" icon="circle-check" />
        <Kpi label="Còn phải trả" value={compactMoney(summary.pending)} sub={summary.pendingCount + ' suất'} tone="dark" icon="clock" />
        <Kpi
          label="Tỷ lệ đã trả"
          value={(summary.total > 0 ? Math.round((summary.paid / summary.total) * 100) : 0) + '%'}
          tone="blue"
          icon="percent"
        />
      </div>

      <div className="adm-tabs">
        {TABS.map(([value, label]) => (
          <button key={value || 'all'} className={status === value ? 'active' : ''} type="button" onClick={() => setStatus(value)}>
            {label}
          </button>
        ))}
      </div>

      <section className="adm-panel adm-table-tight">
        <div className="tbl-wrap" style={{ border: 0, borderRadius: 0 }}>
          <table className="tbl">
            <thead>
              <tr>
                <th>Mã suất</th>
                <th>Chương trình</th>
                <th>Khách hàng</th>
                <th>Phí</th>
                <th>Thanh toán</th>
                <th>Cấp ngày</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((policy) => (
                <tr key={policy.id}>
                  <td>
                    <b className="adm-code">{policy.code}</b>
                    <div className="tiny muted">{labelOf(POLICY_STATUS, policy.status).label}</div>
                  </td>
                  <td className="tiny">{policy.programName}</td>
                  <td>
                    {policy.beneficiaryName || policy.customerName}
                    <div className="tiny muted">{policy.customerPhone}</div>
                  </td>
                  <td><b>{money(policy.premiumFee)}</b></td>
                  <td>
                    <Chip tone={labelOf(PREMIUM_STATUS, policy.premiumStatus).tone}>
                      {labelOf(PREMIUM_STATUS, policy.premiumStatus).label}
                    </Chip>
                    {policy.premiumPaidAt ? <div className="tiny muted">{formatDate(policy.premiumPaidAt)}</div> : null}
                  </td>
                  <td className="tiny muted adm-nowrap">{formatDate(policy.issuedAt, true)}</td>
                  <td>
                    {policy.premiumStatus === 'pending' ? (
                      <button
                        className="btn btn-ghost btn-sm"
                        type="button"
                        data-pay={policy.code}
                        disabled={paying}
                        onClick={() => pay([policy.code], 'Ghi nhận đã thanh toán ' + money(policy.premiumFee) + ' cho suất ' + policy.code + '?')}
                      >
                        Thanh toán
                      </button>
                    ) : (
                      <span className="tiny muted">Đã trả</span>
                    )}
                  </td>
                </tr>
              ))}
              {!rows.length ? <EmptyRow colSpan={7} text="Chưa có phí bảo hiểm nào." /> : null}
            </tbody>
          </table>
        </div>
        <Pager page={page} hasMore={hasMore} loading={loadingMore} onMore={loadMore} total={data.total} />
      </section>
    </>
  );
}
